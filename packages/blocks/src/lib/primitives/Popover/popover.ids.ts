/**
 * The DOM id of the element around a Popover's trigger, from the id of its
 * panel. What the trigger reads as names the panel, for the Popover's own
 * `role="dialog"` and for a Menu that draws its `role="menu"` inside. Not plain
 * `-trigger`, which a consumer who sets the `id` may have on the button.
 */
export const popoverTriggerId = (popoverId: string) => `${popoverId}-trigger-wrapper`;
