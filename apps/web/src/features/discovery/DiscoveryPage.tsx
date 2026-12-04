import {
  can,
  discoveryCityLabels,
  industryLabels,
  type DiscoveryCity,
  type DiscoveryLead,
  type DiscoveryStatus,
  type Industry,
} from '@simplecatch/shared';
import { ExternalLink, Radar } from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, buttonClasses, EmptyState, Spinner } from '../../components/ui';
import { intlLocale, tr } from '../../i18n';
import { errorMessage } from '../auth/serverErrors';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { NoPermission } from '../shell/NoPermission';
import { PagePanel } from '../shell/PagePanel';
import { useDiscoveryLeads, useDiscoveryOverview, useSetDiscoveryStatus } from './api';
import { DiscoverySettingsForm } from './DiscoverySettingsForm';
import { PostSourceIcon } from './PostSourceIcon';

const TABS: { status: DiscoveryStatus; label: string }[] = [
  { status: 'new', label: tr('חדשים') },
  { status: 'saved', label: tr('שמורים') },
  { status: 'dismissed', label: tr('לא רלוונטיים') },
];

/** F36: posts where people ask for what this business does, with a link to the original. */
export function DiscoveryPage() {
  const business = useCurrentBusiness();
  const allowed = can(business.role, 'discovery.view');
  const overview = useDiscoveryOverview(business.id, allowed);
  const [status, setStatus] = useState<DiscoveryStatus>('new');
  const [showSettings, setShowSettings] = useState(false);

  if (!allowed) return <NoPermission what={tr('הזדמנויות')} />;
  // Turned on per business by the operator (D-245).
  if (overview.data && !overview.data.settings.enabled) {
    return (
      <PagePanel title={tr('הזדמנויות')}>
        <EmptyState bare icon={Radar} title={tr('השירות לא מופעל לעסק שלכם')} />
      </PagePanel>
    );
  }

  return (
    <PagePanel
      title={tr('הזדמנויות')}
      description={tr('פוסטים ציבוריים שבהם מחפשים את מה שאתם מציעים. הכותבים לא פנו אליכם.')}
      actions={
        <Button
          variant="secondary"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((v) => !v)}
        >
          {tr('הגדרות האיתור')}
        </Button>
      }
    >
      {overview.isPending && <Spinner size="sm" label={tr('טוענים…')} />}
      {overview.isError && <Alert tone="danger">{errorMessage(overview.error)}</Alert>}
      {overview.data && (
        <>
          {overview.data.activeSources === 0 && (
            <Alert tone="warning">
              {tr('עדיין לא מחוברים מקורות מידע בשרת, ולכן לא נאספים פוסטים.')}
            </Alert>
          )}
          {showSettings && (
            <DiscoverySettingsForm businessId={business.id} initial={overview.data.settings} />
          )}
        </>
      )}
      <div role="group" aria-label={tr('סינון לפי מצב')} className="flex flex-wrap gap-2">
        {TABS.map((tab) => (
          <Button
            key={tab.status}
            variant="secondary"
            aria-pressed={status === tab.status}
            // Weight and underline, so the chosen one isn't told by colour alone.
            className={status === tab.status ? 'font-semibold underline' : undefined}
            onClick={() => setStatus(tab.status)}
          >
            {tab.label}
          </Button>
        ))}
      </div>
      {overview.data && <LeadList businessId={business.id} status={status} />}
    </PagePanel>
  );
}

function LeadList({ businessId, status }: { businessId: string; status: DiscoveryStatus }) {
  const list = useDiscoveryLeads(businessId, status, true);
  const update = useSetDiscoveryStatus(businessId);

  if (list.isPending) return <Spinner size="sm" label={tr('טוענים…')} />;
  if (list.isError) return <Alert tone="danger">{errorMessage(list.error)}</Alert>;
  if (!list.data.leads.length) {
    return <EmptyState bare icon={Radar} title={tr('אין כאן פוסטים כרגע')} />;
  }
  return (
    <>
      {update.isError && <Alert tone="danger">{errorMessage(update.error)}</Alert>}
      <ul className="flex flex-col gap-3">
        {list.data.leads.map((lead) => (
          <LeadItem
            key={lead.id}
            lead={lead}
            busy={update.isPending}
            onStatus={(next) => update.mutate({ id: lead.id, status: next })}
          />
        ))}
      </ul>
    </>
  );
}

function LeadItem({
  lead,
  busy,
  onStatus,
}: {
  lead: DiscoveryLead;
  busy: boolean;
  onStatus: (status: DiscoveryStatus) => void;
}) {
  const when = new Intl.DateTimeFormat(intlLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(lead.postedAt));
  const category = lead.category && industryLabels[lead.category as Industry];
  const city = lead.city && discoveryCityLabels[lead.city as DiscoveryCity];
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-surface-border bg-surface p-4">
      <p className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
        <span>{category ? tr(category) : tr('לפי מילת חיפוש')}</span>
        <span>{city ? tr(city) : tr('לא צוינה עיר')}</span>
        <span className="inline-flex items-center gap-1">
          <PostSourceIcon url={lead.url} />
          {lead.sourceName}
        </span>
        <span>{when}</span>
      </p>
      {/* The post is in its writer's language, whatever the app's is. */}
      <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-ink">
        {lead.text}
      </p>
      <div className="flex flex-wrap gap-2">
        <a
          href={lead.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className={buttonClasses()}
        >
          <ExternalLink aria-hidden className="h-4 w-4" />
          {tr('לפוסט המקורי')}
        </a>
        {lead.status !== 'saved' && (
          <Button variant="secondary" disabled={busy} onClick={() => onStatus('saved')}>
            {tr('שמירה')}
          </Button>
        )}
        {lead.status !== 'dismissed' && (
          <Button variant="secondary" disabled={busy} onClick={() => onStatus('dismissed')}>
            {tr('לא רלוונטי')}
          </Button>
        )}
        {lead.status !== 'new' && (
          <Button variant="secondary" disabled={busy} onClick={() => onStatus('new')}>
            {tr('החזרה לחדשים')}
          </Button>
        )}
      </div>
    </li>
  );
}
