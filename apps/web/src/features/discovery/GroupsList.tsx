import { can, type Business, type DiscoveryGroup } from '@simplecatch/shared';
import {
  Check,
  Clock,
  Send,
  Undo2,
  ExternalLink,
  Settings2,
  Sparkles,
  Type,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Alert, Button, EmptyState, Spinner } from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { HeadCell } from '../../components/ui/tableHead';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useDiscoveryGroups, useMarkGroup, type GroupMark } from './api';
import { PostingRound } from './PostingRound';
import { sourceLabel } from './sourceLabel';

const COLUMNS: { label: string; icon: LucideIcon; width?: string }[] = [
  { label: tr('קבוצה'), icon: Users },
  { label: tr('בקשות בשבוע האחרון'), icon: Sparkles, width: 'lg:w-48' },
  { label: tr('הפרסום האחרון שלכם'), icon: Clock, width: 'lg:w-48' },
  { label: tr('הערה'), icon: Type, width: 'lg:w-64' },
  { label: tr('פעולות'), icon: Settings2, width: 'lg:w-36' },
];
const WEEK_MS = 7 * 86_400_000;
const ROUND_SIZE = 5;

const rowAction =
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 disabled:opacity-40';
const CELL =
  'border-surface-border lg:table-cell lg:px-3 lg:py-2.5 lg:align-middle lg:[&:not(:first-child)]:border-s';

/** "Today", "yesterday", "3 days ago", by calendar days. */
function daysAgo(iso: string) {
  const day = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((day(new Date()) - day(new Date(iso))) / 86_400_000);
  return new Intl.RelativeTimeFormat(intlLocale(), { numeric: 'auto' }).format(-days, 'day');
}

/** D-259: Facebook groups where people ask for services. The person joins and posts themselves. */
export function GroupsList({ business, query }: { business: Business; query: string }) {
  const list = useDiscoveryGroups(business.id);
  const mark = useMarkGroup(business.id);
  const manage = can(business.role, 'discovery.manage');
  // The groups a round goes through: joined, not posted in this week, a few at a time. Fixed when
  // the round starts, so marking one doesn't change the rest.
  const [round, setRound] = useState<DiscoveryGroup[] | null>(null);

  if (list.isPending) return <Spinner size="sm" label={tr('טוענים…')} />;
  if (list.isError) return <Alert tone="danger">{errorMessage(list.error)}</Alert>;
  const needle = query.trim().toLowerCase();
  const dueGroups = list.data.groups
    .filter(
      (g) => g.joined && (!g.lastPostedAt || Date.now() - Date.parse(g.lastPostedAt) > WEEK_MS),
    )
    .slice(0, ROUND_SIZE);
  const rows = list.data.groups.filter((g) => sourceLabel(g.name).toLowerCase().includes(needle));

  return (
    <div className="space-y-3">
      {manage && (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!dueGroups.length} onClick={() => setRound(dueGroups)}>
            <Send aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
            {tr('התחלת סבב פרסום')} ({dueGroups.length})
          </Button>
          <span className="text-xs text-ink-muted">
            {dueGroups.length
              ? tr('קבוצות שהצטרפתם אליהן ולא פרסמתם בהן בשבוע האחרון, עד 5 בכל סבב.')
              : tr('אין קבוצות לסבב: סמנו "הצטרפתי" בקבוצות, או שכבר פרסמתם בכולן השבוע.')}
          </span>
        </div>
      )}
      {round && <PostingRound business={business} groups={round} onClose={() => setRound(null)} />}
      <p className="text-xs text-ink-muted">
        {tr('קוראים את כללי הקבוצה לפני שמפרסמים. עדיף להגיב למי שמבקש מאשר לפרסם שוב ושוב.')}
      </p>
      {mark.isError && <Alert tone="danger">{errorMessage(mark.error)}</Alert>}
      {!rows.length ? (
        <EmptyState bare icon={Users} title={tr('לא נמצאו קבוצות')} />
      ) : (
        <div className="-mx-4 border-t border-surface-border sm:-mx-5">
          <table className="block w-full text-sm lg:table lg:table-fixed">
            <thead className="hidden border-b border-surface-border bg-surface-muted text-ink-muted lg:table-header-group">
              <tr>
                {COLUMNS.map(({ label, icon, width }) => (
                  <th
                    key={label}
                    scope="col"
                    className={cn(
                      'border-surface-border px-3 py-2 text-start font-medium lg:first:ps-5 lg:[&:not(:first-child)]:border-s',
                      width,
                    )}
                  >
                    <HeadCell icon={icon}>{label}</HeadCell>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="block divide-y divide-surface-border lg:table-row-group">
              {rows.map((group) => (
                <Row
                  key={group.id}
                  group={group}
                  manage={manage}
                  busy={mark.isPending}
                  onSave={(next) => mark.mutate({ id: group.id, ...next })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Row({
  group,
  manage,
  busy,
  onSave,
}: {
  group: DiscoveryGroup;
  manage: boolean;
  busy: boolean;
  onSave: (mark: GroupMark) => void;
}) {
  const [note, setNote] = useState(group.note);
  // What was there before "posted today", for as long as this row is open to undoing it.
  const [before, setBefore] = useState<{ at: string | null } | null>(null);
  const save = (change: Partial<GroupMark>) =>
    onSave({ joined: group.joined, lastPostedAt: group.lastPostedAt, note, ...change });
  const name = sourceLabel(group.name);
  return (
    <tr
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 lg:table-row lg:p-0',
        group.joined ? 'bg-success-50' : 'hover:bg-surface-muted',
      )}
    >
      <td dir="auto" className={cn('w-full break-words font-medium text-ink lg:ps-5', CELL)}>
        {name}
      </td>
      <td className={cn('text-ink-muted', CELL)}>
        <span className="lg:hidden">{tr('בקשות בשבוע האחרון')}: </span>
        {group.recentRequests}
      </td>
      <td className={cn('text-ink-muted', CELL)}>
        <span className="lg:hidden">{tr('הפרסום האחרון שלכם')}: </span>
        {group.lastPostedAt ? daysAgo(group.lastPostedAt) : tr('עוד לא')}
      </td>
      <td className={cn('w-full', CELL)}>
        {manage ? (
          <input
            aria-label={`${tr('הערה')}: ${name}`}
            value={note}
            maxLength={500}
            placeholder={tr('למשל: מותר לפרסם בימי חמישי')}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note.trim() !== group.note && save({})}
            className={cn(inputClasses(false), 'h-8 w-full text-sm')}
          />
        ) : (
          group.note
        )}
      </td>
      <td className={cn('w-full', CELL)}>
        {/* Icons only: the bubble that every button gets on hover says what each one does. */}
        <div className="flex items-center gap-1">
          <a
            href={group.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={`${tr('לקבוצה')}: ${name}`}
            className={rowAction}
          >
            <ExternalLink aria-hidden className="h-4 w-4" />
          </a>
          {manage && (
            <>
              <button
                type="button"
                aria-label={tr('הצטרפתי')}
                aria-pressed={group.joined}
                disabled={busy}
                onClick={() => save({ joined: !group.joined })}
                className={cn(rowAction, group.joined && 'bg-success-50 text-emerald-700')}
              >
                <Check aria-hidden className="h-4 w-4" />
              </button>
              {before ? (
                <button
                  type="button"
                  aria-label={tr('ביטול')}
                  disabled={busy}
                  onClick={() => {
                    save({ lastPostedAt: before.at });
                    setBefore(null);
                  }}
                  className={rowAction}
                >
                  <Undo2 aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
                </button>
              ) : (
                <button
                  type="button"
                  aria-label={tr('פרסמתי היום')}
                  disabled={busy}
                  onClick={() => {
                    setBefore({ at: group.lastPostedAt });
                    // Posting there means having joined.
                    save({ joined: true, lastPostedAt: new Date().toISOString() });
                  }}
                  className={rowAction}
                >
                  <Send aria-hidden className="h-4 w-4 text-sky-500 rtl:-scale-x-100" />
                </button>
              )}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
