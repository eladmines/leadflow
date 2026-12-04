import { can, type Task } from '@simplecatch/shared';
import {
  AlertTriangle,
  CalendarDays,
  CheckCheck,
  CircleCheck,
  ListTodo,
  Plus,
  Search,
  Sun,
  type LucideIcon,
  SquareCheck,
  AlarmClock,
  Link2,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, EmptyState, Spinner } from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { HeadCell } from '../../components/ui/tableHead';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { PageHeader } from '../shell/PageHeader';
import { groupTasks, useCompleteTasks, useTasks } from './api';
import { NewTaskForm } from './NewTaskForm';
import { TASK_ROW, TaskItem } from './TaskItem';
import { tr } from '../../i18n';

// Each group has its colour (D-139); the title says it too.
const sections: { key: keyof ReturnType<typeof groupTasks>; title: string; dot: string }[] = [
  { key: 'overdue', title: tr('באיחור'), dot: 'bg-rose-500' },
  { key: 'today', title: tr('היום'), dot: 'bg-amber-500' },
  { key: 'upcoming', title: tr('בהמשך'), dot: 'bg-sky-500' },
];

/** Tabs by time (owner, 2026-11-28): what's urgent, not where a task came from. */
const VIEWS = ['all', 'overdue', 'today', 'upcoming', 'done'] as const;
type View = (typeof VIEWS)[number];
const viewLabels: Record<View, string> = {
  all: tr('הכול'),
  overdue: tr('באיחור'),
  today: tr('היום'),
  upcoming: tr('בהמשך'),
  done: tr('בוצעו'),
};
const viewIcons: Record<View, { icon: LucideIcon; color: string }> = {
  all: { icon: ListTodo, color: 'text-amber-500' },
  overdue: { icon: AlertTriangle, color: 'text-rose-500' },
  today: { icon: Sun, color: 'text-amber-500' },
  upcoming: { icon: CalendarDays, color: 'text-sky-500' },
  done: { icon: CircleCheck, color: 'text-emerald-600' },
};

/** F10: follow-up tasks grouped by urgency. Managers can switch between "mine" and "everyone". */
export function TasksPage() {
  const business = useCurrentBusiness();
  const seesAll = can(business.role, 'tasks.view.all');
  const [params, setParams] = useSearchParams();
  const scope = seesAll && params.get('scope') === 'all' ? 'all' : 'mine';
  const asked = params.get('view') ?? 'all';
  const view: View = (VIEWS as readonly string[]).includes(asked) ? (asked as View) : 'all';
  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  const tasks = useTasks(business.id, scope === 'mine' ? { assigneeId: 'me' } : {});
  const complete = useCompleteTasks(business.id);
  const [adding, setAdding] = useState(false);
  // Search (owner, 2026-11-28): title, lead, assignee or quote number, inside the current tab.
  const q = params.get('q') ?? '';
  const needle = q.trim().toLowerCase();
  const matches = (t: Task) =>
    !needle ||
    [
      t.title,
      t.lead?.name,
      t.assignee.name,
      t.subject?.kind === 'quote' ? `#${t.subject.number}` : undefined,
    ].some((x) => x?.toLowerCase().includes(needle));
  const all = (tasks.data ?? []).filter(matches);
  const groups = groupTasks(all);
  const openCount = groups.overdue.length + groups.today.length + groups.upcoming.length;
  const countOf = (v: View) => (v === 'all' ? openCount : groups[v].length);
  // "הכול" shows the open groups under headings; each other tab shows its own list.
  const shownSections = view === 'all' ? sections : sections.filter((x) => x.key === view);

  return (
    <>
      {/* One panel like the other pages (D-116; owner, 2026-11-28). */}
      <section
        aria-label={tr('משימות')}
        className="overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-card"
      >
        <PageHeader
          inPanel
          refresh
          title={tr('משימות')}
          description={tr('מעקב אחרי מה שצריך לעשות ומתי. תזכורת נשלחת באימייל כשמגיע המועד.')}
          actions={
            <Button onClick={() => setAdding((a) => !a)} aria-expanded={adding}>
              <Plus aria-hidden className="h-4 w-4" />
              {tr('משימה חדשה')}
            </Button>
          }
        />
        {adding && (
          <div className="border-b border-surface-border p-4">
            <NewTaskForm autoFocus onCreated={() => setAdding(false)} />
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border px-4 pt-2">
          <div role="group" aria-label={tr('מתי')} className="flex flex-wrap">
            {VIEWS.map((k) => {
              const n = countOf(k);
              const { icon: Icon, color } = viewIcons[k];
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={view === k}
                  aria-label={n > 0 ? `${viewLabels[k]}, ${n}` : viewLabels[k]}
                  onClick={() => setParam('view', k === 'all' ? null : k)}
                  className={cn(
                    '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
                    view === k
                      ? 'border-brand-600 text-brand-700'
                      : 'border-transparent text-ink-muted hover:text-ink',
                  )}
                >
                  <Icon aria-hidden className={cn('h-4 w-4 shrink-0', color)} />
                  <span aria-hidden>{viewLabels[k]}</span>
                  {n > 0 && (
                    <span
                      aria-hidden
                      className="rounded-full bg-surface-muted px-1.5 text-xs font-normal text-ink-muted"
                    >
                      {n}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <div role="search" className="relative w-56">
              <Search
                aria-hidden
                className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
              />
              <label htmlFor="task-search" className="sr-only">
                {tr('חיפוש משימות')}
              </label>
              <input
                id="task-search"
                type="search"
                value={q}
                onChange={(e) => setParam('q', e.target.value || null)}
                placeholder={tr('חיפוש משימה, ליד או אחראי')}
                className={cn(inputClasses(false), 'h-9 ps-8 text-sm')}
              />
            </div>
            {seesAll && (
              <div
                role="group"
                aria-label={tr('של מי')}
                className="flex rounded-lg bg-surface-sunken p-0.5"
              >
                {(['mine', 'all'] as const).map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    aria-pressed={scope === sc}
                    onClick={() => setParam('scope', sc === 'all' ? 'all' : null)}
                    className={cn(
                      'rounded-md px-3 py-1 text-sm',
                      scope === sc ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted',
                    )}
                  >
                    {sc === 'mine' ? tr('שלי') : tr('של כל הצוות')}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col">
          {all.length > 0 && countOf(view) > 0 && (
            // Visual column titles only; every row's content reads on its own.
            <div
              aria-hidden
              className={cn(
                'hidden gap-3 border-b border-surface-border bg-surface-muted px-4 text-sm font-medium text-ink-muted',
                TASK_ROW,
              )}
            >
              <span />
              <HeadCell icon={SquareCheck} className="py-2.5">
                {tr('משימה')}
              </HeadCell>
              <HeadCell icon={AlarmClock} className="px-3">
                {tr('מועד')}
              </HeadCell>
              <HeadCell icon={Link2} className="px-3">
                {tr('קשור ל')}
              </HeadCell>
              <HeadCell icon={UserRound} className="px-3">
                {tr('אחראי')}
              </HeadCell>
            </div>
          )}
          {tasks.isPending ? (
            <Spinner center label={tr('טוענים משימות…')} />
          ) : tasks.isError ? (
            <Alert tone="danger">{errorMessage(tasks.error)}</Alert>
          ) : (
            <>
              {complete.isError && <Alert tone="danger">{errorMessage(complete.error)}</Alert>}
              {view !== 'done' && countOf(view) === 0 && (
                <EmptyState
                  bare
                  icon={ListTodo}
                  tone="bg-amber-500"
                  title={view === 'all' ? tr('אין משימות פתוחות') : tr('אין כאן משימות')}
                  description={
                    view === 'all'
                      ? groups.done.length > 0
                        ? tr('כל המשימות בוצעו. כל הכבוד!')
                        : tr('הוסיפו משימה למעלה, או מתוך כרטיס של ליד — למשל "להתקשר מחר בבוקר".')
                      : undefined
                  }
                />
              )}
              {view !== 'done' &&
                shownSections.map(({ key, title, dot }) =>
                  groups[key].length > 0 ? (
                    <div key={key} className="flex flex-col">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border bg-surface-muted px-4 py-1">
                        <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
                          <span aria-hidden className={cn('h-2.5 w-2.5 rounded-full', dot)} />
                          {title}{' '}
                          <span className="text-sm font-normal text-ink-muted">
                            ({groups[key].length})
                          </span>
                        </h2>
                        {/* One tap for the whole group; each task can still be put back. */}
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={complete.isPending}
                          onClick={() => complete.mutate(groups[key].map((t: Task) => t.id))}
                          aria-label={tr('סימון כל המשימות כבוצעו: {0}', title)}
                        >
                          <CheckCheck aria-hidden className="h-4 w-4" />
                          {tr('סימון הכול כבוצע')}
                        </Button>
                      </div>
                      <ul
                        aria-label={title}
                        className="divide-y divide-surface-border border-b border-surface-border"
                      >
                        {groups[key].map((t: Task) => (
                          <TaskItem
                            key={t.id}
                            task={t}
                            businessId={business.id}
                            columns
                            showAssignee={scope === 'all'}
                          />
                        ))}
                      </ul>
                    </div>
                  ) : null,
                )}
              {view === 'done' &&
                (groups.done.length === 0 ? (
                  <EmptyState
                    bare
                    icon={ListTodo}
                    tone="bg-amber-500"
                    title={tr('אין משימות שבוצעו')}
                  />
                ) : (
                  <ul
                    aria-label={tr('בוצעו')}
                    className="divide-y divide-surface-border border-b border-surface-border"
                  >
                    {groups.done.map((t) => (
                      <TaskItem
                        key={t.id}
                        task={t}
                        businessId={business.id}
                        columns
                        showAssignee={scope === 'all'}
                      />
                    ))}
                  </ul>
                ))}
            </>
          )}
        </div>
      </section>
    </>
  );
}
