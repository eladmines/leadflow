import {
  Activity,
  AlarmClock,
  Banknote,
  Briefcase,
  CalendarDays,
  CircleDot,
  Clock,
  Compass,
  Hash,
  History,
  Link2,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  SquareCheck,
  Tag,
  Type,
  UserRound,
  Users,
  Settings2,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';

/** One colour per kind of information, the same in every table. */
const COLORS = new Map<LucideIcon, string>([
  [UserRound, 'text-violet-500'],
  [Users, 'text-violet-500'],
  [Tag, 'text-violet-500'],
  [Phone, 'text-emerald-600'],
  [MapPin, 'text-emerald-600'],
  [Banknote, 'text-emerald-600'],
  [MessageCircle, 'text-emerald-600'],
  [Mail, 'text-sky-500'],
  [CircleDot, 'text-sky-500'],
  [Link2, 'text-sky-500'],
  [CalendarDays, 'text-amber-500'],
  [Clock, 'text-amber-500'],
  [AlarmClock, 'text-amber-500'],
  [History, 'text-amber-500'],
  [Activity, 'text-rose-500'],
  [Compass, 'text-indigo-500'],
  [Type, 'text-indigo-500'],
  [ShieldCheck, 'text-indigo-500'],
  [SquareCheck, 'text-indigo-500'],
  [Briefcase, 'text-orange-500'],
  [Hash, 'text-slate-500'],
  [Settings2, 'text-slate-500'],
]);

/** A column title of a record table: a coloured icon and the name. */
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
      <Icon aria-hidden className={cn('h-4 w-4 shrink-0', COLORS.get(Icon))} />
      {children}
    </span>
  );
}
