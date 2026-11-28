import {
  apiPaths,
  businessWebPaths,
  type Business,
  type LeadDetailResponse,
  type Task,
} from '@simplecatch/shared';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callsTo, json, me, mockApi, renderApp, testBusiness, testUser } from '../../test/utils';
import { dueLabel, groupTasks } from './api';

afterEach(() => vi.unstubAllGlobals());

const id = testBusiness.id;
const tp = apiPaths.tasks;
const meKey = `GET ${apiPaths.auth.me}`;
const tasksPath = businessWebPaths.section(id, 'tasks');
const hours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();
let n = 0;
const task = (over: Partial<Task> = {}): Task => ({
  id: `9b000000-0000-4000-8000-00000000000${(n += 1) % 10}`,
  title: 'משימה',
  notes: null,
  dueAt: hours(1),
  status: 'OPEN',
  remind: true,
  completedAt: null,
  assignee: { id: testUser.id, name: 'דנה כהן' },
  lead: null,
  createdAt: new Date().toISOString(),
  ...over,
});

describe('tasks page', () => {
  it('ticks a whole group done with one button, and only that group', async () => {
    const late1 = task({
      id: '9b000000-0000-4000-8000-0000000000a1',
      title: 'להתקשר לרון',
      dueAt: hours(-3),
    });
    const late2 = task({
      id: '9b000000-0000-4000-8000-0000000000a2',
      title: 'לחזור לדנה',
      dueAt: hours(-2),
    });
    const later = task({
      id: '9b000000-0000-4000-8000-0000000000a3',
      title: 'פגישה',
      dueAt: hours(24 * 6),
    });
    const done = (t: Task) => ({ task: { ...t, status: 'DONE' } });
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`GET ${tp.list(id)}`]: () => json(200, { tasks: [late1, late2, later] }),
      [`PATCH ${tp.task(id, late1.id)}`]: () => json(200, done(late1)),
      [`PATCH ${tp.task(id, late2.id)}`]: () => json(200, done(late2)),
    });
    const { user } = renderApp(tasksPath);
    await screen.findByRole('list', { name: 'באיחור' });
    await user.click(screen.getByRole('button', { name: 'סימון כל המשימות כבוצעו: באיחור' }));
    await waitFor(() => {
      expect(callsTo(fetchMock, 'PATCH', tp.task(id, late1.id))).toEqual([{ status: 'DONE' }]);
      expect(callsTo(fetchMock, 'PATCH', tp.task(id, late2.id))).toEqual([{ status: 'DONE' }]);
    });
    // The other group is untouched.
    expect(callsTo(fetchMock, 'PATCH', tp.task(id, later.id))).toHaveLength(0);
  });

  it('groups open tasks by urgency and marks overdue ones', async () => {
    const endOfDay = new Date();
    endOfDay.setHours(23, 0, 0, 0);
    const tasks = [
      task({
        title: 'להתקשר לרון',
        dueAt: hours(-2),
        lead: { id: '5c000000-0000-4000-8000-000000000001', name: 'רון לוי' },
      }),
      task({
        title: 'לשלוח הצעה',
        dueAt: endOfDay.getTime() > Date.now() + 60_000 ? endOfDay.toISOString() : hours(0.02),
      }),
      task({ title: 'פגישה בשבוע הבא', dueAt: hours(24 * 6) }),
    ];
    mockApi({ [meKey]: me(testUser), [`GET ${tp.list(id)}`]: () => json(200, { tasks }) });
    renderApp(tasksPath);
    const overdue = await screen.findByRole('list', { name: 'באיחור' });
    expect(within(overdue).getByText('להתקשר לרון')).toBeInTheDocument();
    expect(within(overdue).getByText(/באיחור/)).toBeInTheDocument();
    expect(within(overdue).getByRole('link', { name: 'רון לוי' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'היום' })).getByText('לשלוח הצעה'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'בהמשך' })).getByText('פגישה בשבוע הבא'),
    ).toBeInTheDocument();
  });

  it('quick-adds a task with an ISO due time', async () => {
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`POST ${tp.list(id)}`]: () => json(201, { task: task() }),
    });
    const { user } = renderApp(tasksPath);
    // The form opens from the panel's "+ משימה חדשה" button.
    await user.click(await screen.findByRole('button', { name: 'משימה חדשה' }));
    const form = await screen.findByRole('form', { name: 'משימה חדשה' });
    await user.click(within(form).getByRole('button', { name: 'הוספה' }));
    expect(await within(form).findByText('יש לכתוב מה צריך לעשות')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('משימה חדשה'), 'להתקשר לרונית');
    await user.click(within(form).getByRole('button', { name: 'הוספה' }));
    await waitFor(() => expect(callsTo(fetchMock, 'POST', tp.list(id))).toHaveLength(1));
    const body = callsTo(fetchMock, 'POST', tp.list(id))[0];
    expect(body).toMatchObject({ title: 'להתקשר לרונית', leadId: null });
    expect(new Date(body.dueAt).getHours()).toBe(9); // default: tomorrow 09:00 local
  });

  it('links a new task to a customer found by search, and can unlink before saving', async () => {
    const leadId = '5c000000-0000-4000-8000-0000000000aa';
    const lead = {
      id: leadId,
      contact: {
        id: '5d000000-0000-4000-8000-0000000000aa',
        name: 'רונית כהן',
        phone: '+972521111111',
        email: null,
      },
      stage: { id: '1a000000-0000-4000-8000-000000000001', name: 'חדש', kind: 'OPEN' },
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
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`GET ${apiPaths.leads.list(id)}`]: () => json(200, { leads: [lead] }),
      [`GET ${apiPaths.leads.list(id)}?q=%D7%A8%D7%95%D7%A0%D7%99%D7%AA`]: () =>
        json(200, { leads: [lead] }),
      [`POST ${tp.list(id)}`]: () => json(201, { task: task() }),
    });
    const { user } = renderApp(tasksPath);
    // The form opens from the panel's "+ משימה חדשה" button.
    await user.click(await screen.findByRole('button', { name: 'משימה חדשה' }));
    const form = await screen.findByRole('form', { name: 'משימה חדשה' });
    await user.type(within(form).getByLabelText('משימה חדשה'), 'להתקשר');
    await user.type(within(form).getByLabelText('שיוך ללקוח (לא חובה)'), 'רונית');
    const found = await within(form).findByRole('button', { name: /רונית כהן/ });
    await user.click(found);
    // Picked: shown with a way to remove it.
    expect(within(form).getByText('רונית כהן')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'הסרת השיוך ללקוח' }));
    expect(within(form).getByLabelText('שיוך ללקוח (לא חובה)')).toBeInTheDocument();
    await user.type(within(form).getByLabelText('שיוך ללקוח (לא חובה)'), 'רונית');
    await user.click(await within(form).findByRole('button', { name: /רונית כהן/ }));

    await user.click(within(form).getByRole('button', { name: 'הוספה' }));
    await waitFor(() => expect(callsTo(fetchMock, 'POST', tp.list(id))).toHaveLength(1));
    expect(callsTo(fetchMock, 'POST', tp.list(id))[0]).toMatchObject({ title: 'להתקשר', leadId });
  });

  it('edits a task: new title, notes and a linked customer', async () => {
    const t = task({ title: 'להתקשר', notes: null });
    const leadId = '5c000000-0000-4000-8000-0000000000bb';
    const lead = {
      id: leadId,
      contact: {
        id: '5d000000-0000-4000-8000-0000000000bb',
        name: 'דנה לוי',
        phone: '+972522222222',
        email: null,
      },
      stage: { id: '1a000000-0000-4000-8000-000000000001', name: 'חדש', kind: 'OPEN' },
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
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`GET ${tp.list(id)}`]: () => json(200, { tasks: [t] }),
      [`GET ${apiPaths.leads.list(id)}`]: () => json(200, { leads: [lead] }),
      [`GET ${apiPaths.leads.list(id)}?q=%D7%93%D7%A0%D7%94`]: () => json(200, { leads: [lead] }),
      [`PATCH ${tp.task(id, t.id)}`]: () => json(200, { task: { ...t, title: 'להתקשר לדנה' } }),
    });
    const { user } = renderApp(tasksPath);
    await user.click(await screen.findByRole('button', { name: 'עריכת המשימה: להתקשר' }));
    const dialog = await screen.findByRole('dialog', { name: 'עריכת משימה' });
    const title = within(dialog).getByLabelText('מה צריך לעשות');
    await user.clear(title);
    await user.type(title, 'להתקשר לדנה');
    await user.type(within(dialog).getByLabelText('הערות'), 'אחרי 5');
    await user.type(within(dialog).getByLabelText('שיוך ללקוח (לא חובה)'), 'דנה');
    await user.click(await within(dialog).findByRole('button', { name: /דנה לוי/ }));
    await user.click(within(dialog).getByRole('button', { name: 'שמירה' }));
    await waitFor(() => expect(callsTo(fetchMock, 'PATCH', tp.task(id, t.id))).toHaveLength(1));
    expect(callsTo(fetchMock, 'PATCH', tp.task(id, t.id))[0]).toMatchObject({
      title: 'להתקשר לדנה',
      notes: 'אחרי 5',
      leadId,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('ticks a task done (optimistic) and saves it', async () => {
    const t = task({ title: 'לשלוח הצעה' });
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`GET ${tp.list(id)}`]: () => json(200, { tasks: [t] }),
      [`PATCH ${tp.task(id, t.id)}`]: () => json(200, { task: { ...t, status: 'DONE' } }),
    });
    const { user } = renderApp(tasksPath);
    await user.click(await screen.findByRole('checkbox', { name: 'סימון כבוצעה: לשלוח הצעה' }));
    await waitFor(() =>
      expect(callsTo(fetchMock, 'PATCH', tp.task(id, t.id))).toEqual([{ status: 'DONE' }]),
    );
  });

  it('managers switch between "mine" and the whole team', async () => {
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`GET ${apiPaths.businesses.detail(id)}`]: () =>
        json(200, { business: { ...testBusiness, role: 'MANAGER' } as Business }),
    });
    const { user } = renderApp(tasksPath);
    await user.click(await screen.findByRole('button', { name: 'של כל הצוות' }));
    await waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => String(u) === tp.list(id))).toBe(true),
    );
    expect(fetchMock.mock.calls.some(([u]) => String(u) === `${tp.list(id)}?assigneeId=me`)).toBe(
      true,
    );
  });
});

describe('tasks elsewhere', () => {
  it('the lead page lists the lead tasks and adds new ones linked to it', async () => {
    const leadId = '5c000000-0000-4000-8000-000000000001';
    const detail: LeadDetailResponse = {
      lead: {
        id: leadId,
        contact: {
          id: '5d000000-0000-4000-8000-000000000001',
          name: 'רון לוי',
          phone: null,
          email: 'ron@example.com',
        },
        stage: { id: '0a000000-0000-4000-8000-000000000001', name: 'חדש', kind: 'OPEN' },
        source: 'manual',
        sourceUrl: null,
        message: null,
        owner: null,
        value: { won: 0, open: 0 },
        nextTask: null,
        tags: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      activities: [],
    };
    const fetchMock = mockApi({
      [meKey]: me(testUser),
      [`GET ${apiPaths.leads.detail(id, leadId)}`]: () => json(200, detail),
      [`GET ${tp.list(id)}`]: () => json(200, { tasks: [task({ title: 'לחזור לרון' })] }),
      [`POST ${tp.list(id)}`]: () => json(201, { task: task() }),
    });
    const { user } = renderApp(`${businessWebPaths.section(id, 'leads')}/${leadId}?tab=tasks`);
    // D-219: the tasks have their own tab (with its count); "+ משימה" in it opens the form.
    const tab = await screen.findByRole('tab', { name: 'משימות, 1 פתוחות' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    const card = screen.getByRole('tabpanel');
    const list = await within(card).findByRole('list', { name: 'משימות הליד' });
    expect(within(list).getByText('לחזור לרון')).toBeInTheDocument();
    expect(within(card).queryByRole('form', { name: 'משימה חדשה' })).not.toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: '+ משימה' }));
    const form = within(card).getByRole('form', { name: 'משימה חדשה' });
    expect(within(form).getByLabelText('משימה חדשה')).toHaveFocus();
    await user.type(within(form).getByLabelText('משימה חדשה'), 'לשלוח הצעת מחיר');
    await user.click(within(form).getByRole('button', { name: 'הוספה' }));
    await waitFor(() =>
      expect(callsTo(fetchMock, 'POST', tp.list(id))[0]).toMatchObject({
        title: 'לשלוח הצעת מחיר',
        leadId,
      }),
    );
    // The form closes after adding.
    await waitFor(() =>
      expect(within(card).queryByRole('form', { name: 'משימה חדשה' })).not.toBeInTheDocument(),
    );
  });

  it('the dashboard counts my overdue tasks', async () => {
    mockApi({
      [meKey]: me(testUser),
      [`GET ${tp.list(id)}`]: () =>
        json(200, { tasks: [task({ title: 'דחוף', dueAt: hours(-1) })] }),
    });
    renderApp(businessWebPaths.home(id));
    // The "Late tasks" box counts them (D-131).
    const late = await screen.findByRole('link', { name: /משימות באיחור/ });
    await waitFor(() => expect(late).toHaveTextContent(/^1/));
  });
});

describe('task helpers', () => {
  it('groups and labels by local day', () => {
    const now = new Date(2026, 9, 27, 12, 0);
    const at = (d: number, h: number) => new Date(2026, 9, d, h, 0).toISOString();
    const g = groupTasks(
      [
        task({ dueAt: at(27, 9) }),
        task({ dueAt: at(27, 18) }),
        task({ dueAt: at(28, 9) }),
        task({ status: 'DONE', dueAt: at(26, 9) }),
      ],
      now,
    );
    expect([g.overdue.length, g.today.length, g.upcoming.length, g.done.length]).toEqual([
      1, 1, 1, 1,
    ]);
    expect(dueLabel(at(27, 18), now)).toMatch(/^היום/);
    expect(dueLabel(at(28, 9), now)).toMatch(/^מחר/);
    expect(dueLabel(at(26, 9), now)).toMatch(/^אתמול/);
  });
});
