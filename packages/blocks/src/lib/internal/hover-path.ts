/**
 * The way from a trigger to its floating panel, as geometry: for a panel that
 * stays open under the pointer without taking pointer events.
 */

type Rect = Pick<DOMRectReadOnly, 'top' | 'right' | 'bottom' | 'left'>;

// Without the far end, as a hit test does it. Boxes without a size, which is all a
// test in jsdom has, then contain nothing.
const between = (at: number, from: number, to: number) => at >= from && at < to;

/** Whether a point is on `panel` or in the gap between it and `trigger`. */
export function inHoverPath(x: number, y: number, panel: Rect, trigger: Rect): boolean {
  if (between(x, panel.left, panel.right) && between(y, panel.top, panel.bottom)) return true;
  // The gap is as wide as the wider of the two, so the way from the far end of a
  // wide trigger is not cut off.
  const inColumn = between(
    x,
    Math.min(panel.left, trigger.left),
    Math.max(panel.right, trigger.right)
  );
  const inRow = between(
    y,
    Math.min(panel.top, trigger.top),
    Math.max(panel.bottom, trigger.bottom)
  );
  return (
    (inColumn && between(y, panel.bottom, trigger.top)) ||
    (inColumn && between(y, trigger.bottom, panel.top)) ||
    (inRow && between(x, panel.right, trigger.left)) ||
    (inRow && between(x, trigger.right, panel.left))
  );
}
