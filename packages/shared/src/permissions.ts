import { z } from 'zod';

/** Fixed roles in the MVP (D-008). Teams and custom permissions are an open decision (O-003). */
export const ROLES = ['OWNER', 'MANAGER', 'EMPLOYEE'] as const;
export const roleSchema = z.enum(ROLES);
export type Role = z.infer<typeof roleSchema>;

export const roleLabels: Record<Role, string> = {
  OWNER: 'בעל/ת העסק',
  MANAGER: 'מנהל/ת צוות',
  EMPLOYEE: 'עובד/ת',
};

/**
 * Permission matrix, enforced on the server (`requirePermission`). The web uses `can()` only to
 * hide controls; hiding is never the protection. Source: PRD §17.1 and §20.
 */
export const PERMISSIONS = {
  'business.view': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  /** PRD §17.1: the owner manages business details, site, subscription, team and settings. */
  'business.update': ['OWNER'],
  'members.view': ['OWNER', 'MANAGER'],
  /** PRD §20: managing employees — owner yes, manager "by permission" (not by default). */
  'members.manage': ['OWNER'],
  'site.view': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  /** PRD §20: site editing — owner yes, manager "by permission" (not by default), employee no. */
  'site.edit': ['OWNER'],
  'site.publish': ['OWNER'],
  /** Everyone can open the leads area; employees only see leads assigned to them (PRD §20). */
  'leads.view': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  'leads.view.all': ['OWNER', 'MANAGER'],
  /** Employees may create leads (assigned to themselves) and update leads assigned to them. */
  'leads.create': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  'leads.update': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  'leads.assign': ['OWNER', 'MANAGER'],
  /** PRD §20: exporting data — owner yes, manager "by permission" (not by default), employee no. */
  'leads.export': ['OWNER'],
  /** D-179: importing customers from a spreadsheet adds many records at once. */
  'customers.import': ['OWNER', 'MANAGER'],
  /** PRD §20: deleting data follows the same rule as exporting it. Deletes the lead for good. */
  'leads.delete': ['OWNER'],
  /** Everyone has tasks; employees see and manage only tasks assigned to them. */
  'tasks.view': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  'tasks.view.all': ['OWNER', 'MANAGER'],
  /**
   * F35 (D-213): switch the automatic follow-up tasks on or off for the business. Reading the
   * switches follows `tasks.view`.
   */
  'automations.manage': ['OWNER', 'MANAGER'],
  /** F17: everyone works with appointments; employees see and manage only their own. */
  'appointments.view': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  'appointments.view.all': ['OWNER', 'MANAGER'],
  'services.manage': ['OWNER', 'MANAGER'],
  /**
   * D-203 (F34): add, rename, reorder, archive and restore the business's custom lead fields.
   * Filling them in follows `leads.update`; reading them follows `leads.view`.
   */
  'leadFields.manage': ['OWNER', 'MANAGER'],
  /** F18: quotes follow lead visibility (employees: quotes on leads assigned to them). */
  'quotes.view': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  /** PRD §17.1: managers get access to inquiries and reports; employees don't. */
  'reports.view': ['OWNER', 'MANAGER'],
  /**
   * D-092: the WhatsApp inbox holds messages from numbers nobody has classified yet, which may be
   * private, so only owners and managers see and classify them.
   */
  'whatsapp.inbox': ['OWNER', 'MANAGER'],
  /**
   * F16 (D-231, Proposed): ask the AI to draft a reply in a lead's WhatsApp thread. Every role, but
   * only on leads the member can see (employees: leads assigned to them), like the thread itself.
   * The AI settings are edited with `business.update`.
   */
  'ai.suggest': ['OWNER', 'MANAGER', 'EMPLOYEE'],
  /**
   * F16 slice 2 (D-234, Proposed): ask the AI about the business ("שאל את העסק"). The answer comes
   * from business-wide aggregates (leads, money, quotes, appointments, tasks), so it follows
   * `reports.view`: owners and managers, never employees.
   */
  'ai.ask': ['OWNER', 'MANAGER'],
  /** F36 (D-237, Proposed): opportunities found outside the CRM are unassigned: owners and managers. */
  'discovery.view': ['OWNER', 'MANAGER'],
  'discovery.manage': ['OWNER', 'MANAGER'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
