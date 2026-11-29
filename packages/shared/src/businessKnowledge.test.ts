import { describe, expect, it } from 'vitest';
import { apiPaths } from './api-paths';
import {
  businessKnowledgeSchema,
  KNOWLEDGE_FAQ_MAX,
  knowledgeMessages as m,
  updateKnowledgeRequestSchema,
} from './businessKnowledge';

/** The first issue's message per dotted path. */
function issues(input: unknown): Record<string, string> {
  const res = updateKnowledgeRequestSchema.safeParse(input);
  if (res.success) return {};
  const out: Record<string, string> = {};
  for (const i of res.error.issues) out[i.path.join('.')] ??= i.message;
  return out;
}

describe('business knowledge (D-225)', () => {
  it('accepts a full body and trims the texts', () => {
    const parsed = businessKnowledgeSchema.parse({
      description: '  מספרה בתל אביב  ',
      faq: [{ question: ' יש חניה? ', answer: ' כן, בחינם ' }],
      policies: 'ביטול עד 24 שעות מראש',
    });
    expect(parsed).toEqual({
      description: 'מספרה בתל אביב',
      faq: [{ question: 'יש חניה?', answer: 'כן, בחינם' }],
      policies: 'ביטול עד 24 שעות מראש',
    });
  });

  it('fills missing keys with empty values', () => {
    expect(businessKnowledgeSchema.parse({})).toEqual({ description: '', faq: [], policies: '' });
  });

  it('enforces the limits with Hebrew messages', () => {
    expect(issues({ description: 'א'.repeat(1001) })).toEqual({
      description: m.descriptionTooLong,
    });
    expect(issues({ description: 'א'.repeat(1000) })).toEqual({});
    expect(issues({ policies: 'א'.repeat(3001) })).toEqual({ policies: m.policiesTooLong });
    const pair = { question: 'ש', answer: 'ת' };
    expect(issues({ faq: Array(KNOWLEDGE_FAQ_MAX + 1).fill(pair) })).toEqual({ faq: m.faqTooMany });
    expect(issues({ faq: Array(KNOWLEDGE_FAQ_MAX).fill(pair) })).toEqual({});
    expect(issues({ faq: 'x' })).toEqual({ faq: m.faqInvalid });
  });

  it('checks every question and answer', () => {
    expect(
      issues({
        faq: [
          { question: '   ', answer: 'ת' },
          { question: 'ש'.repeat(201), answer: 'ת'.repeat(1001) },
          { answer: '' },
        ],
      }),
    ).toEqual({
      'faq.0.question': m.questionRequired,
      'faq.1.question': m.questionTooLong,
      'faq.1.answer': m.answerTooLong,
      'faq.2.question': m.questionRequired,
      'faq.2.answer': m.answerRequired,
    });
  });

  it('refuses characters that cannot be stored and non-text values', () => {
    expect(issues({ description: 'a\u0000b' })).toEqual({ description: m.invalidCharacters });
    expect(issues({ policies: 5 })).toEqual({ policies: m.textInvalid });
  });

  it('has an api path', () => {
    expect(apiPaths.knowledge.detail('b1')).toBe('/api/v1/businesses/b1/knowledge');
  });
});
