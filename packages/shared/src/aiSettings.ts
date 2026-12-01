import { z } from 'zod';
import { WHATSAPP_TEXT_MAX } from './whatsapp';

/**
 * F16 slice 1 (D-227..D-230) — AI suggested replies. The AI only drafts: the suggestion fills the
 * lead's WhatsApp composer and a person edits and sends it (D-228). Each business has an on/off
 * switch and a tone (`businesses.ai_settings`, edited with `business.update`) and a monthly
 * suggestion cap (D-229, `ai_usage`).
 *
 * The API (Python) mirrors these rules in `apps/api-py/app/modules/ai/schemas.py`; keep the values
 * and the Hebrew messages identical on both sides.
 */

export const AI_TONES = ['friendly', 'formal'] as const;
export const aiToneSchema = z.enum(AI_TONES);
export type AiTone = z.infer<typeof aiToneSchema>;

export const aiToneLabels: Record<AiTone, string> = {
  friendly: 'ידידותי',
  formal: 'רשמי',
};

/** A suggestion never exceeds what the composer can send (the WhatsApp text limit). */
export const AI_REPLY_MAX = WHATSAPP_TEXT_MAX;

export const aiMessages = {
  enabledInvalid: 'יש לבחור אם העוזר פעיל',
  toneInvalid: 'יש לבחור סגנון כתיבה',
  /** 409 `CONFLICT` from suggest-reply: no thread messages and no form message (D-232 (7)). */
  nothingToAnswer: 'אין עדיין הודעה מהלקוח לענות עליה',
} as const;

const m = aiMessages;

const enabled = z.boolean({
  required_error: m.enabledInvalid,
  invalid_type_error: m.enabledInvalid,
});
const tone = z.enum(AI_TONES, { errorMap: () => ({ message: m.toneInvalid }) });

/**
 * The stored shape. Missing keys take the defaults (AI off, friendly tone), so `{}` (the column
 * default) reads as "off". Use it to read `businesses.ai_settings`.
 */
export const aiSettingsSchema = z.object({
  enabled: enabled.default(false),
  tone: tone.default('friendly'),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;

export const defaultAiSettings: AiSettings = { enabled: false, tone: 'friendly' };

/** PUT body: the whole settings object, both keys required (a missing key is a 400, never "off"). */
export const updateAiSettingsRequestSchema = z.object({ enabled, tone });
export type UpdateAiSettingsRequest = z.infer<typeof updateAiSettingsRequestSchema>;

/** `YYYY-MM`: the calendar month (UTC) the usage counts belong to. */
export const aiPeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

export const aiUsageSchema = z.object({
  /** Suggestions reserved this month (failed calls are given back). */
  used: z.number().int().nonnegative(),
  /** The business's monthly cap (`AI_MONTHLY_SUGGESTIONS` now; per plan with F13). */
  limit: z.number().int().nonnegative(),
  period: aiPeriodSchema,
});
export type AiUsage = z.infer<typeof aiUsageSchema>;

/** GET /ai. */
export const aiOverviewResponseSchema = z.object({
  settings: aiSettingsSchema,
  usage: aiUsageSchema,
  /**
   * False when the platform has AI switched off (`AI_PROVIDER=off`): the page says the assistant is
   * unavailable and the composer hides the button, whatever `settings.enabled` is.
   */
  available: z.boolean(),
});
export type AiOverviewResponse = z.infer<typeof aiOverviewResponseSchema>;

/** PUT /ai/settings returns the saved settings. */
export const aiSettingsResponseSchema = z.object({ settings: aiSettingsSchema });
export type AiSettingsResponse = z.infer<typeof aiSettingsResponseSchema>;

/**
 * POST /leads/:leadId/ai/suggest-reply (no body). `reply` is a draft for the composer, at most
 * `AI_REPLY_MAX` characters. `needsHuman` is true when the business knowledge doesn't answer the
 * customer: `reply` is then always `""` (the model's text is discarded, D-232) and the UI shows only
 * the "not enough information" hint. Prices in a reply are written with ₪.
 */
export const suggestReplyResponseSchema = z.object({
  reply: z.string().max(AI_REPLY_MAX),
  needsHuman: z.boolean(),
});
export type SuggestReplyResponse = z.infer<typeof suggestReplyResponseSchema>;

export const aiApiPaths = {
  /** GET: settings + this month's usage (`business.view`). */
  overview: (businessId: string) => `/api/v1/businesses/${businessId}/ai`,
  /** PUT: the business's AI settings (`business.update`). */
  settings: (businessId: string) => `/api/v1/businesses/${businessId}/ai/settings`,
  /** POST: draft a reply for this lead's WhatsApp thread (`ai.suggest` + lead visibility). */
  suggestReply: (businessId: string, leadId: string) =>
    `/api/v1/businesses/${businessId}/leads/${leadId}/ai/suggest-reply`,
} as const;
