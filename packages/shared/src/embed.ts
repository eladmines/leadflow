import { z } from 'zod';

/**
 * F32 — what visitors do on the page, as counts only (never a visitor id). The script sends a small
 * batch per page view: the page, and what happened on it. Only these kinds are accepted.
 */
export const BEHAVIOR_EVENTS = [
  /** A page was opened. Label: its path. */
  'page',
  /** The first page of a browser session. Label: its path. */
  'landing',
  /** The visitor's screen: `mobile`, `tablet` or `desktop` (once per session). */
  'device',
  /** A tap on a contact link: `phone`, `whatsapp` or `email`. */
  'click',
  /** The visitor scrolled to `50` or `90` percent of the page. */
  'scroll',
  /** The visitor started filling a form (label `start`). */
  'form',
  /** A click on an element the owner chose to count (`data-sc-click` or `data-track`). Label: its name. */
  'cta',
  /** A section of a page was on screen for a moment. Label: `<page path>#<section name>`. */
  'section',
  /** A tap or click inside a section. Label: `<page path>#<section name>`. */
  'sclick',
] as const;

/** For Settings: what to paste on the site. */
export const embedInfoSchema = z.object({
  scriptUrl: z.string(),
  key: z.string(),
  /** The `<script>` tag, ready to paste before `</body>`. */
  snippet: z.string(),
});
export type EmbedInfo = z.infer<typeof embedInfoSchema>;

export const embedApiPaths = {
  /** GET (owner): the business's script tag. */
  info: (businessId: string) => `/api/v1/businesses/${businessId}/embed`,
  /** Public: the script itself (named neutrally: it counts visits, behavior and leads). */
  script: '/api/v1/embed/sc.js',
  /** Public: where the script posts a lead (no cookies, no CSRF header: protected by the key). */
  lead: '/api/v1/embed/lead',
  /** Public: a visit (F31), same rules as `lead`. */
  visit: '/api/v1/embed/visit',
  /** Public: what happened on a page (F32), same rules as `lead`. */
  event: '/api/v1/embed/event',
} as const;
