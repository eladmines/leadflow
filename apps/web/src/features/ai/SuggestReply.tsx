import { aiMessages, businessWebPaths, can, defaultErrorMessages } from '@simplecatch/shared';
import { Sparkles } from 'lucide-react';
import type { ReactNode } from 'react';
import { Alert, Button, TextLink } from '../../components/ui';
import { tr } from '../../i18n';
import { ApiError } from '../../lib/api';
import { errorMessage } from '../auth/serverErrors';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { useAiOverview, useSuggestReply } from './api';

/** The shared Hebrew messages for the AI errors, in the app's language. */
function suggestError(err: unknown): { text: string; expected: boolean } {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'AI_DISABLED':
      case 'AI_QUOTA_EXCEEDED':
      case 'AI_UNAVAILABLE':
        return { text: tr(defaultErrorMessages[err.code]), expected: true };
      case 'CONFLICT':
        return { text: tr(aiMessages.nothingToAnswer), expected: true };
    }
  }
  return { text: errorMessage(err), expected: false };
}

/**
 * The WhatsApp composer's actions (F16): "✨ הצע תשובה" next to the send button. The suggestion
 * only fills the composer through `onReply` (D-228): nothing is ever sent from here. The button
 * shows only when the server has AI, the business switched it on and the member has `ai.suggest`;
 * the server checks all of it again.
 */
export function SuggestReplyActions({
  leadId,
  onReply,
  children,
}: {
  leadId: string;
  /** Puts the draft into the composer (replacing what's there). */
  onReply: (reply: string) => void;
  /** The send button. */
  children: ReactNode;
}) {
  const business = useCurrentBusiness();
  const allowed = can(business.role, 'ai.suggest');
  const overview = useAiOverview(business.id, { enabled: allowed });
  const suggest = useSuggestReply(business.id, leadId);
  const visible =
    allowed && overview.data?.available === true && overview.data.settings.enabled === true;

  const run = () =>
    suggest.mutate(undefined, {
      onSuccess: ({ reply }) => {
        // An empty reply with needsHuman leaves the composer as it was.
        if (reply.trim()) onReply(reply);
      },
    });

  const needsHuman = suggest.isSuccess && suggest.data.needsHuman;
  const failure = suggest.isError ? suggestError(suggest.error) : null;

  return (
    <>
      {needsHuman && (
        <Alert tone="info">
          {tr('אין לי מספיק מידע לענות — כדאי לענות בעצמכם או להוסיף את זה לידע')}{' '}
          <TextLink to={`${businessWebPaths.section(business.id, 'ai')}?tab=faq`}>
            {tr('הוספה לידע של העוזר')}
          </TextLink>
        </Alert>
      )}
      {failure && <Alert tone={failure.expected ? 'warning' : 'danger'}>{failure.text}</Alert>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {visible && (
          <Button
            variant="secondary"
            size="sm"
            loading={suggest.isPending}
            onClick={run}
            className="me-auto"
          >
            {!suggest.isPending && <Sparkles aria-hidden className="h-4 w-4 text-violet-500" />}
            {tr('הצע תשובה')}
          </Button>
        )}
        {children}
      </div>
    </>
  );
}
