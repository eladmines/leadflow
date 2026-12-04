import { can, type Role } from '@simplecatch/shared';
import { useDiscoveryOverview } from '../discovery/api';
import { navItems, type NavItem } from './nav';

/** The sections this person sees: by role, and discovery only where the operator turned it on (D-245). */
export function useNavItems(business: { id: string; role: Role }): NavItem[] {
  const discovery = useDiscoveryOverview(business.id, can(business.role, 'discovery.view'));
  return navItems.filter(
    (item) =>
      (!item.permission || can(business.role, item.permission)) &&
      (item.segment !== 'discovery' || discovery.data?.settings.enabled === true),
  );
}
