import {
  appointmentStatusLabels,
  attributionName,
  businessWebPaths,
  can,
  formatIsraeliPhone,
  type Customer,
} from '@simplecatch/shared';
import {
  Activity,
  Banknote,
  CalendarDays,
  ChevronDown,
  Compass,
  Crown,
  FileSpreadsheet,
  History,
  Mail,
  Phone,
  Search,
  UserRound,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, buttonClasses, EmptyState, Spinner } from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { SourceBadge } from '../leads/Attribution';
import { formatDateTime, shekel } from '../leads/api';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { PageHeader } from '../shell/PageHeader';
import { useCustomers } from './api';
import { ImportDialog } from './ImportDialog';
import { intlLocale, tr } from '../../i18n';

/**
 * Customers (D-163, D-178): everyone who bought — a lead moved to Won or an accepted quote — and
 * everyone who booked an appointment (also a cancelled or missed one). One row per person with
 * their total, and their purchases and bookings when opened.
 */
export function CustomersPage() {
  const business = useCurrentBusiness();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const canImport = can(business.role, 'customers.import');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const customers = useCustomers(business.id, q);
  const total = customers.data?.reduce((sum, c) => sum + c.totalValue, 0) ?? 0;

  return (
    <section
      aria-label={tr('לקוחות')}
      className="overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-card"
    >
      <PageHeader
        inPanel
        refresh
        title={tr('לקוחות')}
        description={tr(
          'מי שקנה מכם (ליד בשלב "נסגר" או הצעת מחיר שאושרה) ומי שקבע פגישה, גם אם ביטל.',
        )}
        actions={
          canImport && (
            <Button variant="secondary" onClick={() => setImportOpen(true)}>
              <FileSpreadsheet aria-hidden className="h-4 w-4" />
              {tr('ייבוא מ־Excel')}
            </Button>
          )
        }
      />
      {canImport && <ImportDialog open={importOpen} onOpenChange={setImportOpen} />}
      <div
        role="search"
        className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border px-4 py-2"
      >
        <div className="relative w-full max-w-sm">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-subtle"
          />
          <label htmlFor="customer-search" className="sr-only">
            {tr('חיפוש לקוחות')}
          </label>
          <input
            id="customer-search"
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={tr('חיפוש לפי שם, טלפון או אימייל')}
            className={cn(inputClasses(false), 'ps-9')}
          />
        </div>
        {!!customers.data?.length && (
          <p className="text-sm text-ink-muted">
            {total > 0
              ? tr('{0} לקוחות · סך הכול {1}', customers.data.length, shekel.format(total))
              : tr('{0} לקוחות', customers.data.length)}
          </p>
        )}
      </div>
      <div className="flex flex-col">
        {customers.isPending ? (
          <Spinner center label={tr('טוענים לקוחות…')} />
        ) : customers.isError ? (
          <Alert tone="danger" title={tr('לא הצלחנו לטעון את הלקוחות')}>
            {errorMessage(customers.error)}
          </Alert>
        ) : customers.data.length === 0 ? (
          <EmptyState
            bare
            icon={Crown}
            tone="bg-amber-500"
            title={q ? tr('לא נמצאו לקוחות') : tr('עוד אין לקוחות')}
            description={
              q
                ? tr('נסו שם או מספר אחר.')
                : tr('כשליד יעבור לשלב "נסגר", יאשר הצעת מחיר או יקבע פגישה, הוא יופיע כאן.')
            }
            action={
              q ? undefined : (
                <Link
                  to={businessWebPaths.section(business.id, 'leads')}
                  className={buttonClasses('secondary', 'md')}
                >
                  {tr('ללידים')}
                </Link>
              )
            }
          />
        ) : (
          <>
            {/* One list with dividers instead of separate boxes (owner, 2026-11-28). */}
            <div
              aria-hidden
              className={cn(
                'hidden gap-3 border-b border-surface-border px-4 text-sm font-medium text-ink-muted',
                ROW,
              )}
            >
              <span />
              <span className="flex items-center gap-2 py-2.5">
                <UserRound aria-hidden className="h-4 w-4 shrink-0" />
                {tr('לקוח')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <Phone aria-hidden className="h-4 w-4 shrink-0" />
                {tr('טלפון')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <Mail aria-hidden className="h-4 w-4 shrink-0" />
                {tr('אימייל')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <Activity aria-hidden className="h-4 w-4 shrink-0" />
                {tr('פעילות')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <History aria-hidden className="h-4 w-4 shrink-0" />
                {tr('פעילות אחרונה')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <CalendarDays aria-hidden className="h-4 w-4 shrink-0" />
                {tr('הפגישה הבאה')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <Compass aria-hidden className="h-4 w-4 shrink-0" />
                {tr('מקור')}
              </span>
              <span className="flex items-center gap-2 px-3">
                <Banknote aria-hidden className="h-4 w-4 shrink-0" />
                {tr('סה״כ')}
              </span>
            </div>
            <ul className="flex flex-col divide-y divide-surface-border border-b border-surface-border">
              {customers.data.map((c) => (
                <CustomerRow key={c.contactId} customer={c} businessId={business.id} />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

/** Table-like columns on wide screens (D-236). */
const ROW =
  'xl:grid xl:grid-cols-[1.5rem_minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_1.25rem] xl:items-center';
const CELL = 'xl:flex xl:min-h-11 xl:items-center xl:border-s xl:border-surface-border xl:px-3';

/** The opened purchases and bookings sit on the same columns as the customer's row. */
const SUB_ROW = cn(
  'flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm hover:bg-surface-muted',
  ROW,
);
const UNDER_ACTIVITY = 'xl:col-start-5 xl:px-3';

/** "2 purchases · one booking": what this person has with the business. */
function summary(c: Customer) {
  const parts = [
    c.purchases.length === 0
      ? null
      : c.purchases.length === 1
        ? tr('רכישה אחת')
        : tr('{0} רכישות', c.purchases.length),
    c.bookings.length === 0
      ? null
      : c.bookings.length === 1
        ? tr('פגישה אחת')
        : tr('{0} פגישות', c.bookings.length),
  ];
  return parts.filter(Boolean).join(' · ');
}

const shortDate = new Intl.DateTimeFormat(intlLocale(), {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** The last thing that already happened, and the next booking still ahead. */
function activityDates(c: Customer, now = Date.now()) {
  const held = c.bookings
    .filter((b) => b.status !== 'CANCELLED' && b.status !== 'NO_SHOW')
    .map((b) => Date.parse(b.startsAt));
  const past = [...c.purchases.map((p) => Date.parse(p.at)), ...held].filter((t) => t <= now);
  const ahead = held.filter((t) => t > now);
  return {
    last: past.length ? new Date(Math.max(...past)) : null,
    next: ahead.length ? new Date(Math.min(...ahead)) : null,
  };
}

function CustomerRow({ customer: c, businessId }: { customer: Customer; businessId: string }) {
  const [open, setOpen] = useState(false);
  const panelId = `customer-${c.contactId}`;
  const { last, next } = activityDates(c);
  const named =
    c.attribution && (c.attribution.source === 'utm' || c.attribution.source === 'referral')
      ? attributionName(c.attribution)
      : null;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-start xl:py-0',
          ROW,
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-400',
          // The open customer's row stands out from the records listed under it.
          open ? 'bg-brand-100' : 'hover:bg-surface-muted',
        )}
      >
        <span
          aria-hidden
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-xs font-semibold text-ink-muted"
        >
          {c.name.trim().charAt(0)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="text-sm font-medium text-ink">{c.name}</span>
        </span>
        {/* Fixed-width columns so rows line up; nothing shown when there's nothing to say. */}
        <span className={cn(CELL, 'text-sm text-ink')}>
          {c.phone && <bdi dir="ltr">{formatIsraeliPhone(c.phone)}</bdi>}
        </span>
        <span className={cn(CELL, 'min-w-0 text-sm text-ink')}>
          {c.email && (
            <bdi dir="ltr" title={c.email} className="truncate">
              {c.email}
            </bdi>
          )}
        </span>
        <span className={cn(CELL, 'text-sm text-ink-muted xl:whitespace-nowrap')}>
          {summary(c)}
        </span>
        <span className={cn(CELL, 'gap-1 text-sm text-ink-muted')}>
          {last && (
            <>
              <span className="xl:hidden">{tr('פעילות אחרונה')}:</span> {shortDate.format(last)}
            </>
          )}
        </span>
        <span className={cn(CELL, 'gap-1 text-sm text-ink')}>
          {next && (
            <>
              <span className="xl:hidden">{tr('הפגישה הבאה')}:</span>{' '}
              {formatDateTime(next.toISOString())}
            </>
          )}
        </span>
        <span className={cn(CELL, 'flex w-36 justify-start whitespace-nowrap xl:w-auto')}>
          {c.attribution && <SourceBadge source={c.attribution.source} name={named} />}
        </span>
        <span className={cn(CELL, 'w-20 text-sm font-medium tabular-nums text-ink xl:w-auto')}>
          {c.totalValue > 0 && <bdi>{shekel.format(c.totalValue)}</bdi>}
        </span>
        <ChevronDown
          aria-hidden
          className={cn('h-5 w-5 text-ink-muted transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && (
        <div id={panelId} className="flex flex-col border-t border-surface-border">
          {c.purchases.length > 0 && (
            <ul aria-label={tr('הרכישות של {0}', c.name)} className="flex flex-col">
              {c.purchases.map((p) => (
                <li key={p.leadId} className="border-b border-surface-border last:border-b-0">
                  <Link
                    to={`${businessWebPaths.section(businessId, 'leads')}/${p.leadId}`}
                    className={SUB_ROW}
                  >
                    <span className="text-ink xl:col-start-2">{formatDateTime(p.at)}</span>
                    <span className={cn(UNDER_ACTIVITY, 'text-ink-muted')}>
                      {p.via === 'quote' ? tr('הצעת מחיר שאושרה') : tr('נסגר')}
                    </span>
                    <span className="tabular-nums text-ink xl:col-start-9 xl:px-3">
                      <bdi>{p.value === null ? '—' : shekel.format(p.value)}</bdi>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {c.bookings.length > 0 && (
            <ul
              aria-label={tr('הפגישות של {0}', c.name)}
              className={cn(
                'flex flex-col',
                c.purchases.length > 0 && 'border-t border-surface-border',
              )}
            >
              {c.bookings.map((b) => (
                <li
                  key={b.appointmentId}
                  className="border-b border-surface-border last:border-b-0"
                >
                  <Link
                    to={
                      b.leadId
                        ? `${businessWebPaths.section(businessId, 'leads')}/${b.leadId}`
                        : `${businessWebPaths.section(businessId, 'appointments')}?date=${new Date(b.startsAt).toLocaleDateString('en-CA')}`
                    }
                    className={SUB_ROW}
                  >
                    <span className="text-ink xl:col-start-2">{formatDateTime(b.startsAt)}</span>
                    <span className={cn(UNDER_ACTIVITY, 'text-ink-muted')}>
                      {b.serviceName ?? tr('פגישה')}
                    </span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-xs font-medium xl:col-start-9 xl:ms-3 xl:justify-self-start',
                        b.status === 'CANCELLED' || b.status === 'NO_SHOW'
                          ? 'bg-rose-50 text-rose-700'
                          : 'bg-emerald-50 text-emerald-700',
                      )}
                    >
                      {tr(appointmentStatusLabels[b.status])}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </li>
  );
}
