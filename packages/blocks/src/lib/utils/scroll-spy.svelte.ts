import { on } from 'svelte/events';
import { createSubscriber } from 'svelte/reactivity';

/** Where in the visible height a section starts to count as the one being read. */
const TRIGGER = 0.3;

/** The box that scrolls `el`: its nearest scrolling ancestor, or `null` for the page. */
function scrollBoxOf(el: Element): Element | null {
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (box.scrollHeight > box.clientHeight && /auto|scroll/.test(getComputedStyle(box).overflowY))
      return box;
  }
  return null;
}

/**
 * The height a heading has to pass. It stands at 30 % of the visible area and moves
 * to the lower edge over the last stretch of scrolling: a section too short to be
 * scrolled up to 30 % would never be the current one otherwise.
 */
function triggerLine(el: Element): number {
  const box = scrollBoxOf(el);
  const page = document.scrollingElement ?? document.documentElement;
  const top = box ? box.getBoundingClientRect().top : 0;
  const height = box ? box.clientHeight : window.innerHeight;
  const { scrollHeight, scrollTop } = box ?? page;
  const room = scrollHeight - height;
  const stretch = Math.min(room, height * (1 - TRIGGER));
  const left = Math.max(0, room - scrollTop);
  const share = stretch > 0 ? 1 - Math.min(1, left / stretch) : 0;
  return top + height * (TRIGGER + (1 - TRIGGER) * share);
}

/**
 * Tells which section of a text the reader is in, from the ids of its headings.
 * `TableOfContents` has one of its own; create one when several parts of a page show
 * the current section, and pass `spy.active` to `TableOfContents` as `activeId`.
 *
 * The last heading that has passed the upper third of the visible area is the active
 * one. It stays active when the reader scrolls back above the first heading.
 *
 * Reading `active` in a template or an effect starts the scroll listener, and the
 * listener goes when the last reader does. There is nothing to start or stop.
 *
 * ```ts
 * const spy = new ScrollSpy(() => headings.map((heading) => heading.id));
 * ```
 */
export class ScrollSpy {
  readonly #ids: () => string[];
  readonly #subscribe: () => void;

  /**
   * Not `$state`: the getter writes it while a template renders, where writing state
   * is an error.
   */
  #last = '';

  /** `ids` is read on every update, in document order, so a reactive source stays live. */
  constructor(ids: () => string[]) {
    this.#ids = ids;

    this.#subscribe = createSubscriber((update) => {
      let frame = 0;
      const onScroll = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(update);
      };
      // Capturing, because the scroll event of an inner box does not bubble.
      const off = on(window, 'scroll', onScroll, { passive: true, capture: true });

      return () => {
        cancelAnimationFrame(frame);
        off();
      };
    });
  }

  /** The id of the section the reader is in, `''` before the first one and on the server. */
  get active(): string {
    // Before the DOM guard, so that a read on the server registers as well.
    this.#subscribe();
    if (typeof document === 'undefined') return this.#last;

    let line: number | undefined;
    for (const id of this.#ids()) {
      const el = document.getElementById(id);
      if (!el) continue;
      line ??= triggerLine(el);
      if (el.getBoundingClientRect().top <= line) this.#last = id;
    }
    return this.#last;
  }
}
