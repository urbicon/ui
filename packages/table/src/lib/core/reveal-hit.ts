import type { Attachment } from 'svelte/attachments';

/** What stays visible in front of a hit, as a share of the box. */
const LEAD = 0.25;

/**
 * One observer for every cell: it hands over all boxes of a frame at once, so
 * they are asked together and moved together. A question after each move would
 * lay the table out again, once per hit on the page.
 */
let observer: ResizeObserver | undefined;

function reveal(entries: ResizeObserverEntry[]): void {
  const boxes = entries.map((entry) => entry.target as HTMLElement);
  for (const box of boxes) rest(box);

  const moves = boxes.map((box) => {
    const hit = box.querySelector('mark')?.getBoundingClientRect();
    if (!hit || box.scrollWidth <= box.clientWidth) return undefined;
    const seen = box.getBoundingClientRect();
    // The ellipsis covers the last characters; it is not wider than the font is tall.
    const ellipsis = parseFloat(getComputedStyle(box).fontSize);
    const [left, right] =
      getComputedStyle(box).direction === 'rtl'
        ? [seen.left + ellipsis, seen.right]
        : [seen.left, seen.right - ellipsis];
    if (hit.left >= left && hit.right <= right) return undefined;
    return hit.left - seen.left - seen.width * LEAD;
  });

  boxes.forEach((box, i) => {
    const by = moves[i];
    if (by === undefined) return;
    // Chromium and WebKit drop the text behind an ellipsis, so a box that ends
    // in one is empty after scrolling.
    box.style.textOverflow = 'clip';
    box.scrollLeft = by;
  });
}

function rest(box: HTMLElement): void {
  box.style.textOverflow = '';
  box.scrollLeft = 0;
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
    observer ??= new ResizeObserver(reveal);
    observer.observe(box);
    return () => {
      observer?.unobserve(box);
      rest(box);
    };
  };
}
