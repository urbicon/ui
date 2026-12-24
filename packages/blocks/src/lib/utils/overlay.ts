import { isScrollStop } from '#lib/internal/scroll-stop.js';
import { isTabStop } from '#lib/internal/tab-stop.js';

const isBrowser = typeof document !== 'undefined';

let bodyScrollLockCount = 0;
let savedBodyOverflow: string | undefined;

/**
 * Acquire a shared body-scroll lock; returns the matching release function.
 *
 * The count is module-global — the body stays `overflow: hidden` while at
 * least one overlay (Dialog, Drawer, mobile Sidebar) holds a lock. Ownership
 * is per-acquisition: only the returned release can decrement this holder's
 * share, and it is idempotent, so calling it from multiple teardown paths
 * (outro end + onDestroy safety net) releases exactly once and can never free
 * a lock held by another overlay instance. There is deliberately no standalone
 * `unlock` export — an unpaired decrement is exactly the bug this design
 * removes.
 */
export function lockBodyScroll(): () => void {
  if (!isBrowser) return () => {};
  if (bodyScrollLockCount === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bodyScrollLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    bodyScrollLockCount -= 1;
    if (bodyScrollLockCount === 0) {
      document.body.style.overflow = savedBodyOverflow ?? '';
      savedBodyOverflow = undefined;
    }
  };
}

/** How far each scrolling box in `panel` is scrolled. */
function scrollPositions(panel: HTMLElement | undefined): Map<Element, number> {
  const boxes = [...(panel?.querySelectorAll('*') ?? [])].filter(isScrollStop);
  return new Map(boxes.map((box) => [box, box.scrollTop]));
}

/**
 * The initial focus of a modal surface: its first control, as a plain
 * `<dialog>` does it. Runs right after `showModal()`, whose own focusing steps
 * have already honoured `autofocus`, and in Firefox found the first control.
 * Chromium and WebKit stop at the panel instead: its `tabindex="-1"` makes it
 * the first focusable thing in the dialog.
 *
 * Which element is a control is the browser's answer, not a selector's:
 * `isTabStop` asks `tabIndex`, and `focus()` does nothing on what is disabled,
 * hidden or inert. A control inside a shadow root is not found.
 *
 * The scrolling part of the panel takes focus itself when there is no control,
 * so the arrow keys work at once, and when the first one is out of its sight:
 * going there would open the surface at the end of its text. `positions` is how
 * far things were scrolled before a browser went there on its own. Only
 * `autofocus` scrolls. A panel without either takes focus itself.
 */
export function focusFirstControl(
  panel: HTMLElement | undefined,
  positions = scrollPositions(panel)
): void {
  if (!isBrowser || !panel) return;
  const active = document.activeElement;
  let control: Element | undefined;
  let fallback = panel;
  if (active && active !== panel && panel.contains(active) && !isScrollStop(active)) {
    if (active.closest('[autofocus]')) return;
    control = active;
  } else {
    for (const el of panel.querySelectorAll<HTMLElement>('*')) {
      if (isScrollStop(el)) {
        if (fallback === panel) fallback = el;
        continue;
      }
      if (!isTabStop(el)) continue;
      el.focus();
      if (document.activeElement !== el) continue;
      control = el;
      break;
    }
  }
  if (!control) {
    fallback.focus();
    return;
  }

  let box = control.parentElement;
  while (box && box !== panel && !isScrollStop(box)) box = box.parentElement;
  if (!box || box === panel) return;
  const revealed = box.scrollTop;
  box.scrollTop = positions.get(box) ?? 0;
  const { top, bottom } = control.getBoundingClientRect();
  const view = box.getBoundingClientRect();
  if (top < view.bottom && bottom > view.top) box.scrollTop = revealed;
  else box.focus({ preventScroll: true });
}

/** For the root element of a layer: where focus goes once that layer has closed. */
const returnPaths = new WeakMap<Element, () => HTMLElement[]>();

/** Names the return path of a layer, for the layers opened from inside it. */
export function setFocusReturnPath(layer: Element, path: () => HTMLElement[]): void {
  returnPaths.set(layer, path);
}

/** The return path of the innermost layer around `el`, `el` included. */
export function enclosingReturnPath(el: Element | null): HTMLElement[] {
  for (let node = el; node; node = node.parentElement) {
    const path = returnPaths.get(node);
    if (path) return path();
  }
  return [];
}

/**
 * Where focus goes when a layer that opens now closes again, best target
 * first: the element focused now, then the return path of the layer that one
 * sits in, and so on outwards. The opener is often gone by then: a modal
 * dialog closes the Popover its button was in, and one dialog can replace
 * another.
 *
 * Safari focuses no button on click, so there focus may be on `<body>`
 * although the click was inside a Popover. An open `auto` one is taken for the
 * opener's layer then: a press anywhere else would have closed it.
 */
export function focusReturnPath(): HTMLElement[] {
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body) return [active, ...enclosingReturnPath(active)];
  const popovers = document.querySelectorAll('[popover="auto"]:popover-open');
  return enclosingReturnPath(popovers[popovers.length - 1] ?? null);
}

/** Focuses the first element of `path` that can take focus. */
export function returnFocus(path: readonly HTMLElement[], options?: FocusOptions): void {
  for (const el of path) {
    el.focus(options);
    if (document.activeElement === el) return;
  }
}

/**
 * Promote a `<dialog>` to the top layer and move focus into its panel.
 *
 * **Precondition: `dialogEl` must already be bound.** Call this only once the
 * `bind:this` target exists — e.g. from `tick().then(...)` in the opener effect
 * (`createModalSurface`), after the block gated on `modal.visible` has rendered.
 * Deferring inside this function cannot stand in for that: the ref is captured
 * by value, so an as-yet-unbound `dialogEl` stays `undefined` through any
 * `tick()` here, and `undefined?.showModal()` is a silent no-op that leaves the
 * overlay never actually modal. Sequencing is the caller's job; everything here
 * is synchronous.
 *
 * Acquires a body-scroll lock and returns its release function — the caller
 * owns the lock and must call the release on every teardown path (outro end
 * and destroy; it is idempotent, so overlapping paths are safe). Pass it back
 * through {@link closeDialogModal} on the regular close path.
 */
export function showDialogModal(
  dialogEl: HTMLDialogElement | undefined,
  panelEl: HTMLElement | undefined
): () => void {
  if (!isBrowser) return () => {};
  if (!dialogEl) {
    // Precondition violation: nothing to promote, so also take no lock — a
    // lock acquired here would scroll-freeze the page under a non-modal
    // overlay even if the caller dutifully releases the returned handle.
    if (import.meta.env?.DEV) {
      console.warn(
        '[blocks] showDialogModal called before the <dialog> ref was bound — ' +
          'the overlay will not enter the top layer (no :modal, no initial focus, ' +
          'no scroll lock). Defer the call until after the render that binds it ' +
          '(e.g. tick().then(...)).'
      );
    }
    return () => {};
  }
  const releaseScrollLock = lockBodyScroll();
  const positions = scrollPositions(panelEl);
  dialogEl.showModal();
  focusFirstControl(panelEl, positions);
  return releaseScrollLock;
}

/**
 * Take a `<dialog>` out of the top layer and give focus back along
 * `returnPath` (see {@link focusReturnPath}).
 *
 * `release` runs first: what lives in the dialog as a guest (the toasts, an
 * open GuidePanel) leaves it there, and a guest that had focus keeps it. The
 * dialog is still modal at that moment and the page around it inert, so focus
 * follows after `close()`.
 */
export function closeDialogModal(
  dialogEl: HTMLDialogElement | undefined,
  returnPath: readonly HTMLElement[],
  release?: () => void
): void {
  if (!isBrowser) return;
  const focused = document.activeElement as HTMLElement | null;
  const wasInside = !!focused && !!dialogEl?.contains(focused);
  release?.();
  // A dialog inside this one goes with it, and would keep the page inert until
  // it is destroyed.
  for (const inner of dialogEl?.querySelectorAll<HTMLDialogElement>('dialog[open]') ?? []) {
    inner.close();
  }
  if (dialogEl?.open) dialogEl.close();
  if (wasInside && !dialogEl?.contains(focused)) {
    // The guest keeps its place in what it shows, too.
    returnFocus([focused], { preventScroll: true });
    if (document.activeElement === focused) return;
  }
  returnFocus(returnPath);
}

/**
 * True when `el` is a descendant of an OPEN *modal* `<dialog>` — one opened via
 * `showModal()`, which matches `:modal` and occupies the browser top layer.
 *
 * A popover shown via `showPopover()` from inside such a dialog forms a *second*
 * top-layer element, which WebKit/iOS fails to render above the dialog (Codeberg
 * #23 — the documented "top layer: popover vs. dialog" conflict; Chromium
 * tolerates it). Anchored overlays use this to skip top-layer promotion when
 * nested in a modal dialog and render inside the dialog's own subtree instead.
 *
 * DOM-based on purpose: it transparently covers `Drawer` (also `showModal()`)
 * and even consumer-authored `<dialog>` wrappers, and distinguishes modal from
 * non-modal (`show()`) dialogs — neither of which a context/registry would catch.
 *
 * Null-safe so it can be called during SSR, before `bind:this` resolves, or
 * while an anchor is mid-teardown.
 */
export function isAnchoredInModalDialog(el: HTMLElement | null | undefined): boolean {
  if (!isBrowser || !el) return false;
  const dialog = el.closest('dialog');
  if (!dialog) return false;
  try {
    return dialog.matches(':modal');
  } catch {
    // `:modal` predates the Popover API in every engine, so an engine that
    // throws on the selector cannot exhibit the top-layer conflict anyway.
    return false;
  }
}
