/**
 * The DOM id of the element around a Popover's trigger, from the id of its
 * panel. What the trigger reads as names the panel, for the Popover's own
 * `role="dialog"` and for a Menu that draws its `role="menu"` inside. Not plain
 * `-trigger`, which a consumer who sets the `id` may have on the button.
 */
export const popoverTriggerId = (popoverId: string) => `${popoverId}-trigger-wrapper`;

let given = 0;

/**
 * The DOM id of an element that names a panel, which gets one if it has none.
 * The element keeps it: other panels may be named by it by then. And it is the
 * element's, not made from the id of a panel, which can move on to another
 * trigger and would give that one the same.
 */
export function idOf(element: Element): string {
  element.id ||= `popover-trigger-${++given}`;
  return element.id;
}
