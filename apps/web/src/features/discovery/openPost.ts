import type { MouseEvent } from 'react';

const WIDTH = 620;
let post: Window | null = null;

/**
 * Opens a post in one small window beside the app, reused for the next post (Facebook refuses to
 * be framed inside another site). On phones, with a modified click, or when the browser blocks the
 * window, the link's own new tab is used.
 */
export function openPost(event: MouseEvent<HTMLAnchorElement>) {
  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (!window.matchMedia?.('(min-width: 1024px)').matches) return;
  const url = event.currentTarget.href;
  if (post && !post.closed) {
    post.location.href = url;
  } else {
    const height = window.screen.availHeight;
    post = window.open(
      'about:blank',
      '_blank',
      `popup,width=${WIDTH},height=${height},left=0,top=0`,
    );
    if (!post) return;
    // The page we open must not be able to reach back into the app.
    post.opener = null;
    post.location.href = url;
  }
  event.preventDefault();
  post.focus();
}
