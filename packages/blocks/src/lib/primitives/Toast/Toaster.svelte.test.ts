// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { manualAnimations } from '../../internal/__fixtures__/manual-animations';
import SurfaceHarness from '../../internal/__fixtures__/SurfaceHarness.svelte';
import type { ToastProps } from './index';
import Toaster from './Toaster.svelte';
import { toaster } from './toast.store.svelte';

// Interaction layer for the Toaster action/cancel buttons. The store
// logic (promise/update) is covered in toast.store.test.ts; here we mount the
// renderer, push a toast through the store, and drive the buttons. Same stack as
// the other DOM tests: Svelte's own mount/unmount, @testing-library/dom + native
// matchers.

// `document.elementFromPoint` (called by the Toaster's stranded-pause
// reconciliation when the stack shrinks under the pointer) is polyfilled to
// `null` centrally in vitest-setup.ts — jsdom has no layout, so "cursor over
// nothing live" is the correct signal for the worst case this guards.

let dispose: (() => void) | undefined;

afterEach(() => {
  vi.useRealTimers();
  dispose?.();
  dispose = undefined;
  toaster.clear();
  document.body.replaceChildren();
});

function renderToaster(props: Partial<ToastProps> = {}) {
  const instance = mount(Toaster, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

/** The toaster region (the `aria-live` container the pause handlers sit on). */
function region() {
  return document.querySelector('[aria-live="polite"]') as HTMLElement;
}

/** The animated progress element of the first rendered toast. */
function progressBar() {
  // The countdown animation now lives in a CSS class (so `prefers-reduced-motion`
  // can reach it — an inline `animation` shorthand can't be); query by that class
  // rather than the old inline `animation:` substring.
  return region().querySelector('.blocks-toast-progress-bar') as HTMLElement | null;
}

/** Read the progress bar's `animation-play-state`, tolerant of how jsdom stores inline style. */
function playState(el: HTMLElement) {
  return (
    el.style.animationPlayState ||
    el.getAttribute('style')?.match(/animation-play-state:\s*(\w+)/)?.[1] ||
    ''
  );
}

describe('Toaster — action buttons', () => {
  it('renders the action button, fires its handler, and dismisses', async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    renderToaster();

    toaster.add({ title: 'Deleted', action: { label: 'Undo', onClick: onUndo } });
    flushSync();

    const btn = screen.getByRole('button', { name: 'Undo' });
    await user.click(btn);

    expect(onUndo).toHaveBeenCalledOnce();
    // Default dismissOnClick removes the toast from the store. (The DOM node
    // lingers through the fly outro — jsdom never fires the WAAPI onfinish — so
    // assert on the store, the source of truth, not on DOM removal.)
    expect(toaster.toasts).toHaveLength(0);
  });

  it('keeps the toast open when the action opts out of dismiss', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderToaster();

    toaster.add({
      title: 'Failed',
      action: { label: 'Retry', onClick: onRetry, dismissOnClick: false }
    });
    flushSync();

    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByText('Failed')).toBeTruthy();
  });

  it('cancel button fires its handler and dismisses by default', async () => {
    const user = userEvent.setup();
    const onLater = vi.fn();
    renderToaster();

    toaster.add({ title: 'Update available', cancel: { label: 'Later', onClick: onLater } });
    flushSync();

    await user.click(screen.getByRole('button', { name: 'Later' }));

    expect(onLater).toHaveBeenCalledOnce();
    expect(toaster.toasts).toHaveLength(0);
  });
});

describe('Toaster — dismiss button & stacking', () => {
  it('renders a localized dismiss button that removes the toast from the store', async () => {
    const user = userEvent.setup();
    renderToaster();

    toaster.add({ title: 'Saved' });
    flushSync();

    await user.click(screen.getByRole('button', { name: 'Dismiss' }));
    // Store is the source of truth; the DOM node lingers through the fly outro
    // (jsdom never fires the WAAPI onfinish — see the action test above).
    expect(toaster.toasts).toHaveLength(0);
  });

  it('omits the dismiss button when the toast is not dismissible', () => {
    renderToaster();

    toaster.add({ title: 'Locked', dismissible: false });
    flushSync();

    expect(screen.getByText('Locked')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull();
  });

  it('renders at most `max` toasts, hiding the oldest first', () => {
    // Seed the store before mounting so the overflowed toast never renders —
    // no outro-lingering DOM node to trip the count.
    toaster.add({ title: 'first' });
    toaster.add({ title: 'second' });
    toaster.add({ title: 'third' });
    renderToaster({ max: 2 });

    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.getByText('second')).toBeTruthy();
    expect(screen.getByText('third')).toBeTruthy();
    // The hidden toast stays queued in the store (only rendering is capped).
    expect(toaster.toasts).toHaveLength(3);
  });
});

// Sonner-style hover-to-pause wiring. The region's bubbling pointer/focus
// handlers must freeze the store (which freezes the timers) and sync each
// progress bar's `animation-play-state`. Timing math itself is covered in
// toast.store.test.ts; here we assert the component drives the store + the DOM.
describe('Toaster — hover / focus to pause', () => {
  it('pointer over the region pauses (progress frozen + timer frozen); leaving resumes', () => {
    renderToaster();
    toaster.add({ title: 'Hover me', duration: 5000 }); // showProgress defaults true
    flushSync();

    const bar = progressBar();
    expect(bar).toBeTruthy();
    expect(toaster.paused).toBe(false);
    expect(playState(bar!)).toBe('running');

    fireEvent.pointerOver(region());
    flushSync();
    expect(toaster.paused).toBe(true); // store frozen → all auto-dismiss timers cleared
    expect(playState(bar!)).toBe('paused');

    fireEvent.pointerOut(region(), { relatedTarget: document.body });
    flushSync();
    expect(toaster.paused).toBe(false);
    expect(playState(bar!)).toBe('running');
  });

  it('does NOT resume when the pointer moves between elements inside the region', () => {
    renderToaster();
    toaster.add({ title: 'x', duration: 5000, action: { label: 'Undo' } });
    flushSync();

    fireEvent.pointerOver(region());
    flushSync();
    expect(toaster.paused).toBe(true);

    // pointerout whose relatedTarget is still inside the region (toast → its
    // action button) is not a real leave — the stack stays paused (no flicker).
    const undo = screen.getByRole('button', { name: 'Undo' });
    fireEvent.pointerOut(region(), { relatedTarget: undo });
    flushSync();
    expect(toaster.paused).toBe(true);
  });

  it('keyboard focus entering the region pauses; focus leaving resumes (a11y equivalent of hover)', () => {
    renderToaster();
    toaster.add({ title: 'x', duration: 5000, action: { label: 'Undo' } });
    flushSync();

    fireEvent.focusIn(region());
    flushSync();
    expect(toaster.paused).toBe(true);

    fireEvent.focusOut(region(), { relatedTarget: document.body });
    flushSync();
    expect(toaster.paused).toBe(false);
  });

  it('a hovered toast survives past its duration and dismisses from the remaining time on leave', () => {
    vi.useFakeTimers();
    renderToaster();
    toaster.add({ title: 'x', duration: 3000 });
    flushSync();

    vi.advanceTimersByTime(1500); // 1500ms left
    fireEvent.pointerOver(region());
    flushSync();

    // Frozen: blow past the original 3s expiry with the pointer still inside.
    vi.advanceTimersByTime(10_000);
    flushSync();
    expect(toaster.toasts).toHaveLength(1);

    fireEvent.pointerOut(region(), { relatedTarget: document.body });
    flushSync();
    vi.advanceTimersByTime(1500); // banked remainder elapses
    expect(toaster.toasts).toHaveLength(0);
  });

  it('un-freezes when the hovered toast is removed under a stationary cursor (no pointerout fired)', () => {
    renderToaster();
    toaster.add({ title: 'Under cursor', duration: 5000 });
    flushSync();

    fireEvent.pointerOver(region());
    flushSync();
    expect(toaster.paused).toBe(true);

    // Programmatic removal (e.g. the toast's own close button) — the browser does
    // not reliably fire pointerout when the node under the cursor vanishes, so
    // without the length-shrink reconciliation `pointerInside` would stay stranded
    // true and freeze the stack forever (worst case: the next toast is born
    // paused). The reconcile re-derives containment from the real cursor via
    // elementFromPoint; here jsdom has no layout so it returns null → the cursor
    // is over no live toast → the flag resets and the store resumes. (The full
    // elementFromPoint hit-test against a *remaining* toast needs real layout and
    // is a Playwright job; this asserts the wiring: shrink → reconcile → resume.)
    toaster.dismiss(toaster.toasts[0].id);
    flushSync();
    expect(toaster.paused).toBe(false);
  });
});

// Accessibility + the reduced-motion progress bar (Fix 3 + Fix 2 wiring). The
// aria-atomic attribute + the progress bar's inline custom property are DOM-
// assertable; the reduced-motion `display:none` itself is a CSS media-query
// effect with no layout in jsdom, so it is verified by Playwright/manual, not
// here (documented on the relevant test).
describe('Toaster — a11y & progress bar', () => {
  it('marks each toast as an atomic live region (role="alert" + aria-atomic) so an in-place promise settle is re-announced', () => {
    renderToaster();
    // A promise toast flips loading→success on the SAME node; aria-atomic="true"
    // makes AT re-read the whole toast as a unit on that in-place content change.
    toaster.add({ title: 'Saving…' });
    flushSync();

    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('aria-atomic')).toBe('true');
  });

  it('passes the countdown duration as a CSS custom property and the animation via a class (not an inline shorthand)', () => {
    renderToaster();
    toaster.add({ title: 'Timed', duration: 4000 }); // showProgress defaults true
    flushSync();

    const bar = progressBar();
    expect(bar).toBeTruthy();
    // Duration is now a custom property (so a media query can gate the animation);
    // the `animation` shorthand no longer sits inline.
    const style = bar!.getAttribute('style') ?? '';
    expect(style).toContain('--toast-progress-duration: 4000ms');
    expect(style).not.toContain('animation:');
    // The animation is carried by the class the reduced-motion rule targets.
    expect(bar!.classList.contains('blocks-toast-progress-bar')).toBe(true);
    // Note: the `@media (prefers-reduced-motion: reduce) { display:none }` override
    // is a CSS effect with no layout in jsdom — not asserted here (Playwright/manual).
  });
});

// Under a modal dialog the page is inert, so the region moves into the dialog.
// jsdom knows no inertness and no layout: what is asserted here is where the
// region is and what it says about itself. Clicks, the accessibility tree and
// the position are e2e/overlay-focus.spec.ts.
describe('Toaster — with a Dialog or Drawer open', () => {
  type Harness = { setOpen: (open: boolean) => void };
  const surfaces: Array<() => void> = [];

  afterEach(() => {
    while (surfaces.length) surfaces.pop()?.();
  });

  async function openSurface(surface: 'Dialog' | 'Drawer', title: string, transitionDuration = 0) {
    const instance = mount(SurfaceHarness, {
      target: document.body,
      props: { surface, title, transitionDuration }
    });
    const destroy = () => {
      surfaces.splice(surfaces.indexOf(destroy), 1);
      return unmount(instance);
    };
    surfaces.push(destroy);
    flushSync();
    await tick();
    flushSync();
    const dialogs = document.querySelectorAll('dialog');
    return { ...(instance as unknown as Harness), destroy, el: dialogs[dialogs.length - 1] };
  }

  /** The dialog the region is in, or `null` for the page. */
  const host = () => (toastRegion().closest('dialog') as HTMLDialogElement | null) ?? null;
  const toastRegion = () =>
    document.querySelector('[aria-relevant="additions removals"]') as HTMLElement;

  it('is in the topmost one, and back on the page when the last has closed', async () => {
    renderToaster();
    const home = toastRegion().parentElement;
    const dialog = await openSurface('Dialog', 'First');
    expect(host()).toBe(dialog.el);
    const drawer = await openSurface('Drawer', 'Second');
    expect(host()).toBe(drawer.el);

    drawer.setOpen(false);
    flushSync();
    expect(host()).toBe(dialog.el);
    dialog.setOpen(false);
    flushSync();
    expect(toastRegion().parentElement).toBe(home);
  });

  it('finds the open dialog when it is mounted after it', async () => {
    const dialog = await openSurface('Dialog', 'First');
    renderToaster();
    expect(host()).toBe(dialog.el);
  });

  it('survives a dialog that is destroyed while open, and leaves one it is destroyed in', async () => {
    renderToaster();
    toaster.danger('Save failed', { duration: 0 });
    const first = await openSurface('Dialog', 'First');
    first.destroy();
    flushSync();
    expect(host()).toBeNull();
    expect(toastRegion().textContent).toContain('Save failed');

    await openSurface('Dialog', 'Second');
    expect(host()).not.toBeNull();
    dispose?.();
    dispose = undefined;
    expect(toastRegion()).toBeNull();
  });

  it('announces a toast once: the alert role stays off after the move', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    renderToaster();
    toaster.info('Read already', { duration: 0 });
    flushSync();
    vi.advanceTimersByTime(1000);

    await openSurface('Dialog', 'First');
    expect(screen.queryAllByRole('alert', { hidden: true })).toHaveLength(0);
    expect(toastRegion().getAttribute('aria-live')).toBe('off');

    // A toast that arrives now is news, and so is new content in the old one.
    toaster.danger('Save failed', { duration: 0 });
    flushSync();
    expect(screen.getByRole('alert', { hidden: true }).textContent).toContain('Save failed');
    toaster.update(toaster.toasts[0].id, { title: 'Read again' });
    flushSync();
    expect(screen.getAllByRole('alert', { hidden: true })).toHaveLength(2);
  });

  it('announces a toast in the dialog that opens in the same moment', async () => {
    renderToaster();
    toaster.danger('Session expired', { duration: 0 });
    flushSync();
    const dialog = await openSurface('Dialog', 'Sign in');

    expect(host()).toBe(dialog.el);
    expect(screen.getByRole('alert', { hidden: true }).textContent).toContain('Session expired');
  });

  it('keeps counting through the move, and stays paused under the pointer', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    renderToaster();
    const id = toaster.info('Timed', { duration: 3000 });
    flushSync();
    vi.advanceTimersByTime(1000);
    fireEvent.pointerOver(toastRegion());
    flushSync();

    await openSurface('Dialog', 'First');
    expect(toaster.paused).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(toaster.remaining(id)).toBe(2000);

    // WebKit sends no `pointerout` for an element that was moved.
    fireEvent.pointerOver(document.body);
    flushSync();
    expect(toaster.paused).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(toaster.toasts).toHaveLength(0);
  });

  it('counts on when it loses focus with a dialog that is destroyed', async () => {
    renderToaster();
    const dialog = await openSurface('Dialog', 'First');
    toaster.info('Timed', { duration: 5000, action: { label: 'Undo' } });
    flushSync();
    screen.getByRole('button', { name: 'Undo', hidden: true }).focus();
    flushSync();
    expect(toaster.paused).toBe(true);

    // No `focusout` comes from an element that is moved.
    dialog.destroy();
    flushSync();
    expect(host()).toBeNull();
    expect(toastRegion().contains(document.activeElement)).toBe(false);
    expect(toaster.paused).toBe(false);
  });

  // While the exit of a dialog plays, it is still modal and the page inert.
  describe('and one that is closing', () => {
    let animations: ReturnType<typeof manualAnimations>;

    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
      animations = manualAnimations();
    });
    afterEach(() => animations.restore());

    const announced = () =>
      screen.queryAllByRole('alert', { hidden: true }).map((toast) => toast.textContent?.trim());

    it('keeps a toast being read on top until it has closed', async () => {
      renderToaster();
      const dialog = await openSurface('Dialog', 'First', 100);
      toaster.info('Being read', { duration: 0 });
      flushSync();
      vi.advanceTimersByTime(1000);

      dialog.setOpen(false);
      flushSync();
      expect(host()).toBe(dialog.el);
      await animations.finish();
      flushSync();
      expect(host()).toBeNull();
      expect(announced()).toEqual([]);
    });

    it('sends a toast raised with the close ahead, and takes it back on a reopen', async () => {
      renderToaster();
      const dialog = await openSurface('Dialog', 'First', 100);
      toaster.info('Saved', { duration: 0 });
      dialog.setOpen(false);
      flushSync();
      expect(host()).toBeNull();

      // Out there it is inert, however long it takes, so nobody has heard it.
      vi.advanceTimersByTime(1000);
      dialog.setOpen(true);
      flushSync();
      expect(host()).toBe(dialog.el);
      expect(announced()).toEqual(['Saved']);
    });
  });

  it('two regions on one page do not answer each other’s pause', () => {
    renderToaster();
    const second = mount(Toaster, { target: document.body, props: { placement: 'top-left' } });
    surfaces.push(() => unmount(second));
    toaster.info('Both', { duration: 5000 });
    flushSync();

    fireEvent.pointerOver(toastRegion());
    expect(() => flushSync()).not.toThrow();
    expect(toaster.paused).toBe(true);
    fireEvent.pointerOut(toastRegion(), { relatedTarget: document.body });
    flushSync();
    expect(toaster.paused).toBe(false);
  });
});
