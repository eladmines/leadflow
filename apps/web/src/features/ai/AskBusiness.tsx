import {
  AI_HISTORY_MAX_TURNS,
  AI_HISTORY_TEXT_MAX,
  AI_QUESTION_MAX,
  aiAskRequestSchema,
  aiMessages,
  businessWebPaths,
  can,
  defaultErrorMessages,
  type AiAskTurn,
} from '@simplecatch/shared';
import { MessageSquareText, RotateCcw, SendHorizontal } from 'lucide-react';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Alert, Button, Textarea, TextLink } from '../../components/ui';
import { BackgroundIcon, withBackgroundIcon } from '../../components/ui/BackgroundIcon';
import { tr } from '../../i18n';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { useAiOverview, useAskBusiness, useUpdateAiSettings } from './api';

interface Turn extends AiAskTurn {
  key: number;
}

let nextKey = 1;

/** Examples for an empty conversation (owner, 2026-12-01). */
const SUGGESTED = [
  'כמה לידים היו ב-30 הימים האחרונים?',
  'מאיזה מקור מגיעים הכי הרבה לידים?',
  'כמה הכנסתי ב-90 הימים האחרונים?',
  'מה מחכה לי השבוע?',
] as const;

/**
 * The earlier turns sent with a question: the last `AI_HISTORY_MAX_TURNS`, oldest first, each cut
 * to `AI_HISTORY_TEXT_MAX` characters (the server refuses more).
 */
function historyFor(turns: readonly AiAskTurn[]): AiAskTurn[] {
  return turns
    .slice(-AI_HISTORY_MAX_TURNS)
    .map((t) => ({ role: t.role, text: t.text.slice(0, AI_HISTORY_TEXT_MAX).trim() }))
    .filter((t) => t.text.length > 0);
}

/** The error to show for a failed question, with the shared messages in the app's language. */
function askError(err: unknown): string {
  if (err instanceof ApiError) {
    switch (err.code) {
      case 'AI_QUOTA_EXCEEDED':
        // Questions have their own cap (D-235) and their own message.
        return tr(aiMessages.questionsQuotaExceeded);
      case 'AI_UNAVAILABLE':
        return tr(aiMessages.askUnavailable);
      case 'AI_DISABLED':
        return tr(defaultErrorMessages.AI_DISABLED);
    }
  }
  return errorMessage(err);
}

/**
 * "שאל את העסק" (F16 slice 2, D-233): the owner or manager asks about the business's own numbers.
 * The conversation lives in this component only (gone on reload); the server keeps nothing. Shown
 * only with `ai.ask` (the server checks it again).
 */
export function AskBusiness() {
  const business = useCurrentBusiness();
  const allowed = can(business.role, 'ai.ask');
  const overview = useAiOverview(business.id, { enabled: allowed });
  if (!allowed || !overview.data || !overview.data.available) return null;
  if (!overview.data.settings.enabled) {
    return <AskOff canEdit={can(business.role, 'business.update')} />;
  }
  return <AskChat />;
}

function AskShell({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <section
      aria-labelledby="ai-ask-title"
      aria-busy={busy || undefined}
      className={cn(
        withBackgroundIcon,
        'flex flex-col gap-3 rounded-xl border border-surface-border bg-surface p-4 shadow-card sm:p-5',
      )}
    >
      <BackgroundIcon icon={MessageSquareText} tone="bg-violet-500" />
      <h2 id="ai-ask-title" className="font-semibold text-ink">
        {tr('שאל את העסק')}
      </h2>
      {children}
    </section>
  );
}

/** AI is off for the business: say so, and let the owner turn it on here. */
function AskOff({ canEdit }: { canEdit: boolean }) {
  const business = useCurrentBusiness();
  const overview = useAiOverview(business.id);
  const update = useUpdateAiSettings(business.id);
  const tone = overview.data?.settings.tone ?? 'friendly';
  return (
    <AskShell>
      <p className="text-sm text-ink-muted">
        {canEdit
          ? tr('כדי לשאול שאלות על הלידים, ההכנסות והפגישות של העסק, צריך להפעיל את העוזר.')
          : tr('העוזר כבוי בעסק הזה. בעל/ת העסק יכול/ה להפעיל אותו.')}
      </p>
      {canEdit && (
        <Button
          size="sm"
          className="self-start"
          loading={update.isPending}
          onClick={() => update.mutate({ enabled: true, tone })}
        >
          {tr('הפעלת העוזר')}
        </Button>
      )}
      {update.isError && <Alert tone="danger">{errorMessage(update.error)}</Alert>}
    </AskShell>
  );
}

function AskChat() {
  const business = useCurrentBusiness();
  const ask = useAskBusiness(business.id);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const pending = ask.isPending;

  // The box is disabled while waiting; give the focus back once the answer (or error) is in.
  const wasPending = useRef(false);
  useEffect(() => {
    if (wasPending.current && !pending) inputRef.current?.focus();
    wasPending.current = pending;
  }, [pending]);

  const send = (text: string) => {
    if (pending) return;
    const history = historyFor(turns);
    const parsed = aiAskRequestSchema.safeParse({ question: text, history });
    setFailure(null);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      if (issue?.path[0] === 'question') setFieldError(issue.message);
      else setFailure(tr(issue?.message ?? defaultErrorMessages.VALIDATION_ERROR));
      return;
    }
    setFieldError(undefined);
    const question: Turn = { key: nextKey++, role: 'user', text: parsed.data.question };
    setTurns((t) => [...t, question]);
    setDraft('');
    ask.mutate(parsed.data, {
      onSuccess: ({ answer }) =>
        setTurns((t) => [...t, { key: nextKey++, role: 'assistant', text: answer }]),
      onError: (err) => {
        // The question goes back into the box, to retry or change it.
        setTurns((t) => t.filter((x) => x.key !== question.key));
        setDraft(text);
        const field = err instanceof ApiError ? err.fields?.question : undefined;
        if (field) setFieldError(field);
        else setFailure(askError(err));
      },
    });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(draft);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter is a new line (and never while an IME is composing).
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send(draft);
    }
  };
  const reset = () => {
    setTurns([]);
    setDraft('');
    setFailure(null);
    setFieldError(undefined);
    ask.reset();
    inputRef.current?.focus();
  };

  return (
    <AskShell busy={pending}>
      <p className="text-sm text-ink-muted">
        {tr('שאלו על הלידים, ההכנסות, הפגישות והמשימות של העסק, ותקבלו תשובה קצרה.')}
      </p>
      {turns.length === 0 && !pending ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium text-ink">{tr('אפשר להתחיל משאלה כזו:')}</p>
          <ul className="flex flex-wrap gap-2">
            {SUGGESTED.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  onClick={() => send(tr(q))}
                  className="rounded-full border border-surface-border bg-surface px-3 py-1.5 text-start text-sm text-ink hover:border-accent-300 hover:bg-surface-muted"
                >
                  {tr(q)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <ol
          aria-label={tr('השיחה עם העוזר')}
          aria-live="polite"
          aria-relevant="additions"
          className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto overscroll-contain"
        >
          {turns.map((t) => {
            const mine = t.role === 'user';
            return (
              <li key={t.key} className={cn('flex', mine ? 'justify-end' : 'justify-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm text-ink',
                    mine
                      ? 'rounded-ee-sm bg-brand-50 ring-1 ring-brand-200'
                      : 'rounded-es-sm bg-surface-muted',
                  )}
                >
                  <span className="sr-only">{mine ? tr('שאלת:') : tr('העוזר ענה:')}</span>
                  <p dir="auto" className="whitespace-pre-line break-words">
                    {t.text}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {pending && (
        <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
          <span aria-hidden className="flex gap-1">
            {[0, 150, 300].map((delay) => (
              <span
                key={delay}
                className="h-1.5 w-1.5 animate-bounce rounded-full bg-violet-400"
                style={{ animationDelay: `${delay}ms` }}
              />
            ))}
          </span>
          {tr('העוזר כותב…')}
        </p>
      )}
      {failure && <Alert tone="danger">{failure}</Alert>}
      <form noValidate onSubmit={submit} className="flex flex-col gap-2">
        <Textarea
          ref={inputRef}
          label={tr('השאלה שלך')}
          rows={2}
          value={draft}
          maxLength={AI_QUESTION_MAX}
          disabled={pending}
          onChange={(e) => {
            setDraft(e.target.value);
            if (fieldError) setFieldError(undefined);
          }}
          onKeyDown={onKeyDown}
          error={fieldError}
          hint={tr(
            '{0} מתוך {1} תווים · Enter לשליחה, Shift+Enter לשורה חדשה',
            draft.length.toLocaleString(),
            AI_QUESTION_MAX.toLocaleString(),
          )}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          {turns.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={reset}
              disabled={pending}
              className="me-auto"
            >
              <RotateCcw aria-hidden className="h-4 w-4" />
              {tr('שיחה חדשה')}
            </Button>
          )}
          <Button type="submit" size="sm" loading={pending}>
            {!pending && <SendHorizontal aria-hidden className="h-4 w-4 rtl:-scale-x-100" />}
            {tr('שליחת השאלה')}
          </Button>
        </div>
      </form>
      <p className="text-xs text-ink-muted">
        {tr('התשובות מבוססות על 7, 30 ו־90 הימים האחרונים בלבד.')}{' '}
        <TextLink to={businessWebPaths.section(business.id, 'reports')}>
          {tr('הדוחות המלאים בעמוד הדוחות')}
        </TextLink>
      </p>
    </AskShell>
  );
}
