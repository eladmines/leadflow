import { z } from 'zod';

/**
 * Error codes shared by API and web. The web maps codes to Hebrew copy;
 * the API also sends a Hebrew `message` as a fallback.
 */
export const errorCodeSchema = z.enum([
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
  /** F16: AI is switched off for this business (409). */
  'AI_DISABLED',
  /** F16: the business used its monthly suggestions (429). No AI call was made. */
  'AI_QUOTA_EXCEEDED',
  /** F16: AI is off for the platform or the provider failed (503). No unit is charged. */
  'AI_UNAVAILABLE',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

/** Consistent error body returned by every API endpoint. */
export const apiErrorBodySchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    /** Field path -> Hebrew message, for inline form errors. */
    fields: z.record(z.string()).optional(),
    requestId: z.string().optional(),
  }),
});
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

export const defaultErrorMessages: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'חלק מהשדות אינם תקינים',
  UNAUTHENTICATED: 'יש להתחבר כדי להמשיך',
  FORBIDDEN: 'אין לך הרשאה לבצע פעולה זו',
  NOT_FOUND: 'הפריט המבוקש לא נמצא',
  CONFLICT: 'הפעולה מתנגשת בנתונים קיימים',
  RATE_LIMITED: 'יותר מדי ניסיונות. נסו שוב בעוד מספר דקות',
  INTERNAL_ERROR: 'אירעה שגיאה בלתי צפויה. נסו שוב מאוחר יותר',
  AI_DISABLED: 'העוזר החכם כבוי בעסק הזה. אפשר להפעיל אותו בעמוד "עוזר AI"',
  AI_QUOTA_EXCEEDED: 'נוצלו כל הצעות התשובה של החודש. אפשר להמשיך לענות בעצמכם',
  AI_UNAVAILABLE: 'העוזר החכם לא זמין כרגע. נסו שוב מאוחר יותר או ענו בעצמכם',
};
