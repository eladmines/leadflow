import { apiPaths, businessWebPaths, type Business, type Lead } from '@simplecatch/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callsTo,
  choose,
  json,
  me,
  mockApi,
  renderApp,
  testBusiness,
  testStages,
  testUser,
} from '../../test/utils';

afterEach(() => vi.unstubAllGlobals());

const bp = apiPaths.businesses;
const meKey = `GET ${apiPaths.auth.me}`;
const home = businessWebPaths.home(testBusiness.id);
const section = (s: string) => businessWebPaths.section(testBusiness.id, s);
const asRole = (role: Business['role']) => ({
  [`GET ${bp.detail(testBusiness.id)}`]: () => json(200, { business: { ...testBusiness, role } }),
});
/** The always-rendered desktop sidebar (the drawer adds a second one only when open). */
const mainNav = () => screen.getAllByRole('navigation', { name: 'ניווט ראשי' })[0]!;

describe('app shell', () => {
  it('shows the full navigation in the UX-spec order and marks the current page', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(home);
    await screen.findByRole('heading', { name: /(בוקר טוב|צהריים טובים|ערב טוב), דנה/ });
    const links = within(mainNav()).getAllByRole('link');
    // Sections not built yet stay out of the menu (D-131).
    expect(links.map((l) => l.textContent)).toEqual([
      'דשבורד',
      'האתר שלי',
      'לידים',
      'לקוחות',
      'שיחות',
      'אוטומציות',
      'עוזר AI',
      'משימות',
      'יומן',
      'הצעות מחיר',
      'דוחות',
      'צוות',
      'הגדרות',
    ]);
    expect(within(mainNav()).getByRole('link', { name: 'דשבורד' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });

  it('groups the menu under topic labels, all open (D-131)', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(section('tasks'));
    await screen.findByRole('heading', { name: 'משימות', level: 1 });
    const operations = within(mainNav()).getByRole('list', { name: 'תפעול' });
    expect(within(operations).getByRole('link', { name: 'משימות' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(mainNav()).getByRole('list', { name: 'שיווק ומכירות' })).toBeVisible();
    expect(within(mainNav()).queryByRole('button')).not.toBeInTheDocument();
  });

  it('shows a not-found state for an unknown section', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(section('nope'));
    expect(await screen.findByRole('heading', { name: 'העמוד לא נמצא' })).toBeInTheDocument();
  });

  it('opens the mobile menu as a dialog and closes it after navigating', async () => {
    mockApi({ [meKey]: me(testUser) });
    const { user, location } = renderApp(home);
    await user.click(await screen.findByRole('button', { name: 'פתיחת תפריט' }));
    const dialog = await screen.findByRole('dialog', { name: 'תפריט ניווט' });
    await user.click(within(dialog).getByRole('link', { name: 'הגדרות' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(location()).toBe(section('settings'));
  });

  it('switches between businesses', async () => {
    const second: Business = {
      ...testBusiness,
      id: '9b8c7d6e-5f4a-4b3c-8d2e-1f0a9b8c7d6e',
      name: 'מוסך הצפון',
    };
    mockApi({
      [meKey]: me(testUser),
      [`GET ${bp.list}`]: () => json(200, { businesses: [testBusiness, second] }),
      [`GET ${bp.detail(second.id)}`]: () => json(200, { business: second }),
    });
    const { user, location } = renderApp(home);
    const switcher = (await screen.findAllByLabelText('העסק הנוכחי'))[0]!;
    await choose(user, switcher, 'מוסך הצפון');
    await waitFor(() => expect(location()).toBe(businessWebPaths.home(second.id)));
    // The dashboard header shows the business name only, without the role.
    expect(
      await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === 'מוסך הצפון'),
    ).toBeInTheDocument();
  });
});

describe('dashboard', () => {
  it('counts only real progress: profile done, email not yet verified, the rest "soon"', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(home);
    const bar = await screen.findByRole('progressbar', { name: 'התקדמות ההקמה' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
  });

  it('marks the email step done once verified', async () => {
    mockApi({ [meKey]: me({ ...testUser, emailVerified: true }) });
    renderApp(home);
    const bar = await screen.findByRole('progressbar', { name: 'התקדמות ההקמה' });
    expect(bar).toHaveAttribute('aria-valuenow', '2');
    expect(bar).toHaveAttribute('aria-valuemax', '5');
  });

  it('asks for no verification while the server sends no email (D-122)', async () => {
    mockApi({ [meKey]: () => json(200, { user: testUser, emailVerification: false }) });
    renderApp(home);
    const bar = await screen.findByRole('progressbar', { name: 'התקדמות ההקמה' });
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('aria-valuemax', '4');
    expect(screen.queryByText(/כדאי לאמת את כתובת האימייל/)).not.toBeInTheDocument();
  });

  const someLead: Lead = {
    id: '5c000000-0000-4000-8000-000000000001',
    contact: {
      id: '5d000000-0000-4000-8000-000000000001',
      name: 'רון',
      phone: null,
      email: 'r@example.com',
    },
    stage: { id: testStages[0]!.id, name: testStages[0]!.name, kind: 'OPEN' },
    source: 'manual',
    sourceUrl: null,
    message: null,
    owner: null,
    value: { won: 0, open: 0 },
    nextTask: null,
    tags: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const todayIso = (h: number) => {
    const d = new Date();
    d.setHours(h, 59, 0, 0);
    return d.toISOString();
  };
  it('shows only what needs you today, each box opening its page (D-131)', async () => {
    mockApi({
      [meKey]: me(testUser),
      [`GET ${apiPaths.leads.list(testBusiness.id)}`]: () => json(200, { leads: [someLead] }),
    });
    renderApp(home);
    const today = await screen.findByRole('region', { name: 'מה מחכה לכם היום' });
    const leads = within(today).getByRole('link', { name: /פניות פתוחות/ });
    expect(leads).toHaveAttribute('href', `/b/${testBusiness.id}/leads`);
    await waitFor(() => expect(leads).toHaveTextContent('1'));
    expect(leads).toHaveTextContent('1 חדשות השבוע');
    expect(
      within(today)
        .getAllByRole('link')
        .map((l) => l.getAttribute('href')?.split('/').pop()),
    ).toEqual(['leads', 'appointments', 'tasks', 'conversations']);
    // No box per section any more: those live in the menu.
    expect(within(today).queryByRole('link', { name: /האתר שלי|הגדרות/ })).not.toBeInTheDocument();
  });

  it("shows the week's leads, their sources and stages to owners (reports.view)", async () => {
    mockApi({
      [meKey]: me(testUser),
      [`GET ${apiPaths.reports.summary(testBusiness.id)}?days=7`]: () =>
        json(200, {
          range: { from: '2030-01-01T00:00:00.000Z', to: '2030-01-08T00:00:00.000Z', days: 7 },
          leads: { current: 5, previous: 3 },
          closeRate: null,
          wonValue: 0,
          openValue: 0,
          avgResponseMinutes: 45,
          respondedLeads: 2,
          series: {
            unit: 'day',
            points: [
              { date: '2030-01-01', count: 1 },
              { date: '2030-01-02', count: 4 },
            ],
          },
          byStage: [{ id: testStages[0]!.id, name: 'חדש', kind: 'OPEN', count: 5, value: 0 }],
          bySource: [
            { source: 'whatsapp', count: 3 },
            { source: 'facebook', count: 2 },
          ],
          byAttribution: [],
          visits: 0,
          behavior: {
            pageViews: 0,
            topPages: [],
            landing: [],
            devices: { mobile: 0, tablet: 0, desktop: 0 },
            clicks: { phone: 0, whatsapp: 0, email: 0 },
            scroll: { p50: 0, p90: 0 },
            sections: [],
            ctas: [],
            formStarts: 0,
          },
          byCampaign: [],
        }),
    });
    renderApp(home);
    const overview = await screen.findByRole('region', { name: 'הפניות ב-7 הימים האחרונים' });
    expect(await within(overview).findByText('+2 לעומת השבוע שעבר')).toBeInTheDocument();
    expect(within(overview).getByText('WhatsApp')).toBeInTheDocument();
    expect(within(overview).getByText('פייסבוק')).toBeInTheDocument();
    expect(within(overview).getByRole('link', { name: 'חדש' })).toBeInTheDocument();
  });

  it("names today's next appointment", async () => {
    mockApi({
      [meKey]: me(testUser),
      [`GET ${apiPaths.appointments.list(testBusiness.id)}`]: () =>
        json(200, {
          appointments: [
            { id: 'a1', startsAt: todayIso(23), status: 'CONFIRMED' },
            { id: 'a2', startsAt: todayIso(0), status: 'CANCELLED' },
          ],
        }),
    });
    renderApp(home);
    const box = await screen.findByRole('link', { name: /פגישות היום/ });
    await waitFor(() => expect(box).toHaveTextContent(/^1/));
    expect(box).toHaveTextContent(/הבא ב-23:59/);
  });

  it('says when nothing is waiting', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(home);
    expect(await screen.findByText(/הכול מטופל/)).toBeInTheDocument();
  });

  it("an employee's today has no WhatsApp box", async () => {
    mockApi({ [meKey]: me(testUser), ...asRole('EMPLOYEE') });
    renderApp(home);
    const today = await screen.findByRole('region', { name: 'מה מחכה לכם היום' });
    expect(within(today).getAllByRole('link')).toHaveLength(3);
  });
});

describe('roles in the shell', () => {
  it('an employee does not see the Team link and gets a no-permission state on /team', async () => {
    const fetchMock = mockApi({ [meKey]: me(testUser), ...asRole('EMPLOYEE') });
    renderApp(section('team'));
    expect(
      await screen.findByRole('heading', { name: 'אין לך הרשאה לצפות ברשימת הצוות' }),
    ).toBeInTheDocument();
    expect(within(mainNav()).queryByRole('link', { name: 'צוות' })).not.toBeInTheDocument();
    expect(callsTo(fetchMock, 'GET', bp.members(testBusiness.id))).toHaveLength(0);
  });

  it('a manager sees the team list with roles', async () => {
    mockApi({
      [meKey]: me(testUser),
      ...asRole('MANAGER'),
      [`GET ${bp.members(testBusiness.id)}`]: () =>
        json(200, {
          members: [
            {
              userId: testUser.id,
              fullName: 'שירן לוי',
              email: 'owner@example.com',
              role: 'OWNER',
              joinedAt: testUser.createdAt,
            },
            {
              userId: '1d2e3f4a-5b6c-4d7e-8f9a-0b1c2d3e4f5a',
              fullName: 'דנה כהן',
              email: 'dana@example.com',
              role: 'MANAGER',
              joinedAt: testUser.createdAt,
            },
          ],
        }),
    });
    renderApp(section('team'));
    const list = await screen.findByRole('list', { name: 'חברי הצוות' });
    expect(within(list).getByText('שירן לוי')).toBeInTheDocument();
    expect(within(list).getByText('בעל/ת העסק')).toBeInTheDocument();
    expect(within(list).getByText('owner@example.com')).toHaveAttribute('dir', 'ltr');
  });

  it('settings are read-only for a non-owner (no save buttons)', async () => {
    mockApi({ [meKey]: me(testUser), ...asRole('MANAGER') });
    renderApp(section('settings'));
    expect(await screen.findByText(/רק בעל\/ת העסק יכול\/ה לשנות את ההגדרות/)).toBeInTheDocument();
    expect(screen.getByLabelText(/שם העסק/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: /שמירת/ })).not.toBeInTheDocument();
  });
});

describe('settings', () => {
  it('saves business details with a normalised phone and confirms', async () => {
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`PATCH ${bp.detail(testBusiness.id)}`]: (body) =>
        json(200, { business: { ...testBusiness, ...(body as object) } }),
    });
    const { user } = renderApp(section('settings'));
    const name = await screen.findByLabelText(/שם העסק/);
    await user.clear(name);
    await user.type(name, 'מספרת שירן ובנותיה');
    const phone = screen.getByLabelText(/טלפון העסק/);
    await user.clear(phone);
    await user.type(phone, '+972 52 765 4321');
    await user.click(screen.getByRole('button', { name: 'שמירת הפרטים' }));
    expect(await screen.findByText('השינויים נשמרו')).toBeInTheDocument();
    expect(callsTo(fetchMock, 'PATCH', bp.detail(testBusiness.id))).toEqual([
      {
        name: 'מספרת שירן ובנותיה',
        industry: 'beauty',
        phone: '+972527654321',
        address: 'הרצל 10, חיפה',
        language: 'he',
      },
    ]);
  });

  it('has three tabs (lead fields included, D-224), with the details, the hours and the service areas on one tab', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(section('settings'));
    await screen.findByLabelText(/שם העסק/);
    expect(
      within(screen.getByRole('tablist', { name: 'חלקי ההגדרות' }))
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['פרטי העסק', 'ערוצים', 'שדות לידים']);
    // In this order, each with its own save button.
    const panel = screen.getByRole('tabpanel');
    expect(
      within(panel)
        .getAllByRole('heading', { level: 2 })
        .map((h) => h.textContent),
    ).toEqual(['פרטי העסק', 'אזורי שירות', 'שעות פעילות']);
    for (const save of ['שמירת הפרטים', 'שמירת השעות', 'שמירת האזורים']) {
      expect(within(panel).getByRole('button', { name: save })).toBeInTheDocument();
    }
  });

  it('the old hours and areas links still open the settings, with those cards', async () => {
    mockApi({ [meKey]: me(testUser) });
    renderApp(`${section('settings')}?tab=hours`);
    expect(await screen.findByLabelText('שעת סגירה ביום שני')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'פרטי העסק' })).toHaveAttribute('aria-selected', 'true');
  });

  it('a card can be folded without losing what was typed and not yet saved', async () => {
    mockApi({ [meKey]: me(testUser) });
    const { user } = renderApp(section('settings'));
    const close = await screen.findByLabelText('שעת סגירה ביום שני');
    await user.clear(close);
    await user.type(close, '21:00');
    await user.click(screen.getByRole('button', { name: 'הסתרה: שעות פעילות' }));
    // Hidden, not removed.
    expect(screen.getByLabelText('שעת סגירה ביום שני')).not.toBeVisible();
    expect(screen.getByRole('button', { name: 'הצגה: שעות פעילות' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    await user.click(screen.getByRole('button', { name: 'הצגה: שעות פעילות' }));
    expect(screen.getByLabelText('שעת סגירה ביום שני')).toBeVisible();
    expect(screen.getByLabelText('שעת סגירה ביום שני')).toHaveValue('21:00');
  });

  it('shows the Hebrew validation error and does not save invalid hours', async () => {
    const fetchMock = mockApi({ [meKey]: me(testUser) });
    const { user } = renderApp(section('settings'));
    // Hours are a card of the business details tab, not a tab of their own.
    const close = await screen.findByLabelText('שעת סגירה ביום שני');
    await user.clear(close);
    await user.type(close, '07:00');
    await user.click(screen.getByRole('button', { name: 'שמירת השעות' }));
    expect(await screen.findByText('שעת הסגירה צריכה להיות אחרי שעת הפתיחה')).toBeInTheDocument();
    expect(callsTo(fetchMock, 'PATCH', bp.detail(testBusiness.id))).toHaveLength(0);
  });
});
