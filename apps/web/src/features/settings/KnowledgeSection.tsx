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
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  CircleHelp,
  Eye,
  FileText,
  Plus,
  ScrollText,
  Sparkles,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Alert, Button, DialogShell, Field, Spinner, Textarea } from '../../components/ui';
import { useSearchParams } from 'react-router-dom';
import { useUnsavedChangesGuard } from '../../lib/useUnsavedChangesGuard';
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

/** An example of a good description by industry (owner, 2026-11-29), with the business's name. */
const EXAMPLE_GROUPS: Record<string, string[]> = {
  beauty: ['beauty', 'barber', 'nails', 'makeup', 'spa', 'hairremoval', 'tattoo'],
  trades: ['trades', 'garage', 'services'],
  events: ['events', 'catering', 'photo'],
  wellness: ['therapy', 'yoga', 'fitness', 'dance', 'studio', 'tutoring'],
};
function exampleDescription(industry: string | null | undefined, name: string): string {
  const group =
    Object.keys(EXAMPLE_GROUPS).find((g) => EXAMPLE_GROUPS[g]!.includes(industry ?? '')) ??
    'generic';
  switch (group) {
    case 'beauty':
      return tr(
        'ב{0} אנו מתמחים בעיצוב שיער, טיפולי ציפורניים וטיפוח פנים. הטיפולים ניתנים בתיאום מראש בלבד, על ידי צוות מוסמך ובמוצרים מקצועיים. אנו מקפידים על היגיינה, דיוק ושירות אישי, ומלווים כל לקוח ולקוחה מהייעוץ הראשון ועד לתוצאה.',
        name,
      );
    case 'trades':
      return tr(
        'ב{0} אנו מספקים שירותי התקנה, תיקון ותחזוקה לבתים פרטיים ולעסקים. כל עבודה מתחילה בבדיקה והצעת מחיר מפורטת, ומבוצעת על ידי בעלי מקצוע מוסמכים עם אחריות מלאה. אנו מתחייבים לעמידה בזמנים, לשקיפות במחיר ולהשארת המקום נקי בסיום.',
        name,
      );
    case 'events':
      return tr(
        'ב{0} אנו מתמחים בהפקת אירועים פרטיים ועסקיים, ובהם חתונות, בר ובת מצווה ואירועי חברה. לכל אירוע אנו בונים תוכנית המותאמת לקהל, למקום ולתקציב, ומלווים את הלקוחות מהפגישה הראשונה ועד סיום האירוע.',
        name,
      );
    case 'wellness':
      return tr(
        'ב{0} אנו מציעים שיעורים ואימונים בקבוצות קטנות ובמפגשים אישיים, לכל הרמות. התוכניות מותאמות למטרות ולקצב של כל משתתף, בהנחיית מדריכים מוסמכים. ניתן לתאם שיעור ניסיון לפני ההרשמה.',
        name,
      );
    default:
      return tr(
        'ב{0} אנו מעניקים שירות מקצועי ואמין ללקוחות פרטיים ועסקיים. אנו מתחילים בהבנת הצורך, מציגים פתרון והצעת מחיר ברורה מראש, ומלווים את הלקוח עד להשלמת העבודה. זמינות, עמידה בזמנים ושירות אישי הם הבסיס לעבודה שלנו.',
        name,
      );
  }
}

/** Guided questions that write the description (owner, 2026-11-29); the answers aren't stored. */
const DESCRIPTION_QUESTIONS = [
  {
    key: 'what',
    question: tr('מה העסק עושה?'),
    placeholder: tr('למשל: עיצוב שיער וטיפולי ציפורניים'),
  },
  {
    key: 'who',
    question: tr('למי אתם נותנים שירות?'),
    placeholder: tr('למשל: נשים וגברים, משפחות, עסקים'),
  },
  {
    key: 'where',
    question: tr('איפה אתם עובדים?'),
    placeholder: tr('למשל: בסטודיו בתל אביב, או בבית הלקוח'),
  },
  {
    key: 'how',
    question: tr('איך עובדים איתכם?'),
    placeholder: tr('למשל: בתיאום מראש בלבד, עם הצעת מחיר לפני העבודה'),
  },
  {
    key: 'special',
    question: tr('מה מייחד אתכם?'),
    placeholder: tr('למשל: 10 שנות ניסיון, צוות מוסמך, אחריות מלאה'),
  },
] as const;

function DescriptionHelper({
  current,
  name,
  onWrite,
}: {
  current: string;
  name: string;
  onWrite: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [a, setA] = useState<Record<string, string>>({});
  const v = (k: string) => a[k]?.trim().replace(/[.\s]+$/, '') ?? '';
  // Professional sentences in "we" form, only from what was answered.
  const sentences = [
    v('what') && tr('ב{0} אנו מתמחים ב{1}.', name, v('what')),
    v('who') && tr('אנו נותנים שירות ל{0}.', v('who')),
    v('where') && tr('אנו עובדים {0}.', v('where')),
    v('how') && tr('העבודה מתבצעת {0}.', v('how')),
    v('special') && tr('מה שמייחד אותנו: {0}.', v('special')),
  ].filter(Boolean);
  return (
    <div className={cn('flex flex-col gap-2', open && 'w-full rounded-lg bg-surface-muted p-3')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="self-start text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        {open ? tr('הסתרת השאלות') : tr('עזרה בכתיבת התיאור')}
      </button>
      {open && (
        <>
          <p className="text-xs text-ink-muted">
            {tr('ענו בקצרה, ואז צרו מהתשובות תיאור שאפשר לערוך.')}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {DESCRIPTION_QUESTIONS.map((q) => (
              <Field
                key={q.key}
                label={q.question}
                placeholder={q.placeholder}
                value={a[q.key] ?? ''}
                onChange={(e) => setA((x) => ({ ...x, [q.key]: e.target.value }))}
              />
            ))}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="self-start"
            disabled={sentences.length === 0}
            onClick={() => onWrite(sentences.join(' '))}
          >
            {current.trim() ? tr('החלפת התיאור בטקסט מהתשובות') : tr('יצירת התיאור מהתשובות')}
          </Button>
        </>
      )}
    </div>
  );
}

/** Guided questions that write the policy text (owner, 2026-11-29); the answers aren't stored. */
const POLICY_QUESTIONS = [
  {
    key: 'cancel',
    question: tr('מה מדיניות הביטולים?'),
    label: tr('ביטולים'),
    placeholder: tr('למשל: עד 24 שעות לפני — ללא חיוב'),
  },
  {
    key: 'deposit',
    question: tr('האם צריך מקדמה?'),
    label: tr('מקדמה'),
    placeholder: tr('למשל: 50 ₪ בקביעת הפגישה'),
  },
  {
    key: 'payment',
    question: tr('אילו אמצעי תשלום מקבלים?'),
    label: tr('תשלום'),
    placeholder: tr('למשל: מזומן, אשראי, ביט'),
  },
  {
    key: 'late',
    question: tr('מה קורה באיחור?'),
    label: tr('איחורים'),
    placeholder: tr('למשל: באיחור של מעל 15 דקות הטיפול יתקצר'),
  },
  {
    key: 'access',
    question: tr('יש חניה ונגישות?'),
    label: tr('חניה ונגישות'),
    placeholder: tr('למשל: חניה חינם ברחוב, מעלית'),
  },
  {
    key: 'warranty',
    question: tr('יש אחריות או החזרים?'),
    label: tr('אחריות והחזרים'),
    placeholder: tr('למשל: אחריות של 3 חודשים על כל עבודה'),
  },
] as const;

function PolicyHelper({ current, onWrite }: { current: string; onWrite: (text: string) => void }) {
  const [open, setOpen] = useState(!current.trim());
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const filled = POLICY_QUESTIONS.filter((q) => answers[q.key]?.trim());
  return (
    <div className={cn('flex flex-col gap-2', open && 'w-full rounded-lg bg-surface-muted p-3')}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="self-start text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        {open ? tr('הסתרת השאלות') : tr('עזרה בכתיבת המדיניות')}
      </button>
      {open && (
        <>
          <p className="text-xs text-ink-muted">
            {tr('ענו רק על מה שרלוונטי לכם, ואז צרו מהתשובות טקסט מדיניות שאפשר לערוך.')}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {POLICY_QUESTIONS.map((q) => (
              <Field
                key={q.key}
                label={q.question}
                placeholder={q.placeholder}
                value={answers[q.key] ?? ''}
                onChange={(e) => setAnswers((a) => ({ ...a, [q.key]: e.target.value }))}
              />
            ))}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="self-start"
            disabled={filled.length === 0}
            onClick={() =>
              onWrite(filled.map((q) => `${q.label}: ${answers[q.key]!.trim()}`).join('\n'))
            }
          >
            {current.trim() ? tr('החלפת המדיניות בטקסט מהתשובות') : tr('יצירת המדיניות מהתשובות')}
          </Button>
        </>
      )}
    </div>
  );
}

/** Errors by dotted path (`description`, `faq.2.answer`), from Zod or from the server. */
type Errors = Record<string, string>;

/** Settings → "ידע על העסק" (D-225): what the business tells the coming AI, and a preview. */
export function KnowledgeSection({ canEdit }: { canEdit: boolean }) {
  const business = useCurrentBusiness();
  const query = useKnowledge(business.id);

  return (
    <div className="flex flex-col gap-3">
      {query.isPending ? (
        <Section title={tr('ידע על העסק')} icon={BookOpen} tone="bg-indigo-500">
          <Spinner center label={tr('טוענים את הידע על העסק…')} />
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
          {canEdit ? (
            <KnowledgeForm
              initial={query.data.knowledge}
              preview={<KnowledgePreview data={query.data} bare />}
            />
          ) : (
            <KnowledgePreview data={query.data} />
          )}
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

/** The tabs (owner, 2026-11-29): one part at a time, one save for all of them. */
const KNOWLEDGE_TABS = ['description', 'faq', 'policies', 'preview'] as const;
type KnowledgeTab = (typeof KNOWLEDGE_TABS)[number];
const knowledgeTabIcons: Record<KnowledgeTab, { icon: LucideIcon; color: string }> = {
  description: { icon: FileText, color: 'text-indigo-500' },
  faq: { icon: CircleHelp, color: 'text-sky-500' },
  policies: { icon: ScrollText, color: 'text-amber-500' },
  preview: { icon: Eye, color: 'text-fuchsia-500' },
};

function KnowledgeForm({ initial, preview }: { initial: BusinessKnowledge; preview: ReactNode }) {
  const business = useCurrentBusiness();
  const [params, setParams] = useSearchParams();
  const askedTab = params.get('tab') ?? '';
  const tab: KnowledgeTab = (KNOWLEDGE_TABS as readonly string[]).includes(askedTab)
    ? (askedTab as KnowledgeTab)
    : 'description';
  const selectTab = (t: KnowledgeTab) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (t === 'description') next.delete('tab');
        else next.set('tab', t);
        return next;
      },
      { replace: true },
    );
  // What was last saved, to mark changed tabs and warn before leaving.
  const [base, setBase] = useState(initial);
  const save = useSaveKnowledge(business.id);
  const [description, setDescription] = useState(initial.description);
  const [showExample, setShowExample] = useState(false);
  const example = exampleDescription(business.industry, business.name);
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
  const changed: Record<KnowledgeTab, boolean> = {
    description: description.trim() !== base.description,
    faq:
      JSON.stringify(pairs.map((x) => [x.question.trim(), x.answer.trim()])) !==
      JSON.stringify(base.faq.map((x) => [x.question, x.answer])),
    policies: policies.trim() !== base.policies,
    preview: false,
  };
  const dirty = changed.description || changed.faq || changed.policies;
  const guard = useUnsavedChangesGuard(dirty);
  const tabLabels: Record<KnowledgeTab, string> = {
    description: tr('תיאור'),
    faq: tr('שאלות ותשובות'),
    policies: tr('מדיניות ותנאים'),
    preview: tr('מה ה-AI ידע'),
  };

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
      setBase(res.knowledge);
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
      <div
        role="tablist"
        aria-label={tr('חלקי הידע')}
        className="-mx-1 flex flex-wrap border-b border-surface-border"
      >
        {KNOWLEDGE_TABS.map((t) => {
          const { icon: Icon, color } = knowledgeTabIcons[t];
          const n = t === 'faq' ? pairs.length : 0;
          return (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              aria-controls="knowledge-panel"
              aria-label={
                changed[t]
                  ? tr('{0}, יש שינויים שלא נשמרו', tabLabels[t])
                  : n > 0
                    ? `${tabLabels[t]}, ${n}`
                    : tabLabels[t]
              }
              onClick={() => selectTab(t)}
              className={cn(
                '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
                tab === t
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              <Icon aria-hidden className={cn('h-4 w-4 shrink-0', color)} />
              <span aria-hidden>{tabLabels[t]}</span>
              {n > 0 && (
                <span
                  aria-hidden
                  className="rounded-full bg-surface-muted px-1.5 text-xs font-normal text-ink-muted"
                >
                  {n}
                </span>
              )}
              {changed[t] && <span aria-hidden className="h-2 w-2 rounded-full bg-amber-500" />}
            </button>
          );
        })}
      </div>
      <div id="knowledge-panel" role="tabpanel" aria-label={tabLabels[tab]}>
        {tab === 'preview' && preview}
        <form
          ref={formRef}
          noValidate
          onSubmit={(e) => void submit(e)}
          className={tab === 'preview' ? 'hidden' : 'flex flex-col gap-5'}
        >
          <div className={tab === 'description' ? 'flex flex-col gap-2' : 'hidden'}>
            <Textarea
              label={tr('תיאור העסק')}
              placeholder={tr('כתבו כאן בשפה חופשית על העסק. אפשר להיעזר בשאלות ובדוגמה שמתחת.')}
              rows={4}
              value={description}
              onChange={(e) => {
                edited();
                setDescription(e.target.value);
              }}
              error={errors.description}
              below={<Counter value={description} max={KNOWLEDGE_DESCRIPTION_MAX} />}
            />
            {/* The help, as one quiet row of links; each opens into a panel. */}
            <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
              <DescriptionHelper
                current={description}
                name={business.name}
                onWrite={(text) => {
                  edited();
                  setDescription(text);
                }}
              />
              {/* A worked example to start from (owner, 2026-11-29). */}
              <div className={cn('flex flex-col gap-2', showExample && 'w-full')}>
                <button
                  type="button"
                  aria-expanded={showExample}
                  onClick={() => setShowExample((v) => !v)}
                  className="self-start text-sm font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                >
                  {showExample ? tr('הסתרת הדוגמה') : tr('דוגמה לתיאור טוב')}
                </button>
                {showExample && (
                  <div className="flex flex-col gap-2 rounded-lg bg-surface-muted p-3 text-sm">
                    <p className="whitespace-pre-line text-ink">{example}</p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="self-start"
                      onClick={() => {
                        edited();
                        setDescription(example);
                        setShowExample(false);
                      }}
                    >
                      {description.trim() ? tr('החלפת התיאור בדוגמה') : tr('שימוש בדוגמה')}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </div>

          <fieldset className={tab === 'faq' ? 'flex flex-col gap-3' : 'hidden'}>
            <legend className="sr-only">{tr('שאלות ותשובות')}</legend>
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

          <div className={tab === 'policies' ? 'flex flex-col gap-2' : 'hidden'}>
            <Textarea
              label={tr('מדיניות')}
              placeholder={tr('כתבו כאן בשפה חופשית את המדיניות שלכם. אפשר להיעזר בשאלות שמתחת.')}
              rows={5}
              value={policies}
              onChange={(e) => {
                edited();
                setPolicies(e.target.value);
              }}
              error={errors.policies}
              below={<Counter value={policies} max={KNOWLEDGE_POLICIES_MAX} />}
            />
            <PolicyHelper
              current={policies}
              onWrite={(text) => {
                edited();
                setPolicies(text);
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <SaveStatus saved={saved} error={formError} />
            <Button type="submit" loading={save.isPending}>
              {tr('שמירת הידע')}
            </Button>
          </div>
        </form>
      </div>
      <DialogShell
        open={guard.blocked}
        onOpenChange={(o) => !o && guard.stay()}
        title={tr('לצאת בלי לשמור?')}
      >
        <p className="text-sm text-ink-muted">
          {tr('יש בידע על העסק שינויים שלא נשמרו. אם יוצאים עכשיו, הם לא יישמרו.')}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={guard.stay}>
            {tr('להישאר בעמוד')}
          </Button>
          <Button variant="danger" onClick={guard.proceed}>
            {tr('לצאת בלי לשמור')}
          </Button>
        </div>
      </DialogShell>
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
function PreviewBody({ data }: { data: KnowledgeResponse }) {
  const { knowledge: k, context: c } = data;
  return (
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
  );
}

function KnowledgePreview({ data, bare = false }: { data: KnowledgeResponse; bare?: boolean }) {
  if (bare) return <PreviewBody data={data} />;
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
      <PreviewBody data={data} />
    </Section>
  );
}
