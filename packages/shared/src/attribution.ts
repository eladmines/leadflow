import { z } from 'zod';

/**
 * F26 — Where a lead came from: the source, ad and campaign behind it (D-162).
 * Website leads: read from the landing URL (click ids, `utm_*`) and the referrer by the public site
 * server, kept in a first-party cookie until the form is sent. WhatsApp/Messenger leads: Meta's ad
 * `referral`. Only names are kept — never a click id's value, never personal data.
 */

export const ATTRIBUTION_SOURCES = [
  'google_ads',
  'google',
  'meta_ads',
  'meta',
  'tiktok',
  'microsoft_ads',
  'utm',
  'referral',
  'direct',
] as const;
export type AttributionSource = (typeof ATTRIBUTION_SOURCES)[number];

/** Hebrew names (the web app shows them through `tr`). `utm` and `referral` show their own name. */
export const attributionSourceLabels: Record<AttributionSource, string> = {
  google_ads: 'Google Ads',
  google: 'גוגל (חיפוש)',
  meta_ads: 'מודעות פייסבוק / אינסטגרם',
  meta: 'פייסבוק / אינסטגרם',
  tiktok: 'TikTok',
  microsoft_ads: 'Microsoft Ads',
  utm: 'קמפיין אחר',
  referral: 'אתר אחר',
  direct: 'ישיר',
};
export const UNKNOWN_SOURCE_LABEL = 'לא ידוע';

export const CLICK_ID_TYPES = ['gclid', 'fbclid', 'ttclid', 'msclkid', 'ctwa'] as const;

const text = (max: number) =>
  z
    .string()
    .trim()
    .transform((v) => v.slice(0, max))
    .optional()
    .catch(undefined);

export const attributionSchema = z.object({
  source: z.enum(ATTRIBUTION_SOURCES),
  /** `utm_source` as given (for `utm`), e.g. "newsletter". */
  utmSource: text(60),
  medium: text(60),
  campaign: text(100),
  term: text(100),
  content: text(100),
  clickIdType: z.enum(CLICK_ID_TYPES).optional().catch(undefined),
  /** Host only, e.g. "www.google.com". */
  referrerHost: text(100),
  /** Path only, no query, e.g. "/about". */
  landingPath: text(100),
  /** Meta ad (Click to WhatsApp / Messenger). */
  adId: text(40),
  adHeadline: text(120),
  seenAt: z.string().datetime(),
});
export type Attribution = z.infer<typeof attributionSchema>;

/** Name to show: the utm_source or referring host when that's what we know. */
export function attributionName(a: Pick<Attribution, 'source' | 'utmSource' | 'referrerHost'>) {
  if (a.source === 'utm' && a.utmSource) return a.utmSource;
  if (a.source === 'referral' && a.referrerHost) return a.referrerHost.replace(/^www\./, '');
  return attributionSourceLabels[a.source];
}
