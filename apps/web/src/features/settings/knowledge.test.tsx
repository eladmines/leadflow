import {
  apiPaths,
  businessWebPaths,
  knowledgeMessages,
  type KnowledgeResponse,
} from '@simplecatch/shared';
import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  apiError,
  callsTo,
  json,
  me,
  mockApi,
  renderApp,
  testBusiness,
  testUser,
} from '../../test/utils';

afterEach(() => vi.unstubAllGlobals());

const id = testBusiness.id;
const path = apiPaths.knowledge.detail(id);
// D-226: the knowledge lives on the "עוזר AI" page.
const page = businessWebPaths.section(id, 'ai');
const context: KnowledgeResponse['context'] = {
  name: 'מספרת שירן',
  phone: '+972501234567',
  address: 'דיזנגוף 1',
  serviceAreas: ['תל אביב', 'רמת גן'],
  openingHours: null,
  services: [{ name: 'תספורת', durationMin: 45, price: 120 }],
};
const empty: KnowledgeResponse = {
  knowledge: { description: '', faq: [], policies: '' },
  context,
};
const filled: KnowledgeResponse = {
  knowledge: {
    description: 'מספרה משפחתית',
    faq: [
      { question: 'יש חניה?', answer: 'כן' },
      { question: 'אפשר לשלם באשראי?', answer: 'בטח' },
    ],
    policies: 'ביטול עד 24 שעות מראש',
  },
  context,
};

describe('Settings → Business knowledge (D-225)', () => {
  it('shows the tab, saves description, Q&A and policies, and previews them', async () => {
    const fetchMock = mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      [`GET ${path}`]: () => json(200, empty),
      [`PUT ${path}`]: (body) => json(200, { knowledge: body, context }),
    });
    const { user } = renderApp(page);
    expect(await screen.findByRole('heading', { name: 'עוזר AI', level: 1 })).toBeInTheDocument();
    const description = await screen.findByLabelText('תיאור העסק');
    expect(screen.getByText('0 מתוך 1,000 תווים')).toBeInTheDocument();
    await user.type(description, 'מספרה');
    expect(screen.getByText('5 מתוך 1,000 תווים')).toBeInTheDocument();
    expect(screen.getByText(/עדיין אין שאלות/)).toBeInTheDocument();

    // The preview is its own tab and shows what already exists, before anything is saved.
    await user.click(screen.getByRole('tab', { name: 'מה ה-AI ידע' }));
    expect(screen.getByText('תספורת')).toBeInTheDocument();
    expect(screen.getByText('תל אביב, רמת גן')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'תיאור, יש שינויים שלא נשמרו' }));

    await user.click(screen.getByRole('button', { name: 'הוספת שאלה' }));
    // Focus moves to the new question.
    expect(screen.getByLabelText('השאלה')).toHaveFocus();
    await user.keyboard('יש חניה?');
    await user.type(screen.getByLabelText('התשובה'), 'כן');
    await user.type(screen.getByLabelText('מדיניות'), 'ביטול עד יום לפני');
    await user.click(screen.getByRole('button', { name: 'שמירת הידע' }));

    await waitFor(() =>
      expect(callsTo(fetchMock, 'PUT', path)).toEqual([
        {
          description: 'מספרה',
          faq: [{ question: 'יש חניה?', answer: 'כן' }],
          policies: 'ביטול עד יום לפני',
        },
      ]),
    );
    expect(await screen.findByText('השינויים נשמרו')).toBeInTheDocument();
    // The preview tab now shows the saved texts.
    await user.click(screen.getByRole('tab', { name: 'מה ה-AI ידע' }));
    expect(screen.getAllByText('יש חניה?').length).toBeGreaterThan(0);
    expect(screen.getAllByText('ביטול עד יום לפני').length).toBeGreaterThan(0);
  });

  it('reorders and removes pairs with keyboard-reachable buttons', async () => {
    const fetchMock = mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      [`GET ${path}`]: () => json(200, filled),
      [`PUT ${path}`]: (body) => json(200, { knowledge: body, context }),
    });
    const { user } = renderApp(page);
    const down = await screen.findByRole('button', { name: 'הזזת שאלה 1 למטה' });
    expect(screen.getByRole('button', { name: 'הזזת שאלה 1 למעלה' })).toBeDisabled();
    down.focus();
    await user.keyboard('{Enter}');
    // The moved pair keeps focus (now the second, at the bottom: its "up" button).
    expect(screen.getByRole('button', { name: 'הזזת שאלה 2 למעלה' })).toHaveFocus();
    const questions = screen.getAllByLabelText('השאלה');
    expect(questions.map((q) => (q as HTMLInputElement).value)).toEqual([
      'אפשר לשלם באשראי?',
      'יש חניה?',
    ]);
    await user.click(screen.getByRole('button', { name: 'מחיקת שאלה 1' }));
    expect(screen.getByRole('button', { name: 'הוספת שאלה' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'שמירת הידע' }));
    await waitFor(() =>
      expect(callsTo(fetchMock, 'PUT', path)).toEqual([
        { ...filled.knowledge, faq: [{ question: 'יש חניה?', answer: 'כן' }] },
      ]),
    );
  });

  it('validates on the client and puts server errors on the right fields', async () => {
    const fetchMock = mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      [`GET ${path}`]: () => json(200, filled),
      [`PUT ${path}`]: () =>
        apiError(400, 'VALIDATION_ERROR', 'יש שגיאות בטופס', {
          'faq.1.answer': knowledgeMessages.answerTooLong,
          policies: knowledgeMessages.policiesTooLong,
        }),
    });
    const { user } = renderApp(page);
    const firstQuestion = (await screen.findAllByLabelText('השאלה'))[0]!;
    await user.clear(firstQuestion);
    await user.click(screen.getByRole('button', { name: 'שמירת הידע' }));
    // Client-side: an empty question is refused without a request.
    expect(await screen.findByText(knowledgeMessages.questionRequired)).toBeInTheDocument();
    expect(callsTo(fetchMock, 'PUT', path)).toEqual([]);

    await user.type(firstQuestion, 'יש חניה?');
    await user.click(screen.getByRole('button', { name: 'שמירת הידע' }));
    expect(await screen.findByText(knowledgeMessages.answerTooLong)).toBeInTheDocument();
    expect(screen.getByText(knowledgeMessages.policiesTooLong)).toBeInTheDocument();
    expect(screen.getAllByLabelText('התשובה')[1]).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('מדיניות')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('השינויים נשמרו')).not.toBeInTheDocument();
  });

  it('is read-only for members who are not the owner', async () => {
    mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      [`GET ${apiPaths.businesses.detail(id)}`]: () =>
        json(200, { business: { ...testBusiness, role: 'EMPLOYEE' } }),
      [`GET ${apiPaths.businesses.list}`]: () =>
        json(200, { businesses: [{ ...testBusiness, role: 'EMPLOYEE' }] }),
      [`GET ${path}`]: () => json(200, filled),
    });
    renderApp(page);
    const heading = await screen.findByRole('heading', { name: 'מה ה-AI ידע' });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText('מספרה משפחתית')).toBeInTheDocument();
    expect(screen.getByText('אפשר לשלם באשראי?')).toBeInTheDocument();
    expect(screen.queryByLabelText('תיאור העסק')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'שמירת הידע' })).not.toBeInTheDocument();
    expect(screen.getByText(/רק בעל\/ת העסק/)).toBeInTheDocument();
  });

  it('shows an error with a retry when loading fails', async () => {
    let fail = true;
    mockApi({
      [`GET ${apiPaths.auth.me}`]: me(testUser),
      [`GET ${path}`]: () =>
        fail ? apiError(500, 'INTERNAL_ERROR', 'משהו השתבש') : json(200, empty),
    });
    const { user } = renderApp(page);
    const alert = await screen.findByText('לא הצלחנו לטעון את הידע על העסק');
    fail = false;
    expect(alert).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'לנסות שוב' }));
    expect(await screen.findByLabelText('תיאור העסק')).toBeInTheDocument();
  });
});
