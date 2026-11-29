import { can } from '@simplecatch/shared';
import { Sparkles } from 'lucide-react';
import { Alert } from '../../components/ui';
import { tr } from '../../i18n';
import { KnowledgeSection } from '../settings/KnowledgeSection';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { PageHeader } from '../shell/PageHeader';

/**
 * "עוזר AI" (D-226): everything the coming AI assistant will use. Today that is the business
 * knowledge (D-225); the assistant itself is not active yet, and the page says so plainly.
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
      <section
        aria-labelledby="ai-status-title"
        className="flex items-start gap-3 rounded-xl border border-surface-border bg-surface p-4 shadow-card"
      >
        <Sparkles aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-violet-500" />
        <div className="flex flex-col gap-1 text-sm">
          <h2 id="ai-status-title" className="font-semibold text-ink">
            {tr('העוזר עדיין לא פעיל')}
          </h2>
          <p className="text-ink-muted">
            {tr(
              'בקרוב העוזר יציע תשובות לשאלות של לקוחות על סמך הידע שכאן, ויעביר לאדם כשצריך. כדאי למלא את הידע כבר עכשיו.',
            )}
          </p>
        </div>
      </section>
      {!canEdit && (
        <Alert tone="info">{tr('רק בעל/ת העסק יכול/ה לשנות את הידע. אפשר לצפות בו.')}</Alert>
      )}
      <KnowledgeSection canEdit={canEdit} />
    </>
  );
}
