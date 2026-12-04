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
import { TitleIcon } from '../../components/ui/TitleIcon';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { KnowledgeSection } from '../settings/KnowledgeSection';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { PagePanel } from '../shell/PagePanel';
import { useAiOverview, useUpdateAiSettings } from './api';
import { AskBusiness } from './AskBusiness';

/**
 * "עוזר AI" (D-226): the assistant's on/off switch, tone and this month's suggestions (F16), and
 * the business knowledge it answers from (D-225).
 */
export function AiPage() {
  const business = useCurrentBusiness();
  const canEdit = can(business.role, 'business.update');
  return (
    <PagePanel
      title={tr('עוזר AI')}
      description={tr(
        'כאן מלמדים את העוזר מי אתם. ככל שתספרו לו יותר, כך הוא ינחש פחות כשהוא עונה ללקוחות.',
      )}
    >
      {!canEdit && (
        <Alert tone="info">
          {tr('רק בעל/ת העסק יכול/ה לשנות את הגדרות העוזר ואת הידע. אפשר לצפות בהם.')}
        </Alert>
      )}
      <AiStatusCard canEdit={canEdit} />
      <AskBusiness />
      <KnowledgeSection canEdit={canEdit} />
    </PagePanel>
  );
}

function StatusShell({ children }: { children: ReactNode }) {
  return (
    <section
      aria-labelledby="ai-status-title"
      className="flex items-start gap-3 rounded-xl border border-surface-border bg-surface p-4 shadow-card"
    >
      <TitleIcon icon={Sparkles} tone="bg-violet-500" />
      <div className="flex min-w-0 flex-1 flex-col gap-3 text-sm">
        <h2 id="ai-status-title" className="font-semibold text-ink">
          {tr('העוזר החכם')}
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
  const { used, limit, questions } = data.usage;
  const fmt = new Intl.NumberFormat(intlLocale());
  const toneOptions = AI_TONES.map((t) => ({ value: t, label: tr(aiToneLabels[t]) }));

  return (
    <StatusShell>
      <p className="text-ink-muted">
        {tr(
          'כשהעוזר פעיל, בשיחת וואטסאפ עם ליד יופיע הכפתור "הצע תשובה", ובעמוד הזה אפשר לשאול על נתוני העסק. העוזר רק מנסח טיוטה מהידע שכאן — אתם עורכים ושולחים.',
        )}
      </p>
      {!data.available && (
        <Alert tone="warning">
          {tr('העוזר החכם לא זמין בשרת הזה כרגע, ולכן ההצעות והשאלות לא זמינות.')}
        </Alert>
      )}
      <div className="flex items-center gap-3">
        <Switch
          checked={settings.enabled}
          onChange={(enabled) => save({ enabled })}
          label={tr('הפעלת העוזר החכם')}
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
      <UsageMeter
        text={tr('{0} מתוך {1} הצעות החודש', fmt.format(used), fmt.format(limit))}
        used={used}
        limit={limit}
        fullText={tr('נוצלו כל ההצעות של החודש. בחודש הבא המונה מתאפס.')}
      />
      {questions && (
        <UsageMeter
          text={tr(
            '{0} מתוך {1} שאלות החודש',
            fmt.format(questions.used),
            fmt.format(questions.limit),
          )}
          used={questions.used}
          limit={questions.limit}
          fullText={tr('נוצלו כל השאלות של החודש. בחודש הבא המונה מתאפס.')}
        />
      )}
    </StatusShell>
  );
}

/** A monthly count as text (what's read out) and a bar that only shows it; the colour is never the only signal. */
function UsageMeter({
  text,
  used,
  limit,
  fullText,
}: {
  text: string;
  used: number;
  limit: number;
  fullText: string;
}) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 100;
  const full = used >= limit;
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-ink">{text}</p>
      <div aria-hidden className="h-2 w-full overflow-hidden rounded-full bg-surface-sunken">
        <div
          className={cn('h-full rounded-full', full ? 'bg-warning-600' : 'bg-violet-500')}
          style={{ width: `${percent}%` }}
        />
      </div>
      {full && <p className="text-warning-600">{fullText}</p>}
    </div>
  );
}
