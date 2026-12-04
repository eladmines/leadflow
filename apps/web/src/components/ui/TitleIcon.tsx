import type { LucideIcon } from 'lucide-react';
import { cn } from '../../lib/cn';

/** A card's icon beside its title: in the section's colour, with no box or border around it. */
export function TitleIcon({
  icon: Icon,
  tone,
}: {
  icon: LucideIcon;
  /** The section's colour class (D-141), e.g. `bg-sky-500`. */
  tone: string;
}) {
  return (
    <Icon aria-hidden className={cn('mt-0.5 h-5 w-5 shrink-0', tone.replace(/\bbg-/g, 'text-'))} />
  );
}
