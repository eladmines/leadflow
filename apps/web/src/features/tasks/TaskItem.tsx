import { businessWebPaths, isOverdue, type Task } from '@simplecatch/shared';
import {
  AlarmClock,
  Check,
  Pencil,
  RotateCcw,
  Trash2,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { dueLabel, useDeleteTask, useUpdateTask } from './api';
import { EditTaskDialog } from './EditTaskDialog';
import { AutoBadge, SubjectChip } from './subject';
import { tr } from '../../i18n';
import { useConfirm } from '../../components/ui/ConfirmDialog';

/** Column widths shared by the header and the rows of the Tasks page. */
export const TASK_ROW =
  'lg:grid lg:grid-cols-[minmax(0,1fr)_12rem_14rem_10rem_9rem] lg:items-stretch';
const CELL =
  'lg:flex lg:min-h-10 lg:items-center lg:border-s lg:border-surface-border lg:px-3 lg:ps-9';

/**
 * One task row: a button to complete, due time (red when overdue), lead link, its quote or appointment
 * (F35), an "automatic" badge, assignee, delete.
 */
export function TaskItem({
  task,
  businessId,
  showLead = true,
  showAssignee = true,
  showSubject = true,
  columns = false,
}: {
  task: Task;
  businessId: string;
  showLead?: boolean;
  showAssignee?: boolean;
  /** Off where the list is already about that quote or appointment. */
  showSubject?: boolean;
  /** The Tasks page: table-like columns on wide screens (D-236). */
  columns?: boolean;
}) {
  const update = useUpdateTask(businessId);
  const remove = useDeleteTask(businessId);
  const [editing, setEditing] = useState(false);
  const { ask, dialog } = useConfirm();
  const done = task.status === 'DONE';
  const late = isOverdue(task);

  const title = (
    <p className={cn('text-sm font-medium', done ? 'text-ink-subtle line-through' : 'text-ink')}>
      {task.title}
    </p>
  );
  const notes = task.notes && <p className="text-xs text-ink-muted">{task.notes}</p>;
  const due = (
    <span className={cn('inline-flex items-center gap-1', late && 'font-medium text-danger-600')}>
      {late ? (
        <TriangleAlert aria-hidden className="h-3.5 w-3.5" />
      ) : (
        <AlarmClock aria-hidden className="h-3.5 w-3.5" />
      )}
      <time dateTime={task.dueAt}>{dueLabel(task.dueAt)}</time>
      {late && <span className="sr-only">{tr('באיחור')}</span>}
    </span>
  );
  const lead = showLead && task.lead && (
    <Link
      to={`${businessWebPaths.section(businessId, 'leads')}/${task.lead.id}`}
      className="record-link"
    >
      {task.lead.name}
    </Link>
  );
  // F35: what it is about, and whether the system made it.
  const chips = (
    <>
      {showSubject && task.subject && <SubjectChip subject={task.subject} />}
      {task.autoKind && <AutoBadge kind={task.autoKind} />}
    </>
  );
  const assignee = (showAssignee || columns) && (
    <span className="inline-flex items-center gap-1">
      <UserRound aria-hidden className="h-3.5 w-3.5" />
      {task.assignee.name}
    </span>
  );

  const toggle = (
    <button
      type="button"
      onClick={() => update.mutate({ id: task.id, body: { status: done ? 'OPEN' : 'DONE' } })}
      aria-label={`${done ? tr('החזרה לפתוחה') : tr('סימון כבוצעה')}: ${task.title}`}
      title={done ? tr('החזרה לפתוחה') : tr('סימון כבוצעה')}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-sunken hover:text-success-600"
    >
      {done ? (
        <RotateCcw aria-hidden className="h-4 w-4" />
      ) : (
        <Check aria-hidden className="h-4 w-4" />
      )}
    </button>
  );

  const actions = (
    <>
      {toggle}
      <button
        type="button"
        onClick={() => setEditing(true)}
        aria-label={tr('עריכת המשימה: {0}', task.title)}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-sunken hover:text-ink"
      >
        <Pencil aria-hidden className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={() =>
          ask({
            title: tr('למחוק את המשימה "{0}"?', task.title),
            onConfirm: () => remove.mutate(task.id),
          })
        }
        aria-label={tr('מחיקת המשימה: {0}', task.title)}
        className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-sunken hover:text-danger-600',
          !columns && 'opacity-0 focus:opacity-100 group-hover:opacity-100',
        )}
      >
        <Trash2 aria-hidden className="h-4 w-4" />
      </button>
    </>
  );

  return (
    <li
      className={cn(
        'group flex items-start gap-3',
        columns ? cn(TASK_ROW, 'px-4 py-2.5 hover:bg-surface-muted lg:py-0') : 'py-3',
      )}
    >
      {columns ? (
        <div className="min-w-0 flex-1 lg:contents">
          <div className="min-w-0 lg:flex lg:flex-col lg:justify-center lg:py-2">
            {title}
            {notes}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted lg:contents">
            <div className={CELL}>{due}</div>
            <div className={cn(CELL, 'flex-wrap gap-2')}>
              {lead}
              {chips}
            </div>
            <div className={CELL}>{assignee}</div>
          </div>
        </div>
      ) : (
        <div className="min-w-0 flex-1">
          {title}
          {notes}
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted">
            {due}
            {lead}
            {chips}
            {assignee}
          </div>
        </div>
      )}
      {columns ? (
        <div className={cn(CELL, 'flex items-center gap-2 lg:ps-9')}>{actions}</div>
      ) : (
        actions
      )}
      {dialog}
      {editing && <EditTaskDialog task={task} open onOpenChange={setEditing} />}
    </li>
  );
}
