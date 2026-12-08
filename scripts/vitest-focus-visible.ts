/**
 * The `:focus-visible` answer the DOM suites of blocks and table run against — imported by both
 * `vitest-setup.ts` files (auth runs blocks' file), like `vitest-popover.ts`. Not published.
 *
 * jsdom matches `:focus-visible` on every focused element since 31.0. A browser asks how the
 * focus got there, and Menu (focus the panel or the first item) and the focus mints branch on
 * that answer. This keeps the part they use: an element focused after a key press matches, one
 * focused after a mouse or pointer press does not, and neither does one focused before any input.
 *
 * Only `matches(':focus-visible')`, the one form the product calls; another selector that
 * contains it still gets jsdom's answer. Text fields, which a browser always matches, get no
 * special case.
 */
if (typeof window !== 'undefined') {
  let keyboard = false;
  let visible: EventTarget | null = null;

  const capture = (type: string, listener: (event: Event) => void) =>
    window.addEventListener(type, listener, true);
  capture('keydown', () => {
    keyboard = true;
  });
  for (const press of ['pointerdown', 'mousedown']) {
    capture(press, () => {
      keyboard = false;
    });
  }
  // Capture on `window` runs ahead of every `focus` listener on the element itself.
  capture('focus', (event) => {
    visible = keyboard ? event.target : null;
  });

  const native = Element.prototype.matches;
  Element.prototype.matches = function matches(this: Element, selectors: string) {
    const answer = native.call(this, selectors);
    return selectors === ':focus-visible' ? answer && visible === this : answer;
  };
}
