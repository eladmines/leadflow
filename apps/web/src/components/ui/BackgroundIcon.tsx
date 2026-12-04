import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * A card's icon as a faint picture behind it, as on the Reports page. The card needs `relative`;
 * no `overflow-hidden`, so menus opening inside the card aren't cut off.
 */
export function BackgroundIcon({
  icon: Icon,
  tone,
}: {
  icon: LucideIcon;
  /** The section's colour class (D-141), e.g. `bg-sky-500`. */
  tone: string;
}) {
  return (
    <Icon
      aria-hidden
      className={cn(
        'pointer-events-none absolute end-14 top-3 h-14 w-14 opacity-10',
        tone.replace(/\bbg-/g, 'text-'),
      )}
    />
  );
}
