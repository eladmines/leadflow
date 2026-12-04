import {
  can,
  FONT_KEYS,
  FONTS,
  newPage,
  newSection,
  type PagePresetKey,
  PALETTE_KEYS,
  PALETTES,
  resolvePalette,
  renderSitePage,
  SECTION_TYPES,
  sectionTypeLabels,
  SITE_LIMITS,
  type Section,
  type SectionType,
  type Site,
} from '@simplecatch/shared';
import {
  Globe,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CircleAlert,
  Cloud,
  ExternalLink,
  History,
  Eye,
  EyeOff,
  Loader2,
  Monitor,
  Plus,
  Settings2,
  Smartphone,
  X,
} from 'lucide-react';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Alert, Button, Field, Select, Textarea } from '../../components/ui';
import { cn } from '../../lib/cn';
import { useCurrentBusiness } from '../shell/CurrentBusiness';
import { ImageField } from '../media/ImageField';
import { useMediaMap } from '../media/api';
import { siteBusinessInfo } from './api';
import { useServices } from '../appointments/api';
import { EditablePreview } from './EditablePreview';
import { setSectionField } from './fieldPath';
import { onAllPages, onPage, sectionsOf, type PageId } from './pages';
import { PagesBar } from './PagesBar';
import { CustomColors } from './CustomColors';
import { SectionsMenu } from './SectionsMenu';
import { useMediaQuery } from '../../lib/useMediaQuery';
import {
  buttonStyleOptions,
  SectionInspector,
  titleColorOptions,
  titleSizeOptions,
} from './SectionInspector';
import { BusinessDetailsDialog } from './BusinessDetailsDialog';
import { MediaPicker } from '../media/MediaPicker';
import { PreviewFrame } from './PreviewFrame';
import { PublishDialog } from './PublishDialog';
import { VersionsDialog } from './VersionsDialog';
import { SiteOptionsDialog } from './SiteOptionsDialog';
import { SectionForm } from './SectionForm';
import { useDraftAutosave, type Draft, type SaveState } from './useDraftAutosave';
import { tr } from '../../i18n';
import { useConfirm } from '../../components/ui/ConfirmDialog';

type Tab = 'sections' | 'design' | 'seo';

const newId = () => `s${Math.random().toString(36).slice(2, 10)}`;
const iconBtn =
  'flex h-8 w-8 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-sunken hover:text-ink disabled:opacity-30 disabled:hover:bg-transparent';

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  const map: Record<SaveState, { icon: typeof Cloud; text: string; className: string }> = {
    saved: { icon: Cloud, text: tr('כל השינויים נשמרו'), className: 'text-ink-muted' },
    pending: { icon: Loader2, text: tr('שומר…'), className: 'text-ink-muted' },
    saving: { icon: Loader2, text: tr('שומר…'), className: 'text-ink-muted' },
    error: { icon: CircleAlert, text: tr('השמירה נכשלה'), className: 'text-danger-600' },
    conflict: { icon: CircleAlert, text: tr('נערך בחלון אחר'), className: 'text-danger-600' },
  };
  const { icon: Icon, text, className } = map[state];
  return (
    <span role="status" className={cn('inline-flex items-center gap-1.5 text-sm', className)}>
      <Icon
        aria-hidden
        className={cn('h-4 w-4', (state === 'saving' || state === 'pending') && 'animate-spin')}
      />
      {text}
      {state === 'error' && (
        <button type="button" onClick={onRetry} className="font-medium underline">
          {tr('נסו שוב')}
        </button>
      )}
    </span>
  );
}

export function SiteEditor({
  site,
  initialDraft,
  onReplaced,
}: {
  site: Site;
  initialDraft?: Draft;
  /** The server replaced the draft (template change, D-095): reload the editor from it. */
  onReplaced?: () => void;
}) {
  const business = useCurrentBusiness();
  const editable = can(business.role, 'site.edit');
  const canPublish = can(business.role, 'site.publish');
  const [publishOpen, setPublishOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(
    initialDraft ?? {
      templateKey: site.templateKey,
      theme: site.theme,
      seo: site.seo,
      sections: site.sections,
      pages: site.pages,
    },
  );
  // New sections and pages start in the site's language (D-142).
  const language = draft.theme.language;
  // The page being edited: '' = home, otherwise an extra page's id (D-081).
  const [pageId, setPageId] = useState<PageId>('');
  const { state, retry, revision } = useDraftAutosave(business.id, site, draft);
  const live = site.published;
  const unpublishedChanges = live !== null && (live.revision !== revision() || state !== 'saved');
  const [tab, setTab] = useState<Tab>('sections');
  // Desktop: the page gets the full width; the settings panel opens on demand (D-072).
  // Below `lg` the panel is always shown (it's the main way to edit on a phone).
  const [panelOpen, setPanelOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [adding, setAdding] = useState<SectionType>('services');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const services = useServices(business.id).data;
  const info = useMemo(
    () => ({
      ...siteBusinessInfo(business),
      // The appointment request offers the active services (as on the published site).
      services: (services ?? []).filter((x) => x.active).map(({ id, name }) => ({ id, name })),
    }),
    [business, services],
  );
  const deferred = useDeferredValue(draft);
  const media = useMediaMap(business.id);
  const html = useMemo(
    () =>
      renderSitePage(deferred, info, media, {
        editor: editable,
        page: deferred.pages.find((p) => p.id === pageId)?.slug,
      }),
    [deferred, info, media, editable, pageId],
  );
  const sections = sectionsOf(draft, pageId);
  const currentPage = draft.pages.find((p) => p.id === pageId);
  /** Google title/description of the page being edited. */
  const seo = currentPage ? currentPage.seo : draft.seo;
  const setSeo = (patch: Partial<Draft['seo']>) =>
    setDraft((d) =>
      currentPage
        ? {
            ...d,
            pages: d.pages.map((p) =>
              p.id === pageId ? { ...p, seo: { ...p.seo, ...patch } } : p,
            ),
          }
        : { ...d, seo: { ...d.seo, ...patch } },
    );
  const setSections = (fn: (s: Section[]) => Section[]) => setDraft((d) => onPage(d, pageId, fn));
  const goToPage = (id: PageId) => {
    setPageId(id);
    setSelected(null);
    setConfirmDelete(false);
  };
  /** Links clicked in the preview (`/about`, `/`) switch the page being edited. */
  const navigate = useCallback(
    (slug: string) => {
      const target = draft.pages.find((p) => p.slug === slug);
      goToPage(target?.id ?? '');
    },
    [draft.pages],
  );
  const addPage = (
    preset: PagePresetKey,
    opts: { title: string; slug: string; inMenu: boolean },
  ) => {
    const page = {
      ...newPage(
        preset,
        newId(),
        newId,
        draft.pages.map((p) => p.slug),
        draft.sections,
        language,
      ),
      ...opts,
    };
    setDraft((d) => ({ ...d, pages: [...d.pages, page] }));
    goToPage(page.id);
    setOutOfMenu(page.inMenu ? null : page.id);
  };
  /** A just-added page that isn't in the site menu (e.g. a landing page), to say so (D-087). */
  const [outOfMenu, setOutOfMenu] = useState<string | null>(null);
  const outOfMenuPage = draft.pages.find((p) => p.id === outOfMenu && !p.inMenu);

  const update = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const updateSection = (id: string, patch: Partial<Section>) =>
    setDraft((d) =>
      onAllPages(d, (ss) => ss.map((s) => (s.id === id ? ({ ...s, ...patch } as Section) : s))),
    );
  const move = (i: number, dir: -1 | 1) =>
    setSections((ss) => {
      const next = [...ss];
      [next[i], next[i + dir]] = [next[i + dir]!, next[i]!];
      return next;
    });
  const current = sections.find((s) => s.id === selected);
  const select = useCallback((id: string) => {
    setDesignOpen(false);
    setSelected(id);
    setConfirmDelete(false);
  }, []);
  const moveById = (id: string, dir: -1 | 1) => {
    const i = sections.findIndex((s) => s.id === id);
    if (i + dir >= 0 && i + dir < sections.length) move(i, dir);
  };
  const setField = useCallback(
    (id: string, path: string, value: string | null) =>
      setDraft((d) => {
        // The logo is chosen by clicking it on the page (D-076).
        if (id === '$theme' && path === 'logoAssetId') {
          return { ...d, theme: { ...d.theme, logoAssetId: value } };
        }
        // Fixed button wording lives on the theme (D-075).
        if (id === '$theme' && path.startsWith('labels.')) {
          const key = path.slice('labels.'.length);
          return { ...d, theme: { ...d.theme, labels: { ...d.theme.labels, [key]: value ?? '' } } };
        }
        return onAllPages(d, (ss) =>
          ss.map((s) =>
            s.id !== id
              ? s
              : value === null
                ? ({ ...s, [path]: null } as Section)
                : setSectionField(s, path, value),
          ),
        );
      }),
    [],
  );
  const [bizOpen, setBizOpen] = useState(false);
  const [imagePick, setImagePick] = useState<{ id: string; path: string } | null>(null);
  /** On-page list controls (D-072): add a blank item, move one, or delete it. */
  const runItemAction = (id: string, action: 'add' | 'up' | 'down' | 'del', n: number) =>
    setDraft((d) =>
      onAllPages(d, (ss) =>
        ss.map((s) => {
          if (s.id !== id || !('items' in s)) return s;
          const items = [...(s.items as Record<string, unknown>[])];
          if (action === 'add') {
            const template = (
              newSection(s.type, s.id, d.theme.language) as { items?: Record<string, unknown>[] }
            ).items?.[0];
            if (!template || items.length >= SITE_LIMITS.items) return s;
            items.push(Object.fromEntries(Object.keys(template).map((k) => [k, ''])));
          } else if (action === 'del') {
            items.splice(n, 1);
          } else {
            const j = action === 'up' ? n - 1 : n + 1;
            if (j < 0 || j >= items.length) return s;
            [items[n], items[j]] = [items[j]!, items[n]!];
          }
          return { ...s, items } as Section;
        }),
      ),
    );
  const { ask, dialog: confirmDialog } = useConfirm();
  const itemAction: typeof runItemAction = (id, action, n) => {
    if (action !== 'del') return runItemAction(id, action, n);
    ask({ title: tr('למחוק את הפריט?'), onConfirm: () => runItemAction(id, action, n) });
  };
  /** Adds a section at the end of the current page and opens it. */
  const addSectionAtEnd = (type: SectionType) => {
    const added = newSection(type, newId(), language);
    setSections((ss) => [...ss, added]);
    select(added.id);
  };
  /** A copy right after the original (fresh id), opened for editing. */
  const duplicate = (id: string) => {
    const copy = { ...structuredClone(sections.find((x) => x.id === id)!), id: newId() };
    setSections((ss) => {
      const i = ss.findIndex((x) => x.id === id);
      const next = [...ss];
      next.splice(i + 1, 0, copy);
      return next;
    });
    select(copy.id);
  };
  const styleOf = (id: string) =>
    [...draft.sections, ...draft.pages.flatMap((p) => p.sections)].find((x) => x.id === id);
  const setStyle = (id: string, patch: NonNullable<Section['style']>) => {
    const s = styleOf(id);
    if (s) updateSection(id, { style: { ...s.style, ...patch } } as Partial<Section>);
  };
  /** The small toolbar above a title or button being typed (D-082). */
  const textTools = (id: string, path: string, done: () => void) => {
    const s = styleOf(id);
    if (!s) return null;
    const pick = (fn: () => void) => () => {
      fn();
      done();
    };
    const chip = (pressed: boolean, label: string, onClick: () => void) => (
      <button
        key={label}
        type="button"
        aria-pressed={pressed}
        onClick={pick(onClick)}
        className={cn(
          'rounded-lg px-2 py-1 text-xs',
          pressed ? 'bg-white text-ink' : 'text-white/85 hover:bg-white/15',
        )}
      >
        {label}
      </button>
    );
    const sep = <span aria-hidden className="mx-0.5 h-4 w-px bg-white/25" />;
    if (path === 'title') {
      return (
        <>
          {titleColorOptions.map((o) =>
            chip((s.style?.titleColor ?? 'ink') === o.value, o.label, () =>
              setStyle(id, { titleColor: o.value }),
            ),
          )}
          {sep}
          {titleSizeOptions.map((o) =>
            chip((s.style?.titleSize ?? 'normal') === o.value, tr('כותרת {0}', o.label), () =>
              setStyle(id, { titleSize: o.value }),
            ),
          )}
        </>
      );
    }
    if (path === 'buttonLabel') {
      return (
        <>
          {buttonStyleOptions.map((o) =>
            chip((s.style?.button ?? 'solid') === o.value, tr('כפתור {0}', o.label), () =>
              setStyle(id, { button: o.value }),
            ),
          )}
          {s.type === 'hero' && (
            <>
              {sep}
              {chip(s.buttonAction === 'call', tr('חיוג לעסק'), () =>
                updateSection(id, { buttonAction: 'call' } as Partial<Section>),
              )}
              {chip(s.buttonAction === 'contact', tr('מעבר לטופס'), () =>
                updateSection(id, { buttonAction: 'contact' } as Partial<Section>),
              )}
            </>
          )}
        </>
      );
    }
    return null;
  };
  const insertAfter = (afterId: string, type: SectionType) => {
    const s = newSection(type, newId(), language);
    setSections((ss) => {
      const i = ss.findIndex((x) => x.id === afterId);
      const next = [...ss];
      next.splice(i + 1, 0, s);
      return next;
    });
    select(s.id);
  };

  /** Site-wide design: logo, palette and font (the panel tab and the window from the logo). */
  const renderDesign = (prefix: string) => (
    <>
      <ImageField
        label={tr('לוגו')}
        hint={tr('מוצג בראש האתר ליד שם העסק. עדיף לוגו על רקע שקוף או לבן.')}
        value={draft.theme.logoAssetId}
        onChange={(logoAssetId) => update({ theme: { ...draft.theme, logoAssetId } })}
      />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-sm font-medium text-ink">{tr('צבעים')}</legend>
        <div className="grid grid-cols-2 gap-2">
          {PALETTE_KEYS.map((k) => (
            <label
              key={k}
              className={cn(
                'flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500',
                draft.theme.palette === k && !draft.theme.custom
                  ? 'border-brand-500 bg-brand-50'
                  : 'border-surface-border hover:bg-surface-muted',
              )}
            >
              <input
                type="radio"
                name={`${prefix}palette`}
                value={k}
                checked={draft.theme.palette === k && !draft.theme.custom}
                onChange={() => update({ theme: { ...draft.theme, palette: k, custom: null } })}
                className="sr-only"
              />
              <span aria-hidden className="flex">
                <span
                  className="h-5 w-5 rounded-full ring-2 ring-white"
                  style={{ background: PALETTES[k].primary }}
                />
                <span
                  className="-ms-1.5 h-5 w-5 rounded-full ring-2 ring-white"
                  style={{ background: PALETTES[k].accent }}
                />
              </span>
              {tr(PALETTES[k].label)}
            </label>
          ))}
          <label
            className={cn(
              'flex cursor-pointer items-center gap-2 rounded-xl border p-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500',
              draft.theme.custom
                ? 'border-brand-500 bg-brand-50'
                : 'border-surface-border hover:bg-surface-muted',
            )}
          >
            <input
              type="radio"
              name={`${prefix}palette`}
              checked={Boolean(draft.theme.custom)}
              onChange={() => {
                const p = resolvePalette(draft.theme);
                update({
                  theme: { ...draft.theme, custom: { primary: p.primary, accent: p.accent } },
                });
              }}
              className="sr-only"
            />
            <span
              aria-hidden
              className="h-5 w-5 rounded-full ring-2 ring-white"
              style={{
                background: 'conic-gradient(#ef4444,#f59e0b,#22c55e,#3b82f6,#a855f7,#ef4444)',
              }}
            />
            {tr('מותאם אישית')}
          </label>
        </div>
        {draft.theme.custom && (
          <CustomColors
            value={draft.theme.custom}
            onChange={(custom) => update({ theme: { ...draft.theme, custom } })}
          />
        )}
      </fieldset>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">{tr('גופן')}</legend>
        {FONT_KEYS.map((k) => (
          <label
            key={k}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-500',
              draft.theme.font === k
                ? 'border-brand-500 bg-brand-50'
                : 'border-surface-border hover:bg-surface-muted',
            )}
          >
            <input
              type="radio"
              name={`${prefix}font`}
              value={k}
              checked={draft.theme.font === k}
              onChange={() => update({ theme: { ...draft.theme, font: k } })}
              className="accent-brand-600"
            />
            {tr(FONTS[k].label)}
          </label>
        ))}
      </fieldset>
    </>
  );
  const [designOpen, setDesignOpen] = useState(false);
  // The section/design window is desktop-only; phones keep using the panel (one form at a time).
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  const tabs: { key: Tab; label: string }[] = [
    { key: 'sections', label: tr('מקטעים') },
    { key: 'design', label: tr('עיצוב') },
    { key: 'seo', label: tr('גוגל') },
  ];

  return (
    // No overflow-hidden here: it would stop the settings panel from sticking.
    <section
      aria-label={tr('האתר שלי')}
      className="rounded-2xl border border-surface-border bg-surface shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border p-3 sm:px-4">
        <div className="flex items-start gap-2">
          <span aria-hidden className="flex h-7 shrink-0 items-center text-sky-500">
            <Globe className="h-5 w-5" />
          </span>
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-lg font-semibold tracking-tight text-ink">{tr('האתר שלי')}</h1>
              <span
                className={cn(
                  'rounded-md border border-surface-border px-1.5 py-0.5 text-xs font-medium',
                  !live && 'bg-surface-sunken text-ink-muted',
                  live && !unpublishedChanges && 'bg-success-50 text-success-600',
                  live && unpublishedChanges && 'bg-accent-50 text-accent-700',
                )}
              >
                {!live
                  ? tr('טיוטה · לא פורסם')
                  : unpublishedChanges
                    ? tr('באוויר · יש שינויים שלא פורסמו')
                    : tr('באוויר')}
              </span>
            </div>
            {live && site.publicUrl ? (
              <a
                href={site.publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-brand-700 hover:underline"
              >
                <bdi dir="ltr">{site.publicUrl.replace(/^https?:\/\//, '')}</bdi>
                <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                <span className="sr-only">{tr('(נפתח בחלון חדש)')}</span>
              </a>
            ) : (
              <p className="text-sm text-ink-muted">
                {tr('עורכים את הטיוטה. האתר יעלה לאוויר רק אחרי פרסום.')}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable && <SaveIndicator state={state} onRetry={retry} />}
          {live !== null || canPublish ? (
            <Button variant="ghost" onClick={() => setHistoryOpen(true)}>
              <History aria-hidden className="h-4 w-4" />
              {tr('היסטוריה')}
            </Button>
          ) : null}
          {editable && canPublish && (
            <Button variant="ghost" onClick={() => setOptionsOpen(true)}>
              <Settings2 aria-hidden className="h-4 w-4" />
              {tr('אפשרויות')}
            </Button>
          )}
          {canPublish && (
            <Button onClick={() => setPublishOpen(true)}>
              {live ? tr('פרסום השינויים') : tr('פרסום האתר')}
            </Button>
          )}
        </div>
      </div>

      {/* Flush on a computer: padding would squeeze the preview into the site's phone layout. */}
      <div className="flex flex-col gap-4 p-3 lg:p-0">
        {state === 'conflict' && (
          <Alert tone="danger" title={tr('האתר נערך בחלון אחר')}>
            {tr('כדי לא לדרוס שינויים, השמירה האוטומטית הופסקה.')}{' '}
            <button
              type="button"
              className="font-medium underline"
              onClick={() => window.location.reload()}
            >
              {tr('טעינה מחדש')}
            </button>
          </Alert>
        )}
        {!editable && (
          <Alert tone="info">
            {tr('רק בעל/ת העסק יכול/ה לערוך את האתר. כאן אפשר לצפות בטיוטה.')}
          </Alert>
        )}

        {canPublish && (
          <PublishDialog
            open={publishOpen}
            onOpenChange={setPublishOpen}
            site={site}
            businessId={business.id}
            saveState={state}
            revision={revision}
          />
        )}
        {editable && <BusinessDetailsDialog open={bizOpen} onOpenChange={setBizOpen} />}
        {editable && (
          <MediaPicker
            open={imagePick !== null}
            onOpenChange={(open) => !open && setImagePick(null)}
            title={tr('בחירת תמונה')}
            onSelect={(asset) => {
              if (imagePick) setField(imagePick.id, imagePick.path, asset.id);
              setImagePick(null);
            }}
          />
        )}
        {editable && canPublish && (
          <SiteOptionsDialog
            open={optionsOpen}
            onOpenChange={setOptionsOpen}
            site={site}
            businessId={business.id}
            saving={state !== 'saved'}
            revision={revision}
            onReplaced={() => onReplaced?.()}
          />
        )}
        <VersionsDialog
          open={historyOpen}
          onOpenChange={setHistoryOpen}
          site={site}
          businessId={business.id}
          canPublish={canPublish}
        />

        <div className={cn('grid gap-5', panelOpen && 'lg:grid-cols-[340px_minmax(0,1fr)]')}>
          {/* Phones edit through this panel; on a computer everything is on the page (D-084). */}
          {editable && (!isDesktop || panelOpen) && (
            <aside
              aria-label={tr('הגדרות האתר')}
              className={cn(
                'flex max-h-none flex-col rounded-3xl border border-surface-border bg-surface shadow-card lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)]',
                !panelOpen && 'lg:hidden',
              )}
            >
              <div className="hidden items-center justify-between border-b border-surface-border px-4 py-2.5 lg:flex">
                <span className="text-sm font-semibold text-ink">{tr('הגדרות')}</span>
                <button
                  type="button"
                  aria-label={tr('סגירת ההגדרות')}
                  onClick={() => {
                    setPanelOpen(false);
                    setSelected(null);
                  }}
                  className={iconBtn}
                >
                  <X aria-hidden className="h-4 w-4" />
                </button>
              </div>
              {!current && (
                <div
                  role="tablist"
                  aria-label={tr('עריכת האתר')}
                  className="flex gap-1 border-b border-surface-border p-2"
                >
                  {tabs.map((t) => (
                    <button
                      key={t.key}
                      role="tab"
                      id={`tab-${t.key}`}
                      aria-selected={tab === t.key}
                      aria-controls={`panel-${t.key}`}
                      onClick={() => setTab(t.key)}
                      className={cn(
                        'flex-1 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                        tab === t.key
                          ? 'bg-brand-50 text-brand-800'
                          : 'text-ink-muted hover:bg-surface-sunken',
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4">
                {current ? (
                  <div className="flex flex-col gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setSelected(null);
                        setConfirmDelete(false);
                      }}
                      className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-brand-700 hover:underline"
                    >
                      <ArrowRight aria-hidden className="h-4 w-4 ltr:rotate-180" />
                      {tr('כל המקטעים')}
                    </button>
                    <h2 className="text-lg font-semibold text-ink">
                      {tr(sectionTypeLabels[current.type])}
                    </h2>
                    <SectionForm section={current} onChange={(p) => updateSection(current.id, p)} />
                    <div className="border-t border-surface-border pt-4">
                      {confirmDelete ? (
                        <div
                          className="flex flex-wrap items-center gap-2"
                          role="group"
                          aria-label={tr('אישור מחיקה')}
                        >
                          <span className="text-sm text-ink">{tr('למחוק את המקטע?')}</span>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() => {
                              setSections((ss) => ss.filter((s) => s.id !== current.id));
                              setSelected(null);
                              setConfirmDelete(false);
                            }}
                          >
                            {tr('מחיקה')}
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>
                            {tr('ביטול')}
                          </Button>
                        </div>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                          {tr('מחיקת המקטע')}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : tab === 'sections' ? (
                  <div
                    id="panel-sections"
                    role="tabpanel"
                    aria-labelledby="tab-sections"
                    className="flex flex-col gap-4"
                  >
                    <p className="rounded-2xl bg-brand-50 px-3 py-2.5 text-sm text-brand-800">
                      {tr(
                        'אפשר ללחוץ על כל חלק באתר שבתצוגה המקדימה כדי לערוך, להזיז או להסתיר אותו.',
                      )}
                    </p>
                    <ol aria-label={tr('מקטעי האתר')} className="flex flex-col gap-2">
                      {sections.map((s, i) => (
                        <li
                          key={s.id}
                          className={cn(
                            'flex items-center gap-1 rounded-2xl border border-surface-border p-1.5 ps-3',
                            !s.visible && 'bg-surface-muted',
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelected(s.id)}
                            className="flex min-w-0 flex-1 flex-col items-start rounded-lg py-1 text-start"
                          >
                            <span
                              className={cn(
                                'text-sm font-medium',
                                s.visible ? 'text-ink' : 'text-ink-subtle',
                              )}
                            >
                              {tr(sectionTypeLabels[s.type])}
                            </span>
                            <span className="w-full truncate text-xs text-ink-muted">
                              {s.title || tr('ללא כותרת')}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={iconBtn}
                            aria-pressed={!s.visible}
                            aria-label={
                              s.visible
                                ? tr('הסתרת {0}', tr(sectionTypeLabels[s.type]))
                                : tr('הצגת {0}', tr(sectionTypeLabels[s.type]))
                            }
                            onClick={() => updateSection(s.id, { visible: !s.visible })}
                          >
                            {s.visible ? (
                              <Eye aria-hidden className="h-4 w-4" />
                            ) : (
                              <EyeOff aria-hidden className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            className={iconBtn}
                            disabled={i === 0}
                            onClick={() => move(i, -1)}
                            aria-label={tr('הזזת {0} למעלה', tr(sectionTypeLabels[s.type]))}
                          >
                            <ArrowUp aria-hidden className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            className={iconBtn}
                            disabled={i === sections.length - 1}
                            onClick={() => move(i, 1)}
                            aria-label={tr('הזזת {0} למטה', tr(sectionTypeLabels[s.type]))}
                          >
                            <ArrowDown aria-hidden className="h-4 w-4" />
                          </button>
                        </li>
                      ))}
                    </ol>
                    {sections.length < SITE_LIMITS.sections && (
                      <div className="flex items-end gap-2 rounded-2xl bg-surface-muted p-3">
                        <div className="flex-1">
                          <Select
                            label={tr('הוספת מקטע')}
                            options={SECTION_TYPES.map((t) => ({
                              value: t,
                              label: tr(sectionTypeLabels[t]),
                            }))}
                            value={adding}
                            onChange={(e) => setAdding(e.target.value as SectionType)}
                          />
                        </div>
                        <Button
                          variant="secondary"
                          onClick={() => {
                            const s = newSection(adding, newId(), language);
                            setSections((ss) => [...ss, s]);
                            setSelected(s.id);
                          }}
                        >
                          <Plus aria-hidden className="h-4 w-4" />
                          {tr('הוספה')}
                        </Button>
                      </div>
                    )}
                  </div>
                ) : tab === 'design' ? (
                  <div
                    id="panel-design"
                    role="tabpanel"
                    aria-labelledby="tab-design"
                    className="flex flex-col gap-6"
                  >
                    {renderDesign('panel-')}
                  </div>
                ) : (
                  <div
                    id="panel-seo"
                    role="tabpanel"
                    aria-labelledby="tab-seo"
                    className="flex flex-col gap-4"
                  >
                    <p className="text-sm text-ink-muted">
                      {tr('כך האתר יופיע בתוצאות החיפוש בגוגל.')}
                    </p>
                    <Field
                      label={tr('כותרת בגוגל')}
                      maxLength={70}
                      hint={`${seo.title.length}/70`}
                      value={seo.title}
                      onChange={(e) => setSeo({ title: e.target.value })}
                    />
                    <Textarea
                      label={tr('תיאור בגוגל')}
                      maxLength={160}
                      hint={`${seo.description.length}/160`}
                      value={seo.description}
                      onChange={(e) => setSeo({ description: e.target.value })}
                    />
                    <div className="rounded-2xl border border-surface-border p-4">
                      <p className="truncate text-base text-[#1a0dab]">
                        {seo.title || business.name}
                      </p>
                      <p className="line-clamp-2 text-sm text-ink-muted">{seo.description}</p>
                    </div>
                  </div>
                )}
              </div>
            </aside>
          )}

          <section aria-label={tr('תצוגה מקדימה')} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              {/* One clear editing toolbar: pages · sections · screen size (D-085). */}
              <div
                role="group"
                aria-label={tr('כלי עריכה')}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-surface-border bg-surface p-1.5 shadow-card"
              >
                <PagesBar
                  language={language}
                  pages={draft.pages}
                  pageId={pageId}
                  editable={editable}
                  onSelect={goToPage}
                  onAdd={addPage}
                  onUpdate={(id, patch) =>
                    setDraft((d) => ({
                      ...d,
                      pages: d.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)),
                    }))
                  }
                  onDelete={(id) => {
                    setDraft((d) => ({ ...d, pages: d.pages.filter((p) => p.id !== id) }));
                    goToPage('');
                  }}
                  seo={seo}
                  onSeo={(next) => setSeo(next)}
                />
                {editable && (
                  <>
                    <span aria-hidden className="hidden h-6 w-px bg-surface-border lg:block" />
                    <SectionsMenu
                      sections={sections}
                      onAdd={addSectionAtEnd}
                      onShow={(id) => updateSection(id, { visible: true })}
                    />
                  </>
                )}
                <div
                  role="group"
                  aria-label={tr('גודל מסך')}
                  className="ms-auto flex rounded-lg bg-surface-sunken p-0.5"
                >
                  {(['desktop', 'mobile'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={device === d}
                      onClick={() => setDevice(d)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm',
                        device === d ? 'bg-surface text-ink shadow-card' : 'text-ink-muted',
                      )}
                    >
                      {d === 'desktop' ? (
                        <Monitor aria-hidden className="h-4 w-4" />
                      ) : (
                        <Smartphone aria-hidden className="h-4 w-4" />
                      )}
                      {d === 'desktop' ? tr('מחשב') : tr('נייד')}
                    </button>
                  ))}
                </div>
              </div>
              {outOfMenuPage && (
                <div
                  role="status"
                  className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-800"
                >
                  <span className="flex-1">
                    {tr('העמוד "')}
                    {outOfMenuPage.title}
                    {tr(
                      '" נוסף, אבל לא מופיע בתפריט האתר (מתאים למבצע או לפרסום: משתפים את הקישור',
                    )}{' '}
                    <bdi dir="ltr">/{outOfMenuPage.slug}</bdi>).
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setDraft((d) => ({
                        ...d,
                        pages: d.pages.map((p) =>
                          p.id === outOfMenuPage.id ? { ...p, inMenu: true } : p,
                        ),
                      }));
                      setOutOfMenu(null);
                    }}
                  >
                    {tr('הוספה לתפריט')}
                  </Button>
                  <button
                    type="button"
                    aria-label={tr('סגירת ההודעה')}
                    onClick={() => setOutOfMenu(null)}
                    className="flex h-7 w-7 items-center justify-center rounded-md hover:bg-brand-100"
                  >
                    <X aria-hidden className="h-4 w-4" />
                  </button>
                </div>
              )}
              {editable && (
                <p className="px-1 text-xs text-ink-muted">
                  {tr(
                    'טיפ: לחצו על טקסט, תמונה או מקטע באתר כדי לערוך אותם. לחיצה על הלוגו פותחת את עיצוב האתר.',
                  )}
                </p>
              )}
            </div>
            {confirmDialog}
            <div className="h-[70vh] min-h-[480px] lg:h-[calc(100vh-12rem)]">
              {editable ? (
                <EditablePreview
                  html={html}
                  device={device}
                  sections={sections}
                  selected={selected}
                  onSelect={select}
                  onMove={moveById}
                  onHide={(id) => updateSection(id, { visible: false })}
                  onInsert={insertAfter}
                  onItem={itemAction}
                  onAddSection={addSectionAtEnd}
                  onBusiness={() => setBizOpen(true)}
                  onNavigate={navigate}
                  onDeselect={() => {
                    setSelected(null);
                    setDesignOpen(false);
                  }}
                  textTools={textTools}
                  onDesign={() => {
                    setSelected(null);
                    setDesignOpen(true);
                  }}
                  inspector={
                    // One place at a time: when the side panel is open, it shows the section.
                    !isDesktop || panelOpen ? null : designOpen ? (
                      <div className="flex flex-col gap-5">
                        <div className="flex items-center justify-between">
                          <h2 className="text-sm font-semibold text-ink">{tr('עיצוב האתר')}</h2>
                          <button
                            type="button"
                            aria-label={tr('סגירה')}
                            onClick={() => setDesignOpen(false)}
                            className="flex h-7 w-7 items-center justify-center rounded-md text-ink-muted hover:bg-surface-sunken"
                          >
                            <X aria-hidden className="h-4 w-4" />
                          </button>
                        </div>
                        {renderDesign('window-')}
                      </div>
                    ) : (
                      current && (
                        <SectionInspector
                          section={current}
                          palette={resolvePalette(draft.theme)}
                          index={sections.findIndex((x) => x.id === current.id)}
                          count={sections.length}
                          onChange={(p) => updateSection(current.id, p)}
                          onMove={(dir) => moveById(current.id, dir)}
                          onHide={() => {
                            updateSection(current.id, { visible: false });
                            setSelected(null);
                          }}
                          onDuplicate={() => duplicate(current.id)}
                          onDelete={() => {
                            setSections((ss) => ss.filter((x) => x.id !== current.id));
                            setSelected(null);
                          }}
                          onClose={() => setSelected(null)}
                        />
                      )
                    )
                  }
                  // Desktop: the section window opens next to the section (D-082); phones use the panel.
                  onSettings={select}
                  onText={setField}
                  onImage={(id, path) => setImagePick({ id, path })}
                />
              ) : (
                <PreviewFrame html={html} title={tr('תצוגה מקדימה של האתר')} device={device} />
              )}
            </div>
          </section>
        </div>
      </div>
    </section>
  );
}
