import { z } from 'zod';
import { INDUSTRIES } from './business';

/**
 * Lead discovery (F36): posts where people ask for a service, collected from authorised sources
 * shared by all businesses, classified once, and matched to each business by its settings.
 */

/** Cities a post can be located in and a business can ask for. Keep in step with the API's list. */
export const DISCOVERY_CITIES = [
  'jerusalem',
  'tel_aviv',
  'haifa',
  'rishon',
  'petah_tikva',
  'ashdod',
  'netanya',
  'beer_sheva',
  'bnei_brak',
  'holon',
  'ramat_gan',
  'ashkelon',
  'rehovot',
  'bat_yam',
  'herzliya',
  'kfar_saba',
  'hadera',
  'modiin',
  'raanana',
  'givatayim',
  'hod_hasharon',
  'nahariya',
  'afula',
  'tiberias',
  'eilat',
] as const;
export type DiscoveryCity = (typeof DISCOVERY_CITIES)[number];

export const discoveryCityLabels: Record<DiscoveryCity, string> = {
  jerusalem: 'ירושלים',
  tel_aviv: 'תל אביב',
  haifa: 'חיפה',
  rishon: 'ראשון לציון',
  petah_tikva: 'פתח תקווה',
  ashdod: 'אשדוד',
  netanya: 'נתניה',
  beer_sheva: 'באר שבע',
  bnei_brak: 'בני ברק',
  holon: 'חולון',
  ramat_gan: 'רמת גן',
  ashkelon: 'אשקלון',
  rehovot: 'רחובות',
  bat_yam: 'בת ים',
  herzliya: 'הרצליה',
  kfar_saba: 'כפר סבא',
  hadera: 'חדרה',
  modiin: 'מודיעין',
  raanana: 'רעננה',
  givatayim: 'גבעתיים',
  hod_hasharon: 'הוד השרון',
  nahariya: 'נהריה',
  afula: 'עפולה',
  tiberias: 'טבריה',
  eilat: 'אילת',
};

export const DISCOVERY_MAX_AREAS = 25;
export const DISCOVERY_MAX_KEYWORDS = 20;
export const DISCOVERY_KEYWORD_MAX = 40;

export const discoveryMessages = {
  tooManyKeywords: 'אפשר להוסיף עד 20 מילים',
  keywordLength: 'כל מילה או ביטוי: 2 עד 40 תווים',
  needsTarget: 'בחרו תחום אחד לפחות או הוסיפו מילת חיפוש',
} as const;

const keywords = z
  .array(
    z
      .string()
      .trim()
      .min(2, discoveryMessages.keywordLength)
      .max(DISCOVERY_KEYWORD_MAX, discoveryMessages.keywordLength),
  )
  .max(DISCOVERY_MAX_KEYWORDS, discoveryMessages.tooManyKeywords);

export const discoverySettingsSchema = z.object({
  enabled: z.boolean(),
  categories: z.array(z.enum(INDUSTRIES)).max(INDUSTRIES.length),
  /** Empty = everywhere. A post with no stated city matches any choice. */
  areas: z.array(z.enum(DISCOVERY_CITIES)).max(DISCOVERY_MAX_AREAS),
  keywords,
  excludeKeywords: keywords,
  /** Also show event planning to event trades (D-250). */
  includeRelated: z.boolean(),
});
export type DiscoverySettings = z.infer<typeof discoverySettingsSchema>;

/** What the business may change; `enabled` is set by the operator only (D-245). */
export const updateDiscoverySettingsSchema = discoverySettingsSchema.omit({ enabled: true });
export type UpdateDiscoverySettings = z.infer<typeof updateDiscoverySettingsSchema>;

export const discoveryOverviewResponseSchema = z.object({
  settings: discoverySettingsSchema,
  /** Enabled sources on this server; 0 means nothing is being collected. */
  activeSources: z.number().int(),
  lastCollectedAt: z.string().datetime().nullable(),
});
export type DiscoveryOverviewResponse = z.infer<typeof discoveryOverviewResponseSchema>;

export const DISCOVERY_STATUSES = ['new', 'saved', 'handled', 'dismissed'] as const;
export type DiscoveryStatus = (typeof DISCOVERY_STATUSES)[number];

export const discoveryLeadSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(DISCOVERY_STATUSES),
  /** Not asking for this trade, but planning an event (D-250). */
  related: z.boolean(),
  /** The post's text, with phone numbers, emails and handles removed. */
  text: z.string(),
  url: z.string().url(),
  sourceName: z.string(),
  /** The Facebook group's address; null for other sources. */
  sourceUrl: z.string().url().nullable(),
  category: z.string().nullable(),
  /** Every service asked for, the main one first (D-252). */
  categories: z.array(z.string()),
  city: z.string().nullable(),
  confidence: z.number(),
  postedAt: z.string().datetime(),
  matchedAt: z.string().datetime(),
});
export type DiscoveryLead = z.infer<typeof discoveryLeadSchema>;

export const discoveryLeadListResponseSchema = z.object({
  /** Newest first, at most 100. */
  leads: z.array(discoveryLeadSchema),
});
export type DiscoveryLeadListResponse = z.infer<typeof discoveryLeadListResponseSchema>;

/** Proactive outreach (D-258): educational institutions of a town, with the business's own marks. */
export const INSTITUTION_KINDS = [
  'daycare',
  'kindergarten',
  'elementary',
  'secondary',
  'school',
] as const;
export type InstitutionKind = (typeof INSTITUTION_KINDS)[number];

export const OUTREACH_NOTE_MAX = 500;
/** Kilometres around the chosen town; 0 = the town itself. */
export const OUTREACH_MAX_KM = 20;
export const OUTREACH_PAGE_SIZE = 50;

export const outreachInstitutionSchema = z.object({
  id: z.string(),
  name: z.string(),
  town: z.string(),
  kind: z.enum(INSTITUTION_KINDS),
  /** Straight line from the middle of the chosen town. */
  distanceKm: z.number().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  website: z.string().url().nullable(),
  /** The public page the details were read from. */
  contactSource: z.string().url().nullable(),
  /** When the business first marked that it approached them. */
  contactedAt: z.string().datetime().nullable(),
  note: z.string(),
});
export type OutreachInstitution = z.infer<typeof outreachInstitutionSchema>;

export const outreachListResponseSchema = z.object({
  /** Towns that were loaded; empty when none were. */
  towns: z.array(z.string()),
  town: z.string().nullable(),
  /** One page, those with contact details first, then nearest; `total` counts everything that matches. */
  institutions: z.array(outreachInstitutionSchema),
  total: z.number().int(),
});
export type OutreachListResponse = z.infer<typeof outreachListResponseSchema>;

export type UpdateOutreach = { contacted: boolean; note: string };

/** A Facebook group a business may post in (D-259), with its own marks. */
export const discoveryGroupSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  url: z.string().url(),
  /** Posts asking for a service, found there in the last 7 days. */
  recentRequests: z.number().int(),
  joined: z.boolean(),
  note: z.string(),
  /** When the business marked that it last posted there. */
  lastPostedAt: z.string().datetime().nullable(),
});
export type DiscoveryGroup = z.infer<typeof discoveryGroupSchema>;
export const discoveryGroupListResponseSchema = z.object({
  groups: z.array(discoveryGroupSchema),
});
export type DiscoveryGroupListResponse = z.infer<typeof discoveryGroupListResponseSchema>;

export const discoveryApiPaths = {
  overview: (businessId: string) => `/api/v1/businesses/${businessId}/discovery`,
  settings: (businessId: string) => `/api/v1/businesses/${businessId}/discovery/settings`,
  leads: (businessId: string) => `/api/v1/businesses/${businessId}/discovery/leads`,
  lead: (businessId: string, id: string) =>
    `/api/v1/businesses/${businessId}/discovery/leads/${id}`,
  groups: (businessId: string) => `/api/v1/businesses/${businessId}/discovery/groups`,
  group: (businessId: string, id: string) =>
    `/api/v1/businesses/${businessId}/discovery/groups/${id}`,
  outreach: (businessId: string) => `/api/v1/businesses/${businessId}/discovery/outreach`,
  institution: (businessId: string, id: string) =>
    `/api/v1/businesses/${businessId}/discovery/outreach/${id}`,
} as const;
