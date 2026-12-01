import { describe, expect, it } from 'vitest';
import { apiPaths } from './api-paths';
import {
  AI_REPLY_MAX,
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
        usage: { used: 3, limit: 300, period: '2026-12' },
        available: true,
      }).success,
    ).toBe(true);
    expect(
      aiOverviewResponseSchema.safeParse({
        settings: {},
        usage: { used: 0, limit: 300, period: '2026-13' },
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
});
