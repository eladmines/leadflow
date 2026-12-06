import {
  apiPaths,
  businessWebPaths,
  type DiscoveryLead,
  type DiscoveryOverviewResponse,
} from '@simplecatch/shared';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callsTo, json, me, mockApi, renderApp, testBusiness, testUser } from '../../test/utils';

afterEach(() => vi.unstubAllGlobals());

const id = testBusiness.id;
const page = businessWebPaths.section(id, 'discovery');
const leadId = '9d000000-0000-4000-8000-000000000036';

const overview: DiscoveryOverviewResponse = {
  settings: {
    enabled: true,
    categories: ['plumber'],
    areas: [],
    keywords: [],
    excludeKeywords: [],
    includeRelated: true,
  },
  activeSources: 1,
  lastCollectedAt: null,
};

const lead: DiscoveryLead = {
  id: leadId,
  status: 'new',
  related: false,
  text: 'מחפשים אינסטלטור בתל אביב',
  url: 'https://example.com/p/1',
  sourceName: 'פורום',
  sourceUrl: null,
  category: 'plumber',
  categories: ['plumber'],
  city: 'tel_aviv',
  confidence: 0.7,
  postedAt: '2026-12-04T10:00:00.000Z',
  matchedAt: '2026-12-04T10:01:00.000Z',
};

const routes = (role: 'OWNER' | 'EMPLOYEE' = 'OWNER') => ({
  [`GET ${apiPaths.auth.me}`]: me(testUser),
  [`GET ${apiPaths.businesses.detail(id)}`]: () =>
    json(200, { business: { ...testBusiness, role } }),
  [`GET ${apiPaths.businesses.list}`]: () => json(200, { businesses: [{ ...testBusiness, role }] }),
  [`GET ${apiPaths.discovery.overview(id)}`]: () => json(200, overview),
  [`GET ${apiPaths.discovery.leads(id)}`]: () => json(200, { leads: [lead] }),
  [`PATCH ${apiPaths.discovery.lead(id, leadId)}`]: () => json(200, { ...lead, status: 'saved' }),
});

describe('lead discovery page', () => {
  it('shows a match with a link to the original and saves it', async () => {
    const api = mockApi(routes());
    renderApp(page);
    const link = await screen.findByRole('link', { name: 'לפוסט המקורי' });
    expect(link).toHaveAttribute('href', lead.url);
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(
      screen.getByText('פורום').closest('tr')!.querySelector('[data-source="web"]'),
    ).not.toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'שמירה' }));
    await waitFor(() =>
      expect(callsTo(api, 'PATCH', apiPaths.discovery.lead(id, leadId))).toHaveLength(1),
    );
  });

  it('links a Facebook group by its name', async () => {
    const url = 'https://www.facebook.com/groups/123';
    mockApi({
      ...routes(),
      [`GET ${apiPaths.discovery.leads(id)}`]: () =>
        json(200, { leads: [{ ...lead, sourceUrl: url }] }),
    });
    renderApp(page);
    expect(await screen.findByRole('link', { name: 'פורום' })).toHaveAttribute('href', url);
  });

  it('shows the group name alone, and marks a post from the last day as new', async () => {
    const recent = new Date(Date.now() - 30 * 60_000).toISOString();
    mockApi({
      ...routes(),
      [`GET ${apiPaths.discovery.leads(id)}`]: () =>
        json(200, {
          leads: [
            { ...lead, sourceName: 'Facebook group mit4mitgroup', postedAt: recent },
            {
              ...lead,
              id: '9d000000-0000-4000-8000-000000000038',
              sourceName: 'Facebook group 449627521812160',
              postedAt: '2026-01-01T10:00:00.000Z',
            },
          ],
        }),
    });
    renderApp(page);
    expect(await screen.findByText('mit4mitgroup')).toBeInTheDocument();
    expect(screen.getByText('לא זמינה')).toBeInTheDocument();
    expect(screen.getByText('mit4mitgroup').closest('tr')).toHaveTextContent('חדש!');
    expect(screen.getByText('לא זמינה').closest('tr')).not.toHaveTextContent('חדש!');
  });

  it('lists Facebook groups and marks one as joined', async () => {
    const group = {
      id: '9d000000-0000-4000-8000-000000000050',
      name: 'Facebook group meorasim2024',
      url: 'https://www.facebook.com/groups/meorasim2024',
      recentRequests: 8,
      joined: false,
      note: '',
      lastPostedAt: null,
    };
    const api = mockApi({
      ...routes(),
      [`GET ${apiPaths.discovery.groups(id)}`]: () => json(200, { groups: [group] }),
      [`PUT ${apiPaths.discovery.group(id, group.id)}`]: () => json(200, group),
    });
    renderApp(page);
    await userEvent.click(await screen.findByRole('button', { name: 'קבוצות לפרסום' }));
    expect(await screen.findByRole('link', { name: 'לקבוצה: meorasim2024' })).toHaveAttribute(
      'href',
      group.url,
    );
    await userEvent.click(screen.getByRole('button', { name: 'הצטרפתי' }));
    await waitFor(() =>
      expect(callsTo(api, 'PUT', apiPaths.discovery.group(id, group.id))).toHaveLength(1),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'פרסמתי היום' }));
    await waitFor(() =>
      expect(callsTo(api, 'PUT', apiPaths.discovery.group(id, group.id))).toHaveLength(2),
    );
    expect(screen.getByRole('button', { name: 'ביטול' })).toBeInTheDocument();
  });

  it('goes through the groups one by one in a posting round', async () => {
    const group = (n: number, joined: boolean, lastPostedAt: string | null) => ({
      id: `9d000000-0000-4000-8000-0000000000${60 + n}`,
      name: `Facebook group g${n}`,
      url: `https://www.facebook.com/groups/g${n}`,
      recentRequests: 0,
      joined,
      note: n === 1 ? 'רק בימי חמישי' : '',
      lastPostedAt,
    });
    const groups = [
      group(1, true, null),
      group(2, true, null),
      group(3, true, new Date().toISOString()), // posted today: not in the round
      group(4, false, null), // not joined: not in the round
    ];
    const api = mockApi({
      ...routes(),
      [`GET ${apiPaths.discovery.groups(id)}`]: () => json(200, { groups }),
      [`PUT ${apiPaths.discovery.group(id, groups[0]!.id)}`]: () => json(200, groups[0]),
    });
    renderApp(page);
    await userEvent.click(await screen.findByRole('button', { name: 'קבוצות לפרסום' }));
    await userEvent.click(await screen.findByRole('button', { name: /התחלת סבב פרסום \(2\)/ }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('1 / 2');
    expect(dialog).toHaveTextContent('רק בימי חמישי');
    await userEvent.click(screen.getByRole('button', { name: 'פרסמתי, הבאה' }));
    await waitFor(() =>
      expect(callsTo(api, 'PUT', apiPaths.discovery.group(id, groups[0]!.id))).toHaveLength(1),
    );
    expect(screen.getByRole('dialog')).toHaveTextContent('2 / 2');
    await userEvent.click(screen.getByRole('button', { name: 'דילוג' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('1 / 2');
  });

  it('sorts by any column, keeping posts without a city last', async () => {
    const other = {
      ...lead,
      id: '9d000000-0000-4000-8000-000000000037',
      city: null,
      text: 'בלי עיר',
    };
    const haifa = {
      ...lead,
      id: '9d000000-0000-4000-8000-000000000038',
      city: 'haifa',
      text: 'מחיפה',
    };
    mockApi({
      ...routes(),
      [`GET ${apiPaths.discovery.leads(id)}`]: () => json(200, { leads: [lead, other, haifa] }),
    });
    renderApp(page);
    const sortByCity = await screen.findByRole('button', { name: 'עיר' });
    const texts = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((r) => r.querySelector('p')!.textContent);
    await userEvent.click(sortByCity);
    expect(texts()).toEqual(['מחיפה', lead.text, 'בלי עיר']);
    expect(sortByCity.closest('th')).toHaveAttribute('aria-sort', 'ascending');
    await userEvent.click(sortByCity);
    expect(texts()).toEqual([lead.text, 'מחיפה', 'בלי עיר']);
  });

  it('searches the posts of the current tab', async () => {
    mockApi(routes());
    renderApp(page);
    const search = await screen.findByRole('searchbox', { name: 'חיפוש פוסטים' });
    await userEvent.type(search, 'חשמלאי');
    expect(await screen.findByText('לא נמצאו פוסטים')).toBeInTheDocument();
    await userEvent.clear(search);
    await userEvent.type(search, 'תל אביב');
    expect(await screen.findByText(lead.text)).toBeInTheDocument();
  });

  it('offers "more" only when the two-line cut hides text', async () => {
    mockApi(routes());
    renderApp(page);
    await screen.findByText(lead.text);
    expect(screen.queryByRole('button', { name: 'עוד' })).not.toBeInTheDocument();
    cleanup();

    // jsdom has no layout: say the text is taller than its box.
    const height = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(100);
    mockApi(routes());
    renderApp(page);
    await userEvent.click(await screen.findByRole('button', { name: 'עוד' }));
    expect(screen.getByText(lead.text)).not.toHaveClass('line-clamp-2');
    await userEvent.click(screen.getByRole('button', { name: 'פחות' }));
    expect(screen.getByText(lead.text)).toHaveClass('line-clamp-2');
    height.mockRestore();
  });

  it('drafts a reply, copies it and opens the post', async () => {
    mockApi(routes());
    renderApp(page);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'הגבה' }));
    const box = screen.getByRole('textbox', { name: 'התגובה שלכם' });
    expect(box).toHaveValue(
      'היי! ראיתי את הפוסט שלך. אנחנו מספרת שירן ונשמח לעזור. אפשר לדבר איתנו: 050-1234567',
    );
    await user.clear(box);
    await user.type(box, 'נשמח לעזור');
    await user.click(screen.getByRole('button', { name: 'הוספת אימוג׳י' }));
    await user.click(screen.getByRole('button', { name: 'הוספת 🎧' }));
    const go = screen.getByRole('link', { name: 'העתקה ופתיחת הפוסט' });
    expect(go).toHaveAttribute('href', lead.url);
    await user.click(go);
    expect(await screen.findByText('הטקסט הועתק. הדביקו אותו בפוסט.')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe('נשמח לעזור🎧');
  });

  it('marks a related post and drafts an offer for it', async () => {
    mockApi({
      ...routes(),
      [`GET ${apiPaths.discovery.leads(id)}`]: () =>
        json(200, { leads: [{ ...lead, related: true }] }),
    });
    renderApp(page);
    expect(await screen.findByText('קשור')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'הגבה' }));
    expect(
      screen.getByRole('textbox', { name: 'התגובה שלכם' }).getAttribute('value') ??
        screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'התגובה שלכם' }).value,
    ).toContain('אם עוד לא סגרתם');
    expect(screen.queryByRole('button', { name: 'שמירה כנוסח קבוע' })).not.toBeInTheDocument();
  });

  it('adds a picture from the library, with a download when it cannot be copied', async () => {
    const asset = {
      id: '8c000000-0000-4000-8000-000000000001',
      url: '/media/a.webp',
      width: 10,
      height: 10,
      sizeBytes: 100,
      originalName: 'a.jpg',
      createdAt: '2026-12-01T10:00:00.000Z',
    };
    mockApi({
      ...routes(),
      [`GET ${apiPaths.media.assets(id)}`]: () =>
        json(200, { assets: [asset], usedBytes: 100, quotaBytes: 1000 }),
    });
    renderApp(page);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'הגבה' }));
    await user.click(screen.getByRole('button', { name: 'הוספת תמונה' }));
    await user.click(await screen.findByRole('button', { name: 'בחירת a.jpg' }));
    expect(screen.getByRole('link', { name: 'הורדה' })).toHaveAttribute('href', asset.url);
    // jsdom has no image clipboard: the person is told what to do instead.
    await user.click(screen.getByRole('button', { name: 'העתקת התמונה' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('לא הצלחנו להעתיק את התמונה');
  });

  it('marks a post as handled', async () => {
    const api = mockApi(routes());
    renderApp(page);
    await userEvent.click(await screen.findByRole('button', { name: 'סימון כטופל' }));
    await waitFor(() =>
      expect(callsTo(api, 'PATCH', apiPaths.discovery.lead(id, leadId))).toEqual([
        { status: 'handled' },
      ]),
    );
  });

  it('is hidden until the operator turns it on', async () => {
    const off = { ...overview, settings: { ...overview.settings, enabled: false } };
    mockApi({ ...routes(), [`GET ${apiPaths.discovery.overview(id)}`]: () => json(200, off) });
    renderApp(page);
    expect(await screen.findByText('השירות לא מופעל לעסק שלכם')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'מחפשים עכשיו' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'הגדרות האיתור' })).not.toBeInTheDocument();
  });

  it('tells an employee they have no access', async () => {
    mockApi(routes('EMPLOYEE'));
    renderApp(page);
    expect(await screen.findByText(/אין לך הרשאה/)).toBeInTheDocument();
  });
});
