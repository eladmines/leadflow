import {
  apiPaths,
  businessWebPaths,
  can,
  formatIsraeliPhone,
  ATTRIBUTION_SOURCES,
  LEAD_SOURCES,
  leadFieldFilterParams,
  leadSourceLabels,
  leadValueForStageKind,
  parseLeadFieldFilterParams,
  type Lead,
  type LeadFieldDefinition,
  type LeadListQuery,
  type PipelineStage,
} from '@simplecatch/shared';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coins,
  Columns3,
  Download,
  Handshake,
  Inbox,
  type LucideIcon,
  List,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Search,
  SlidersHorizontal,
  UserRound,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  buttonClasses,
  Checkbox,
  MoreMenu,
  RefreshButton,
  SelectMenu,
  Spinner,
} from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useMembers } from '../businesses/api';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { PageHeader } from '../shell/PageHeader';
import { leadsQueryKey, shekel, timeAgo, useLeads, usePipeline, useUpdateLead } from './api';
import { NewLeadDialog } from './NewLeadDialog';
import { isQuoteNeeded, QuoteNeededDialog } from './QuoteNeededDialog';
import { sourceName } from './Attribution';
import { stageColor } from './stageColors';
import { useWhatsAppInbox } from '../whatsapp/api';
import { tr, intlLocale } from '../../i18n';
import { messageBody } from '../../lib/messageBody';
import { activeFields, useLeadFields } from '../leadFields/api';
import { usableFilters } from '../leadFields/format';
import {
  CardFieldsPicker,
  CardFieldValues,
  CustomFieldFilters,
  useCardFields,
  type SetFieldFilter,
} from './CustomFieldFilters';

const leadPath = (businessId: string, leadId: string) =>
  `${businessWebPaths.section(businessId, 'leads')}/${leadId}`;

/**
 * What the lead said: the latest WhatsApp message when there is one (who wrote it and when),
 * otherwise the original enquiry.
 */
function LeadPreview({ lead }: { lead: Lead }) {
  const last = lead.lastWhatsApp;
  if (!last) {
    if (!lead.message) return null;
    return <p className="line-clamp-3 whitespace-pre-line text-sm text-ink">{lead.message}</p>;
  }
  return (
    <div className="flex flex-col gap-0.5 text-sm">
      <p className="flex items-center gap-1 text-xs text-ink-muted">
        <MessageCircle aria-hidden className="h-3.5 w-3.5 text-success-600" />
        {last.direction === 'IN' ? tr('הודעה אחרונה מהלקוח') : tr('התשובה האחרונה שלכם')} ·{' '}
        <time dateTime={last.createdAt}>{timeAgo(last.createdAt)}</time>
      </p>
      <p className="line-clamp-3 whitespace-pre-line text-ink">{messageBody(last.body)}</p>
    </div>
  );
}

/** Points owners/managers to WhatsApp numbers waiting to be classified (D-092). */
function InboxNotice({ businessId }: { businessId: string }) {
  const inbox = useWhatsAppInbox(businessId);
  const count = inbox.data?.numbers.length ?? 0;
  if (count === 0) return null;
  return (
    <Alert tone="info">
      <span className="inline-flex flex-wrap items-center gap-1.5">
        <MessageCircle aria-hidden className="h-4 w-4 text-success-600" />
        {count === 1
          ? tr('מספר חדש כתב בוואטסאפ')
          : tr('{0} מספרים חדשים כתבו בוואטסאפ', count)}{' '}
        {tr('ומחכים לסיווג (לקוח או פרטי).')}
        <Link
          to={businessWebPaths.section(businessId, 'conversations')}
          className="font-medium underline"
        >
          {tr('לשיחות')}
        </Link>
      </span>
    </Alert>
  );
}

/** List view card. */
function LeadCard({
  lead,
  stages,
  businessId,
  cardFields,
}: {
  lead: Lead;
  stages: PipelineStage[];
  businessId: string;
  cardFields: LeadFieldDefinition[];
}) {
  const phone = lead.contact.phone;
  return (
    <article className="flex flex-col gap-2 px-4 py-2.5 hover:bg-surface-muted lg:grid lg:grid-cols-[minmax(0,16rem)_minmax(0,22rem)_minmax(0,1fr)_9rem] lg:items-center lg:gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2 lg:contents">
        <div className="flex items-center gap-3">
          <div className="flex flex-col">
            <h2 className="text-sm text-ink">
              <Link to={leadPath(businessId, lead.id)} className="record-link">
                {lead.contact.name}
              </Link>
            </h2>
            <p className="text-xs text-ink-muted">
              {tr(leadSourceLabels[lead.source])} ·{' '}
              <time
                dateTime={lead.createdAt}
                title={new Date(lead.createdAt).toLocaleString(intlLocale())}
              >
                {timeAgo(lead.createdAt)}
              </time>
              {lead.owner && ` · ${lead.owner.name}`}
            </p>
          </div>
        </div>
        <span
          className={cn(
            'rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset lg:order-last lg:justify-self-start',
            stageColor(lead.stage, stages).tag,
          )}
        >
          {tr(lead.stage.name)}
        </span>
      </header>
      <div className="min-w-0">
        <LeadPreview lead={lead} />
        <CardFieldValues fields={cardFields} values={lead.customFields} />
      </div>
      <div className="flex flex-wrap gap-2">
        {phone && (
          <a
            href={`tel:${phone}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface px-2 py-1 text-sm text-ink hover:bg-surface-sunken"
          >
            <Phone aria-hidden className="h-4 w-4" />
            <bdi dir="ltr">{formatIsraeliPhone(phone)}</bdi>
          </a>
        )}
        {lead.contact.email && (
          <a
            href={`mailto:${lead.contact.email}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface px-2 py-1 text-sm text-ink hover:bg-surface-sunken"
          >
            <Mail aria-hidden className="h-4 w-4" />
            <bdi dir="ltr">{lead.contact.email}</bdi>
          </a>
        )}
      </div>
    </article>
  );
}

/** Compact board card: draggable, and a stage menu as the keyboard/touch alternative. */
function BoardCard({
  lead,
  stages,
  businessId,
  onMove,
  cardFields,
}: {
  lead: Lead;
  stages: PipelineStage[];
  businessId: string;
  onMove: (lead: Lead, stage: PipelineStage) => void;
  cardFields: LeadFieldDefinition[];
}) {
  // D-208: open value in an open stage, won value in a won stage, nothing when lost.
  const amount = leadValueForStageKind(lead.value ?? { won: 0, open: 0 }, lead.stage.kind);
  const phone = lead.contact.phone;
  return (
    <article
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/lead-id', lead.id);
        e.dataTransfer.effectAllowed = 'move';
      }}
      className="flex cursor-grab flex-col gap-3 rounded-xl border border-surface-border bg-surface p-4 shadow-sm transition-colors hover:border-brand-300 active:cursor-grabbing"
    >
      {/* One fact per row, each with its icon (owner, 2026-11-29). */}
      <CardRow
        icon={Handshake}
        label={tr('שם')}
        iconClassName={stageColor(lead.stage, stages).dot.replace('bg-', 'text-')}
      >
        <h3 className="truncate font-medium">
          <Link
            to={leadPath(businessId, lead.id)}
            className="underline decoration-ink-subtle underline-offset-4 hover:decoration-ink"
          >
            {lead.contact.name}
          </Link>
        </h3>
      </CardRow>
      <CardRow icon={CalendarDays} label={tr('נוצר')} iconClassName="text-amber-500">
        <time dateTime={lead.createdAt} title={timeAgo(lead.createdAt)}>
          {cardDate.format(new Date(lead.createdAt))}
        </time>
      </CardRow>
      {amount > 0 && (
        <CardRow icon={Coins} label={tr('לפי הצעות המחיר')} iconClassName="text-emerald-600">
          <span className="font-medium">{shekel.format(amount)}</span>
        </CardRow>
      )}
      {lead.owner && (
        <CardRow icon={UserRound} label={tr('אחראי')} iconClassName="text-violet-500">
          <span className="block truncate">{lead.owner.name}</span>
        </CardRow>
      )}
      {phone && (
        <CardRow icon={Phone} label={tr('טלפון')} iconClassName="text-emerald-600">
          <a href={`tel:${phone}`} className="hover:underline">
            <bdi dir="ltr">{formatIsraeliPhone(phone)}</bdi>
          </a>
        </CardRow>
      )}
      {lead.contact.email && (
        <CardRow icon={Mail} label={tr('אימייל')} iconClassName="text-sky-500">
          <a href={`mailto:${lead.contact.email}`} className="block truncate hover:underline">
            <bdi dir="ltr">{lead.contact.email}</bdi>
          </a>
        </CardRow>
      )}
      <CardFieldValues fields={cardFields} values={lead.customFields} />
      {/* Bottom line: the stage picker (the keyboard/touch way to move it) and its age. */}
      {/* The picker keeps room for the stage's name; the age moves to its own line when needed. */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <SelectMenu
          className="w-40 shrink-0"
          id={`move-${lead.id}`}
          compact
          labelHidden
          label={`${tr('העברת')} ${lead.contact.name} ${tr('לשלב')}`}
          value={lead.stage.id}
          onChange={(v) => {
            const stage = stages.find((x) => x.id === v);
            if (stage) onMove(lead, stage);
          }}
          options={stages.map((x) => ({ value: x.id, label: tr(x.name) }))}
        />
        <span
          className="inline-flex shrink-0 items-center gap-1 text-sm text-ink-muted"
          title={tr('הגיע')}
        >
          <Clock aria-hidden strokeWidth={1.75} className="h-4 w-4" />
          <time dateTime={lead.createdAt}>{timeAgo(lead.createdAt)}</time>
        </span>
      </div>
    </article>
  );
}

const cardDate = new Intl.DateTimeFormat(intlLocale(), {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** A board-card row: an outline icon (named by `label` for screen readers) and its value. */
function CardRow({
  icon: Icon,
  label,
  iconClassName,
  children,
}: {
  icon: LucideIcon;
  label: string;
  iconClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 text-sm text-ink">
      <Icon
        aria-hidden
        strokeWidth={1.75}
        className={cn('mt-0.5 h-4 w-4 shrink-0 text-ink-subtle', iconClassName)}
      />
      <span className="sr-only">{label}:</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/**
 * Side scrolling for the board: whether there are stages before/after the visible ones, and a
 * step of about one column. Works in both directions (in RTL, scrollLeft runs negative).
 */
function useBoardScroll(
  /** Re-measures when this changes (the board mounts after its data loads). */
  layoutKey: string,
) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ canBack: false, canForward: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const pos = Math.abs(el.scrollLeft);
    setEdges({ canBack: pos > 4, canForward: max - pos > 4 });
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      el.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [measure, layoutKey]);
  const scroll = (direction: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollBy({ left: direction * (rtl ? -1 : 1) * 304, behavior: 'smooth' });
  };
  return { ref, scroll, ...edges };
}
type BoardScroll = ReturnType<typeof useBoardScroll>;

/** "Earlier / later stages" buttons, shown in the toolbar when stages are out of view. */
function BoardArrows({ scroller }: { scroller: BoardScroll }) {
  if (!scroller.canBack && !scroller.canForward) return null;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => scroller.scroll(-1)}
        disabled={!scroller.canBack}
        aria-label={tr('לשלבים הקודמים')}
        title={tr('לשלבים הקודמים')}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-surface-border bg-surface text-ink-muted hover:text-ink disabled:opacity-40"
      >
        <ChevronLeft aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
      </button>
      <button
        type="button"
        onClick={() => scroller.scroll(1)}
        disabled={!scroller.canForward}
        aria-label={tr('לשלבים הבאים')}
        title={tr('לשלבים הבאים')}
        className="flex h-9 w-9 items-center justify-center rounded-lg border border-surface-border bg-surface text-ink-muted hover:text-ink disabled:opacity-40"
      >
        <ChevronRight aria-hidden className="h-4 w-4 rtl:-scale-x-100" />
      </button>
    </div>
  );
}

/**
 * Stages hidden on the board (owner, 2026-11-28), per business, in this browser. Leads in a hidden
 * stage stay in the list view and in search; cards can still be moved to it.
 */
function useHiddenStages(businessId: string): [string[], (ids: string[]) => void] {
  const key = `sc:hiddenStages:${businessId}`;
  const [ids, setIds] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
      return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const save = useCallback(
    (next: string[]) => {
      setIds(next);
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Not remembered; the choice lasts for this visit.
      }
    },
    [key],
  );
  return [ids, save];
}

function Board({
  leads,
  stages,
  businessId,
  scroller,
  cardFields,
  hidden = [],
  onHide,
  onAdd,
}: {
  leads: Lead[];
  stages: PipelineStage[];
  businessId: string;
  scroller: BoardScroll;
  cardFields: LeadFieldDefinition[];
  hidden?: string[];
  onHide?: (stageId: string) => void;
  /** The column's "+": a new lead in that stage. */
  onAdd?: (stageId: string) => void;
}) {
  const visibleCount = stages.filter((st) => !hidden.includes(st.id)).length;
  const update = useUpdateLead(businessId);
  const [over, setOver] = useState<string | null>(null);
  // A lead moved to "Quote sent" without a quote: offer to write one instead of an error.
  const [needsQuote, setNeedsQuote] = useState<Lead | null>(null);
  const move = (lead: Lead, stage: PipelineStage) => {
    if (lead.stage.id === stage.id) return;
    update.mutate(
      {
        leadId: lead.id,
        body: { stageId: stage.id },
        stage: { id: stage.id, name: tr(stage.name), kind: stage.kind },
      },
      { onError: (err) => isQuoteNeeded(err) && setNeedsQuote(lead) },
    );
  };
  const onDrop = (e: DragEvent, stage: PipelineStage) => {
    e.preventDefault();
    setOver(null);
    const lead = leads.find((l) => l.id === e.dataTransfer.getData('text/lead-id'));
    if (lead) move(lead, stage);
  };

  return (
    <>
      {update.isError && !isQuoteNeeded(update.error) && (
        <Alert tone="danger">{errorMessage(update.error)}</Alert>
      )}
      <QuoteNeededDialog
        businessId={businessId}
        lead={needsQuote}
        onClose={() => setNeedsQuote(null)}
      />
      {/* relative: the cards' sr-only labels are positioned inside the scroller (and clipped by
          it), so off-screen columns can't widen the page. On wide screens the board is as tall as
          the screen allows and scrolls inside itself, so its side scrollbar is always in view
          instead of sitting at the bottom of a long page; on phones the page scrolls and the
          board swipes. */}
      <div
        ref={scroller.ref}
        className="scrollbar-visible relative -mx-4 overflow-x-auto px-4 pb-3 md:h-[calc(100dvh-17rem)] md:min-h-72 md:overflow-auto"
      >
        {/* min-h-full: the columns reach the bottom of the board even when they're short. */}
        <ol aria-label={tr('לוח לידים')} className="flex min-w-max gap-4 md:min-h-full">
          {stages
            .filter((stage) => !hidden.includes(stage.id))
            .map((stage) => {
              const items = leads.filter((l) => l.stage.id === stage.id);
              const color = stageColor(stage, stages);
              // D-208: by the column's kind (open quotes, accepted quotes, or nothing when lost).
              const total = items.reduce(
                (sum, l) => sum + leadValueForStageKind(l.value ?? { won: 0, open: 0 }, stage.kind),
                0,
              );
              return (
                <li
                  key={stage.id}
                  aria-label={tr('{0}: {1} לידים', tr(stage.name), items.length)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setOver(stage.id);
                  }}
                  onDragLeave={() => setOver((o) => (o === stage.id ? null : o))}
                  onDrop={(e) => onDrop(e, stage)}
                  className={cn(
                    'relative flex w-72 shrink-0 flex-col gap-3 rounded-xl bg-surface-muted p-3 transition-colors',
                    over === stage.id && 'bg-brand-50 ring-2 ring-brand-300',
                  )}
                >
                  {/* The stage's soft colour behind its name; the name still says which it is. */}
                  <div
                    className={cn(
                      'flex items-center justify-between rounded-lg px-2 py-1.5 ring-1 ring-inset',
                      color.tag,
                    )}
                  >
                    <h2 className="flex items-center gap-2 font-semibold">
                      {/* Each stage in its colour (D-138). */}
                      <span aria-hidden className={cn('h-3 w-3 rounded-full', color.dot)} />
                      {tr(stage.name)}
                      <span className="rounded-md bg-surface px-1.5 py-0.5 text-xs font-medium text-ink-muted ring-1 ring-surface-border">
                        {items.length}
                      </span>
                    </h2>
                    <span className="flex items-center gap-1">
                      {total > 0 && (
                        <span className="text-xs text-ink-muted" title={tr('לפי הצעות המחיר')}>
                          {shekel.format(total)}
                        </span>
                      )}
                      {onAdd && (
                        <button
                          type="button"
                          onClick={() => onAdd(stage.id)}
                          aria-label={tr('ליד חדש בשלב {0}', tr(stage.name))}
                          title={tr('ליד חדש')}
                          className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                        >
                          <Plus aria-hidden className="h-4 w-4" />
                        </button>
                      )}
                      {/* Hide this column (owner, 2026-11-28); the last visible one stays. */}
                      {onHide && visibleCount > 1 && (
                        <button
                          type="button"
                          onClick={() => onHide(stage.id)}
                          aria-label={tr('הסתרת העמודה {0}', tr(stage.name))}
                          title={tr('הסתרת העמודה')}
                          className="flex h-6 w-6 items-center justify-center rounded-md text-ink-subtle hover:bg-surface hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                        >
                          <X aria-hidden className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </span>
                  </div>
                  <ul className="flex min-h-24 flex-col gap-2">
                    {items.map((lead) => (
                      <li key={lead.id}>
                        <BoardCard
                          lead={lead}
                          stages={stages}
                          businessId={businessId}
                          onMove={move}
                          cardFields={cardFields}
                        />
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
        </ol>
      </div>
    </>
  );
}

const isFieldFilterKey = (key: string) => key.startsWith('cf[');

/** The list filters, without UI-only params (view); custom-field filters only when usable. */
function exportParams(params: URLSearchParams, cf: ReturnType<typeof usableFilters>) {
  const p = new URLSearchParams(params);
  p.delete('view');
  p.delete('new');
  p.delete('tag'); // D-222: old tag links are ignored.
  for (const key of [...p.keys()]) if (isFieldFilterKey(key)) p.delete(key);
  for (const [k, v] of leadFieldFilterParams(cf)) p.append(k, v);
  return p.toString();
}

/** F07/F08: leads as a pipeline board or a list, with search and filters kept in the URL. */
export function LeadsPage() {
  const business = useCurrentBusiness();
  const [params, setParams] = useSearchParams();
  const seesAll = can(business.role, 'leads.view.all');
  const [q, setQ] = useState(params.get('q') ?? '');

  const query: LeadListQuery = {
    q: params.get('q') ?? undefined,
    stageId: params.get('stageId') ?? undefined,
    ownerId: (params.get('ownerId') as LeadListQuery['ownerId']) ?? undefined,
    source: (params.get('source') as LeadListQuery['source']) ?? undefined,
    from: (params.get('from') as LeadListQuery['from']) ?? undefined,
    campaign: params.get('campaign') ?? undefined,
  };
  // F34: custom-field filters from the address, minus stale ones (archived or unknown fields).
  const leadFields = useLeadFields(business.id);
  const fieldsForFilters = activeFields(leadFields.data);
  const paramString = params.toString();
  const rawCf = useMemo(
    () => parseLeadFieldFilterParams(new URLSearchParams(paramString).entries()),
    [paramString],
  );
  const cf = useMemo(
    () => (leadFields.data ? usableFilters(rawCf, leadFields.data) : {}),
    [rawCf, leadFields.data],
  );
  const cfCount = Object.keys(cf).length;
  // With field filters in the address, wait for the definitions instead of loading everything.
  const cfReady = Object.keys(rawCf).length === 0 || !leadFields.isPending;
  const leads = useLeads(business.id, query, cf, cfReady);
  // Lead fields are set up from Leads (D-206): More → "שדות לידים", and from the filter panel.
  const canManageFields = can(business.role, 'leadFields.manage');
  const fieldsPath = `${businessWebPaths.section(business.id, 'settings')}?tab=fields`;
  const [cardFieldIds, setCardFieldIds] = useCardFields(business.id);
  const cardFields = cardFieldIds.flatMap((fid) => fieldsForFilters.filter((f) => f.id === fid));
  const queryClient = useQueryClient();
  const stages = usePipeline(business.id);
  const [hiddenStages, setHiddenStages] = useHiddenStages(business.id);
  const members = useMembers(business.id, can(business.role, 'members.view'));
  // `?new=1` (from quick search) opens the new-lead dialog.
  const [newOpen, setNewOpenState] = useState(params.get('new') === '1');
  // Set by a board column's "+", so the new lead starts in that stage.
  const [newStageId, setNewStageId] = useState<string | undefined>();
  const setNewOpen = (open: boolean) => {
    setNewOpenState(open);
    if (!open && params.has('new')) {
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          next.delete('new');
          return next;
        },
        { replace: true },
      );
    }
  };
  const filtered = Boolean(
    query.q ||
    query.stageId ||
    query.ownerId ||
    query.source ||
    query.from ||
    query.campaign ||
    cfCount,
  );
  const activeFilters =
    [query.stageId, query.ownerId, query.source, query.from, query.campaign].filter(Boolean)
      .length + cfCount;
  // Filters sit behind one button (D-138); open on arrival when some are already on.
  const [filtersOpen, setFiltersOpen] = useState(
    activeFilters > 0 || Object.keys(rawCf).length > 0,
  );
  const clearFilters = () =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const k of ['stageId', 'ownerId', 'source', 'from', 'campaign']) next.delete(k);
        for (const k of [...next.keys()]) if (isFieldFilterKey(k)) next.delete(k);
        return next;
      },
      { replace: true },
    );
  const exportQuery = exportParams(params, cf);
  const view = params.get('view') === 'list' ? 'list' : 'board';
  const scroller = useBoardScroll(`${view}:${stages.data?.length ?? 0}:${leads.data?.length ?? 0}`);

  const setParam = (key: string, value: string | undefined) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );

  const setFieldFilter: SetFieldFilter = useCallback(
    (fieldId, part, value) =>
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          const key = part === 'value' ? `cf[${fieldId}]` : `cf[${fieldId}][${part}]`;
          if (value) next.set(key, value);
          else next.delete(key);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  // Debounced search into the URL. Only when the text changed: a no-op update still navigates,
  // and a late timer could pull the user back here after they had already left the page.
  useEffect(() => {
    const next = q.trim() || undefined;
    if (next === (params.get('q') ?? undefined)) return;
    const t = setTimeout(() => setParam('q', next), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const sourceOptions = useMemo(
    () => LEAD_SOURCES.map((s) => ({ value: s, label: tr(leadSourceLabels[s]) })),
    [],
  );

  return (
    <>
      <NewLeadDialog
        open={newOpen}
        onOpenChange={(o) => {
          setNewOpen(o);
          if (!o) setNewStageId(undefined);
        }}
        defaultStageId={newStageId}
      />
      {can(business.role, 'whatsapp.inbox') && <InboxNotice businessId={business.id} />}

      {/* One panel (D-116): the toolbar on top, the board or list under it. */}
      <section
        aria-label={tr('פניות')}
        className="overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-card"
      >
        <PageHeader
          inPanel
          title={tr('לידים')}
          description={
            seesAll ? tr('כל הפניות של העסק, לפי שלב בתהליך המכירה.') : tr('הפניות שהוקצו לך.')
          }
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setNewOpen(true)}>
                <Plus aria-hidden className="h-4 w-4" />
                {tr('ליד חדש')}
              </Button>
              {/* The rest behind "More" (D-138): one main action per page. */}
              <MoreMenu>
                {view === 'board' && (stages.data?.length ?? 0) > 0 && (
                  // Which stages show as columns (owner, 2026-11-28); at least one stays.
                  <fieldset className="flex flex-col gap-2 rounded-lg p-1">
                    <legend className="mb-1 text-xs font-medium text-ink-muted">
                      {tr('עמודות בלוח')}
                    </legend>
                    {stages.data!.map((st) => {
                      const shown = !hiddenStages.includes(st.id);
                      const last = shown && stages.data!.length - hiddenStages.length <= 1;
                      return (
                        <Checkbox
                          key={st.id}
                          label={tr(st.name)}
                          checked={shown}
                          disabled={last}
                          onChange={() =>
                            setHiddenStages(
                              shown
                                ? [...hiddenStages, st.id]
                                : hiddenStages.filter((x) => x !== st.id),
                            )
                          }
                        />
                      );
                    })}
                  </fieldset>
                )}
                <RefreshButton
                  onRefresh={() =>
                    Promise.all([
                      // Leads and the WhatsApp notice (new numbers waiting).
                      queryClient.invalidateQueries({ queryKey: leadsQueryKey(business.id) }),
                      queryClient.invalidateQueries({
                        queryKey: ['businesses', business.id, 'whatsapp'],
                      }),
                    ])
                  }
                />
                {can(business.role, 'leads.export') && (
                  <a
                    // Plain link: the browser downloads the CSV with the session cookie.
                    href={`${apiPaths.leads.exportCsv(business.id)}${exportQuery ? `?${exportQuery}` : ''}`}
                    download
                    className={buttonClasses('secondary', 'md')}
                  >
                    <Download aria-hidden className="h-4 w-4" />
                    {tr('ייצוא לאקסל')}
                  </a>
                )}
              </MoreMenu>
            </div>
          }
        />
        <div
          role="search"
          className="flex flex-wrap items-center gap-3 border-b border-surface-border bg-surface p-4"
        >
          <div className="relative min-w-60 flex-1">
            <Search
              aria-hidden
              className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
            />
            <label htmlFor="lead-search" className="sr-only">
              {tr('חיפוש לידים')}
            </label>
            <input
              id="lead-search"
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={tr('חיפוש לפי שם, טלפון או אימייל')}
              className={cn(inputClasses(false), 'ps-9')}
            />
          </div>
          <button
            type="button"
            aria-expanded={filtersOpen}
            aria-controls="lead-filters"
            onClick={() => setFiltersOpen((o) => !o)}
            className={buttonClasses(activeFilters ? 'primary' : 'secondary', 'md')}
          >
            <SlidersHorizontal aria-hidden className="h-4 w-4" />
            {tr('סינון')}
            {activeFilters > 0 && (
              <span className="rounded-full bg-white/25 px-1.5 text-xs tabular-nums">
                {activeFilters}
              </span>
            )}
          </button>
          <div
            role="group"
            aria-label={tr('תצוגה')}
            className="flex rounded-xl bg-surface-sunken p-1"
          >
            {(['board', 'list'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setParam('view', v === 'board' ? undefined : 'list')}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm',
                  view === v ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted',
                )}
              >
                {v === 'board' ? (
                  <Columns3 aria-hidden className="h-4 w-4" />
                ) : (
                  <List aria-hidden className="h-4 w-4" />
                )}
                {v === 'board' ? tr('לוח') : tr('רשימה')}
              </button>
            ))}
          </div>
          {view === 'board' && <BoardArrows scroller={scroller} />}
        </div>

        {filtersOpen && (
          <div
            id="lead-filters"
            role="group"
            aria-label={tr('סינון')}
            className="flex flex-wrap items-center gap-3 border-b border-surface-border bg-surface-muted px-4 py-3"
          >
            {view === 'list' && (
              <SelectMenu
                compact
                labelHidden
                className="min-w-36"
                label={tr('סינון לפי שלב')}
                value={query.stageId ?? ''}
                onChange={(v) => setParam('stageId', v || undefined)}
                options={[
                  { value: '', label: tr('כל השלבים') },
                  ...(stages.data ?? []).map((x) => ({ value: x.id, label: tr(x.name) })),
                ]}
              />
            )}
            {seesAll && (
              <SelectMenu
                compact
                labelHidden
                className="min-w-36"
                label={tr('סינון לפי אחראי')}
                value={query.ownerId ?? ''}
                onChange={(v) => setParam('ownerId', v || undefined)}
                options={[
                  { value: '', label: tr('כל האחראים') },
                  { value: 'none', label: tr('ללא אחראי') },
                  ...(members.data ?? []).map((m) => ({ value: m.userId, label: m.fullName })),
                ]}
              />
            )}
            <SelectMenu
              compact
              labelHidden
              className="min-w-36"
              label={tr('סינון לפי מקור')}
              value={query.source ?? ''}
              onChange={(v) => setParam('source', v || undefined)}
              options={[{ value: '', label: tr('כל המקורות') }, ...sourceOptions]}
            />
            <SelectMenu
              compact
              labelHidden
              className="min-w-36"
              label={tr('סינון לפי מאיפה הגיע')}
              value={query.from ?? ''}
              onChange={(v) => setParam('from', v || undefined)}
              options={[
                { value: '', label: tr('מכל מקום') },
                ...[...ATTRIBUTION_SOURCES, 'unknown' as const].map((x) => ({
                  value: x,
                  label: sourceName(x),
                })),
              ]}
            />
            {query.campaign && (
              <button
                type="button"
                onClick={() => setParam('campaign', undefined)}
                aria-label={tr('הסרת הסינון לפי קמפיין')}
                className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900 ring-1 ring-inset ring-amber-200"
              >
                {tr('קמפיין')}: <bdi>{query.campaign}</bdi>
                <X aria-hidden className="h-3.5 w-3.5" />
              </button>
            )}
            <CustomFieldFilters
              fields={fieldsForFilters}
              filters={cf}
              onChange={setFieldFilter}
              manageTo={canManageFields ? fieldsPath : undefined}
            />
            {activeFilters > 0 && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline"
              >
                <X aria-hidden className="h-4 w-4" />
                {tr('ניקוי הסינון')}
              </button>
            )}
            <CardFieldsPicker
              fields={fieldsForFilters}
              value={cardFieldIds}
              onChange={setCardFieldIds}
            />
          </div>
        )}

        <div className="flex flex-col gap-4 p-4">
          {leads.isPending || stages.isPending ? (
            <Spinner center label={tr('טוענים פניות…')} />
          ) : leads.isError || stages.isError ? (
            <Alert tone="danger" title={tr('לא הצלחנו לטעון את הפניות')}>
              {errorMessage(leads.error ?? stages.error)}
            </Alert>
          ) : leads.data.length === 0 && !filtered ? (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
                <Inbox aria-hidden className="h-7 w-7" />
              </span>
              <h2 className="text-lg font-semibold text-ink">{tr('עדיין אין פניות')}</h2>
              {!seesAll ? (
                <p className="max-w-md text-sm text-ink-muted">
                  {tr('כשיוקצו לך פניות, הן יופיעו כאן.')}
                </p>
              ) : (
                <>
                  <p className="max-w-md text-sm text-ink-muted">
                    {tr('הלידים מגיעים מהערוצים שהוגדרו לעסק, או שמוסיפים אותם ידנית.')}
                  </p>
                  {can(business.role, 'business.update') && (
                    <Link
                      to={`${businessWebPaths.section(business.id, 'settings')}?tab=channels`}
                      className={buttonClasses('secondary', 'md')}
                    >
                      {tr('להגדרת הערוצים')}
                    </Link>
                  )}
                </>
              )}
            </div>
          ) : view === 'board' ? (
            <>
              {hiddenStages.length > 0 && (
                <p className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  {tr('{0} עמודות מוסתרות בלוח', hiddenStages.length)}
                  <button
                    type="button"
                    onClick={() => setHiddenStages([])}
                    className="font-medium text-brand-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
                  >
                    {tr('הצגת הכול')}
                  </button>
                </p>
              )}
              <Board
                leads={leads.data}
                stages={stages.data}
                businessId={business.id}
                scroller={scroller}
                cardFields={cardFields}
                hidden={hiddenStages}
                onHide={(sid) => setHiddenStages([...hiddenStages, sid])}
                onAdd={
                  can(business.role, 'leads.create')
                    ? (sid) => {
                        setNewStageId(sid);
                        setNewOpen(true);
                      }
                    : undefined
                }
              />
            </>
          ) : leads.data.length === 0 ? (
            <p className="py-10 text-center text-sm text-ink-muted">
              {tr('לא נמצאו לידים שמתאימים לחיפוש.')}
            </p>
          ) : (
            <>
              <p className="text-sm text-ink-muted" aria-live="polite">
                {leads.data.length} {tr('פניות')}
              </p>
              <ul
                aria-label={tr('פניות')}
                className="divide-y divide-surface-border overflow-hidden rounded-xl border border-surface-border"
              >
                {leads.data.map((lead) => (
                  <li key={lead.id}>
                    <LeadCard
                      lead={lead}
                      stages={stages.data}
                      businessId={business.id}
                      cardFields={cardFields}
                    />
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </>
  );
}
