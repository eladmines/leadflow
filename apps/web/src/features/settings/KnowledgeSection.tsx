import {
  businessKnowledgeSchema,
  formatIsraeliPhone,
  KNOWLEDGE_ANSWER_MAX,
  KNOWLEDGE_DESCRIPTION_MAX,
  KNOWLEDGE_FAQ_MAX,
  KNOWLEDGE_POLICIES_MAX,
  weekdayLabels,
  WEEKDAYS,
  type BusinessKnowledge,
  type KnowledgeResponse,
} from '@simplecatch/shared';
import { BookOpen, ChevronDown, ChevronUp, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Alert, Button, Field, Spinner, Textarea } from '../../components/ui';
import { cn } from '../../lib/cn';
import { ApiError } from '../../lib/api';
import { tr } from '../../i18n';
import { errorMessage } from '../auth/serverErrors';
import { shekel } from '../leads/api';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { useKnowledge, useSaveKnowledge } from './knowledgeApi';
import { SaveStatus, Section } from './SettingsPage';

/** A Q&A pair in the form, with a stable key for React and focus after a move. */
interface Pair {
  key: number;
  question: string;
  answer: string;
}

let nextKey = 1;
const toPairs = (k: BusinessKnowledge): Pair[] =>
  k.faq.map((p) => ({ key: nextKey++, question: p.question, answer: p.answer }));

/** Errors by dotted path (`description`, `faq.2.answer`), from Zod or from the server. */
type Errors = Record<string, string>;

/** Settings → "ידע על העסק" (D-225): what the business tells the coming AI, and a preview. */
export function KnowledgeSection({ canEdit }: { canEdit: boolean }) {
  const business = useCurrentBusiness();
  const query = useKnowledge(business.id);

  return (
    <div className="grid gap-3 xl:grid-cols-2">
      {query.isPending ? (
        <Section title={tr('ידע על העסק')} icon={BookOpen} tone="bg-indigo-500">
          <Spinner label={tr('טוענים את הידע על העסק…')} />
        </Section>
      ) : query.isError ? (
        <Section title={tr('ידע על העסק')} icon={BookOpen} tone="bg-indigo-500">
          <Alert tone="danger" title={tr('לא הצלחנו לטעון את הידע על העסק')}>
            <p>{errorMessage(query.error)}</p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-2"
              onClick={() => void query.refetch()}
            >
              {tr('לנסות שוב')}
            </Button>
          </Alert>
        </Section>
      ) : (
        <>
          {canEdit && <KnowledgeForm initial={query.data.knowledge} />}
          <KnowledgePreview data={query.data} />
        </>
      )}
    </div>
  );
}

function Counter({ value, max }: { value: string; max: number }) {
  const over = value.trim().length > max;
  return (
    <p className={cn('text-end text-xs', over ? 'text-danger-600' : 'text-ink-muted')}>
      {tr('{0} מתוך {1} תווים', value.trim().length.toLocaleString(), max.toLocaleString())}
    </p>
  );
}

function KnowledgeForm({ initial }: { initial: BusinessKnowledge }) {
  const business = useCurrentBusiness();
  const save = useSaveKnowledge(business.id);
  const [description, setDescription] = useState(initial.description);
  const [pairs, setPairs] = useState<Pair[]>(() => toPairs(initial));
  const [policies, setPolicies] = useState(initial.policies);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [focus, setFocus] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  // After a move, add or remove, focus follows (the moved button, the new question, or "add").
  useEffect(() => {
    if (!focus) return;
    const el = document.getElementById(focus);
    // Moved to the top or the bottom: its button in that direction is now disabled.
    const other = focus.includes('-up-')
      ? focus.replace('-up-', '-down-')
      : focus.replace('-down-', '-up-');
    if (el instanceof HTMLButtonElement && el.disabled) document.getElementById(other)?.focus();
    else el?.focus();
    setFocus(null);
  }, [focus]);

  const edited = () => setSaved(false);

  const update = (key: number, patch: Partial<Pair>) => {
    edited();
    setPairs((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  };
  const move = (i: number, by: -1 | 1) => {
    edited();
    const key = pairs[i]!.key;
    setPairs((ps) => {
      const next = [...ps];
      const [item] = next.splice(i, 1);
      next.splice(i + by, 0, item!);
      return next;
    });
    // Errors are by position; they no longer match, the next save shows them again.
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('faq.'))));
    setFocus(`kn-${by < 0 ? 'up' : 'down'}-${key}`);
  };
  const remove = (i: number) => {
    edited();
    setPairs((ps) => ps.filter((_, j) => j !== i));
    setErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith('faq.'))));
    setFocus('kn-add');
  };
  const add = () => {
    edited();
    const key = nextKey++;
    setPairs((ps) => [...ps, { key, question: '', answer: '' }]);
    setFocus(`kn-q-${key}`);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    setFormError(null);
    const body = {
      description,
      faq: pairs.map(({ question, answer }) => ({ question, answer })),
      policies,
    };
    const parsed = businessKnowledgeSchema.safeParse(body);
    if (!parsed.success) {
      const found: Errors = {};
      for (const issue of parsed.error.issues) found[issue.path.join('.')] ??= issue.message;
      setErrors(found);
      focusFirstError();
      return;
    }
    setErrors({});
    try {
      const res = await save.mutateAsync(parsed.data);
      setDescription(res.knowledge.description);
      setPolicies(res.knowledge.policies);
      setPairs(toPairs(res.knowledge));
      setSaved(true);
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        setErrors(err.fields);
        const known = Object.keys(err.fields).every(
          (k) => k === 'description' || k === 'policies' || k.startsWith('faq'),
        );
        setFormError(known ? null : errorMessage(err));
        focusFirstError();
      } else {
        setFormError(errorMessage(err));
      }
    }
  };

  const focusFirstError = () =>
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );

  const full = pairs.length >= KNOWLEDGE_FAQ_MAX;

  return (
    <Section
      title={tr('ידע על העסק')}
      description={tr('מה ה-AI צריך לדעת כדי לענות ללקוחות: מי אתם, שאלות נפוצות והמדיניות שלכם.')}
      icon={BookOpen}
      tone="bg-indigo-500"
      id="settings-knowledge"
    >
      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => void submit(e)}
        className="flex flex-col gap-5"
      >
        <Textarea
          label={tr('תיאור העסק')}
          hint={tr('כמה משפטים על העסק: מה אתם עושים, למי, ומה מייחד אתכם.')}
          rows={4}
          value={description}
          onChange={(e) => {
            edited();
            setDescription(e.target.value);
          }}
          error={errors.description}
          below={<Counter value={description} max={KNOWLEDGE_DESCRIPTION_MAX} />}
        />

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium text-ink">{tr('שאלות ותשובות')}</legend>
          {errors.faq && <p className="text-xs text-danger-600">{tr(errors.faq)}</p>}
          {pairs.length === 0 ? (
            <p className="text-sm text-ink-muted">
              {tr('עדיין אין שאלות. הוסיפו שאלות שלקוחות שואלים הרבה, עם התשובה שלכם.')}
            </p>
          ) : (
            <ol className="flex flex-col gap-3">
              {pairs.map((p, i) => (
                <li
                  key={p.key}
                  className="flex flex-col gap-3 rounded-lg border border-surface-border p-3"
                >
                  <div className="flex items-center gap-2">
                    <span className="flex-1 text-sm font-medium text-ink">
                      {tr('שאלה {0}', i + 1)}
                    </span>
                    <IconButton
                      id={`kn-up-${p.key}`}
                      label={tr('הזזת שאלה {0} למעלה', i + 1)}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      <ChevronUp aria-hidden className="h-4 w-4" />
                    </IconButton>
                    <IconButton
                      id={`kn-down-${p.key}`}
                      label={tr('הזזת שאלה {0} למטה', i + 1)}
                      disabled={i === pairs.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      <ChevronDown aria-hidden className="h-4 w-4" />
                    </IconButton>
                    <IconButton label={tr('מחיקת שאלה {0}', i + 1)} onClick={() => remove(i)}>
                      <Trash2 aria-hidden className="h-4 w-4" />
                    </IconButton>
                  </div>
                  <Field
                    id={`kn-q-${p.key}`}
                    label={tr('השאלה')}
                    value={p.question}
                    onChange={(e) => update(p.key, { question: e.target.value })}
                    error={errors[`faq.${i}.question`] ?? errors[`faq.${i}`]}
                  />
                  <Textarea
                    label={tr('התשובה')}
                    rows={2}
                    value={p.answer}
                    onChange={(e) => update(p.key, { answer: e.target.value })}
                    error={errors[`faq.${i}.answer`]}
                    below={<Counter value={p.answer} max={KNOWLEDGE_ANSWER_MAX} />}
                  />
                </li>
              ))}
            </ol>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button
              id="kn-add"
              type="button"
              variant="secondary"
              size="sm"
              disabled={full}
              onClick={add}
            >
              <Plus aria-hidden className="h-4 w-4" />
              {tr('הוספת שאלה')}
            </Button>
            <span className="text-xs text-ink-muted">
              {full
                ? tr('הגעתם למקסימום של {0} שאלות', KNOWLEDGE_FAQ_MAX)
                : tr('{0} מתוך {1} שאלות', pairs.length, KNOWLEDGE_FAQ_MAX)}
            </span>
          </div>
        </fieldset>

        <Textarea
          label={tr('מדיניות')}
          hint={tr('ביטולים, מקדמה, אמצעי תשלום, חניה וכל מה שחשוב שלקוחות ידעו.')}
          rows={5}
          value={policies}
          onChange={(e) => {
            edited();
            setPolicies(e.target.value);
          }}
          error={errors.policies}
          below={<Counter value={policies} max={KNOWLEDGE_POLICIES_MAX} />}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SaveStatus saved={saved} error={formError} />
          <Button type="submit" loading={save.isPending}>
            {tr('שמירת הידע')}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function IconButton({
  id,
  label,
  disabled,
  onClick,
  children,
}: {
  id?: string;
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      id={id}
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken hover:text-ink focus-visible:ring-2 focus-visible:ring-brand-500 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function PreviewPart({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      <div className="text-sm text-ink">{children}</div>
    </div>
  );
}

const NotSet = () => <span className="text-ink-muted">{tr('לא הוגדר')}</span>;

/** Read-only: what the AI will know, from what is saved (not from unsaved edits). */
function KnowledgePreview({ data }: { data: KnowledgeResponse }) {
  const { knowledge: k, context: c } = data;
  return (
    <Section
      title={tr('מה ה-AI ידע')}
      description={tr(
        'לפי מה שנשמר: הטקסטים שכתבתם, ומה שכבר מוגדר בעסק (שירותים, שעות, אזורים ופרטי קשר).',
      )}
      icon={Sparkles}
      tone="bg-fuchsia-500"
      id="settings-knowledge-preview"
    >
      <div className="flex flex-col gap-4">
        <PreviewPart title={tr('העסק')}>
          <bdi>{c.name}</bdi>
        </PreviewPart>
        <PreviewPart title={tr('תיאור העסק')}>
          {k.description ? <p className="whitespace-pre-line">{k.description}</p> : <NotSet />}
        </PreviewPart>
        <PreviewPart title={tr('שירותים')}>
          {c.services.length ? (
            <ul className="flex flex-col gap-0.5">
              {c.services.map((s, i) => (
                <li key={i}>
                  <bdi>{s.name}</bdi>
                  <span className="text-ink-muted">
                    {' · '}
                    {tr('{0} דק׳', s.durationMin)}
                    {s.price !== null && ` · ${shekel.format(s.price)}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <NotSet />
          )}
        </PreviewPart>
        <PreviewPart title={tr('שעות פעילות')}>
          {c.openingHours ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
              {WEEKDAYS.map((d) => {
                const h = c.openingHours![d];
                return (
                  <div key={d} className="contents">
                    <dt className="text-ink-muted">{tr(weekdayLabels[d])}</dt>
                    <dd>
                      {h.open ? (
                        <span dir="ltr">
                          {h.from}–{h.to}
                        </span>
                      ) : (
                        tr('סגור')
                      )}
                    </dd>
                  </div>
                );
              })}
            </dl>
          ) : (
            <NotSet />
          )}
        </PreviewPart>
        <PreviewPart title={tr('אזורי שירות')}>
          {c.serviceAreas.length ? c.serviceAreas.join(', ') : <NotSet />}
        </PreviewPart>
        <PreviewPart title={tr('כתובת')}>
          {c.address ? <bdi>{c.address}</bdi> : <NotSet />}
        </PreviewPart>
        <PreviewPart title={tr('טלפון')}>
          {c.phone ? <span dir="ltr">{formatIsraeliPhone(c.phone)}</span> : <NotSet />}
        </PreviewPart>
        <PreviewPart title={tr('שאלות ותשובות')}>
          {k.faq.length ? (
            <dl className="flex flex-col gap-2">
              {k.faq.map((p, i) => (
                <div key={i}>
                  <dt className="font-medium">{p.question}</dt>
                  <dd className="whitespace-pre-line text-ink-muted">{p.answer}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <NotSet />
          )}
        </PreviewPart>
        <PreviewPart title={tr('מדיניות')}>
          {k.policies ? <p className="whitespace-pre-line">{k.policies}</p> : <NotSet />}
        </PreviewPart>
      </div>
    </Section>
  );
}
