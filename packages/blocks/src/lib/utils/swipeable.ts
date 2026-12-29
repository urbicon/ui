import type { Attachment } from 'svelte/attachments';

interface SwipeableOptions {
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  threshold?: number;
  enabled?: boolean;
  /**
   * The `touch-action` this attachment writes on the node — the browser half of
   * the gesture contract. The default `'pan-y'` reserves horizontal dragging for
   * the swipe: the browser pans vertically and leaves the horizontal axis to the
   * handlers below.
   *
   * It ends at a scroll container, by the Pointer Events spec and in Chromium 159
   * (measured with CDP touch): one inside the node needs a `pan-y` of its own for
   * a swipe that starts in it, as CalendarTimeGrid has.
   *
   * Pass `null` **while** such a box scrolls sideways. Chromium does not need it;
   * iOS is not measured. The browser then takes the drag for the scroll and fires
   * `pointercancel`, which this attachment reads as "not a swipe".
   *
   * `null` is not a way to have both: with `touch-action` left at `auto` Chromium
   * ends every horizontal drag in `pointercancel`, whether or not anything can
   * scroll, so no swipe is ever reported. Hence: switch this per *measured*
   * overflow, as CalendarWeekGrid does.
   * @default 'pan-y'
   */
  touchAction?: string | null;
}

/**
 * Svelte attachment for horizontal swipe detection using Pointer Events.
 * Works for both touch and mouse interactions.
 *
 * Usage: `<div {@attach swipeable({ onSwipeLeft, onSwipeRight, enabled })}>`
 */
export function swipeable(opts: SwipeableOptions): Attachment<HTMLElement> {
  return (node) => {
    interface Press {
      x: number;
      y: number;
    }
    let press: Press | undefined;
    /** The press that the current `pointerup` ends. */
    let ended: Press | undefined;

    function onPointerDown(e: PointerEvent) {
      if (opts.enabled === false) return;
      // Only track primary pointer (ignore multi-touch)
      if (!e.isPrimary) return;
      press = { x: e.clientX, y: e.clientY };
    }

    // Both asked of the window, before anything can stop the event: a press that
    // ends outside of `node`, as a drag or in a context menu never ends here, and
    // one that a control inside keeps to itself never begins. Kept, the first
    // would turn the end of the second into a swipe.
    function onPress(e: PointerEvent) {
      if (e.isPrimary) press = undefined;
    }

    function onRelease(e: PointerEvent) {
      if (!e.isPrimary) return;
      ended = e.type === 'pointerup' ? press : undefined;
      press = undefined;
    }

    function onPointerUp(e: PointerEvent) {
      if (!ended || !e.isPrimary) return;

      const deltaX = e.clientX - ended.x;
      const deltaY = e.clientY - ended.y;
      const threshold = opts.threshold ?? 50;

      // Ignore if vertical movement is too large (scroll intent)
      if (Math.abs(deltaY) > 80) return;
      // Ignore if horizontal movement is below threshold
      if (Math.abs(deltaX) < threshold) return;

      if (deltaX < 0) {
        opts.onSwipeLeft();
      } else {
        opts.onSwipeRight();
      }
    }

    // Written on every (re-)attach, the reset to '' included: the option is
    // reactive at a call site that flips it with the layout.
    node.style.touchAction = opts.touchAction === undefined ? 'pan-y' : (opts.touchAction ?? '');
    node.addEventListener('pointerdown', onPointerDown);
    node.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('pointerup', onRelease, true);
    window.addEventListener('pointercancel', onRelease, true);

    return () => {
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('pointerup', onRelease, true);
      window.removeEventListener('pointercancel', onRelease, true);
    };
  };
}
