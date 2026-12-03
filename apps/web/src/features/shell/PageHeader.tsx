import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { cn } from '../../lib/cn';
import { navItemOf } from './nav';
import { PageRefresh } from './PageRefresh';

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
  // The section's icon beside the title, neutral (D-236).
  const item = navItemOf(useLocation().pathname);
  const Icon = item?.icon;
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-4 border-b border-surface-border',
        inPanel ? 'p-3 sm:px-4' : 'pb-4',
      )}
    >
      <div className="flex items-start gap-3">
        {item && Icon && (
          <span
            aria-hidden
            className={cn(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-surface-border text-ink-muted shadow-card',
            )}
          >
            <Icon className="h-4 w-4" />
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
