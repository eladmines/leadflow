import {
  can,
  discoveryCityLabels,
  industryLabels,
  type DiscoveryCity,
  type DiscoveryLead,
  type DiscoveryStatus,
  type Industry,
} from '@simplecatch/shared';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bookmark,
  Check,
  CircleCheck,
  Clock,
  Compass,
  ExternalLink,
  EyeOff,
  MapPin,
  MessageCircle,
  Radar,
  School,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Type,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import {
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { Alert, Button, EmptyState, Spinner } from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { HeadCell } from '../../components/ui/tableHead';
import { useSearchParams } from 'react-router-dom';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { NoPermission } from '../shell/NoPermission';
import { PagePanel } from '../shell/PagePanel';
import { useDiscoveryLeads, useDiscoveryOverview, useSetDiscoveryStatus } from './api';
import { openPost } from './openPost';
import { OutreachList } from './OutreachList';
import { DiscoverySettingsForm } from './DiscoverySettingsForm';
import { PostSourceIcon } from './PostSourceIcon';
import { ReplyDialog } from './ReplyDialog';

// Colour is decoration here: every tab and detail also says what it is in words or with its icon.
const TABS: { status: DiscoveryStatus; label: string; icon: LucideIcon; color: string }[] = [
  { status: 'new', label: tr('לא טופלו'), icon: Sparkles, color: 'text-sky-500' },
  { status: 'saved', label: tr('שמורים'), icon: Bookmark, color: 'text-amber-500' },
  { status: 'handled', label: tr('טופלו'), icon: CircleCheck, color: 'text-emerald-600' },
  { status: 'dismissed', label: tr('לא רלוונטיים'), icon: EyeOff, color: 'text-slate-500' },
];

/** F36: posts where people ask for what this business does, with a link to the original. */
export function DiscoveryPage() {
  const business = useCurrentBusiness();
  const allowed = can(business.role, 'discovery.view');
  const overview = useDiscoveryOverview(business.id, allowed);
  const [status, setStatus] = useState<DiscoveryStatus>('new');
  const [showSettings, setShowSettings] = useState(false);
  // Proactive outreach (D-258) is its own tab beside the posts' states.
  const [outreach, setOutreach] = useState(false);
  // Search in the current tab, kept in the address like on the Tasks page.
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const setQuery = (value: string) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set('q', value);
        else next.delete('q');
        return next;
      },
      { replace: true },
    );
  const [sort, setSort] = useState<Sort>({ key: 'posted', dir: 'desc' });

  if (!allowed) return <NoPermission what={tr('מחפשים עכשיו')} />;
  // Turned on per business by the operator (D-245).
  if (overview.data && !overview.data.settings.enabled) {
    return (
      <PagePanel title={tr('מחפשים עכשיו')}>
        <EmptyState bare icon={Radar} title={tr('השירות לא מופעל לעסק שלכם')} />
      </PagePanel>
    );
  }

  return (
    <PagePanel
      title={tr('מחפשים עכשיו')}
      description={tr(
        'מישהו שם בחוץ מחפש בדיוק אתכם, ועוד לא יודע. אלה פוסטים ציבוריים, והכותבים לא פנו אליכם.',
      )}
      actions={
        <Button
          variant="secondary"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((v) => !v)}
        >
          <SlidersHorizontal aria-hidden className="h-4 w-4 !text-sky-500" />
          {tr('הגדרות האיתור')}
        </Button>
      }
    >
      {/* The same toolbar as the Tasks page: tabs at the start, search at the end. */}
      <div
        data-toolbar
        className="-mx-4 -mt-4 flex flex-wrap items-center justify-between gap-2 border-b border-surface-border px-4 pt-2 sm:-mx-5 sm:-mt-5"
      >
        <div role="group" aria-label={tr('סינון לפי מצב')} className="flex flex-wrap">
          {TABS.map((tab) => (
            <StatusTab
              key={tab.status}
              businessId={business.id}
              tab={tab}
              enabled={overview.data !== undefined}
              selected={!outreach && status === tab.status}
              onSelect={() => {
                setStatus(tab.status);
                setOutreach(false);
              }}
            />
          ))}
          <button
            type="button"
            aria-pressed={outreach}
            onClick={() => setOutreach(true)}
            className={cn(
              '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
              outreach
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            <School aria-hidden className="h-4 w-4 shrink-0 text-violet-500" />
            {tr('פנייה יזומה')}
          </button>
        </div>
        <div role="search" className="relative mb-2 w-56">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
          />
          <label htmlFor="discovery-search" className="sr-only">
            {tr('חיפוש פוסטים')}
          </label>
          <input
            id="discovery-search"
            type="search"
            value={q}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={outreach ? tr('חיפוש מוסד') : tr('חיפוש בפוסט, תחום, עיר או מקור')}
            className={cn(inputClasses(false), 'h-9 ps-8 text-sm')}
          />
        </div>
      </div>
      {overview.isPending && <Spinner size="sm" label={tr('טוענים…')} />}
      {overview.isError && <Alert tone="danger">{errorMessage(overview.error)}</Alert>}
      {overview.data && (
        <>
          {overview.data.activeSources === 0 && (
            <Alert tone="warning">
              {tr('עדיין לא מחוברים מקורות מידע בשרת, ולכן לא נאספים פוסטים.')}
            </Alert>
          )}
          {showSettings && (
            <DiscoverySettingsForm businessId={business.id} initial={overview.data.settings} />
          )}
        </>
      )}
      {overview.data && outreach && <OutreachList business={business} query={q} />}
      {overview.data && !outreach && (
        <LeadList
          businessId={business.id}
          status={status}
          query={q}
          sort={sort}
          setSort={setSort}
        />
      )}
    </PagePanel>
  );
}

function StatusTab({
  businessId,
  tab,
  enabled,
  selected,
  onSelect,
}: {
  businessId: string;
  tab: (typeof TABS)[number];
  enabled: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const count = useDiscoveryLeads(businessId, tab.status, enabled).data?.leads.length ?? 0;
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={count > 0 ? `${tab.label}, ${count}` : tab.label}
      onClick={onSelect}
      className={cn(
        '-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
        selected
          ? 'border-brand-600 text-brand-700'
          : 'border-transparent text-ink-muted hover:text-ink',
      )}
    >
      <tab.icon aria-hidden className={cn('h-4 w-4 shrink-0', tab.color)} />
      <span aria-hidden>{tab.label}</span>
      {count > 0 && (
        <span
          aria-hidden
          className="rounded-full bg-surface-muted px-1.5 text-xs font-normal text-ink-muted"
        >
          {count}
        </span>
      )}
    </button>
  );
}

function LeadList({
  businessId,
  status,
  query,
  sort,
  setSort,
}: {
  businessId: string;
  status: DiscoveryStatus;
  query: string;
  sort: Sort;
  setSort: Dispatch<SetStateAction<Sort>>;
}) {
  const list = useDiscoveryLeads(businessId, status, true);
  const update = useSetDiscoveryStatus(businessId);

  if (list.isPending) return <Spinner size="sm" label={tr('טוענים…')} />;
  if (list.isError) return <Alert tone="danger">{errorMessage(list.error)}</Alert>;
  if (!list.data.leads.length) {
    return <EmptyState bare icon={Radar} title={tr('אין כאן פוסטים כרגע')} />;
  }
  const needle = query.trim().toLowerCase();
  const found = list.data.leads.filter(
    (lead) =>
      !needle ||
      [lead.text, categoryLabel(lead), cityLabel(lead), sourceLabel(lead.sourceName)].some((x) =>
        x.toLowerCase().includes(needle),
      ),
  );
  if (!found.length) return <EmptyState bare icon={Search} title={tr('לא נמצאו פוסטים')} />;
  const rows = sortLeads(found, sort);
  const toggleSort = (key: SortKey) =>
    setSort((cur) => ({
      key,
      // A second press turns the order around; dates start from the newest.
      dir:
        cur.key === key ? (cur.dir === 'asc' ? 'desc' : 'asc') : key === 'posted' ? 'desc' : 'asc',
    }));
  return (
    <>
      {update.isError && <Alert tone="danger">{errorMessage(update.error)}</Alert>}
      {/* A table on wide screens; on a phone every row stacks and the titles become sort buttons. */}
      <div className="-mx-4 -mb-4 sm:-mx-5 sm:-mb-5 [[data-toolbar]+&]:-mt-5 [[role=alert]+&]:border-t [[role=alert]+&]:border-surface-border">
        <table className="block w-full text-sm lg:table lg:table-fixed">
          <thead className="block border-b border-surface-border bg-surface-muted text-ink-muted lg:table-header-group">
            <tr className="flex flex-wrap lg:table-row">
              {COLUMNS.map(({ key, label, icon, width }) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={
                    sort.key === key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined
                  }
                  className={cn(
                    'border-surface-border px-3 py-2 text-start font-medium lg:[&:not(:first-child)]:border-s',
                    width,
                  )}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(key)}
                    className="flex items-center gap-1 rounded hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    <HeadCell icon={icon}>{label}</HeadCell>
                    {sort.key !== key ? (
                      <ArrowUpDown aria-hidden className="h-3.5 w-3.5 shrink-0 opacity-40" />
                    ) : sort.dir === 'asc' ? (
                      <ArrowUp aria-hidden className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                    ) : (
                      <ArrowDown aria-hidden className="h-3.5 w-3.5 shrink-0 text-brand-600" />
                    )}
                  </button>
                </th>
              ))}
              <th
                scope="col"
                className="hidden w-52 border-s border-surface-border px-3 py-2 text-start font-medium lg:table-cell"
              >
                <HeadCell icon={Settings2}>{tr('פעולות')}</HeadCell>
              </th>
            </tr>
          </thead>
          <tbody className="block divide-y divide-surface-border lg:table-row-group">
            {rows.map((lead) => (
              <LeadRow
                key={lead.id}
                lead={lead}
                busy={update.isPending}
                onStatus={(next) => update.mutate({ id: lead.id, status: next })}
              />
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

type SortKey = 'text' | 'category' | 'city' | 'source' | 'posted';
type Sort = { key: SortKey; dir: 'asc' | 'desc' };

const COLUMNS: { key: SortKey; label: string; icon: LucideIcon; width?: string }[] = [
  { key: 'text', label: tr('פוסט'), icon: Type },
  { key: 'category', label: tr('תחום'), icon: Tag, width: 'lg:w-40' },
  { key: 'city', label: tr('עיר'), icon: MapPin, width: 'lg:w-32' },
  { key: 'source', label: tr('מקור'), icon: Compass, width: 'lg:w-40' },
  { key: 'posted', label: tr('פורסם'), icon: Clock, width: 'lg:w-36' },
];

/** The group's own name, without the prefix it was added with; a bare number is no name. */
const sourceLabel = (name: string) => {
  const group = /^Facebook group (.+)$/i.exec(name)?.[1];
  if (!group) return name;
  return /^\d+$/.test(group) ? tr('לא זמינה') : group;
};

const HOUR_MS = 60 * 60 * 1000;
/** "Half an hour ago": minutes, then hours, then days. */
function timeAgo(posted: Date) {
  const ms = Math.max(0, Date.now() - posted.getTime());
  const format = new Intl.RelativeTimeFormat(intlLocale(), { numeric: 'always' });
  if (ms < HOUR_MS) return format.format(-Math.max(1, Math.floor(ms / 60_000)), 'minute');
  if (ms < 24 * HOUR_MS) return format.format(-Math.floor(ms / HOUR_MS), 'hour');
  return format.format(-Math.floor(ms / (24 * HOUR_MS)), 'day');
}
const categoryLabel = (lead: DiscoveryLead) => {
  const labels = lead.categories
    .map((c) => industryLabels[c as Industry])
    .filter(Boolean)
    .map((label) => tr(label));
  return labels.length ? labels.join(', ') : tr('לפי מילת חיפוש');
};
const cityLabel = (lead: DiscoveryLead) => {
  const label = lead.city && discoveryCityLabels[lead.city as DiscoveryCity];
  return label ? tr(label) : '';
};

const sortValue: Record<SortKey, (lead: DiscoveryLead) => string> = {
  text: (l) => l.text,
  category: categoryLabel,
  city: cityLabel,
  source: (l) => sourceLabel(l.sourceName),
  posted: (l) => l.postedAt,
};

/** By the words shown; rows without a value (no city) stay at the end in both directions. */
function sortLeads(leads: DiscoveryLead[], { key, dir }: Sort) {
  const value = sortValue[key];
  const sign = dir === 'asc' ? 1 : -1;
  return [...leads].sort((a, b) => {
    const x = value(a);
    const y = value(b);
    if (!x || !y) return x ? -1 : y ? 1 : 0;
    return sign * x.localeCompare(y, intlLocale());
  });
}

/**
 * Whether the two-line cut really hides text. Measured, not guessed from the length: how much fits
 * in two lines depends on the screen.
 */
function useIsCut(open: boolean) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    // While open there is nothing to measure: keep the button, to close it again.
    if (!el || open) return;
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);
  return { ref, cut };
}
const CELL =
  'border-surface-border lg:table-cell lg:px-3 lg:py-2.5 lg:align-top lg:[&:not(:first-child)]:border-s';
const rowAction =
  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 disabled:opacity-40';

function LeadRow({
  lead,
  busy,
  onStatus,
}: {
  lead: DiscoveryLead;
  busy: boolean;
  onStatus: (status: DiscoveryStatus) => void;
}) {
  const [open, setOpen] = useState(false);
  const [replying, setReplying] = useState(false);
  const business = useCurrentBusiness();
  const { ref, cut } = useIsCut(open);
  const posted = new Date(lead.postedAt);
  const day = new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium' }).format(posted);
  const time = new Intl.DateTimeFormat(intlLocale(), { timeStyle: 'short' }).format(posted);
  const fresh = Date.now() - posted.getTime() < 24 * HOUR_MS;
  const action = (label: string, onClick: () => void, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      disabled={busy}
      onClick={onClick}
      className={rowAction}
    >
      {icon}
    </button>
  );
  return (
    <tr
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 lg:table-row lg:p-0',
        // Green marks what was dealt with; its tab says so in words too.
        lead.status === 'handled' ? 'bg-success-50' : 'hover:bg-surface-muted',
      )}
    >
      <td className={cn('w-full lg:ps-5', CELL)}>
        {lead.related && (
          <span className="mb-1 inline-block rounded-md bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800">
            {tr('קשור')}
          </span>
        )}
        {/* The post is in its writer's language, whatever the app's is. */}
        <p
          ref={ref}
          dir="auto"
          className={cn('whitespace-pre-wrap break-words text-ink', !open && 'line-clamp-2')}
        >
          {lead.text}
        </p>
        {(cut || open) && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="text-xs font-medium text-brand-700 hover:underline"
          >
            {open ? tr('פחות') : tr('עוד')}
          </button>
        )}
      </td>
      <td className={cn('text-ink-muted', CELL)}>{categoryLabel(lead)}</td>
      <td className={cn('text-ink-muted', CELL)}>{cityLabel(lead) || tr('לא צוינה עיר')}</td>
      <td className={cn('break-words text-ink-muted', CELL)}>
        <span className="inline-flex items-center gap-1.5">
          <PostSourceIcon url={lead.url} />
          {lead.sourceUrl ? (
            <a
              href={lead.sourceUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="rounded text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
            >
              {sourceLabel(lead.sourceName)}
            </a>
          ) : (
            <span>{sourceLabel(lead.sourceName)}</span>
          )}
        </span>
      </td>
      <td className={cn('text-ink-muted', CELL)}>
        <span className="inline-flex flex-wrap items-center gap-1 lg:flex-col lg:items-start lg:gap-0.5">
          {fresh && (
            <span className="rounded-md bg-success-50 px-1.5 py-0.5 text-xs font-semibold text-emerald-700">
              {tr('חדש!')}
            </span>
          )}
          <time dateTime={lead.postedAt} title={`${day}, ${time}`}>
            {timeAgo(posted)}
          </time>
          <span className="text-xs text-ink-subtle">
            {day}, {time}
          </span>
        </span>
      </td>
      <td className={cn('w-full', CELL)}>
        <div className="flex items-center gap-1">
          <a
            href={lead.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            onClick={openPost}
            className={rowAction}
            aria-label={tr('לפוסט המקורי')}
          >
            <ExternalLink aria-hidden className="h-4 w-4" />
          </a>
          <button
            type="button"
            aria-label={tr('הגבה')}
            onClick={() => setReplying(true)}
            className={rowAction}
          >
            <MessageCircle aria-hidden className="h-4 w-4 text-sky-500" />
          </button>
          {replying && (
            <ReplyDialog business={business} lead={lead} onClose={() => setReplying(false)} />
          )}
          {lead.status !== 'handled' &&
            action(
              tr('סימון כטופל'),
              () => onStatus('handled'),
              <Check aria-hidden className="h-4 w-4 text-emerald-600" />,
            )}
          {lead.status !== 'saved' &&
            action(
              tr('שמירה'),
              () => onStatus('saved'),
              <Bookmark aria-hidden className="h-4 w-4 text-amber-500" />,
            )}
          {lead.status !== 'dismissed' &&
            action(
              tr('לא רלוונטי'),
              () => onStatus('dismissed'),
              <EyeOff aria-hidden className="h-4 w-4 text-rose-500" />,
            )}
          {lead.status !== 'new' &&
            action(
              tr('החזרה ללא טופלו'),
              () => onStatus('new'),
              <Undo2 aria-hidden className="h-4 w-4 text-sky-500 rtl:-scale-x-100" />,
            )}
        </div>
      </td>
    </tr>
  );
}
