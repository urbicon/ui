/**
 * The one box this module measures: the element's **border box**.
 *
 * The `calc()` chains that consume the measured properties stack the pinned
 * layers on top of each other (`top: sticky-top + toolbar-h + thead-h`,
 * `table.variants.ts` / `table-features.variants.ts`), so what each layer has to
 * contribute is its *outer* height — a toolbar carrying `slotClasses.toolbar`
 * with padding pushes the thead down by that padding too, and the `<thead>` has
 * a `border-b` in the library's own styling. `ResizeObserverEntry.contentRect`
 * is the **content** box and drops exactly that (#272).
 *
 * `borderBoxSize[0].blockSize` is the same quantity without a layout read, in
 * horizontal writing modes — which the pinning model assumes throughout, since
 * it stacks block-direction sizes into `top`. It is also the *layout* box, where
 * `getBoundingClientRect()` reports the box after transforms: under a
 * `transform: scale(2)` the two disagree by a factor of two, and the `top`
 * offsets the layers stack are layout offsets. Engines without `borderBoxSize`
 * fall back to the rect.
 */
function borderBoxHeight(element: HTMLElement, entry: ResizeObserverEntry): number {
  return entry.borderBoxSize?.[0]?.blockSize ?? element.getBoundingClientRect().height;
}

/**
 * `{@attach}` factory that observes the border-box height of an element with
 * `ResizeObserver` and writes it to a CSS custom property on a target element.
 *
 * The target defaults to the closest ancestor matching `[data-table-container]`,
 * which is the outer container set by `Table.svelte`. This keeps the three
 * sticky-pinning layers (toolbar, thead, group-header) reading from the same
 * coordinate origin.
 *
 * @example
 * ```svelte
 * <div {@attach measureToCssVar('--blocks-table-toolbar-h')}>
 *   ...toolbar...
 * </div>
 * ```
 */
export function measureToCssVar(property: string, targetSelector = '[data-table-container]') {
  return (element: HTMLElement) => {
    const target =
      (element.closest(targetSelector) as HTMLElement | null) ?? (element as HTMLElement);

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        // Written unrounded, and a fractional px is valid CSS. A `<thead>`
        // lands on a half pixel whenever a collapsed 1px border sits on it (a
        // consumer's `slotClasses.thead`, or a `header` snippet) and at most
        // root font sizes anyway, since its height is a `rem` value. Rounding
        // that up put the layer below it 0.5px too low, and a gap between two
        // opaque layers shows the scrolling content through it (a full device
        // pixel at DPR 2) while an overlap of the same size is invisible.
        //
        // Unconditionally, never write-if-changed: the property lives in the same
        // inline `style` the component owns, and anything that rewrites that
        // attribute wipes it. An unconditional write means the next observation
        // puts it back; a guard comparing against the last written number sees no
        // change and leaves the property gone for good.
        target.style.setProperty(
          property,
          `${borderBoxHeight(entry.target as HTMLElement, entry)}px`
        );
      }
    });

    // The only reading. `observe()` delivers an initial observation of the current
    // size before the next paint (ResizeObserver spec, "has active or skipped
    // observations" runs in the update-the-rendering steps after layout), so this
    // is also the first write — there is no separate attach-time reading that
    // could be taken from a different box than the observed ones.
    observer.observe(element);

    return () => {
      observer.disconnect();
      target.style.removeProperty(property);
    };
  };
}

/** `overflow` computed values that make an element a scrollport. */
const SCROLLABLE_OVERFLOW = /^(auto|scroll|overlay)$/;

/** `overflow` computed values that clip without giving the reader a scrollbar. */
const CLIPPING_OVERFLOW = /^(hidden|clip)$/;

/**
 * The element whose `overflow` is the window's: `<html>`, or `<body>` while
 * `<html>` sets none. Its scroll position is `window.scrollY`, so a walk over the
 * ancestors ends before it. Under an `<html>` with an `overflow` of its own,
 * `<body>` is an ordinary ancestor, and may be what scrolls.
 */
function windowScroller(): HTMLElement {
  const root = document.documentElement;
  return getComputedStyle(root).overflow === 'visible' ? document.body : root;
}

/**
 * The space above the element that the reader cannot scroll away — the distance
 * to the top of the viewport it settles at once every scroller between it and
 * the viewport is scrolled as far up as the element needs.
 *
 * Every term is a declared offset, a scroll position paired with the box it
 * scrolls, or the box of an ancestor that scrolling does not move — and none of
 * them changes when something scrolls. That is the property the cap needs: it
 * is consumed by a static `calc()`, so a number that tracks the current scroll
 * makes the box a different height at every scroll offset and lets any reflow
 * that happens to fire re-write it.
 *
 * The walk carries two numbers outwards: `top`, the viewport top of the box the
 * element currently travels with, and `inset`, the distance from that box's
 * content top down to the element, which no scrolling closes. Each ancestor
 * says what the element can do inside it:
 *
 * - a scrollport (`overflow: auto | scroll | overlay`) — the element's place in
 *   the scrolled content is `top - nodeTop + scrollTop`, the same number at every
 *   scroll position. That is what the box reserves: the content above the
 *   element inside the pane scrolls WITH it, not away from it, so a pane with
 *   a heading above the table is exactly a heading tall plus the table — and
 *   the promise is that the pane then does not scroll at all. The walk goes on
 *   with the pane in the element's place.
 * - `overflow: hidden | clip` — clipped with no scrollbar: the offset inside it
 *   is held for good, so it is added and the walk continues.
 * - `position: fixed` — nothing above it moves it. Done.
 * - `position: sticky` with a `top` — it comes to rest at that `top`. This is
 *   #272: measured against the document alone, the value grew with the page
 *   scroll under an ancestor whose `rect.top` stays put, until `calc(100dvh -
 *   value)` went negative and the box collapsed to zero height. A pinned
 *   ancestor ends the walk at its pin line plus the element's offset inside it.
 *
 * Nothing stopped the walk means the page itself is the outermost scroller, and
 * the element's place in the document is `top + scrollY` — invariant under page
 * scroll, which the viewport-relative reading this replaced was not: any reflow
 * while the page was scrolled rewrote it and left the box that much too tall.
 */
function minReachableTop(element: HTMLElement): number {
  let top = element.getBoundingClientRect().top;
  let inset = 0;

  const end = windowScroller();
  for (let node = element.parentElement; node && node !== end; node = node.parentElement) {
    const { overflowY, position, top: offset } = getComputedStyle(node);
    const nodeTop = node.getBoundingClientRect().top;

    if (SCROLLABLE_OVERFLOW.test(overflowY)) {
      inset += top - nodeTop + node.scrollTop;
      top = nodeTop;
    } else if (CLIPPING_OVERFLOW.test(overflowY)) {
      inset += top - nodeTop;
      top = nodeTop;
    }

    if (position === 'fixed') return top + inset;

    const pinned = Number.parseFloat(offset);
    if (position === 'sticky' && Number.isFinite(pinned)) {
      return Math.max(0, pinned) + (top - nodeTop) + inset;
    }
  }

  return top + window.scrollY + inset;
}

/**
 * The ancestor that hides the end of the box where nobody can scroll to it, or
 * `null` where the reader gets there. `<html>` stands for the window.
 *
 * Asked of where the edges are and not of the styles: a rounded card clips and
 * grows with the box, and a wrapper with `overflow-x: auto` computes to a
 * scroller in both axes and scrolls nothing.
 */
function clippedBy(box: HTMLElement, pageScrolls: boolean): HTMLElement | null {
  let { bottom } = box.getBoundingClientRect();

  const end = windowScroller();
  for (let node = box.parentElement; node && node !== end; node = node.parentElement) {
    const { overflowY, position } = getComputedStyle(node);
    const clips = CLIPPING_OVERFLOW.test(overflowY);
    if (clips || SCROLLABLE_OVERFLOW.test(overflowY)) {
      const edge = node.getBoundingClientRect().top + node.clientTop + node.clientHeight;
      bottom += node.scrollTop;
      // The first one the box runs past decides. A scroller brings the end to the
      // reader, even where its own last pixels are hidden further out: a pane
      // below a bar of 48.5px, or `100vh` behind the address bar of a phone.
      // `clientHeight` is rounded.
      if (bottom > edge + 1) return clips ? node : null;
    }
    if (position === 'fixed') return bottom > window.innerHeight ? node : null;
  }

  const outOfReach = !pageScrolls && bottom + window.scrollY > window.innerHeight;
  return outOfReach ? document.documentElement : null;
}

/** The height cap in px, `NaN` where the stylesheet sets none. */
function heightCap(element: Element): number {
  return Number.parseFloat(getComputedStyle(element).maxHeight);
}

/** The two layout roots: of the box's children, the ones that hold the rows. */
const ROWS = '[data-table-layout]';

/**
 * The height of everything in the box that is not rows: toolbar, live-update
 * banner, pager, the gaps between them and the box's own padding and border.
 *
 * Read from where the last child ends and not from the height of the box,
 * because the box is what the cap clips: with too little room its children run
 * out over its bottom edge, and that is the state this number is needed in.
 */
function heightAroundRows(box: HTMLElement): number {
  // The layout not in use is `display: none` and has no box.
  const children = [...box.children].filter((child) => child.getClientRects().length > 0);
  if (children.length === 0) return 0;

  const bottoms = children.map((child) => child.getBoundingClientRect().bottom);
  const rows = children
    .filter((child) => child.matches(ROWS))
    .reduce((sum, child) => sum + child.getBoundingClientRect().height, 0);
  const { paddingBottom, borderBottomWidth } = getComputedStyle(box);

  return (
    Math.max(...bottoms) -
    box.getBoundingClientRect().top +
    box.scrollTop -
    rows +
    (Number.parseFloat(paddingBottom) || 0) +
    (Number.parseFloat(borderBottomWidth) || 0)
  );
}

/** Above the widest classic scrollbar (17px), below a sidebar that closes. */
const SCROLLBAR_WIDTH = 24;

const AVAIL_TOP = '--blocks-table-avail-top';
const CHROME_H = '--blocks-table-chrome-h';
const SQUEEZED = 'data-squeezed';

/**
 * `{@attach}` factory for the container of `fit="viewport"`: it measures the two
 * numbers the height cap is made of (the `contained` variant).
 *
 * - `--blocks-table-avail-top`, the space **above** the box. `100dvh` minus it
 *   is the room the box has. It is `minReachableTop`, not the element's current
 *   `rect.top`: the cap has to hold while the reader scrolls, and a table two
 *   screens down a page has to be capped before anyone has scrolled to it.
 * - `--blocks-table-chrome-h`, what the box needs **around** its rows. The cap
 *   never falls below it plus a least height for the rows, so where the room is
 *   too small the page or the pane scrolls and the rows stay readable.
 *
 * Where nothing around the box scrolls, growing would push the last rows and the
 * pager out of reach. There an inline `max-height` keeps the box to its room.
 * Only if that leaves the rows less than `10rem`, `data-squeezed` makes the box
 * scroll as a whole.
 *
 * What re-measures:
 *
 * - `resize` on the window — the viewport height the cap subtracts from.
 * - `ResizeObserver` on `document.body` and on the container's parent — the two
 *   boxes that change size when what sits above the table does, in the two
 *   shells that exist: one whose body box tracks the flow, and one whose body
 *   never moves and whose pane is content-height.
 * - the same observer on the children around the rows (a search that wraps, a
 *   line of filter chips), and a `MutationObserver` for the ones that come and
 *   go (the banner, the pager). Never on the rows or on the box: their height
 *   is what the cap decides.
 * - the same observer on the ancestor that cuts the box off, which may be a
 *   panel that is still opening.
 * - a `MutationObserver` on `<html>` and `<body>`, until the page scrolls: a
 *   table can mount under the lock of a dialog, which ends without resizing
 *   anything.
 *
 * No scroll listener anywhere, on the page scroller or below it: the values the
 * cap consumes cannot change when something scrolls, so there is nothing for one
 * to report. Nor a write-if-changed guard — see the note in `measureToCssVar`.
 *
 * The space above can still go stale in **both** directions, and neither is
 * bounded: chrome inserted above the table inside a fixed-height pane resizes no
 * observed box, and so does chrome removed from one — the box is then too tall
 * by that much (it reaches past the viewport bottom) or too short by it (empty
 * space below). An ancestor that becomes a scrollport after the attach (a
 * media-gated `overflow-y: auto`, a class swap) is stale the same way.
 *
 * @param declared px the consumer knows to be reserved above the box and the
 *   walk cannot see (`stickyOffset`) — a floor under the measured figure.
 *
 * @example
 * ```svelte
 * <div data-table-container {@attach measureContainedBox(64)}>
 *   ...
 * </div>
 * ```
 */
export function measureContainedBox(declared = 0) {
  return (box: HTMLElement) => {
    // Remembered, because a page that scrolled once and does not now is held by
    // a dialog, and the box must not change its height under it.
    let pageScrolls = false;
    let widest: { width: number; chrome: number } | undefined;
    let clip: HTMLElement | null | undefined;

    const writeAbove = () => {
      // The walk sees ancestors only. Chrome that reserves space without being
      // one — a `position: fixed` bar that is a sibling of the table, a header
      // in a fixed-height pane that no observed box reports — is what the
      // consumer declares, and a declared figure is a floor under the measured
      // one: the measured one already includes it wherever it is an ancestor.
      const above = Math.max(minReachableTop(box), declared, 0);
      // Unconditionally — see the note in `measureToCssVar`. Writing the same
      // number again changes no layout, so it resizes nothing and cannot feed
      // back into the observers below.
      box.style.setProperty(AVAIL_TOP, `${above}px`);
      return above;
    };

    const apply = () => {
      const { style, clientWidth: width } = box;
      // Under a `transition: all` every height read below would be one on its
      // way, and the change it leads to would start the next reading.
      style.transition = 'none';
      const rows = [...box.children].filter((child) => child.matches(ROWS));
      const scrolled = [box, ...rows].map((element) => [element, element.scrollTop] as const);

      // The box can be the reason for a scrollbar, which makes it narrower. A
      // toolbar that is less tall when narrow would then take the reason away
      // again, on every frame, so a scrollbar's width does not lower the number.
      let chrome = heightAroundRows(box);
      if (widest && width < widest.width && widest.width - width < SCROLLBAR_WIDTH) {
        chrome = Math.max(chrome, widest.chrome);
      } else {
        widest = { width, chrome };
      }

      const room = window.innerHeight - writeAbove();
      style.setProperty(CHROME_H, `${chrome}px`);
      pageScrolls ||= !CLIPPING_OVERFLOW.test(getComputedStyle(windowScroller()).overflowY);
      if (pageScrolls) locks.disconnect();

      // As tall as the stylesheet allows, whatever the table holds right now: rows
      // that arrive later resize nothing that is observed.
      style.maxHeight = '';
      let next: HTMLElement | null = null;
      if (heightCap(box) > room) {
        style.height = '999999px';
        next = clippedBy(box, pageScrolls);
        style.height = '';
      }

      if (next) style.maxHeight = `calc(100dvh - var(${AVAIL_TOP}))`;
      // With the attribute the stylesheet caps the rows at their least height,
      // which is where that number is read from.
      box.toggleAttribute(SQUEEZED, next !== null);
      if (next && rows[0] && room - chrome >= heightCap(rows[0])) box.removeAttribute(SQUEEZED);
      // Last, when everything has its height again: the taller box could not
      // scroll as far.
      if (next) for (const [element, top] of scrolled) element.scrollTop = top;
      // The browser takes the new height in before transitions are back.
      void box.offsetHeight;
      style.transition = '';

      if (next !== clip) {
        clip = next;
        observe();
      }
    };

    // The space above is written inside the observation, before the frame is
    // painted: a box one frame too tall is a page scrollbar that flashes. The
    // height around the rows waits for the next frame, where it is off by a line
    // of chips at most. Written here it would resize the page after the page was
    // observed, which browsers report as an error of the page ("ResizeObserver
    // loop completed with undelivered notifications").
    let frame = 0;
    const applyNextFrame = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    };
    const resizes = new ResizeObserver(() => {
      writeAbove();
      applyNextFrame();
    });
    const observe = () => {
      resizes.disconnect();
      resizes.observe(document.body);
      if (box.parentElement) resizes.observe(box.parentElement);
      if (clip) resizes.observe(clip);
      for (const child of box.children) if (!child.matches(ROWS)) resizes.observe(child);
    };

    const children = new MutationObserver(observe);
    children.observe(box, { childList: true });
    const locks = new MutationObserver(applyNextFrame);
    for (const element of [document.documentElement, document.body]) {
      locks.observe(element, { attributeFilter: ['class', 'style'] });
    }
    const onWindowResize = () => {
      widest = undefined;
      apply();
    };
    window.addEventListener('resize', onWindowResize);
    apply();
    // The table is still mounting, and its toolbar can be taller for the moment.
    widest = undefined;

    return () => {
      cancelAnimationFrame(frame);
      children.disconnect();
      locks.disconnect();
      resizes.disconnect();
      window.removeEventListener('resize', onWindowResize);
      box.style.removeProperty(AVAIL_TOP);
      box.style.removeProperty(CHROME_H);
      box.style.maxHeight = '';
      box.removeAttribute(SQUEEZED);
    };
  };
}

/**
 * `{@attach}` factory that toggles `data-stuck` on an element based on whether
 * a sentinel placed just above it is visible.
 *
 * The sentinel is the previous-sibling element with the `data-sticky-sentinel`
 * attribute. When the sentinel scrolls out of view (intersectionRatio = 0),
 * the element is considered "stuck" and the callback fires with `true`.
 *
 * @param onStuck callback receiving the latest stuck-state
 * @param rootMarginTop CSS rootMargin top offset (negative pixel string), used
 *   to fire the stuck transition exactly at the pin line (sticky-top).
 */
export function observeStuck(onStuck: (stuck: boolean) => void, rootMarginTop = '0px') {
  return (element: HTMLElement) => {
    const sentinel = element.previousElementSibling as HTMLElement | null;
    if (!sentinel || sentinel.dataset.stickySentinel === undefined) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        onStuck(!entry.isIntersecting);
      },
      {
        threshold: [0, 1],
        rootMargin: `${rootMarginTop} 0px 0px 0px`
      }
    );
    observer.observe(sentinel);

    return () => observer.disconnect();
  };
}
