import {
  can,
  formatIsraeliPhone,
  INSTITUTION_KINDS,
  OUTREACH_NOTE_MAX,
  OUTREACH_MAX_KM,
  type Business,
  type InstitutionKind,
  type OutreachInstitution,
} from '@simplecatch/shared';
import { Check, ChevronDown, Copy, School } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, EmptyState, SelectMenu, Spinner } from '../../components/ui';
import { inputClasses } from '../../components/ui/Field';
import { intlLocale, tr } from '../../i18n';
import { cn } from '../../lib/cn';
import { errorMessage } from '../auth/serverErrors';
import { useMarkOutreach, useOutreach } from './api';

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

/** An introduction that asks permission, not an advert; in the business's language (D-142). */
function introduction({ name, phone, language }: Business) {
  const number = phone ? formatIsraeliPhone(phone) : null;
  return language === 'en'
    ? `Hello, we're ${name}, a local business. May we send you a few details about what we do?${number ? ` You can reach us at ${number}.` : ''} Thank you.`
    : `שלום, אנחנו ${name}, עסק מהאזור. אפשר לשלוח לכם כמה פרטים על מה שאנחנו עושים?${number ? ` אפשר לחזור אלינו: ${number}.` : ''} תודה.`;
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
        {/* Over a hundred towns: typing finds one. */}
        <SelectMenu
          label={tr('עיר')}
          searchable
          compact
          className="w-56"
          value={town ?? first.town ?? ''}
          options={first.towns.map((t) => ({ value: t, label: t }))}
          onChange={(next) => {
            setTown(next);
            rememberTown(townKey, next);
          }}
        />
        <label className="text-sm text-ink-muted">
          <span className="block">
            {tr('רדיוס')}: <span className="font-medium text-ink">{radiusLabel(km)}</span>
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
            className="h-9 w-56 accent-brand-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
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
        <ul className="divide-y divide-surface-border border-y border-surface-border">
          {rows.map((i) => (
            <Row
              key={i.id}
              institution={i}
              manage={manage}
              busy={mark.isPending}
              onSave={(contacted, note) => mark.mutate({ id: i.id, contacted, note })}
            />
          ))}
        </ul>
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
  institution,
  manage,
  busy,
  onSave,
}: {
  institution: OutreachInstitution;
  manage: boolean;
  busy: boolean;
  onSave: (contacted: boolean, note: string) => void;
}) {
  const [note, setNote] = useState(institution.note);
  const contacted = institution.contactedAt !== null;
  const [open, setOpen] = useState(false);
  return (
    <li className={cn('flex flex-wrap items-center gap-3 px-3 py-2', contacted && 'bg-success-50')}>
      {/* The name's side of the row opens the details; the fields beside it keep their own clicks. */}
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex min-w-48 flex-1 items-center gap-2 rounded text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"
      >
        <ChevronDown
          aria-hidden
          className={cn('h-4 w-4 shrink-0 text-ink-subtle', open && 'rotate-180')}
        />
        <span>
          <span dir="auto" className="block text-sm font-medium text-ink">
            {institution.name}
          </span>
          {(institution.phone || institution.email || institution.website) && (
            <span className="me-1.5 inline-block rounded-md bg-surface-muted px-1.5 text-xs font-medium text-brand-700">
              {tr('יש פרטי קשר')}
            </span>
          )}
          <span className="text-xs text-ink-muted">
            {KIND_LABELS[institution.kind]}
            {` · ${institution.town}`}
            {institution.distanceKm !== null && ` · ${institution.distanceKm} ${tr('ק"מ')}`}
            {institution.contactedAt &&
              ` · ${tr('פנינו')} ${new Intl.DateTimeFormat(intlLocale(), { dateStyle: 'medium' }).format(new Date(institution.contactedAt))}`}
          </span>
        </span>
      </button>
      {manage && (
        <>
          <input
            aria-label={`${tr('הערה')}: ${institution.name}`}
            value={note}
            maxLength={OUTREACH_NOTE_MAX}
            placeholder={tr('טלפון, מייל או הערה')}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => note.trim() !== institution.note && onSave(contacted, note)}
            className={cn(inputClasses(false), 'h-9 w-56 text-sm')}
          />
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
        </>
      )}
      {open && <Contacts institution={institution} />}
    </li>
  );
}

function Contacts({ institution }: { institution: OutreachInstitution }) {
  const { phone, email, website, contactSource } = institution;
  if (!phone && !email && !website) {
    return <p className="w-full ps-6 text-sm text-ink-muted">{tr('עדיין אין לנו פרטי קשר')}</p>;
  }
  const link = 'text-brand-700 hover:underline';
  const items = [
    { label: tr('טלפון'), shown: phone, href: `tel:${phone}` },
    { label: tr('מייל'), shown: email, href: `mailto:${email}` },
    { label: tr('אתר'), shown: website && tr('לאתר המוסד'), href: website ?? '' },
  ];
  return (
    <dl className="w-full space-y-1 ps-6 text-sm">
      {items.map(
        ({ label, shown, href }) =>
          shown && (
            <div key={label} className="flex gap-2">
              <dt className="w-14 shrink-0 text-ink-muted">{label}</dt>
              <dd>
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
      {contactSource && (
        <div className="text-xs text-ink-muted">
          <a href={contactSource} target="_blank" rel="noopener noreferrer" className={link}>
            {tr('מקור הפרטים')}
          </a>
          {' · '}
          {tr('כדאי לאמת לפני פנייה')}
        </div>
      )}
    </dl>
  );
}
