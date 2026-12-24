/**
 * Where an open `GuidePanel` sits: in the topmost open Dialog or Drawer, and
 * otherwise where the consumer put it.
 *
 * A modal `<dialog>` makes everything outside it inert, whatever its z-index,
 * so only a descendant of it can be read and used (`internal/modal-hosts.ts`).
 * The panel is moved, not rendered again. A closed one stays at home: in a
 * dialog it would be found by `querySelector` and by the consumer's tests.
 *
 * Call {@link createPanelPlacement} during component initialisation, before the
 * markup it places: its `$effect.pre` has to run ahead of the update that
 * starts the slide.
 */

import { untrack } from 'svelte';
import {
  followModalHosts,
  nextModalHost,
  registerClosableGuest,
  topModalHost
} from '#lib/internal/modal-hosts.js';
import { focusReturnPath, returnFocus, setFocusReturnPath } from '#lib/utils/overlay.js';

export interface PanelPlacementOptions {
  panel: () => HTMLElement | undefined;
  open: () => boolean;
  closeOnEscape: () => boolean;
  close: () => void;
  /** Reads a signal that changes with every request to show the panel, also while it is open. */
  request: () => unknown;
}

export interface PanelPlacement {
  /** The `<dialog>` around the panel, wherever the consumer or this module put it there. */
  readonly dialog: HTMLDialogElement | null;
  /** Of the panel and the dialog's surface, the one opened, pressed or focused last is in front. */
  readonly inFront: boolean;
  /**
   * Whether an Escape is the panel's: on the page while focus is in it, in a
   * dialog while it is in front, which includes that.
   */
  takesEscape: () => boolean;
  /** For the `<svelte:document>`'s `onpointerdowncapture`. */
  handlePress: (event: PointerEvent) => void;
  /** For the `<svelte:document>`'s `onfocusin`. */
  handleFocusIn: (event: FocusEvent) => void;
  /** Gives focus back to where it was before the panel had it. */
  returnFocus: () => void;
}

export function createPanelPlacement(options: PanelPlacementOptions): PanelPlacement {
  let dialog = $state.raw<HTMLDialogElement | null>(null);
  let inFront = $state(true);

  /** Holds the panel's place while it is in a dialog. */
  let home: Comment | undefined;
  /** From opening until the slide out has ended. */
  let shown = false;

  // Focus and scroll position are tracked as they change, because a dialog that
  // is destroyed is out of the document, and the panel's focus and scroll
  // position gone, before anyone is told.
  let returnPath: HTMLElement[] = [];
  let focusedInside: HTMLElement | undefined;
  let focusedOutside: HTMLElement | undefined;
  const scrolled = new Map<Element, { left: number; top: number }>();

  function focusPath(): HTMLElement[] {
    const [opener, ...outwards] = returnPath;
    return [opener, focusedOutside, ...outwards].filter((el) => el !== undefined);
  }

  function takesEscape(): boolean {
    const panel = options.panel();
    if (!panel || !options.open() || !options.closeOnEscape()) return false;
    // A dialog opened from the article is over it.
    if (panel.contains(topModalHost())) return false;
    return panel.closest('dialog') ? inFront : panel.contains(document.activeElement);
  }

  // Safari gives a pressed button no focus, and a press where focus is already
  // moves none.
  function handlePress(event: PointerEvent) {
    const panel = options.panel();
    if (panel && options.open()) inFront = panel.contains(event.target as Node);
  }

  function handleFocusIn(event: FocusEvent) {
    const panel = options.panel();
    if (!panel || !options.open()) return;
    const target = event.target as HTMLElement;
    inFront = panel.contains(target);
    focusedInside = inFront ? target : undefined;
    if (!inFront) focusedOutside = target;
  }

  function move(panel: HTMLElement, parent: ParentNode, before: Node | null) {
    const active = document.activeElement as HTMLElement | null;
    const focused = panel.isConnected && !panel.contains(active) ? undefined : focusedInside;
    // `moveBefore` keeps an `<iframe>` loaded, a slide running and focus in
    // place. WebKit has none, and no engine moves into or out of a tree that is
    // not in the document.
    if ('moveBefore' in parent && parent.isConnected && panel.isConnected) {
      parent.moveBefore(panel, before);
    } else {
      parent.insertBefore(panel, before);
    }
    for (const [box, position] of scrolled) {
      if (panel.contains(box)) box.scrollTo({ ...position, behavior: 'instant' });
      else scrolled.delete(box);
    }
    // An element that was inserted transitions only from a style it has had.
    void getComputedStyle(panel).transform;
    if (document.activeElement === document.body) focused?.focus({ preventScroll: true });
  }

  function place() {
    const panel = options.panel();
    if (!panel) return;
    const top = topModalHost();
    const current = home ? dialog : null;
    // A dialog that is closing stays modal until its exit has run, and so long
    // the panel stays in it.
    const stays = current !== null && current === top && shown;
    let next = stays ? current : options.open() ? nextModalHost() : null;
    if (next?.contains(home ?? panel)) next = null;
    // A dialog opened from inside the panel is above it already, and moving
    // the panel would take it out of the top layer. Only a panel that went with
    // the dialog around it has to go home, with the one in it.
    if (next && next !== current && (panel.contains(next) || panel.querySelector('dialog[open]'))) {
      if (panel.isConnected) return;
      next = null;
    }

    if (next && next !== current) {
      if (!home) {
        home = document.createComment('');
        panel.before(home);
      }
      move(panel, next, null);
    } else if (!next && home?.parentNode) {
      move(panel, home.parentNode, home);
      home.remove();
      home = undefined;
    }
    dialog = panel.closest('dialog');
    if (next !== current) inFront = panel.contains(document.activeElement);
  }

  $effect.pre(() => {
    if (!options.open()) return;
    returnPath = focusReturnPath();
    focusedInside = focusedOutside = undefined;
  });

  $effect.pre(() => {
    if (!options.open()) return;
    options.request();
    shown = true;
    untrack(place);
    inFront = true;
  });

  $effect(() => {
    const panel = options.panel();
    if (options.open() || !panel) return;
    let cancelled = false;
    const slide = panel.getAnimations?.().filter((a) => a instanceof CSSTransition) ?? [];
    Promise.allSettled(slide.map((transition) => transition.finished)).then(() => {
      if (cancelled) return;
      shown = false;
      place();
    });
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    const panel = options.panel();
    if (!panel) return;
    const rememberScroll = ({ target }: Event) => {
      const box = target as Element;
      scrolled.set(box, { left: box.scrollLeft, top: box.scrollTop });
    };
    panel.addEventListener('scroll', rememberScroll, { capture: true, passive: true });
    setFocusReturnPath(panel, focusPath);
    const unregister = registerClosableGuest({
      isInFrontOf: (host) => panel.closest('dialog') === host && takesEscape(),
      close: options.close
    });
    const unfollow = followModalHosts(place);
    untrack(place);
    inFront = true;
    return () => {
      panel.removeEventListener('scroll', rememberScroll, { capture: true });
      unregister();
      unfollow();
      // Svelte removes what stands where the component was rendered.
      if (home) panel.remove();
      home?.remove();
    };
  });

  return {
    get dialog() {
      return dialog;
    },
    get inFront() {
      return inFront;
    },
    takesEscape,
    handlePress,
    handleFocusIn,
    returnFocus: () => returnFocus(focusPath())
  };
}
