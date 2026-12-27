/**
 * Keyboard access to a scrolling box: a named Tab stop while its content
 * overflows, and none while it does not.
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

/**
 * Attachment for the scrolling box:
 * `<div role="group" {@attach (node) => scrollStop(node, titleId)}>`.
 *
 * A stop needs a role and a name for a screen reader to announce it. The role
 * stays in the markup: when it changes, Firefox rebuilds everything in the box
 * and reports the focused field as focused once more, in the middle of typing.
 * The name comes and goes with the stop, because a permanent one would put every
 * control in the box into a second container named like the surface. It is a
 * reference: the box can also be what describes its surface, and Chromium and
 * Firefox take an `aria-label` on it for that description.
 *
 * `onsync` hears at every look at the content whether it overflows.
 */
export function scrollStop(
  node: HTMLElement,
  labelledBy?: string | null,
  onsync?: (scrolls: boolean) => void
): () => void {
  function mark(stop: boolean) {
    const attributes = { tabindex: '0', 'aria-labelledby': labelledBy };
    for (const [name, value] of Object.entries(attributes)) {
      if (stop && value) node.setAttribute(name, value);
      else node.removeAttribute(name);
    }
  }

  function sync() {
    const stop = overflows(node);
    onsync?.(stop);
    if (stop === stops.has(node)) return;
    // Taking `tabindex` off the focused box would drop focus to `<body>`: the
    // `blur` below comes back for it.
    if (!stop && document.activeElement === node) return;
    if (stop) stops.add(node);
    else stops.delete(node);
    mark(stop);
  }

  // A box at its maximum height keeps its size while its content grows, so its
  // children are observed as well. They report neither text directly in the box
  // nor an inline element, which is what the mutations are for. An image in one
  // grows without a mutation, when it has loaded.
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
  node.addEventListener('load', sync, true);
  syncs.set(node, sync);
  // Attached again with another name, the box is a stop already.
  if (stops.has(node)) mark(true);
  sync();

  return () => {
    sizes.disconnect();
    content.disconnect();
    cancelAnimationFrame(frame);
    node.removeEventListener('blur', sync);
    node.removeEventListener('load', sync, true);
    syncs.delete(node);
  };
}
