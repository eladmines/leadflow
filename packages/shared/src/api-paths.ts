import { authApiPaths } from './auth';
import { businessApiPaths } from './business';
import { siteApiPaths } from './site';
import { leadsApiPaths } from './leads';
import { leadFieldsApiPaths } from './leadFields';
import { knowledgeApiPaths } from './businessKnowledge';
import { aiApiPaths } from './aiSettings';
import { teamApiPaths } from './team';
import { mediaApiPaths } from './media';
import { tasksApiPaths } from './tasks';
import { reportsApiPaths } from './reports';
import { customersApiPaths } from './customers';
import { appointmentsApiPaths } from './appointments';
import { quotesApiPaths } from './quotes';
import { whatsappApiPaths } from './whatsapp';
import { notificationsApiPaths } from './notifications';
import { conversationsApiPaths } from './conversations';
import { channelsApiPaths } from './channels';
import { embedApiPaths } from './embed';
import { domainApiPaths } from './domain';
import { discoveryApiPaths } from './discovery';

/**
 * Every API path, grouped by feature. Neither the API nor the web hardcodes path strings.
 * Tenant-scoped paths (F02+) will be functions of `businessId`.
 */
export const apiPaths = {
  discovery: discoveryApiPaths,
  auth: authApiPaths,
  businesses: businessApiPaths,
  site: siteApiPaths,
  leads: leadsApiPaths,
  leadFields: leadFieldsApiPaths,
  knowledge: knowledgeApiPaths,
  ai: aiApiPaths,
  team: teamApiPaths,
  media: mediaApiPaths,
  tasks: tasksApiPaths,
  reports: reportsApiPaths,
  customers: customersApiPaths,
  appointments: appointmentsApiPaths,
  quotes: quotesApiPaths,
  whatsapp: whatsappApiPaths,
  notifications: notificationsApiPaths,
  conversations: conversationsApiPaths,
  channels: channelsApiPaths,
  embed: embedApiPaths,
  domain: domainApiPaths,
} as const;
