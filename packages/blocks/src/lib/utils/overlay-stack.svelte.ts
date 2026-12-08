type Entry = { id: string; close: () => void };

/**
 * Central registry for open overlays: Dialog, Drawer, the mobile Sidebar, a
 * running Guide tour, and a Popover while it is open inside a modal dialog.
 *
 * The browser already handles top-layer stacking and ESC-to-close for native
 * `<dialog>` elements. This stack adds three things on top of that:
 *
 * 1. **Programmatic close-all** — useful on logout, route changes, or auth
 *    expiry, where leaving stacked modals open creates UX confusion.
 * 2. **Inspection** — `depth` and `topId` for tests, debug overlays, or
 *    conditional UI logic (e.g. "hide the help-tooltip while a Drawer is
 *    open").
 * 3. **Stack-aware close-top** — `closeTop()` resolves the most recently
 *    registered overlay regardless of which component owns it.
 *
 * Each overlay registers itself on open with a `close` callback and
 * deregisters on close. Registration is keyed by an opaque ID, one per
 * instance, so multiple instances of the same component type can coexist in
 * the stack.
 *
 * @example
 * ```ts
 * // Inside an overlay component with a bindable `open`. `$props.id()` is the
 * // same on server and client, and is only valid as a top-level initializer.
 * // The `$derived` settles on its old value when `open` goes false and back
 * // to true before a flush (a close vetoed in a callback), so the entry is not
 * // re-registered on top of the stack.
 * const uid = $props.id();
 * const overlayId = `my-overlay-${uid}`;
 * const registered = $derived(open);
 * $effect(() => {
 *   if (!registered) return;
 *   return overlayStack.register(overlayId, () => {
 *     open = false;
 *   });
 * });
 * ```
 *
 * @example
 * ```ts
 * // App-level: close everything on logout
 * import { overlayStack } from '@urbicon-ui/blocks';
 *
 * function logout() {
 *   overlayStack.closeAll();
 *   goto('/login');
 * }
 * ```
 */
class OverlayStack {
  /**
   * The entries the writers build on. Plain, not `$state`: `unregister` runs in
   * effect cleanups, where Svelte answers a read of state written in the same
   * flush with its old value — an overlay that opens as another one closes
   * would be dropped with it.
   */
  #current: readonly Entry[] = [];
  /** What readers see: the same list, as a signal. */
  private entries = $state.raw(this.#current);

  #write(next: readonly Entry[]): void {
    this.#current = next;
    this.entries = next;
  }

  /**
   * Register an open overlay. Returns an unregister function — store it as
   * the cleanup of an `$effect` so the entry is removed when the overlay
   * closes or the component unmounts.
   */
  register(id: string, close: () => void): () => void {
    this.#write([...this.#current, { id, close }]);
    return () => this.unregister(id);
  }

  /** Remove an overlay from the stack without invoking its close callback. */
  unregister(id: string): void {
    this.#write(this.#current.filter((e) => e.id !== id));
  }

  /**
   * Invoke the close callback of every registered overlay, top-down. Each
   * callback is responsible for unregistering itself (typically by setting
   * `open = false` and letting the `$effect`-cleanup run).
   */
  closeAll(): void {
    // Snapshot in case callbacks mutate the stack.
    const snapshot = [...this.entries].reverse();
    for (const entry of snapshot) entry.close();
  }

  /** Close only the topmost overlay. No-op if the stack is empty. */
  closeTop(): void {
    const top = this.entries[this.entries.length - 1];
    top?.close();
  }

  /** Number of currently open overlays. */
  get depth(): number {
    return this.entries.length;
  }

  /** ID of the topmost overlay, or `null` if the stack is empty. */
  get topId(): string | null {
    return this.entries[this.entries.length - 1]?.id ?? null;
  }

  /** True if the given ID is the topmost overlay. */
  isTop(id: string): boolean {
    return this.topId === id;
  }
}

/** Singleton overlay stack. Import and use directly. */
export const overlayStack = new OverlayStack();
