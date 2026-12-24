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
 *   is held for good, so it is added and the walk continues. `html`/`body` are
 *   ordinary ancestors under this rule, which is what makes an `overflow:
 *   hidden` app shell come out right without a case of its own.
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

  for (let node = element.parentElement; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    const nodeTop = node.getBoundingClientRect().top;

    if (style.position === 'fixed') return top + inset;

    if (style.position === 'sticky') {
      const pinned = Number.parseFloat(style.top);
      if (Number.isFinite(pinned)) return Math.max(0, pinned) + (top - nodeTop) + inset;
    }

    if (SCROLLABLE_OVERFLOW.test(style.overflowY)) {
      inset += top - nodeTop + node.scrollTop;
      top = nodeTop;
    } else if (CLIPPING_OVERFLOW.test(style.overflowY)) {
      inset += top - nodeTop;
      top = nodeTop;
    }
  }

  return top + window.scrollY + inset;
}

/**
 * How far down the box may reach before the reader loses the rest of it: the
 * lower edges, in viewport coordinates, that nothing between the box and the
 * reader scrolls past. Empty where something does, which is every page and pane
 * with a scrollbar.
 *
 * An `overflow: hidden` ancestor alone decides nothing. A rounded card clips its
 * corners and grows with what is in it, a shell of one window's height does
 * not, and their styles are the same. So the edges are functions: the caller
 * grows the box first and then asks where they are.
 */
function edgesBelow(box: HTMLElement, pageScrolls: boolean): (() => number)[] {
  const edges: (() => number)[] = [];

  for (let node = box.parentElement; node && node !== document.body; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (SCROLLABLE_OVERFLOW.test(style.overflowY)) return edges;

    const { position, top } = style;
    const ancestor = node;
    if (CLIPPING_OVERFLOW.test(style.overflowY)) {
      edges.push(() => ancestor.getBoundingClientRect().bottom);
    }
    if (position === 'fixed') return [...edges, () => window.innerHeight];

    const pinned = Number.parseFloat(top);
    if (position === 'sticky' && Number.isFinite(pinned)) {
      // Where the window ends once the ancestor rests at its pin line.
      return [
        ...edges,
        () => window.innerHeight - Math.max(0, pinned) + ancestor.getBoundingClientRect().top
      ];
    }
  }

  return pageScrolls ? edges : [...edges, () => window.innerHeight - window.scrollY];
}

/**
 * Whether the box, at the height the cap allows it now, ends where nobody can
 * scroll to.
 */
function isCutOff(box: HTMLElement, pageScrolls: boolean): boolean {
  const edges = edgesBelow(box, pageScrolls);
  if (edges.length === 0) return false;

  // As tall as the cap allows, whatever the table holds right now: rows that
  // arrive later resize nothing that is observed. Growing the box moves no
  // scroll position outside it, and its own is put back.
  const { scrollTop, style } = box;
  style.height = '999999px';
  const { bottom } = box.getBoundingClientRect();
  // 1px of tolerance: a box that ends on the edge is not cut off.
  const cutOff = edges.some((edge) => bottom > edge() + 1);
  style.height = '';
  box.scrollTop = scrollTop;
  return cutOff;
}

/**
 * Whether the page has a scrollbar to give. An `overflow: hidden` written into
 * the `style` attribute is an open dialog or drawer holding the page still, not
 * a shell: a navigation out of a drawer mounts the next table under that lock,
 * and nothing resizes when it ends.
 */
function pageCanScroll(): boolean {
  return [document.documentElement, document.body].every(
    (node) =>
      !CLIPPING_OVERFLOW.test(getComputedStyle(node).overflowY) ||
      CLIPPING_OVERFLOW.test(node.style.overflowY)
  );
}

/** The height cap in px, `NaN` where the stylesheet sets none. */
function heightCap(box: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(box).maxHeight);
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

/** What the cap was worked out from: the width it held for, and the height
 *  taken by everything on the page down to the box's end except the rows. */
interface Reading {
  width: number;
  taken: number;
}

/** Above the widest classic scrollbar (17px), below a sidebar that closes. */
const SCROLLBAR_WIDTH = 24;

function isSame(a: Reading | null, b: Reading): boolean {
  return a !== null && Math.abs(a.width - b.width) < 1 && Math.abs(a.taken - b.taken) < 1;
}

/**
 * Whether growing the box removed the reason to grow it.
 *
 * A box that outgrows its room gives the page a scrollbar, and a scrollbar that
 * takes width makes everything narrower. An image above the table gets less tall
 * by that, or a toolbar takes its one-line form, and then the rows have room
 * without growing. The scrollbar goes, the width comes back, and so does the
 * reason: left alone, the box changes its height on every frame. So the reading
 * that started it keeps the box at its room, and the rows go without what the
 * scrollbar had saved, until the window or what is measured changes.
 */
function undoesItself(grownAt: Reading | null, now: Reading): boolean {
  return (
    grownAt !== null && now.width < grownAt.width && grownAt.width - now.width < SCROLLBAR_WIDTH
  );
}

const AVAIL_TOP = '--blocks-table-avail-top';
const CHROME_H = '--blocks-table-chrome-h';
const ROWS_SHRINK = '--blocks-table-rows-shrink';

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
 * pager out of reach. There the box keeps to its room and scrolls as a whole:
 * the rows stop shrinking (`--blocks-table-rows-shrink`) and the box itself
 * takes the scrollbar.
 *
 * Neither number depends on the height it leads to: the children around the rows
 * are `shrink-0`, and what is above the box is above it. So nothing feeds back.
 *
 * What re-measures:
 *
 * - `resize` on the window — the viewport height the cap subtracts from.
 * - `ResizeObserver` on `document.body` and on the container's parent — the two
 *   boxes that change size when what sits above the table does, in the two
 *   shells that exist: one whose body box tracks the flow, and one whose body
 *   never moves and whose pane is content-height. Neither observes the measured
 *   quantity itself; they are where to look again, which is why the staleness
 *   below is not closed by adding a third.
 * - the same observer on the children around the rows (a search that wraps, a
 *   line of filter chips), and a `MutationObserver` for the ones that come and
 *   go (the banner, the pager). Never on the rows or on the box: their height
 *   is what the cap decides.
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
    // Remembered, because a dialog may lock the page through a class, which
    // reads like a shell: a page that scrolled once is locked and not a shell,
    // and the box must not change its height under the dialog.
    let pageScrolls = false;

    // The reading at which the box last outgrew its room, and the one at which
    // it may not, see `undoesItself`.
    let grownAt: Reading | null = null;
    let heldAt: Reading | null = null;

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
      pageScrolls ||= pageCanScroll();
      const { style } = box;
      // Both read before the first write: what is written can add or remove a
      // scrollbar, and the width has to be the one the numbers were read at.
      const chrome = heightAroundRows(box);
      const { width } = box.getBoundingClientRect();
      const reading = { width, taken: writeAbove() + chrome };

      // The cap without the height around the rows is the room, with it the
      // least height counts too. Asked of the stylesheet both times: how much
      // the rows get at least is written there, and so is an app's own rule.
      style.removeProperty(CHROME_H);
      const room = heightCap(box);
      style.setProperty(CHROME_H, `${chrome}px`);
      const grows = heightCap(box) > room;

      if (!grows && undoesItself(grownAt, reading)) heldAt = grownAt;
      const held = grows && isSame(heldAt, reading);
      grownAt = grows && !held ? reading : null;

      // Without any room the box starts past the edge, and no height helps.
      const cutOff = grows && !held && room > 0 && isCutOff(box, pageScrolls);

      if (held || cutOff) style.removeProperty(CHROME_H);
      if (cutOff) {
        style.setProperty(ROWS_SHRINK, '0');
        style.overflowY = 'auto';
      } else {
        style.removeProperty(ROWS_SHRINK);
        style.overflowY = '';
      }
    };

    const onWindowResize = () => {
      grownAt = null;
      heldAt = null;
      apply();
    };

    // The space above is written inside the observation, before the frame is
    // painted: a box one frame too tall is a page scrollbar that flashes. The
    // height around the rows waits for the next frame, where it is off by a line
    // of chips at most. Written here it would resize the page after the page was
    // observed, which browsers report as an error of the page ("ResizeObserver
    // loop completed with undelivered notifications").
    let frame = 0;
    const resizes = new ResizeObserver(() => {
      writeAbove();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(apply);
    });
    const observe = () => {
      resizes.disconnect();
      resizes.observe(document.body);
      if (box.parentElement) resizes.observe(box.parentElement);
      for (const child of box.children) if (!child.matches(ROWS)) resizes.observe(child);
    };

    apply();
    observe();
    const children = new MutationObserver(observe);
    children.observe(box, { childList: true });
    window.addEventListener('resize', onWindowResize);

    return () => {
      cancelAnimationFrame(frame);
      children.disconnect();
      resizes.disconnect();
      window.removeEventListener('resize', onWindowResize);
      for (const property of [AVAIL_TOP, CHROME_H, ROWS_SHRINK, 'overflow-y']) {
        box.style.removeProperty(property);
      }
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
