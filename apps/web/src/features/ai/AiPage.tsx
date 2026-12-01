import {
  AI_TONES,
  aiToneLabels,
  can,
  type AiOverviewResponse,
  type AiTone,
} from '@simplecatch/shared';
import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert, Select, Spinner, Switch } from '../../components/ui';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { KnowledgeSection } from '../settings/KnowledgeSection';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { PageHeader } from '../shell/PageHeader';
import { useAiOverview, useUpdateAiSettings } from './api';

/**
 * "עוזר AI" (D-226): the assistant's on/off switch, tone and this month's suggestions (F16), and
 * the business knowledge it answers from (D-225).
 */
export function AiPage() {
  const business = useCurrentBusiness();
  const canEdit = can(business.role, 'business.update');
  return (
    <>
      <PageHeader
        title={tr('עוזר AI')}
        description={tr('מה העוזר ידע על העסק כדי לענות ללקוחות.')}
      />
      {!canEdit && (
        <Alert tone="info">
          {tr('רק בעל/ת העסק יכול/ה לשנות את הגדרות העוזר ואת הידע. אפשר לצפות בהם.')}
        </Alert>
      )}
      <AiStatusCard canEdit={canEdit} />
      <KnowledgeSection canEdit={canEdit} />
    </>
  );
}

function StatusShell({ children }: { children: ReactNode }) {
  return (
    <section
      aria-labelledby="ai-status-title"
      className="flex items-start gap-3 rounded-xl border border-surface-border bg-surface p-4 shadow-card"
    >
      <Sparkles aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-violet-500" />
      <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <h2 id="ai-status-title" className="font-semibold text-ink">
          {tr('הצעות תשובה בוואטסאפ')}
        </h2>
        {children}
      </div>
    </section>
  );
}

/** The assistant's settings and usage (F16). Read-only without `business.update`. */
function AiStatusCard({ canEdit }: { canEdit: boolean }) {
  const business = useCurrentBusiness();
  const overview = useAiOverview(business.id);

  if (overview.isPending) {
    return (
      <StatusShell>
        <Spinner size="sm" label={tr('טוענים את הגדרות העוזר…')} />
      </StatusShell>
    );
  }
  if (overview.isError) {
    return (
      <StatusShell>
        <Alert tone="danger">{errorMessage(overview.error)}</Alert>
      </StatusShell>
    );
  }
  return <AiSettingsForm data={overview.data} canEdit={canEdit} />;
}

function AiSettingsForm({ data, canEdit }: { data: AiOverviewResponse; canEdit: boolean }) {
  const business = useCurrentBusiness();
  const update = useUpdateAiSettings(business.id);
  // While a change saves, show it (the server answer replaces it, or the error puts it back).
  const settings = update.isPending ? update.variables : data.settings;
  const save = (next: { enabled?: boolean; tone?: AiTone }) => {
    if (!canEdit) return;
    update.mutate({ ...settings, ...next });
  };
  const { used, limit } = data.usage;
  const fmt = new Intl.NumberFormat(intlLocale());
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const full = used >= limit;
  const toneOptions = AI_TONES.map((t) => ({ value: t, label: tr(aiToneLabels[t]) }));

  return (
    <StatusShell>
      <p className="text-ink-muted">
        {tr(
          'כשהעוזר פעיל, בשיחת וואטסאפ עם ליד יופיע הכפתור "הצע תשובה". העוזר רק מנסח טיוטה מהידע שכאן — אתם עורכים ושולחים.',
        )}
      </p>
      {!data.available && (
        <Alert tone="warning">
          {tr('העוזר החכם לא זמין בשרת הזה כרגע, ולכן הכפתור לא יופיע בשיחות.')}
        </Alert>
      )}
      <div className="flex items-center gap-3">
        <Switch
          checked={settings.enabled}
          onChange={(enabled) => save({ enabled })}
          label={tr('הצעות תשובה מהעוזר')}
          disabled={!canEdit || update.isPending}
        />
        {/* The state in words too, not only the switch's colour. */}
        <span className="font-medium text-ink">
          {settings.enabled ? tr('העוזר פעיל') : tr('העוזר כבוי')}
        </span>
      </div>
      <div className="max-w-xs">
        <Select
          label={tr('סגנון הכתיבה')}
          options={toneOptions}
          value={settings.tone}
          onChange={(e) => save({ tone: e.target.value as AiTone })}
          disabled={!canEdit || update.isPending}
        />
      </div>
      {update.isError && <Alert tone="danger">{errorMessage(update.error)}</Alert>}
      <div className="flex flex-col gap-1.5">
        <p className="text-ink">
          {tr('{0} מתוך {1} הצעות החודש', fmt.format(used), fmt.format(limit))}
        </p>
        {/* The text above is what's read out; the bar only shows it. */}
        <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
          <div
            className={cn('h-full rounded-full', full ? 'bg-warning-600' : 'bg-violet-500')}
            style={{ width: `${percent}%` }}
          />
        </div>
        {full && (
          <p className="text-warning-600">
            {tr('נוצלו כל ההצעות של החודש. בחודש הבא המונה מתאפס.')}
          </p>
        )}
      </div>
    </StatusShell>
  );
}
