import { describe, expect, it } from 'vitest';
import { apiPaths } from './api-paths';
import {
  AI_ANSWER_MAX,
  AI_HISTORY_MAX_TURNS,
  AI_REPLY_MAX,
  aiAskRequestSchema,
  aiAskResponseSchema,
  aiMessages as m,
  aiOverviewResponseSchema,
  aiSettingsSchema,
  suggestReplyResponseSchema,
  updateAiSettingsRequestSchema,
} from './aiSettings';
import { can } from './permissions';
import { defaultErrorMessages } from './errors';

function issues(input: unknown): Record<string, string> {
  const res = updateAiSettingsRequestSchema.safeParse(input);
  if (res.success) return {};
  const out: Record<string, string> = {};
  for (const i of res.error.issues) out[i.path.join('.')] ??= i.message;
  return out;
}

describe('AI settings (F16)', () => {
  it('reads the empty column default as off + friendly', () => {
    expect(aiSettingsSchema.parse({})).toEqual({ enabled: false, tone: 'friendly' });
  });

  it('requires both keys on PUT, with Hebrew messages', () => {
    expect(issues({})).toEqual({ enabled: m.enabledInvalid, tone: m.toneInvalid });
    expect(issues({ enabled: 'yes', tone: 'rude' })).toEqual({
      enabled: m.enabledInvalid,
      tone: m.toneInvalid,
    });
    expect(updateAiSettingsRequestSchema.parse({ enabled: true, tone: 'formal' })).toEqual({
      enabled: true,
      tone: 'formal',
    });
  });

  it('drops unknown keys', () => {
    expect(
      updateAiSettingsRequestSchema.parse({ enabled: true, tone: 'friendly', model: 'x' }),
    ).toEqual({ enabled: true, tone: 'friendly' });
  });

  it('parses the overview and the suggestion shapes', () => {
    expect(
      aiOverviewResponseSchema.safeParse({
        settings: { enabled: true, tone: 'friendly' },
        usage: { used: 3, limit: 300, period: '2026-12', questions: { used: 1, limit: 200 } },
        available: true,
      }).success,
    ).toBe(true);
    expect(
      aiOverviewResponseSchema.safeParse({
        settings: {},
        usage: { used: 0, limit: 300, period: '2026-13', questions: { used: 0, limit: 200 } },
        available: true,
      }).success,
    ).toBe(false);
    expect(suggestReplyResponseSchema.safeParse({ reply: '', needsHuman: true }).success).toBe(
      true,
    );
    expect(
      suggestReplyResponseSchema.safeParse({
        reply: 'א'.repeat(AI_REPLY_MAX + 1),
        needsHuman: false,
      }).success,
    ).toBe(false);
  });

  it('lets every role suggest, and has Hebrew messages for the AI error codes', () => {
    expect(can('OWNER', 'ai.suggest')).toBe(true);
    expect(can('MANAGER', 'ai.suggest')).toBe(true);
    expect(can('EMPLOYEE', 'ai.suggest')).toBe(true);
    for (const code of ['AI_DISABLED', 'AI_QUOTA_EXCEEDED', 'AI_UNAVAILABLE'] as const) {
      expect(defaultErrorMessages[code]).toMatch(/[֐-׿]/);
    }
  });

  it('builds the paths', () => {
    expect(apiPaths.ai.overview('b1')).toBe('/api/v1/businesses/b1/ai');
    expect(apiPaths.ai.settings('b1')).toBe('/api/v1/businesses/b1/ai/settings');
    expect(apiPaths.ai.suggestReply('b1', 'l1')).toBe(
      '/api/v1/businesses/b1/leads/l1/ai/suggest-reply',
    );
  });

  it('parses the questions usage when present', () => {
    const usage = { used: 0, limit: 300, period: '2026-12' };
    const bad = { ...usage, questions: { used: -1, limit: 200 } };
    expect(
      aiOverviewResponseSchema.safeParse({ settings: {}, usage: bad, available: true }).success,
    ).toBe(false);
  });
});

function askIssues(input: unknown): Record<string, string> {
  const res = aiAskRequestSchema.safeParse(input);
  if (res.success) return {};
  const out: Record<string, string> = {};
  for (const i of res.error.issues) out[i.path.join('.')] ??= i.message;
  return out;
}

describe('ask your business (F16 slice 2)', () => {
  it('trims the question and defaults the history to empty', () => {
    expect(aiAskRequestSchema.parse({ question: '  כמה לידים היו החודש?  ' })).toEqual({
      question: 'כמה לידים היו החודש?',
      history: [],
    });
  });

  it('accepts up to six earlier turns, trimmed', () => {
    const history = Array.from({ length: AI_HISTORY_MAX_TURNS }, (_, i) => ({
      role: i % 2 ? 'assistant' : 'user',
      text: ` תור ${i} `,
    }));
    const parsed = aiAskRequestSchema.parse({ question: 'ומה לגבי החודש שעבר?', history });
    expect(parsed.history).toHaveLength(AI_HISTORY_MAX_TURNS);
    expect(parsed.history[0]).toEqual({ role: 'user', text: 'תור 0' });
  });

  it('refuses bad input with Hebrew messages', () => {
    expect(askIssues({})).toEqual({ question: m.questionRequired });
    expect(askIssues({ question: '   ' })).toEqual({ question: m.questionRequired });
    expect(askIssues({ question: 'א'.repeat(501) })).toEqual({ question: m.questionTooLong });
    expect(askIssues({ question: 'שאלה\u0000' })).toEqual({ question: m.invalidCharacters });
    expect(
      askIssues({
        question: 'שאלה',
        history: Array.from({ length: AI_HISTORY_MAX_TURNS + 1 }, () => ({
          role: 'user',
          text: 'x',
        })),
      }),
    ).toEqual({ history: m.historyTooLong });
    expect(askIssues({ question: 'שאלה', history: 'x' })).toEqual({ history: m.historyInvalid });
    expect(
      askIssues({
        question: 'שאלה',
        history: [
          { role: 'system', text: 'x' },
          { role: 'user', text: ' ' },
          { role: 'assistant', text: 'א'.repeat(1001) },
        ],
      }),
    ).toEqual({
      'history.0.role': m.historyInvalid,
      'history.1.text': m.historyTextRequired,
      'history.2.text': m.historyTextTooLong,
    });
  });

  it('bounds the answer and builds the path', () => {
    expect(aiAskResponseSchema.safeParse({ answer: 'א'.repeat(AI_ANSWER_MAX) }).success).toBe(true);
    expect(aiAskResponseSchema.safeParse({ answer: 'א'.repeat(AI_ANSWER_MAX + 1) }).success).toBe(
      false,
    );
    expect(apiPaths.ai.ask('b1')).toBe('/api/v1/businesses/b1/ai/ask');
  });

  it('has the chat texts for the quota and unavailable errors, in Hebrew', () => {
    expect(m.questionsQuotaExceeded).toMatch(/[֐-׿]/);
    expect(m.askUnavailable).toMatch(/[֐-׿]/);
    expect(m.questionsQuotaExceeded).toContain('עמוד הדוחות');
    expect(m.askUnavailable).toContain('עמוד הדוחות');
  });

  it('lets owners and managers ask, never employees', () => {
    expect(can('OWNER', 'ai.ask')).toBe(true);
    expect(can('MANAGER', 'ai.ask')).toBe(true);
    expect(can('EMPLOYEE', 'ai.ask')).toBe(false);
  });
});
