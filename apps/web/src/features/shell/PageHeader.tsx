import { CreditCard, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { navItemOf } from './nav';
import { PageRefresh } from './PageRefresh';

/** Pages that are reached from the user menu, not the side menu. */
const OUTSIDE_MENU: Record<string, { icon: typeof UserRound; color: { icon: string } }> = {
  account: { icon: UserRound, color: { icon: 'text-brand-600' } },
  billing: { icon: CreditCard, color: { icon: 'text-violet-500' } },
};

export function PageHeader({
  title,
  description,
  actions,
  inPanel = false,
  refresh = false,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** The top row of a page panel (D-117): padded, with a divider under it. */
  inPanel?: boolean;
  /** A "refresh" button for the whole page, after the actions. */
  refresh?: boolean;
}) {
  // The section's icon beside the title, in its menu colour (D-247). The title stays near-black.
  const { pathname } = useLocation();
  const item = navItemOf(pathname) ?? OUTSIDE_MENU[pathname.split('/')[3] ?? ''];
  const Icon = item?.icon;
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-4 border-b border-surface-border',
        inPanel ? 'p-3 sm:px-4' : 'pb-4',
      )}
    >
      <div className="flex items-start gap-2">
        {item && Icon && (
          <span aria-hidden className={cn('flex h-7 shrink-0 items-center', item.color.icon)}>
            <Icon className="h-5 w-5" />
          </span>
        )}
        <div className="flex flex-col gap-1">
          <h1 className="text-lg font-semibold tracking-tight text-ink">{title}</h1>
          {description && <p className="text-sm text-ink-muted">{description}</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {actions}
        {refresh && <PageRefresh />}
      </div>
    </div>
  );
}
