import {
  can,
  discoveryCityLabels,
  industryLabels,
  type DiscoveryCity,
  type DiscoveryLead,
  type DiscoveryStatus,
  type Industry,
} from '@simplecatch/shared';
import {
  Bookmark,
  Clock,
  ExternalLink,
  EyeOff,
  MapPin,
  Radar,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Alert, Button, buttonClasses, EmptyState, Spinner } from '../../components/ui';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { NoPermission } from '../shell/NoPermission';
import { PagePanel } from '../shell/PagePanel';
import { useDiscoveryLeads, useDiscoveryOverview, useSetDiscoveryStatus } from './api';
import { DiscoverySettingsForm } from './DiscoverySettingsForm';
import { PostSourceIcon } from './PostSourceIcon';

// Colour is decoration here: every tab and detail also says what it is in words or with its icon.
const TABS: { status: DiscoveryStatus; label: string; icon: LucideIcon; color: string }[] = [
  { status: 'new', label: tr('חדשים'), icon: Sparkles, color: 'text-sky-500' },
  { status: 'saved', label: tr('שמורים'), icon: Bookmark, color: 'text-amber-500' },
  { status: 'dismissed', label: tr('לא רלוונטיים'), icon: EyeOff, color: 'text-slate-500' },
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
          <SlidersHorizontal aria-hidden className="h-4 w-4 !text-sky-500" />
          {tr('הגדרות האיתור')}
        </Button>
      }
    >
      {/* The same tab row as the Tasks page: full width under the header, the chosen one underlined. */}
      <div
        role="group"
        aria-label={tr('סינון לפי מצב')}
        className="-mx-4 -mt-4 flex flex-wrap border-b border-surface-border px-4 pt-2 sm:-mx-5 sm:-mt-5"
      >
        {TABS.map((tab) => (
          <StatusTab
            key={tab.status}
            businessId={business.id}
            tab={tab}
            enabled={overview.data !== undefined}
            selected={status === tab.status}
            onSelect={() => setStatus(tab.status)}
          />
        ))}
      </div>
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
      {overview.data && <LeadList businessId={business.id} status={status} />}
    </PagePanel>
  );
}

function StatusTab({
  businessId,
  tab,
  enabled,
  selected,
  onSelect,
}: {
  businessId: string;
  tab: (typeof TABS)[number];
  enabled: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const count = useDiscoveryLeads(businessId, tab.status, enabled).data?.leads.length ?? 0;
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={count > 0 ? `${tab.label}, ${count}` : tab.label}
      onClick={onSelect}
      className={cn(
        '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
        selected
          ? 'border-brand-600 text-brand-700'
          : 'border-transparent text-ink-muted hover:text-ink',
      )}
    >
      <tab.icon aria-hidden className={cn('h-4 w-4 shrink-0', tab.color)} />
      <span aria-hidden>{tab.label}</span>
      {count > 0 && (
        <span
          aria-hidden
          className="rounded-full bg-surface-muted px-1.5 text-xs font-normal text-ink-muted"
        >
          {count}
        </span>
      )}
    </button>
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

function Fact({ children }: { children: ReactNode }) {
  return <li className="flex items-center gap-2 break-words">{children}</li>;
}

/** A group that was added without a name shows as its number, which tells the reader nothing. */
const sourceLabel = (name: string) =>
  /^Facebook group \d+$/i.test(name) ? tr('קבוצת פייסבוק') : name;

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
    <li className="flex flex-col gap-3 rounded-xl border border-surface-border bg-surface p-4 shadow-card transition-shadow hover:shadow-lift sm:flex-row sm:gap-5">
      {/* The facts in a column of their own, above the post on a phone. */}
      <ul className="flex shrink-0 flex-col gap-2 text-sm text-ink-muted sm:w-56 sm:border-e sm:border-surface-border sm:pe-4">
        <Fact>
          <Tag aria-hidden className="h-4 w-4 shrink-0 text-violet-500" />
          <span>
            <span className="font-medium text-ink">{tr('תחום')}:</span>{' '}
            {category ? tr(category) : tr('לפי מילת חיפוש')}
          </span>
        </Fact>
        <Fact>
          <MapPin aria-hidden className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>
            <span className="font-medium text-ink">{tr('עיר')}:</span>{' '}
            {city ? tr(city) : tr('לא צוינה עיר')}
          </span>
        </Fact>
        <Fact>
          <PostSourceIcon url={lead.url} />
          <span className="min-w-0">
            <span className="font-medium text-ink">{tr('מקור')}:</span>{' '}
            <span>{sourceLabel(lead.sourceName)}</span>
          </span>
        </Fact>
      </ul>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {/* When it was posted: the top corner at the far side from the facts. */}
        <p className="flex items-center gap-1.5 self-end text-xs italic text-ink-subtle">
          <Clock aria-hidden className="h-3.5 w-3.5 shrink-0" />
          <span className="sr-only">{tr('פורסם')}:</span>
          <time dateTime={lead.postedAt}>{when}</time>
        </p>
        {/* The post is in its writer's language, whatever the app's is. */}
        <p dir="auto" className="whitespace-pre-wrap break-words text-sm text-ink">
          {lead.text}
        </p>
        <div className="mt-auto flex flex-wrap justify-end gap-2">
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
              <Bookmark aria-hidden className="h-4 w-4 !text-amber-500" />
              {tr('שמירה')}
            </Button>
          )}
          {lead.status !== 'dismissed' && (
            <Button variant="secondary" disabled={busy} onClick={() => onStatus('dismissed')}>
              <EyeOff aria-hidden className="h-4 w-4 !text-rose-500" />
              {tr('לא רלוונטי')}
            </Button>
          )}
          {lead.status !== 'new' && (
            <Button variant="secondary" disabled={busy} onClick={() => onStatus('new')}>
              <Undo2 aria-hidden className="h-4 w-4 !text-sky-500 rtl:-scale-x-100" />
              {tr('החזרה לחדשים')}
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
