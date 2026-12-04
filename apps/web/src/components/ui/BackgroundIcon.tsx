import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';

/**
 * Put on the card that holds a `BackgroundIcon`: everything else in it is drawn over the icon.
 * No z-index or `overflow-hidden`, so menus opening inside the card aren't cut off or covered.
 */
export const withBackgroundIcon = 'relative [&>:not([data-background-icon])]:relative';

/** A card's icon as a watermark over the card's whole height, behind its content. */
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
      data-background-icon
      strokeWidth={1.25}
      className={cn(
        'pointer-events-none absolute end-3 top-2 h-[calc(100%-1rem)] w-auto max-w-[70%] opacity-[0.07]',
        tone.replace(/\bbg-/g, 'text-'),
      )}
    />
  );
}
