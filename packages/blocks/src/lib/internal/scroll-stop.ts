/**
 * Keyboard access to a scrolling box: `tabindex="0"` while its content
 * overflows, and no Tab stop while it does not.
 *
 * WebKit gives a scrolling box no Tab stop of its own, and Chromium only one
 * without a control inside, so text in a Dialog is out of the keyboard's reach
 * without this. The box is a stop whether or not it holds controls: which of
 * them the reader can reach the text from is not something a selector knows.
 */

const stops = new WeakSet<Element>();
const syncs = new WeakMap<Element, () => void>();

/**
 * Whether `el` is a Tab stop only because it scrolls, so not a control. Asks the
 * layout as it is now: the observers below report a box that has just been laid
 * out, in a `<dialog>` shown in this task, no sooner than the next frame.
 */
export function isScrollStop(el: Element): boolean {
  syncs.get(el)?.();
  return stops.has(el);
}

const scrolls = (overflow: string) => overflow === 'auto' || overflow === 'scroll';

function overflows(node: HTMLElement): boolean {
  // Both sizes are rounded, so a fractional height can differ by one pixel
  // without anything to scroll.
  const down = node.scrollHeight - node.clientHeight > 1;
  const across = node.scrollWidth - node.clientWidth > 1;
  if (!down && !across) return false;
  const style = getComputedStyle(node);
  return (down && scrolls(style.overflowY)) || (across && scrolls(style.overflowX));
}

/** Attachment for the scrolling box: `<main {@attach scrollStop}>`. */
export function scrollStop(node: HTMLElement): () => void {
  function sync() {
    const stop = overflows(node);
    if (stop === stops.has(node)) return;
    if (stop) {
      stops.add(node);
      node.tabIndex = 0;
      return;
    }
    // Taking the attribute off the focused box would drop focus to `<body>`:
    // the `blur` below comes back for it.
    if (document.activeElement === node) return;
    stops.delete(node);
    node.removeAttribute('tabindex');
  }

  // A box at its maximum height keeps its size while its content grows, so its
  // children are observed as well. They report neither text directly in the box
  // nor an inline element, which is what the mutations are for.
  const sizes = new ResizeObserver(sync);
  sizes.observe(node);
  for (const child of node.children) sizes.observe(child);

  let frame = 0;
  const content = new MutationObserver((records) => {
    for (const { target, addedNodes, removedNodes } of records) {
      if (target !== node) continue;
      for (const added of addedNodes) if (added instanceof Element) sizes.observe(added);
      for (const removed of removedNodes) if (removed instanceof Element) sizes.unobserve(removed);
    }
    // Once per frame: `sync` forces a layout, and text can stream in.
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      sync();
    });
  });
  content.observe(node, { childList: true, characterData: true, subtree: true });
  node.addEventListener('blur', sync);
  syncs.set(node, sync);
  sync();

  return () => {
    sizes.disconnect();
    content.disconnect();
    cancelAnimationFrame(frame);
    node.removeEventListener('blur', sync);
    syncs.delete(node);
  };
}
