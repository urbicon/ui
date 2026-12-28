const mounted = new WeakSet<Element>();

/** Attach to the element `servedElement` looks up by the same id. */
export function markMounted(node: Element): void {
  mounted.add(node);
}

/**
 * Whether the browser may have filled the controls of the server's page with what
 * they held on an earlier visit: Firefox does after a reload, and all do on the way
 * back. Such a value was not entered now, so it is no occasion for a callback.
 */
export function isRevisited(): boolean {
  // jsdom lacks the call, and so does workerd with an older `compatibility_date`.
  const visits = performance.getEntriesByType?.('navigation');
  const visit = visits?.[0] as PerformanceNavigationTiming | undefined;
  return visit?.type === 'reload' || visit?.type === 'back_forward';
}

/**
 * The element with this id as the server rendered it, when a component is
 * initialised to hydrate it, and `undefined` on the server and on any other
 * mount. Its controls still hold what the user has entered since: read them
 * here, because hydration writes the component's state over a one-way `value`
 * or `checked` before any effect runs.
 *
 * `id` may be the consumer's, so another instance can be on the page with it
 * (one dialog fading out as the next opens); that one is mounted and does not
 * count.
 */
export function servedElement(id: string): HTMLElement | undefined {
  if (typeof document === 'undefined') return undefined;
  const element = document.getElementById(id);
  return element && !mounted.has(element) ? element : undefined;
}
