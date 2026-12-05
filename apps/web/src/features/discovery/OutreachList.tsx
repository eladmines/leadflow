import {
  can,
  INSTITUTION_KINDS,
  OUTREACH_NOTE_MAX,
  OUTREACH_MAX_KM,
  type Business,
  type InstitutionKind,
  type OutreachInstitution,
} from '@simplecatch/shared';
import {
  Check,
  ChevronDown,
  Copy,
  Globe,
  Mail,
  MapPin,
  Phone,
  Ruler,
  School,
  Settings2,
  Tag,
  Type,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, EmptyState, SelectMenu, Spinner } from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { HeadCell } from '../../components/ui/tableHead';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useMarkOutreach, useOutreach } from './api';
import { introduction } from './introduction';
import { SendBox } from './SendBox';
import { TownSearch } from './TownSearch';

const COLUMNS: { label: string; icon: LucideIcon; width?: string; manage?: boolean }[] = [
  { label: tr('מוסד'), icon: School },
  { label: tr('סוג מוסד'), icon: Tag, width: 'lg:w-36' },
  { label: tr('עיר'), icon: MapPin, width: 'lg:w-32' },
  { label: tr('מרחק'), icon: Ruler, width: 'lg:w-24' },
  { label: tr('פרטי קשר'), icon: Phone, width: 'lg:w-32' },
  { label: tr('הערה'), icon: Type, width: 'lg:w-56', manage: true },
  { label: tr('פעולות'), icon: Settings2, width: 'lg:w-32', manage: true },
];
const CELL =
  'border-surface-border lg:table-cell lg:px-3 lg:py-2.5 lg:align-top lg:[&:not(:first-child)]:border-s';

const CARD = 'rounded-xl border border-surface-border bg-surface p-3 shadow-card';
const CARD_TITLE = 'mb-2 flex items-center gap-2 text-sm font-semibold text-ink';

const KIND_LABELS: Record<InstitutionKind, string> = {
  daycare: tr('מעון יום'),
  kindergarten: tr('גן ילדים'),
  elementary: tr('בית ספר יסודי'),
  secondary: tr('חטיבה ותיכון'),
  school: tr('בית ספר'),
};

/** The value once it has stopped changing: dragging and typing don't ask the server each step. */
function useSettled<T>(value: T, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

function readTown(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function rememberTown(key: string, town: string) {
  try {
    localStorage.setItem(key, town);
  } catch {
    // Storage blocked: the choice lasts for this visit only.
  }
}

const radiusLabel = (km: number) => (km ? `${tr('עד')} ${km} ${tr('ק"מ')}` : tr('רק העיר'));

/** D-258: schools and daycares to introduce the business to. Nothing is sent from here. */
export function OutreachList({ business, query }: { business: Business; query: string }) {
  // The chosen town is remembered on this device.
  const townKey = `simplecatch.discovery.town.${business.id}`;
  const [town, setTown] = useState<string | null>(() => readTown(townKey));
  const [km, setKm] = useState(0);
  const [kind, setKind] = useState<InstitutionKind | ''>('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const list = useOutreach(business.id, {
    town,
    km: useSettled(km),
    kind,
    q: useSettled(query.trim()),
  });
  const more = useRef<HTMLDivElement>(null);
  const { hasNextPage, isFetching, fetchNextPage } = list;
  // The next page loads as the end of the list comes near; the button there does the same.
  useEffect(() => {
    const end = more.current;
    if (!end || !hasNextPage || isFetching || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      ([entry]) => entry?.isIntersecting && void fetchNextPage(),
      { rootMargin: '300px' },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, fetchNextPage]);
  const mark = useMarkOutreach(business.id);
  const manage = can(business.role, 'discovery.manage');

  if (list.isPending) return <Spinner size="sm" label={tr('טוענים…')} />;
  if (list.isError) return <Alert tone="danger">{errorMessage(list.error)}</Alert>;
  const first = list.data.pages[0]!;
  if (!first.towns.length) {
    return <EmptyState bare icon={School} title={tr('עדיין לא נטענו מוסדות חינוך')} />;
  }
  const rows = list.data.pages.flatMap((page) => page.institutions);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <TownSearch
          towns={first.towns}
          value={town ?? first.town ?? ''}
          onChange={(next) => {
            setTown(next);
            rememberTown(townKey, next);
          }}
        />
        <label className="text-sm font-medium text-ink">
          <span className="mb-1.5 block">
            {tr('רדיוס')}: <span className="font-normal text-ink-muted">{radiusLabel(km)}</span>
          </span>
          <input
            type="range"
            min={0}
            max={OUTREACH_MAX_KM}
            step={1}
            value={km}
            aria-label={tr('רדיוס')}
            aria-valuetext={radiusLabel(km)}
            onChange={(e) => setKm(Number(e.target.value))}
            className="block h-8 w-56 accent-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          />
        </label>
        <SelectMenu
          label={tr('סוג מוסד')}
          searchable={false}
          compact
          className="w-48"
          value={kind}
          options={[
            { value: '', label: tr('הכול') },
            ...INSTITUTION_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] })),
          ]}
          onChange={(next) => setKind(next as InstitutionKind | '')}
        />
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            navigator.clipboard.writeText(introduction(business)).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          <Copy aria-hidden className="h-4 w-4" />
          {tr('העתקת נוסח היכרות')}
        </Button>
      </div>
      <p dir="auto" className="rounded-lg bg-surface-muted p-3 text-sm text-ink-muted">
        {introduction(business)}
      </p>
      <p className="text-xs text-ink-muted">
        {tr(
          'שולחים בעצמכם, למוסד אחד בכל פעם. אין לשלוח פרסומת למי שלא הסכים לקבל אותה. מקור הנתונים: משרד החינוך, data.gov.il.',
        )}
      </p>
      {km > 0 && (
        <p className="text-xs text-ink-muted">{tr('המרחק משוער, בקו אווירי ממרכז העיר.')}</p>
      )}
      <p role="status" className="text-xs text-ink-muted">
        {tr('מוסדות שנמצאו')}: {first.total}
      </p>
      {copied === true && <Alert tone="success">{tr('הנוסח הועתק')}</Alert>}
      {copied === false && (
        <Alert tone="danger">{tr('ההעתקה נכשלה. סמנו את הטקסט והעתיקו ידנית.')}</Alert>
      )}
      {mark.isError && <Alert tone="danger">{errorMessage(mark.error)}</Alert>}
      {!rows.length ? (
        <EmptyState bare icon={School} title={tr('לא נמצאו מוסדות')} />
      ) : (
        /* The same table as the posts': columns on wide screens, stacked rows on a phone. */
        <div className="-mx-4 border-t border-surface-border sm:-mx-5">
          <table className="block w-full text-sm lg:table lg:table-fixed">
            <thead className="hidden border-b border-surface-border bg-surface-muted text-ink-muted lg:table-header-group">
              <tr>
                {COLUMNS.filter((c) => manage || !c.manage).map(({ label, icon, width }) => (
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
              {rows.map((i) => (
                <Row
                  business={business}
                  key={i.id}
                  institution={i}
                  manage={manage}
                  busy={mark.isPending}
                  onSave={(contacted, note) => mark.mutate({ id: i.id, contacted, note })}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hasNextPage && (
        <div ref={more} className="flex justify-center">
          <Button variant="ghost" size="sm" disabled={isFetching} onClick={() => fetchNextPage()}>
            {isFetching ? tr('טוענים…') : tr('טעינת עוד')}
          </Button>
        </div>
      )}
    </div>
  );
}

function Row({
  business,
  institution,
  manage,
  busy,
  onSave,
}: {
  business: Business;
  institution: OutreachInstitution;
  manage: boolean;
  busy: boolean;
  onSave: (contacted: boolean, note: string) => void;
}) {
  const [note, setNote] = useState(institution.note);
  const contacted = institution.contactedAt !== null;
  const [open, setOpen] = useState(false);
  const hasContacts = Boolean(institution.phone || institution.email || institution.website);
  const tint = contacted ? 'bg-success-50' : 'hover:bg-surface-muted';
  return (
    <>
      {/* A click anywhere on the row opens it; the name stays the control for the keyboard. */}
      <tr
        onClick={(e) => {
          // The note and the buttons keep their own clicks, and selecting text is not a click.
          if ((e.target as Element).closest('a, button, input')) return;
          if (window.getSelection()?.toString()) return;
          setOpen((v) => !v);
        }}
        className={cn(
          'flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 lg:table-row lg:p-0',
          tint,
        )}
      >
        <td className={cn('w-full lg:ps-5', CELL)}>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex items-start gap-1.5 rounded text-start font-medium text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
          >
            <ChevronDown
              aria-hidden
              className={cn('mt-0.5 h-4 w-4 shrink-0 text-ink-subtle', open && 'rotate-180')}
            />
            <span dir="auto">{institution.name}</span>
          </button>
        </td>
        <td className={cn('text-ink-muted', CELL)}>{KIND_LABELS[institution.kind]}</td>
        <td className={cn('text-ink-muted', CELL)}>{institution.town}</td>
        <td className={cn('text-ink-muted', CELL)}>
          {institution.distanceKm !== null && `${institution.distanceKm} ${tr('ק"מ')}`}
        </td>
        <td className={cn('text-ink-muted', CELL)}>
          {hasContacts ? (
            <span className="inline-block rounded-md bg-surface-muted px-1.5 text-xs font-medium text-brand-700">
              {tr('יש פרטי קשר')}
            </span>
          ) : (
            <span className="text-xs text-ink-subtle">{tr('אין')}</span>
          )}
        </td>
        {manage && (
          <>
            <td className={cn('w-full', CELL)}>
              <input
                aria-label={`${tr('הערה')}: ${institution.name}`}
                value={note}
                maxLength={OUTREACH_NOTE_MAX}
                placeholder={tr('טלפון, מייל או הערה')}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => note.trim() !== institution.note && onSave(contacted, note)}
                className={cn(inputClasses(false), 'h-8 w-full text-sm')}
              />
            </td>
            <td className={cn('w-full', CELL)}>
              <Button
                variant="secondary"
                size="sm"
                aria-pressed={contacted}
                disabled={busy}
                onClick={() => onSave(!contacted, note)}
              >
                <Check aria-hidden className="h-4 w-4" />
                {tr('פנינו')}
              </Button>
              {institution.contactedAt && (
                <span className="ms-2 text-xs text-ink-muted lg:ms-0 lg:mt-1 lg:block">
                  {new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium' }).format(
                    new Date(institution.contactedAt),
                  )}
                </span>
              )}
            </td>
          </>
        )}
      </tr>
      {open && (
        <tr className="block lg:table-row">
          <td
            colSpan={manage ? 7 : 5}
            className="block bg-surface-muted px-4 py-3 lg:table-cell lg:ps-5"
          >
            {/* Two cards of one height: the details at the start (right in Hebrew), the message beside them. */}
            <div className="grid gap-3 py-1 lg:grid-cols-[20rem_minmax(0,1fr)]">
              <section className={CARD} aria-label={`${tr('פרטי קשר')}: ${institution.name}`}>
                <h3 className={CARD_TITLE}>
                  <Phone aria-hidden className="h-4 w-4 text-emerald-600" />
                  {tr('פרטי קשר')}
                </h3>
                <Contacts institution={institution} />
              </section>
              {/* Only where there is an address to send to. */}
              {institution.email && (
                <section className={CARD}>
                  <h3 className={CARD_TITLE}>
                    <Mail aria-hidden className="h-4 w-4 text-sky-500" />
                    {tr('שליחת הודעה')}
                  </h3>
                  <SendBox business={business} institution={institution} />
                </section>
              )}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function Contacts({ institution }: { institution: OutreachInstitution }) {
  const { phone, email, website, contactSource } = institution;
  if (!phone && !email && !website) {
    return <p className="text-sm text-ink-muted">{tr('עדיין אין לנו פרטי קשר')}</p>;
  }
  const link = 'text-brand-700 hover:underline';
  const items: { label: string; icon: LucideIcon; shown: string | null; href: string }[] = [
    { label: tr('טלפון'), icon: Phone, shown: phone, href: `tel:${phone}` },
    { label: tr('מייל'), icon: Mail, shown: email, href: `mailto:${email}` },
    { label: tr('אתר'), icon: Globe, shown: website && tr('לאתר המוסד'), href: website ?? '' },
  ];
  return (
    <>
      <dl className="divide-y divide-surface-border text-sm">
        {items.map(
          ({ label, icon: Icon, shown, href }) =>
            shown && (
              <div key={label} className="flex items-center gap-2 py-2">
                <Icon aria-hidden className="h-4 w-4 shrink-0 text-ink-subtle" />
                <dt className="w-12 shrink-0 text-ink-muted">{label}</dt>
                <dd className="min-w-0 break-all">
                  <a
                    href={href}
                    dir="auto"
                    className={link}
                    {...(href.startsWith('http') && {
                      target: '_blank',
                      rel: 'noopener noreferrer nofollow',
                    })}
                  >
                    {shown}
                  </a>
                </dd>
              </div>
            ),
        )}
      </dl>
      {contactSource && (
        <p className="mt-2 text-xs text-ink-muted">
          <a href={contactSource} target="_blank" rel="noopener noreferrer" className={link}>
            {tr('מקור הפרטים')}
          </a>
          {' · '}
          {tr('כדאי לאמת לפני פנייה')}
        </p>
      )}
    </>
  );
}
