import { Facebook, Globe } from 'lucide-react';

/** Where a post was found, by its address. Decorative: the source's name is written next to it. */
export function PostSourceIcon({ url }: { url: string }) {
  const host = new URL(url).hostname;
  return /(^|\.)facebook\.com$/.test(host) ? (
    <Facebook aria-hidden data-source="facebook" className="h-4 w-4 shrink-0 text-[#1877F2]" />
  ) : (
    <Globe aria-hidden data-source="web" className="h-4 w-4 shrink-0 text-sky-500" />
  );
}
