/** Inputs a click operates, so a press on one needs no focus. */
const CLICKED_INPUTS = ['checkbox', 'radio', 'button', 'submit', 'reset']
  .map((type) => `[type="${type}"]`)
  .join(', ');

const FIELDS = `input:not(${CLICKED_INPUTS}), textarea, select, [contenteditable]:not([contenteditable="false"])`;

/** Whether the element is, or sits in, something the user types into or drags. */
export function isField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(FIELDS) !== null;
}

/**
 * The `onpointerdown` of a list whose keys the trigger or the search field
 * handles: a press in the list leaves the focus there, so the keys go on
 * working and Escape reaches the list before the surface around it. A field
 * drawn inside the list still takes the focus.
 *
 * On `pointerdown` rather than `mousedown`: a press on a `<button disabled>`
 * sends `mousedown` to nobody and still moves the focus to the nearest
 * focusable ancestor. Preventing `pointerdown` stops both, and leaves the
 * click, the scrollbar and touch scrolling alone.
 */
export function keepFocus(event: PointerEvent): void {
  if (!isField(event.target)) event.preventDefault();
}

/**
 * Whether a `mousemove` on a row comes from the pointer rather than from the
 * list. Only then does the row take the highlight, or Enter would pick whatever
 * opened or scrolled under a pointer at rest. `mouseenter` cannot tell: every
 * engine sends it for both. WebKit sends a `mousemove` for a scrolled list as
 * well, without a movement.
 *
 * The first one a page gets has no movement either, so the highlight waits for
 * the next. One that a script dispatches is taken at its word: testing libraries
 * leave the movement out.
 */
export function pointerMoved(event: MouseEvent): boolean {
  return !event.isTrusted || event.movementX !== 0 || event.movementY !== 0;
}

/**
 * Runs `then` if the focus is still outside the element once the running code
 * is done. A Popover around it that changes its mode while open takes the focus
 * away and puts it back in one go, and that is no leaving.
 */
export function onceFocusLeft(element: () => Element | null | undefined, then: () => void): void {
  queueMicrotask(() => {
    if (element()?.matches(':focus-within') === false) then();
  });
}
