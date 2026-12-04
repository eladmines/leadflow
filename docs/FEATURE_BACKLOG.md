# Feature backlog

Ordered by business value and dependencies. **Status:** Planned · Design · In progress · QA · Done · Blocked.
Updated by the orchestrator after every completed task. Specs: `docs/features/Fxx.md`.

Smallest complete customer journey: **register → onboard → build site → publish → lead → CRM** (F01–F08).

| ID  | Feature                                                 | Value              | Depends on        | Parallel with | Pipeline                            | Status                                              |
| --- | ------------------------------------------------------- | ------------------ | ----------------- | ------------- | ----------------------------------- | --------------------------------------------------- |
| F00 | [Platform foundation](features/F00.md)                  | Prerequisite       | —                 | —             | Orchestrator                        | **Done**                                            |
| F01 | [Authentication & sessions](features/F01.md)            | Core               | F00               | —             | Architect → Backend ∥ Frontend → QA | **Done**                                            |
| F02 | [Business onboarding, tenancy & RBAC](features/F02.md)  | Core               | F01               | —             | Architect → Backend ∥ Frontend → QA | **Done**                                            |
| F03 | [App shell, navigation & dashboard](features/F03.md)    | Core               | F02 contract      | F02 backend   | Frontend → QA                       | **Done**                                            |
| F04 | [Site builder](features/F04.md)                         | Core               | F02, F03          | F05 backend   | Full pipeline                       | **Done**                                            |
| F05 | [Media & file storage](features/F05.md)                 | Core-adjacent      | F02               | F04           | Architect → Backend → Frontend → QA | **Done**                                            |
| F06 | [Publishing & public serving](features/F06.md)          | Core               | F04 (+F05 images) | F07 backend   | Full pipeline                       | **Done**                                            |
| F07 | [Lead capture forms](features/F07.md)                   | Core               | F06, F02          | F06           | Full pipeline                       | **Done**                                            |
| F08 | [CRM core](features/F08.md)                             | Core (journey end) | F07               | —             | Full pipeline                       | **Done**                                            |
| F09 | [Team invitations & member management](features/F09.md) | High               | F02               | F04–F08       | Backend ∥ Frontend → QA             | **Done**                                            |
| F10 | [Tasks / follow-ups](features/F10.md)                   | High               | F08               | F11 spike     | Full pipeline                       | **Done**                                            |
| F11 | Custom domains + HTTPS                                  | High               | F06 + POC spike   | F12           | Spike → full pipeline               | Planned                                             |
| F12 | WhatsApp connection & inbox                             | High               | F08 + POC spike   | F11           | Spike → full pipeline               | **Built** (templates, Embedded Signup planned)      |
| F13 | Plans, trial, billing & quotas                          | High               | F02, O-004        | F14           | Full pipeline                       | Planned                                             |
| F14 | Data export, deletion & retention                       | Beta-required      | F08, O-007        | F13           | Full pipeline                       | Planned                                             |
| F15 | Ops hardening: monitoring, backups, audit views         | Beta-required      | F00               | any           | Backend → QA                        | Planned                                             |
| F16 | AI agent (suggestions first) + hard budget              | Medium             | F12, F13          | F17–F19       | Full pipeline                       | **In progress** — slice 1: suggested replies with a self-hosted model (Ollama) + monthly cap; slice 2: "ask your business" ([spec](features/F16.md)); groundwork: business knowledge + "עוזר AI" page (D-225, D-226); later: auto-reply, handoff, consider merging with Automations |
| F17 | Appointments / calendar                                 | Medium             | F08               | F16           | Full pipeline                       | **Done**                                            |
| F18 | Quotes                                                  | Medium             | F08               | F16           | Full pipeline                       | **Done**                                            |
| F19 | Preset automations                                      | Medium             | F08, F10          | F16           | Full pipeline                       | Planned                                             |
| F20 | Reports & analytics                                     | Medium             | F08               | F16           | Full pipeline                       | **Built** (lite; custom ranges and exports planned) |
| F21 | Platform admin console (audited support access)         | Medium             | F02, F15          | any           | Full pipeline                       | Planned                                             |
| F23 | Facebook Messenger → leads (D-157)                      | Medium             | F12               | F16           | Full pipeline                       | **Built**                                           |
| F24 | Unified inbox: all channels, one screen (D-158)         | High               | F12, F23          | F16           | Full pipeline                       | **Built**                                           |
| F25 | Channels each business connects (D-159)                 | High               | F12, F23, F24     | F16           | Full pipeline                       | **Built**                                           |
| F26 | Lead attribution: source, ad, campaign (D-162)          | High               | F06, F07, F12     | F20           | Full pipeline                       | **Built**                                           |
| F27 | Email conversations (D-177)                             | High               | F24, F25          | F16           | Full pipeline                       | **Built** (provider open)                           |
| F29 | Gmail conversations (D-188)                             | High               | F24, F25, F27     | F16           | Full pipeline                       | **Built** (Google verification open)                |
| F30 | Leads and ad tracking for an external website (D-189) | Medium             | F07, F26          | F16           | Full pipeline              | **Built**                                           |
| F31 | Website visit counts in Reports (D-190)                 | Medium             | F26, F30          | F16           | Full pipeline              | **Built**                                           |
| F32 | What visitors do on the website, as counts (D-191)      | Medium             | F30, F31          | F16           | Full pipeline              | **Built**                                           |
| F33 | Domain expiry of the existing website, with reminders (D-193) | Medium             | D-094             | F16           | Full pipeline              | **Built** (needs outbound TCP 43 for `.il`)         |
| F34 | [Custom lead fields](features/F34.md) (D-203)            | High               | F08               | F16           | Full pipeline              | **Built**                                           |
| F28 | Instagram DMs → conversations and leads (D-187)         | High               | F23, F24, F25     | F16           | Full pipeline                       | **Built**                                           |
| F35 | [Linked tasks and automatic follow-ups](features/F35.md) (D-212..D-216) | High | F08, F10, F17, F18 | F16 | Full pipeline | **Built** |
| F36 | [Lead discovery](features/F36.md) (D-237..D-241)       | High               | F08, F16          | —             | Full pipeline              | **Built** (QA, authorised sources open) |

## Known issues

- 2026-11-27 — **NUL / lone-surrogate characters crash free-text fields with a 500** (found by F34 QA, QA-F34-03). Postgres can't store `\u0000` or a lone UTF-16 surrogate; F34's fields now refuse them with a 400, but other free-text inputs (lead name, message, notes, and likely others) probably still return 500. Fix once, centrally (shared schemas + API input layer), with tests. Priority: medium (no data leak, but a 500 instead of a Hebrew validation error).

## Dependency graph (core journey)

```
F00 ─► F01 ─► F02 ─┬─► F03 ─► F04 ─► F06 ─► F07 ─► F08 ─► F10 ─► F19
                   ├─► F05 ───────────┘ (images)        └─► F12 (after spike) ─► F16
                   ├─► F09                               └─► F17, F18, F20, F14
                   └─► F13 ─► F16
F06 ─► F11 (after spike)
```

## Task log

- 2026-10-27 — F00 complete: monorepo, API skeleton, Prisma baseline migration, web RTL kit,
  tests (13 unit/integration, 6 e2e), CI, planning docs, agent definitions.
- 2026-10-27 — F01 complete: 8 auth endpoints, 6 RTL screens, 182 tests + 7 e2e; QA verdict ready; QA-F01-1 (empty JSON body on logout) fixed.
- 2026-10-27 — F02 complete (built directly, no agent pipeline): businesses + memberships, tenant scope with auto route walker, owner-only edits, 4-step wizard with server-saved resume, business home. 229 unit/integration tests + 16 e2e (desktop + mobile).
- 2026-10-27 — F03 complete: app shell (right sidebar, mobile drawer, business switcher, skip link), dashboard with real setup checklist, coming-soon sections, team list, settings (details, areas, hours; owner-only edits). 240 unit/integration tests + 18 e2e.
- 2026-10-27 — F04 complete (MVP): one-page site builder, 2 templates, 8 section types, presets, autosave with revision locking + local backup, live sandboxed preview, owner-only edit. 262 unit/integration tests + 20 e2e.
- 2026-10-27 — F06 complete (MVP): subdomains, atomic publish into immutable versions, history/rollback/unpublish, public site server (CSP, ETag, robots, sitemap), editor publish/history UI. 291 unit/integration tests + 22 e2e.
- 2026-10-27 — F07 complete (MVP): no-JS lead form with signed tokens + spam filters, leads with contact matching and idempotency, owner/manager email, leads page + dashboard. Core journey register → onboard → site → publish → lead works end to end. 320 unit/integration tests + 26 e2e.
- 2026-10-27 — F08 complete (MVP): pipeline board with drag-and-drop + stage menu, list with search/filters, lead page with notes and history, manual leads with duplicate warning, employee visibility. **Stage 1 core journey (F01–F08) done.** 335 unit/integration tests + 28 e2e.
- 2026-10-27 — F09 complete: email invitations (7-day single-use, email-bound), join from link incl. registration, role changes, removal, resend/cancel. 352 unit/integration tests + 30 e2e.
- 2026-10-27 — F05 complete (MVP): image upload with server-side re-encoding (WebP, ≤1920px, EXIF stripped), storage interface, library with quota, logo/hero/about images and gallery, same-origin serving. 368 unit/integration tests + 32 e2e.
- 2026-10-27 — F10 complete: follow-up tasks (lead-linked or standalone), tasks page, lead + dashboard integration, email reminders via an in-process job. **Stage 1 complete.** 384 unit/integration tests + 35 e2e.
- 2026-10-28 — Small features: lead export to Excel/CSV (owner-only, injection-safe), account settings (name, password change with session sign-out and notice email).
- 2026-10-28 — F20 lite: reports page for owners/managers — new leads vs previous period, close rate, won/open value, average response time, leads over time (7/30/90 days), funnel by stage, sources. Full F20 (custom ranges, per-employee, exports) stays planned.
- 2026-10-28 — Small features 2: delete a lead (owner only), lead tags (edit, filter, suggestions, CSV), per-business new-lead email opt-out, dashboard "this week in numbers".
- 2026-10-28 — Site design v2: professional layout for both templates (menu, hero card/photo, service icons, accordion FAQ, CTA panel, footer, mobile call bar). No scripts; applies to live sites on next publish.
- 2026-10-28 — Templates: garage, clinic and food added (5 total); new sites start with sample photos copied into the media library; picker previews show the photos.
- 2026-10-28 — Visual editing step 1: click a section in the preview to edit it; hover toolbar to move/hide; "+" inserts a section in place; scroll position kept across edits.
- 2026-10-28 — Visual editing step 2: type directly on the page (titles, texts, services, prices, reviews, FAQ, buttons) and click photos to replace them.
- 2026-10-28 — Page-first editor: full-width preview, settings panel on demand (settings only on desktop), add/move/delete list items on the page, placeholders for empty fields.
- 2026-10-28 — Admin redesign: modern neutral look (tokens, UI kit, compact sidebar), Ctrl+K quick search, flat headers; fixed lead board labels widening the page.
- 2026-10-28 — Editable menu labels, second hero button and mobile-bar buttons on the page; business details (phone, address, hours, areas) editable from the editor in a dialog.
- 2026-10-28 — F17 appointments (first version): services, week/day calendar, booking with clash prevention, website appointment requests (manual approval), lead card and history.
- 2026-10-28 — F18 quotes (first version): from a lead, items/discount/VAT, numbered drafts, private link + email + WhatsApp, customer accept/reject with print-to-PDF, lead card and history. Fixed a leads-page search race that could undo a navigation.
- 2026-10-28 — Site pages: add pages (about, services, gallery, FAQ, contact, landing, blank), page switcher and settings in the editor, per-page Google details, live at /address with menu, phone menu and sitemap.
- 2026-10-28 — Editor: section settings window on click (look from the palette, settings, actions), text/button toolbar, site design window from the logo.
- 2026-10-28 — Custom site colours (main + accent) with a readability check and one-click darker fix.
- 2026-10-28 — Desktop editor without the side panel: page settings include Google, "+ מקטע" and hidden-sections menu above the preview.
- 2026-10-31 — Site design v3: cleaner, more professional customer-site look for all 5 templates (D-090). Applies to live sites on next publish.
- 2026-10-31 — F12 POC: WhatsApp via Meta Cloud API (D-091, proposed) — signed webhook, WhatsApp leads, conversation and replies on the lead page (24-hour window), delivery status, local simulator. See docs/features/F12.md.
- 2026-10-31 — WhatsApp number classification (D-092): known customers go straight to their lead, new numbers wait in the "שיחות" inbox, one click marks business (lead) or personal (deleted, ignored from then on); remembered; leads page points to waiting numbers.
- 2026-11-01 — Product tour (D-093): first-entry walkthrough of the main menu with spotlight bubbles (centred on phones), per-role steps, keyboard support, replay from "סיור במערכת".
- 2026-11-01 — Existing website (D-094): save the address of a site built elsewhere; "האתר שלי" shows it with a live preview and a "לא מנוהל ב-SimpleCatch" note, and still offers SimpleCatch templates.
- 2026-11-01 — Site options (D-095): change template after creating the site (logo, pages and address kept; live site unchanged until publish) and delete the SimpleCatch site (offline, address freed, leads and consent records kept) to go back to an existing website.
- 2026-11-01 — Page tours (D-096): "סיור בעמוד" on every main screen, with steps that adapt to what the page shows.
- 2026-11-01 — Notifications (D-097): bell with unread count and list, pop-ups for new leads and WhatsApp, events from the site form, WhatsApp, quotes and task reminders.
- 2026-11-03 — Management app in English (default) with a Hebrew switch (D-100): ~1,200 strings translated, LTR/RTL by language, locale-aware dates, English e2e journey.
- 2026-11-03 — Appointments calendar with free time slots (D-101): day/week time grid, opening hours, click a free slot to book.
- 2026-11-03 — WhatsApp booking bot (D-102): service → day → free time → confirm in WhatsApp lists, booked into the calendar; switch on the Conversations page; server-side free times in the business time zone.
- 2026-11-03 — Editable booking-bot messages (D-103): five messages with placeholders, insert buttons, live preview and restore-default.
- 2026-11-03 — Floating help button (D-104): page tour, product tour and quick search in one corner menu, replacing the header and menu tour buttons.
- 2026-11-03 — Animated help character (D-105) replaces the "?" icon; one-time hello bubble.
- 2026-11-03 — Booking-bot showcase (D-106): message + link + up to 3 photos for customers who don't book (cancel, team, no times, stopped mid-way), "See our work" option, once a day.
- 2026-11-03 — Bot per industry (D-107): 5 new industries, industry default messages, and an event-request flow (type → date → part of day → guests → area) for DJs, catering and photographers.
- 2026-11-04 — Bot personal touch (D-108): event businesses ask "check a date or personal chat" first, wanting a person or two misunderstandings hand over, dates not held unless chosen, pause the bot per customer from the lead.
- 2026-11-09 — Channels: one box template for every channel (D-161).
- 2026-11-22 — F29 Gmail conversations: connect Gmail from Settings → Channels, new mail waits to be marked business/personal, replies go from the same Gmail (D-188).
- 2026-11-23 — F30 external-website script: paste one script tag; forms marked `data-simplecatch` create leads with their ad source (D-189).
- 2026-11-23 — F31 website visits: SimpleCatch sites and the embed script count visits per source and campaign; Reports show visits and visit-to-inquiry (D-190).
- 2026-11-23 — F32 visitor behavior: pages, landing pages, devices, taps on phone/WhatsApp/email, scroll depth and forms started, as counts, in Reports (D-191).
- 2026-11-27 — F34 custom lead fields: each business defines up to 20 lead fields (text, number, date, choice, checkbox) in Settings, fills them on the lead card and New lead, filters and exports by them; quick add skips required fields (D-203, D-204, D-205). QA: 9/9 criteria, 5 defects fixed.
- 2026-11-23 — F33 domain expiry: read from the registry (RDAP, ISOC-IL WHOIS for .il), shown in Site, reminders at 60/30/7 days and on expiry (D-193).
- 2026-11-22 — F28 Instagram DMs: connect from Settings → Channels, messages become conversations and `instagram` leads, replies within 24 h (D-187).
- 2026-11-09 — Channels: Instagram and Email rows marked "Coming soon" (UI only, D-160).
- 2026-11-09 — F25 Settings → Channels: each business connects its WhatsApp (form) and Facebook Page (sign-in); tokens encrypted; messages routed by number/Page (D-159).
- 2026-11-09 — F24 unified inbox: WhatsApp and Facebook conversations in one list, open and reply on one screen, unread, filters, phone layout (D-158).
- 2026-11-08 — F23 Facebook Messenger → leads: Page messages wait in Conversations, become Facebook leads, replies within 24 h (D-157).
- 2026-11-08 — "Meanwhile" renamed "A peek at the business" (D-156).
- 2026-11-08 — "Meanwhile" editor: customer view behind a Preview button (D-155).
- 2026-11-08 — Automatic booking answers every message, also after a handoff; wrong-keyboard Hebrew understood; tokens hidden in logs (D-154).
- 2026-11-08 — Customers cancel a booked appointment on WhatsApp (notification + task) (D-153).
- 2026-11-08 — Customer bookings (WhatsApp, website) also create a "new appointment" task (D-152).
- 2026-11-08 — "Meanwhile" takes photos and a video; statuses lose videos; "Booking bot" → "Automatic booking" (D-151).
- 2026-11-08 — "Meanwhile" for both modes in its own card with a switch; plainer WhatsApp settings wording (D-149).
- 2026-11-08 — Bot messages and showcase editors open in pop-ups (D-148).
- 2026-11-08 — WhatsApp: automatic reply and booking bot as two cards with on/off switches, one at a time (D-147).
- 2026-11-08 — Automatic reply as one idea: pick a status, see and edit what customers get now (D-146).
- 2026-11-08 — Simpler Automatic reply tab: one "when a customer writes" line with Change, statuses folded, one save (D-145).
- 2026-11-08 — WhatsApp automatic replies: 3-step first-time setup, reopened with "Set up step by step" (D-144).
- 2026-11-08 — Business language: English businesses get English WhatsApp replies, bot, statuses, website and emails; stage names translated (D-143).
- 2026-11-08 — Customer websites in English or Hebrew: new sites follow the app language; English templates, form and pages (D-142).
- 2026-11-07 — Settings in tabs with coloured icons; coloured Team invite and Reports tiles (D-141).
- 2026-11-07 — Lead page: details always visible, the rest in tabs (notes, WhatsApp, tasks, appointments, quotes) (D-140).
- 2026-11-07 — Tasks/Appointments/Quotes: one main button, Services under More, coloured groups and empty states (D-139).
- 2026-11-07 — Customers & leads: New lead + More, one Filter button, colourful stages (D-138).
- 2026-11-07 — Section colours: coloured sidebar icons and a coloured icon tile by every page title (D-137).
- 2026-11-07 — My website start: "Please choose how to start" with two separate cards, build or link (D-136).
- 2026-11-07 — Colourful My website steps: gradient strip, coloured answer tiles, gradient step bar (D-135).
- 2026-11-07 — My website start in two steps: the question, then the address or the templates (D-134).
- 2026-11-07 — Email verification off by default (`EMAIL_VERIFICATION`), no banner or setup step; My website explains what the site is for (D-133).
- 2026-11-07 — My website start is one radio-button question instead of two cards (D-132).
- 2026-11-07 — Calmer dashboard and sidebar: "What needs you today" boxes, plain menu without open/close or coming-soon items (D-131).
- 2026-11-07 — My website starts with two choices: already have a site / build one (D-130).
- 2026-11-07 — Simpler Conversations page: three tabs, short texts, compact statuses (D-129).
- 2026-11-07 — Box descriptions behind a "?" bubble (D-128).
- 2026-11-07 — Dashboard boxes in plain, friendly words, counts as short sentences (D-127).
- 2026-11-07 — Simpler dashboard: welcome header and the section boxes only (D-126).
- 2026-11-07 — Sidebar topics open and close; only the current page's topic opens by itself (D-125).
- 2026-11-07 — Dashboard tiles: a box per section, grouped like the sidebar, with live counts (D-124).
- 2026-11-07 — `seed:demo` script: realistic sample data for a demo account (tagged "דוגמה", removable).
- 2026-11-06 — WhatsApp automatic reply by default, with one-click statuses ("At an event"…) and status videos (D-123).
- 2026-11-06 — Email verification hidden while no email is sent (D-122).
- 2026-11-06 — Phone numbers from any country with a country-code picker (D-121).
- 2026-11-06 — Email on free hosting (D-120): off by default (no more slow sign-up), Brevo over HTTPS when set up; SMTP fails fast.
- 2026-11-05 — Free test hosting ready (D-119): Render + Neon + Gmail, sites under /s/<name>, images in Postgres; steps in docs/DEPLOY.md.
- 2026-11-05 — Wider pages with smaller margins (D-118).
- 2026-11-05 — Page header (title and buttons) moved into the panel on Customers & leads, Quotes and Appointments (D-117).
- 2026-11-05 — Toolbar and content in one panel on Customers & leads, Quotes and Appointments (D-116).
- 2026-11-05 — Dropdowns: own chevron set in from the edge (both directions); stage dropdowns translated in English.
- 2026-11-05 — Leads board: white bordered columns with a line under each title, stronger card borders (and a slightly stronger border colour app-wide).
- 2026-11-05 — Leads board: always-visible side scrollbar and "earlier / later stages" arrow buttons when stages are out of view.
- 2026-11-05 — New logo: a target with a dart, open mark in the app, on a blue square as the tab icon (D-115).
- 2026-11-05 — Admin-style shell (D-114): white top bar (search, flags, bell, user), white sidebar in sections with a colour tile per feature, brighter blue, grey canvas.
- 2026-11-05 — Dashboard welcome is a light header with a slim progress bar instead of the blue banner (D-113).
- 2026-11-05 — Design made more professional (D-112): calm blue banner, soft tints instead of strong colours, no confetti or emoji.
- 2026-11-05 — Bright light-blue design (D-111): blue brand with coral highlights, light blue menu, colourful dashboard (banner with the helper, coloured number cards, stage tags).
- 2026-11-04 — Language switch is flag buttons at the top corner opposite the menu (desktop page top, mobile drawer, sign-in pages) instead of "English / עברית" text (D-110).
- 2026-11-04 — Save button for the bot settings on Conversations (D-109), with unsaved-changes notice and discard.
- 2026-11-03 — Page tours updated on every screen (dashboard incl. bell, language and helper; leads; lead; tasks; quotes; reports; settings). Conversations explains the inbox, the booking bot and each of its settings; Appointments explains the calendar, free times, colours and pending requests.
