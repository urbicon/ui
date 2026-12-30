import { on } from 'svelte/events';
import { createSubscriber } from 'svelte/reactivity';

/** Where in the visible height a section starts to count as the one being read. */
const TRIGGER = 0.3;

/** Scroll positions are fractions of a pixel on a zoomed page. */
const TOLERANCE = 2;

/** The box that scrolls `el`: its nearest scrolling ancestor, or `null` for the page. */
function scrollBoxOf(el: Element): Element | null {
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))
      return box;
  }
  return null;
}

interface View {
  box: Element;
  /** The upper edge of the visible area, in the window. */
  top: number;
  height: number;
  /** How far it is scrolled, and how far it can still go. */
  scrolled: number;
  left: number;
}

function viewOf(el: Element): View {
  const inner = scrollBoxOf(el);
  const box = inner ?? document.scrollingElement ?? document.documentElement;
  const height = inner ? inner.clientHeight : window.innerHeight;
  const scrolled = box.scrollTop;
  return {
    box,
    top: inner ? inner.getBoundingClientRect().top : 0,
    height,
    scrolled,
    left: Math.max(0, box.scrollHeight - height - scrolled)
  };
}

/**
 * The height a heading has to pass: 30 % of the visible area. When the page ends before
 * the last heading gets there, the line comes to meet it over the last stretch, so that
 * the last section has its turn at the very end and none before it loses its own.
 */
function triggerLine({ top, height, scrolled, left }: View, last: Element): number {
  const line = top + height * TRIGGER;
  const lastAtTheEnd = last.getBoundingClientRect().top - left;
  const stretch = Math.min(scrolled + left, height * (1 - TRIGGER));
  if (lastAtTheEnd <= line || left >= stretch) return line;
  return line + (lastAtTheEnd - line) * (1 - left / stretch);
}

/** Whether the page stands where a link to `el` scrolls it. */
function isWhereJumpEnds(el: Element, { box, top, scrolled, left }: View): boolean {
  const px = (value: string) => Number.parseFloat(value) || 0;
  const margin =
    px(getComputedStyle(el).scrollMarginTop) + px(getComputedStyle(box).scrollPaddingTop);
  const off = el.getBoundingClientRect().top - top - margin;
  // It cannot scroll past either end, so a target near one of them stops short.
  return (
    Math.abs(off) <= TOLERANCE ||
    (off > 0 && left <= TOLERANCE) ||
    (off < 0 && scrolled <= TOLERANCE)
  );
}

function addressedId(): string {
  try {
    return decodeURIComponent(location.hash.slice(1));
  } catch {
    return '';
  }
}

/**
 * Tells which section of a text the reader is in, from the ids of its headings.
 * `TableOfContents` has one of its own; create one when several parts of a page show
 * the current section, and pass `spy.active` to `TableOfContents` as `activeId`.
 *
 * The last heading that has passed the upper third of the visible area is the active
 * one, and none is while the first is still below it. After a click on a link to a
 * section, that section is active until the reader scrolls on, however short it is.
 *
 * Reading `active` in a template or an effect starts the listeners, and they go when
 * the last reader does. There is nothing to start or stop.
 *
 * ```ts
 * const spy = new ScrollSpy(() => headings.map((heading) => heading.id));
 * ```
 */
export class ScrollSpy {
  readonly #ids: () => string[];
  readonly #subscribe: () => void;

  /** Asks the readers to look again in the next frame. Set while there are any. */
  #recheck: (() => void) | undefined;
  #seen = '';

  /** The address at the last look, and the section it names until the reader scrolls on. */
  #hash: string | undefined;
  #jump: { id: string; landedAt?: number } | undefined;

  /** `ids` is read on every update, in document order, so a reactive source stays live. */
  constructor(ids: () => string[]) {
    this.#ids = ids;

    this.#subscribe = createSubscriber((update) => {
      let frame = 0;
      const recheck = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);
      };
      this.#recheck = recheck;
      const off = [
        // Capturing, because the scroll event of an inner box does not bubble.
        on(window, 'scroll', recheck, { passive: true, capture: true }),
        on(window, 'resize', recheck, { passive: true }),
        // A link to a section at the end of the page moves the address and nothing else.
        on(window, 'hashchange', recheck),
        // And to the section the address names already, not even that.
        on(
          window,
          'click',
          ({ target }) => {
            const link = target instanceof Element && target.closest('a');
            if (!link || !link.hash || link.hash !== location.hash) return;
            this.#hash = undefined;
            recheck();
          },
          { capture: true }
        )
      ];

      return () => {
        cancelAnimationFrame(frame);
        this.#recheck = undefined;
        this.#seen = '';
        for (const stop of off) stop();
      };
    });
  }

  /** The id of the section the reader is in, `''` before the first one and on the server. */
  get active(): string {
    // Before the DOM guard, so that a read on the server registers as well.
    this.#subscribe();
    if (typeof document === 'undefined') return '';

    const ids = this.#ids();
    // A list in front of its text is rendered before the headings are in the page.
    const seen = ids.join('\n');
    if (this.#recheck && seen !== this.#seen) {
      this.#seen = seen;
      this.#recheck();
    }

    const found = ids.flatMap((id) => {
      const el = document.getElementById(id);
      return el ? [{ id, el }] : [];
    });
    const last = found.at(-1);
    if (!last) return '';

    const view = viewOf(last.el);
    if (this.#isAtJump(found, view)) return this.#jump?.id ?? '';

    const line = triggerLine(view, last.el) + TOLERANCE;
    let active = '';
    for (const { id, el } of found) if (el.getBoundingClientRect().top <= line) active = id;
    return active;
  }

  #isAtJump(found: { id: string; el: Element }[], view: View): boolean {
    if (location.hash !== this.#hash) {
      this.#hash = location.hash;
      this.#jump = { id: addressedId() };
    }
    const jump = this.#jump;
    const target = found.find(({ id }) => id === jump?.id);
    if (!jump || !target) return false;
    // A smooth jump is still on its way, and its last pixels come after this is true.
    if (jump.landedAt === undefined && isWhereJumpEnds(target.el, view)) {
      jump.landedAt = view.scrolled;
    }
    if (jump.landedAt === undefined) return false;
    if (Math.abs(view.scrolled - jump.landedAt) <= 2 * TOLERANCE) return true;
    this.#jump = undefined;
    return false;
  }
}
