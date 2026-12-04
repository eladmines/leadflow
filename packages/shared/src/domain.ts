import { z } from 'zod';

/**
 * F33 — when the domain of the business's existing website expires, so it isn't forgotten. Read from
 * the registry (RDAP, or ISOC-IL's WHOIS for `.il`); never typed in by hand.
 */

/** The reminders, in days before the expiry (0 = the day it expires, or after). */
export const DOMAIN_REMINDER_DAYS = [60, 30, 7, 0] as const;

export const DOMAIN_CHECKS = ['ok', 'unsupported', 'failed'] as const;

export const domainExpiryResponseSchema = z.object({
  /** The domain being watched; null when the business has no existing website. */
  domain: z.string().nullable(),
  /** `ok` (read), `unsupported` (this ending has no public lookup), `failed` (try again later); null: not checked yet. */
  check: z.enum(DOMAIN_CHECKS).nullable(),
  expiresAt: z.string().datetime().nullable(),
  checkedAt: z.string().datetime().nullable(),
  /** Whole days until it expires (negative when it already has); null without a date. */
  daysLeft: z.number().int().nullable(),
  /** A lookup is running right now (it started because it was never done, or is a day old): ask again in a moment. */
  checking: z.boolean(),
});
export type DomainExpiryResponse = z.infer<typeof domainExpiryResponseSchema>;

export const domainApiPaths = {
  /** GET: what we know, and it starts a lookup if there is none yet. POST (owner): look it up now. */
  domain: (businessId: string) => `/api/v1/businesses/${businessId}/domain`,
} as const;
