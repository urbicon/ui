/**
 * Whether a key belongs to an input method that is composing text: its Enter
 * accepts the composition, its arrows and Escape walk or close the candidate
 * list. A handler that acts on keys returns first, without `preventDefault`.
 *
 * Safari ends the composition before it sends the keydown that ended it, so
 * that one arrives with `isComposing: false`; `keyCode` 229 still marks it.
 */
export function isComposing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode === 229;
}

/**
 * Whether a key closes the layer that hears it: an Escape that nothing nearer
 * has used, and that no input method is using for its candidate list.
 */
export function asksToClose(event: KeyboardEvent): boolean {
  return event.key === 'Escape' && !event.defaultPrevented && !isComposing(event);
}
