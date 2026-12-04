import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** A column title of a record table: a grey icon and the name. */
export function HeadCell({
  icon: Icon,
  children,
  className,
}: {
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('flex min-w-0 items-center gap-2', className)}>
      <Icon aria-hidden className="h-4 w-4 shrink-0" />
      {children}
    </span>
  );
}
