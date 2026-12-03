import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /** A friendly icon on a coloured tile (D-139), usually the section's own. */
  icon?: LucideIcon;
  /** Kept for callers; tiles are neutral since D-236. */
  tone?: string;
  /** Inside a panel: no frame of its own. */
  bare?: boolean;
}

export function EmptyState({
  title,
  description,
  action,
  icon: Icon,
  bare = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-6 py-12 text-center',
        !bare && 'rounded-xl border border-dashed border-surface-border bg-surface',
      )}
    >
      {Icon && (
        <span
          aria-hidden
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-lg border border-surface-border text-ink-muted shadow-card',
          )}
        >
          <Icon className="h-5 w-5" />
        </span>
      )}
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      {description && <p className="max-w-md text-sm text-ink-muted">{description}</p>}
      {action}
    </div>
  );
}
