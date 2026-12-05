import type { MouseEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openPost } from './openPost';

afterEach(() => vi.unstubAllGlobals());

const click = (href: string) =>
  ({
    currentTarget: { href },
    preventDefault: vi.fn(),
  }) as unknown as MouseEvent<HTMLAnchorElement>;

describe('opening a post', () => {
  it('leaves the link alone on a narrow screen', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const open = vi.spyOn(window, 'open');
    const event = click('https://example.com/1');
    openPost(event);
    expect(open).not.toHaveBeenCalled();
    expect(event.preventDefault).not.toHaveBeenCalled();
  });

  it('uses one side window, cut off from the app, for post after post', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const side = { closed: false, opener: {}, location: { href: '' }, focus: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValue(side as unknown as Window);
    openPost(click('https://example.com/1'));
    expect(side.opener).toBeNull();
    const second = click('https://example.com/2');
    openPost(second);
    expect(open).toHaveBeenCalledTimes(1);
    expect(side.location.href).toBe('https://example.com/2');
    expect(second.preventDefault).toHaveBeenCalled();
  });
});
