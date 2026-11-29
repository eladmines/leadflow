import { z } from 'zod';
import type { OpeningHours } from './business';
import { hasInvalidCharacters } from './leadFields';

/**
 * D-225 — What the business tells the coming AI (Settings → "ידע על העסק"): a short description,
 * questions and answers, and policies. Edited by `business.update` (owner), read by members.
 * The GET also returns a read-only `context`, assembled by the server from data that already
 * exists (services, opening hours, service areas, address, phone), for the "what the AI will know"
 * preview.
 *
 * The API (Python) mirrors these rules in `apps/api-py/app/modules/knowledge/schemas.py`; keep the
 * limits and the Hebrew messages identical on both sides.
 */

export const KNOWLEDGE_DESCRIPTION_MAX = 1000;
export const KNOWLEDGE_FAQ_MAX = 50;
export const KNOWLEDGE_QUESTION_MAX = 200;
export const KNOWLEDGE_ANSWER_MAX = 1000;
export const KNOWLEDGE_POLICIES_MAX = 3000;

export const knowledgeMessages = {
  textInvalid: 'יש להזין טקסט',
  descriptionTooLong: 'התיאור יכול להכיל עד 1,000 תווים',
  faqInvalid: 'רשימת השאלות אינה תקינה',
  faqTooMany: 'אפשר עד 50 שאלות ותשובות',
  questionRequired: 'יש להזין שאלה',
  questionTooLong: 'השאלה יכולה להכיל עד 200 תווים',
  answerRequired: 'יש להזין תשובה',
  answerTooLong: 'התשובה יכולה להכיל עד 1,000 תווים',
  policiesTooLong: 'המדיניות יכולה להכיל עד 3,000 תווים',
  invalidCharacters: 'הטקסט מכיל תווים לא תקינים. מחקו אותם ונסו שוב',
} as const;

const m = knowledgeMessages;

/** Trimmed text up to `max` characters; `required` refuses an empty one. */
function text(max: number, tooLong: string, required?: string) {
  const base = z
    .string({ invalid_type_error: required ?? m.textInvalid, required_error: required })
    .trim();
  return (required ? base.min(1, required) : base)
    .max(max, tooLong)
    .refine((s) => !hasInvalidCharacters(s), m.invalidCharacters);
}

export const knowledgeFaqItemSchema = z.object(
  {
    question: text(KNOWLEDGE_QUESTION_MAX, m.questionTooLong, m.questionRequired),
    answer: text(KNOWLEDGE_ANSWER_MAX, m.answerTooLong, m.answerRequired),
  },
  { invalid_type_error: m.faqInvalid },
);
export type KnowledgeFaqItem = z.infer<typeof knowledgeFaqItemSchema>;

/** PUT body (the whole knowledge, replaced) and the stored shape. Missing keys are empty. */
export const businessKnowledgeSchema = z.object({
  description: text(KNOWLEDGE_DESCRIPTION_MAX, m.descriptionTooLong).default(''),
  faq: z
    .array(knowledgeFaqItemSchema, { invalid_type_error: m.faqInvalid })
    .max(KNOWLEDGE_FAQ_MAX, m.faqTooMany)
    .default([]),
  policies: text(KNOWLEDGE_POLICIES_MAX, m.policiesTooLong).default(''),
});
export type BusinessKnowledge = z.infer<typeof businessKnowledgeSchema>;

export const updateKnowledgeRequestSchema = businessKnowledgeSchema;
export type UpdateKnowledgeRequest = z.input<typeof updateKnowledgeRequestSchema>;

export const emptyKnowledge: BusinessKnowledge = { description: '', faq: [], policies: '' };

/** One active service, as the AI will see it. `price` in whole shekels, or null. */
export interface KnowledgeService {
  name: string;
  durationMin: number;
  price: number | null;
}

/** Read-only: what already exists about the business (not edited on this screen). */
export interface KnowledgeContext {
  name: string;
  phone: string | null;
  address: string | null;
  serviceAreas: string[];
  openingHours: OpeningHours | null;
  services: KnowledgeService[];
}

export interface KnowledgeResponse {
  knowledge: BusinessKnowledge;
  context: KnowledgeContext;
}

export const knowledgeApiPaths = {
  detail: (businessId: string) => `/api/v1/businesses/${businessId}/knowledge`,
} as const;
