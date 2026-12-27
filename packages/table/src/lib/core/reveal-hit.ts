import type { Attachment } from 'svelte/attachments';

/** What stays visible in front of a hit, as a share of the box. */
const LEAD = 0.25;

/**
 * One observer for every cell: it hands over all boxes of a frame at once, so
 * they are asked together and moved together.
 */
let observer: ResizeObserver | undefined;

/** Boxes that have lost their hit since the last microtask. */
const leaving = new Set<HTMLElement>();

/**
 * Where the box has to be scrolled to for its hit to show, `0` for a hit that
 * shows at rest. Only reads, and counts from the resting place wherever the box
 * stands now.
 */
function placeOf(box: HTMLElement): number {
  const hit = box.querySelector('mark')?.getBoundingClientRect();
  if (!hit || box.scrollWidth <= box.clientWidth) return 0;
  const seen = box.getBoundingClientRect();
  const { direction, fontSize } = getComputedStyle(box);
  const rtl = direction === 'rtl';
  // From the edge the text begins at.
  const before = rtl
    ? seen.right - hit.right - box.scrollLeft
    : hit.left - seen.left + box.scrollLeft;
  // The ellipsis covers the last characters; it is not wider than the font is tall.
  const room = seen.width - parseFloat(fontSize);
  if (before >= 0 && before + hit.width <= room) return 0;
  // Far enough for the end of the hit, but a hit wider than the box shows its beginning.
  const whole = before + hit.width - room;
  const by = Math.max(0, Math.round(Math.min(before, Math.max(before - seen.width * LEAD, whole))));
  return rtl ? -by || 0 : by;
}

/**
 * Moves the boxes. Every style is written before the first `scrollLeft`: that
 * asks for a layout, and a style written after it makes the next one ask for
 * another. One by one, 1000 rows take seconds.
 */
function move(places: [box: HTMLElement, place: number][]): void {
  // Only a box that stands at its hit has a style of its own.
  const changed = places.filter(([box, place]) => place !== 0 || box.style.textOverflow);
  // Chromium and WebKit drop the text behind an ellipsis, so a box that ends in
  // one is empty after scrolling.
  for (const [box, place] of changed) box.style.textOverflow = place === 0 ? '' : 'clip';
  for (const [box, place] of changed) box.scrollLeft = place;
}

/**
 * Scrolls a text that ends at the column's width to its first search hit, so
 * the reader sees why the row is in the list. The text itself stays whole.
 *
 * An observer reports a box when it starts to watch it, when its width changes
 * and when it is shown: a table can be mounted in a layout that is hidden.
 */
export function revealHit(text: string, search: string): Attachment<HTMLElement> | undefined {
  if (!search || !text.toLowerCase().includes(search.toLowerCase())) return undefined;
  return (box) => {
    observer ??= new ResizeObserver((entries) => {
      move(entries.map(({ target }) => [target as HTMLElement, placeOf(target as HTMLElement)]));
    });
    leaving.delete(box);
    observer.observe(box);
    return () => {
      observer?.unobserve(box);
      // After the update that took the search away, not in the middle of it: the
      // cells change one by one, and each `scrollLeft` would lay out the last.
      if (leaving.size === 0) {
        queueMicrotask(() => {
          move([...leaving].map((left) => [left, 0]));
          leaving.clear();
        });
      }
      leaving.add(box);
    };
  };
}
