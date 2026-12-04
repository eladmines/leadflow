import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { tooltipTexts } from './tooltipTexts';

const TARGETS = 'button, [role="button"], [role="tab"], [role="switch"], a.btn, a[data-tip]';
const DELAY_MS = 300;
const GAP = 8;

const tidy = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

/** What the bubble says: an explicit tip, an explanation of the label, or the button's name. */
export function tipFor(el: Element): string {
  const shown = tidy(el.textContent);
  const name = tidy(el.getAttribute('aria-label') ?? el.getAttribute('title')) || shown;
  return tidy(el.getAttribute('data-tip')) || (tooltipTexts.get(shown) ?? name);
}

/**
 * One tooltip bubble for every button in the app, shown on hover and on keyboard focus. Mounted
 * once, so buttons need nothing of their own.
 */
export function Tooltips() {
  const [tip, setTip] = useState<{ el: Element; text: string } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    let timer: number | undefined;
    let current: Element | null = null;
    // The browser's own tooltip would show on top of ours: park `title` while ours is up.
    let parked: [Element, string] | null = null;
    // Focus that comes from a press is not the keyboard: no bubble after a click.
    let pressing = false;
    const hide = () => {
      window.clearTimeout(timer);
      if (parked) parked[0].setAttribute('title', parked[1]);
      parked = null;
      current = null;
      setTip(null);
    };
    const show = (target: EventTarget | null, delay: number) => {
      const el = target instanceof Element ? target.closest(TARGETS) : null;
      if (el === current) return;
      hide();
      const text = el && tipFor(el);
      if (!el || !text) return;
      current = el;
      const title = el.getAttribute('title');
      if (title) {
        el.setAttribute('data-title', title);
        el.removeAttribute('title');
        parked = [el, title];
      }
      timer = window.setTimeout(() => setTip({ el, text }), delay);
    };
    const onOver = (e: PointerEvent) => {
      // Touch has no hover: a tap should act, not leave a bubble behind.
      if (e.pointerType !== 'touch') show(e.target, DELAY_MS);
    };
    const onFocus = (e: FocusEvent) => {
      if (!pressing && e.target instanceof Element && e.target.matches(':focus-visible'))
        show(e.target, 0);
    };
    const onDown = () => {
      pressing = true;
      hide();
    };
    const onUp = () => {
      pressing = false;
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && hide();
    document.addEventListener('pointerover', onOver);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('pointerup', onUp, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    return () => {
      hide();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('pointerup', onUp, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
    };
  }, []);

  // Above the button, or below when there is no room; kept inside the window.
  useLayoutEffect(() => {
    const box = bubble.current;
    if (!tip || !box) return;
    const at = tip.el.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = box;
    const centre = at.left + at.width / 2 - width / 2;
    const above = at.top - height - GAP;
    box.style.left = `${Math.max(GAP, Math.min(centre, window.innerWidth - width - GAP))}px`;
    box.style.top = `${above >= GAP ? above : at.bottom + GAP}px`;
    tip.el.setAttribute('aria-describedby', id);
    return () => tip.el.removeAttribute('aria-describedby');
  }, [tip, id]);

  return (
    tip && (
      <div
        ref={bubble}
        id={id}
        role="tooltip"
        className="pointer-events-none fixed z-[100] max-w-64 rounded-lg bg-ink px-2.5 py-1.5 text-center text-xs text-white shadow-lift"
      >
        {tip.text}
      </div>
    )
  );
}
