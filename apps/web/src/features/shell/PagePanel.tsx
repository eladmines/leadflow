import type { ComponentProps, ReactNode } from 'react';
import { PageHeader } from './PageHeader';

/** A whole page as one panel (D-117): the header row on top, the content padded under it. */
export function PagePanel({
  children,
  ...header
}: ComponentProps<typeof PageHeader> & { children: ReactNode }) {
  return (
    <section
      aria-label={header.title}
      className="overflow-hidden rounded-2xl border border-surface-border bg-surface shadow-card"
    >
      <PageHeader inPanel {...header} />
      <div className="flex flex-col gap-5 p-4 sm:p-5">{children}</div>
    </section>
  );
}
