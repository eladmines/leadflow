import {
  aiMessages,
  apiPaths,
  businessWebPaths,
  defaultErrorMessages,
  type AiOverviewResponse,
  type Lead,
  type WhatsAppMessage,
  type WhatsAppThreadResponse,
} from '@simplecatch/shared';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiError,
  callsTo,
  choose,
  deferred,
  json,
  me,
  mockApi,
  renderApp,
  testBusiness,
  testStages,
  testUser,
} from '../../test/utils';

afterEach(() => vi.unstubAllGlobals());

const id = testBusiness.id;
const leadId = '5c000000-0000-4000-8000-000000000016';
const threadPath = apiPaths.whatsapp.thread(id, leadId);
const overviewPath = apiPaths.ai.overview(id);
const settingsPath = apiPaths.ai.settings(id);
const suggestPath = apiPaths.ai.suggestReply(id, leadId);
const leadPage = `${businessWebPaths.section(id, 'leads')}/${leadId}?tab=whatsapp`;
const aiPage = businessWebPaths.section(id, 'ai');

const lead: Lead = {
  id: leadId,
  contact: {
    id: '5d000000-0000-4000-8000-000000000016',
    name: 'יעל לוי',
    phone: '+972501112233',
    email: null,
  },
  stage: { id: testStages[0]!.id, name: testStages[0]!.name, kind: 'OPEN' },
  source: 'whatsapp',
  sourceUrl: null,
  message: 'כמה עולה תספורת?',
  owner: null,
  value: { won: 0, open: 0 },
  nextTask: null,
  tags: [],
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

const incoming: WhatsAppMessage = {
  id: '8a000000-0000-4000-8000-000000000016',
  direction: 'IN',
  body: 'כמה עולה תספורת?',
  status: 'received',
  sender: null,
  createdAt: new Date().toISOString(),
};

const thread: WhatsAppThreadResponse = {
  connected: true,
  messages: [incoming],
  replyUntil: new Date(Date.now() + 20 * 3600_000).toISOString(),
  botPaused: false,
};

const overview = (patch: Partial<AiOverviewResponse> = {}): AiOverviewResponse => ({
  settings: { enabled: true, tone: 'friendly' },
  usage: { used: 12, limit: 300, period: '2026-12' },
  available: true,
  ...patch,
});

const asRole = (role: 'OWNER' | 'MANAGER' | 'EMPLOYEE') => ({
  [`GET ${apiPaths.businesses.detail(id)}`]: () =>
    json(200, { business: { ...testBusiness, role } }),
  [`GET ${apiPaths.businesses.list}`]: () => json(200, { businesses: [{ ...testBusiness, role }] }),
});

function leadRoutes(ai: AiOverviewResponse, extra = {}) {
  return {
    [`GET ${apiPaths.auth.me}`]: me(testUser),
    [`GET ${apiPaths.businesses.members(id)}`]: () => json(200, { members: [] }),
    [`GET ${apiPaths.leads.detail(id, leadId)}`]: () => json(200, { lead, activities: [] }),
    [`GET ${threadPath}`]: () => json(200, thread),
    [`GET ${overviewPath}`]: () => json(200, ai),
    ...extra,
  };
}

describe('Suggest a reply in the WhatsApp composer (F16)', () => {
  it('shows the button only when the server has AI and the business turned it on', async () => {
    const fetchMock = mockApi(
      leadRoutes(overview({ settings: { enabled: false, tone: 'friendly' } })),
    );
    renderApp(leadPage);
    await screen.findByLabelText('תשובה בוואטסאפ');
    await waitFor(() => expect(callsTo(fetchMock, 'GET', overviewPath)).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'הצע תשובה' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'שליחה בוואטסאפ' })).toBeInTheDocument();
  });

  it('hides the button when AI is not available on the server', async () => {
    const fetchMock = mockApi(leadRoutes(overview({ available: false })));
    renderApp(leadPage);
    await screen.findByLabelText('תשובה בוואטסאפ');
    await waitFor(() => expect(callsTo(fetchMock, 'GET', overviewPath)).toHaveLength(1));
    expect(screen.queryByRole('button', { name: 'הצע תשובה' })).not.toBeInTheDocument();
  });

  it('shows the button to an employee (ai.suggest) when AI is on', async () => {
    mockApi(leadRoutes(overview(), asRole('EMPLOYEE')));
    renderApp(leadPage);
    expect(await screen.findByRole('button', { name: 'הצע תשובה' })).toBeInTheDocument();
  });

  it('fills the composer with the suggestion, replacing its text, and never sends', async () => {
    const pending = deferred();
    const fetchMock = mockApi(
      leadRoutes(overview(), {
        [`POST ${suggestPath}`]: () => pending.promise,
        [`POST ${threadPath}`]: () => json(201, {}),
      }),
    );
    const { user } = renderApp(leadPage);
    const box = await screen.findByLabelText('תשובה בוואטסאפ');
    await user.type(box, 'טיוטה ישנה');
    const button = await screen.findByRole('button', { name: 'הצע תשובה' });
    // Keyboard reachable.
    button.focus();
    await user.keyboard('{Enter}');
    // Loading: disabled and busy.
    await waitFor(() => expect(button).toHaveAttribute('aria-busy', 'true'));
    expect(button).toBeDisabled();
    pending.resolve(
      json(200, { reply: 'היי יעל! תספורת אצלנו עולה 120 ₪. מתי נוח לך?', needsHuman: false }),
    );
    await waitFor(() => expect(box).toHaveValue('היי יעל! תספורת אצלנו עולה 120 ₪. מתי נוח לך?'));
    expect(box).toHaveFocus();
    expect(button).not.toBeDisabled();
    expect(callsTo(fetchMock, 'POST', suggestPath)).toHaveLength(1);
    expect(callsTo(fetchMock, 'POST', threadPath)).toHaveLength(0);
  });

  it('leaves the composer alone and shows a hint when the AI needs a person', async () => {
    mockApi(
      leadRoutes(overview(), {
        [`POST ${suggestPath}`]: () => json(200, { reply: '', needsHuman: true }),
      }),
    );
    const { user } = renderApp(leadPage);
    const box = await screen.findByLabelText('תשובה בוואטסאפ');
    await user.type(box, 'אני כותבת בעצמי');
    await user.click(await screen.findByRole('button', { name: 'הצע תשובה' }));
    expect(
      await screen.findByText(/אין לי מספיק מידע לענות — כדאי לענות בעצמכם או להוסיף את זה לידע/),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'הוספה לידע של העוזר' })).toHaveAttribute(
      'href',
      `${aiPage}?tab=faq`,
    );
    expect(box).toHaveValue('אני כותבת בעצמי');
  });

  it('shows the shared Hebrew message when the month is used up', async () => {
    mockApi(
      leadRoutes(overview(), {
        [`POST ${suggestPath}`]: () =>
          apiError(429, 'AI_QUOTA_EXCEEDED', defaultErrorMessages.AI_QUOTA_EXCEEDED),
      }),
    );
    const { user } = renderApp(leadPage);
    const box = await screen.findByLabelText('תשובה בוואטסאפ');
    await user.click(await screen.findByRole('button', { name: 'הצע תשובה' }));
    expect(
      await screen.findByText('נוצלו כל הצעות התשובה של החודש. אפשר להמשיך לענות בעצמכם'),
    ).toBeInTheDocument();
    expect(box).toHaveValue('');
  });

  it('uses the shared messages for AI_UNAVAILABLE and the nothing-to-answer conflict', async () => {
    let code: 'AI_UNAVAILABLE' | 'CONFLICT' = 'AI_UNAVAILABLE';
    mockApi(
      leadRoutes(overview(), {
        [`POST ${suggestPath}`]: () =>
          code === 'CONFLICT'
            ? apiError(409, 'CONFLICT', aiMessages.nothingToAnswer)
            : apiError(503, 'AI_UNAVAILABLE', 'provider detail that must not show'),
      }),
    );
    const { user } = renderApp(leadPage);
    await user.click(await screen.findByRole('button', { name: 'הצע תשובה' }));
    expect(await screen.findByText(defaultErrorMessages.AI_UNAVAILABLE)).toBeInTheDocument();
    expect(screen.queryByText(/provider detail/)).not.toBeInTheDocument();
    code = 'CONFLICT';
    await user.click(screen.getByRole('button', { name: 'הצע תשובה' }));
    expect(await screen.findByText(aiMessages.nothingToAnswer)).toBeInTheDocument();
  });

  it('keeps the AI_DISABLED message after the refreshed overview hides the button', async () => {
    let enabled = true;
    mockApi(
      leadRoutes(overview(), {
        [`GET ${overviewPath}`]: () =>
          json(200, overview({ settings: { enabled, tone: 'friendly' } })),
        [`POST ${suggestPath}`]: () => {
          enabled = false;
          return apiError(409, 'AI_DISABLED', defaultErrorMessages.AI_DISABLED);
        },
      }),
    );
    const { user } = renderApp(leadPage);
    await user.click(await screen.findByRole('button', { name: 'הצע תשובה' }));
    expect(await screen.findByText(defaultErrorMessages.AI_DISABLED)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'הצע תשובה' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText(defaultErrorMessages.AI_DISABLED)).toBeInTheDocument();
  });
});

describe('The "עוזר AI" page settings card (F16)', () => {
  const knowledge = {
    [`GET ${apiPaths.knowledge.detail(id)}`]: () =>
      json(200, {
        knowledge: { description: '', faq: [], policies: '' },
        context: {
          name: testBusiness.name,
          phone: null,
          address: null,
          serviceAreas: [],
          openingHours: null,
          services: [],
        },
      }),
  };

  it('lets the owner switch the assistant on and pick a tone, and shows the usage', async () => {
    let saved = overview({ settings: { enabled: false, tone: 'friendly' } });
    const fetchMock = mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      ...knowledge,
      [`GET ${overviewPath}`]: () => json(200, saved),
      [`PUT ${settingsPath}`]: (body) => {
        saved = { ...saved, settings: body as AiOverviewResponse['settings'] };
        return json(200, { settings: body });
      },
    });
    const { user } = renderApp(aiPage);
    const toggle = await screen.findByRole('switch', { name: 'הצעות תשובה מהעוזר' });
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('העוזר כבוי')).toBeInTheDocument();
    expect(screen.getByText('12 מתוך 300 הצעות החודש')).toBeInTheDocument();

    await user.click(toggle);
    await waitFor(() =>
      expect(callsTo(fetchMock, 'PUT', settingsPath)).toEqual([
        { enabled: true, tone: 'friendly' },
      ]),
    );
    expect(await screen.findByText('העוזר פעיל')).toBeInTheDocument();
    await waitFor(() => expect(toggle).not.toBeDisabled());

    await choose(user, screen.getByRole('combobox', { name: /סגנון הכתיבה/ }), 'רשמי');
    await waitFor(() =>
      expect(callsTo(fetchMock, 'PUT', settingsPath).at(-1)).toEqual({
        enabled: true,
        tone: 'formal',
      }),
    );
  });

  it('is read-only for a member who is not the owner', async () => {
    const fetchMock = mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      ...asRole('MANAGER'),
      ...knowledge,
      [`GET ${overviewPath}`]: () => json(200, overview()),
    });
    const { user } = renderApp(aiPage);
    const toggle = await screen.findByRole('switch', { name: 'הצעות תשובה מהעוזר' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('combobox', { name: /סגנון הכתיבה/ })).toBeDisabled();
    expect(
      screen.getByText('רק בעל/ת העסק יכול/ה לשנות את הגדרות העוזר ואת הידע. אפשר לצפות בהם.'),
    ).toBeInTheDocument();
    await user.click(toggle);
    expect(callsTo(fetchMock, 'PUT', settingsPath)).toHaveLength(0);
  });

  it('says when AI is not available on this server', async () => {
    mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      ...knowledge,
      [`GET ${overviewPath}`]: () => json(200, overview({ available: false })),
    });
    renderApp(aiPage);
    expect(
      await screen.findByText('העוזר החכם לא זמין בשרת הזה כרגע, ולכן הכפתור לא יופיע בשיחות.'),
    ).toBeInTheDocument();
  });

  it('shows an error when the settings fail to load', async () => {
    mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      ...knowledge,
      [`GET ${overviewPath}`]: () => apiError(500, 'INTERNAL_ERROR', 'אירעה שגיאה בלתי צפויה'),
    });
    renderApp(aiPage);
    expect(await screen.findByText('אירעה שגיאה בלתי צפויה')).toBeInTheDocument();
    // The knowledge still loads.
    expect(await screen.findByLabelText('תיאור העסק')).toBeInTheDocument();
  });
});
