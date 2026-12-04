import { cn } from '../../lib/cn';
import { tr } from '../../i18n';

interface SpinnerProps {
  size?: 'sm' | 'md';
  /** Accessible label; pass "" when a parent already announces the busy state. */
  label?: string;
  /** A page or page section is loading: sit in the middle of it. */
  center?: boolean;
}

export function Spinner({ size = 'md', label = tr('טוען…'), center }: SpinnerProps) {
  return (
    <span
      role={label ? 'status' : undefined}
      className={cn(
        'items-center gap-2',
        center ? 'flex min-h-[60vh] w-full justify-center text-ink-muted' : 'inline-flex',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'animate-spin rounded-full border-2 border-current border-t-transparent',
          size === 'sm' ? 'h-4 w-4' : 'h-6 w-6',
        )}
      />
      {label && <span className="sr-only">{label}</span>}
    </span>
  );
}
