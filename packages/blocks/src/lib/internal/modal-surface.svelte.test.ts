// @vitest-environment jsdom
import { screen, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import type { Component, ComponentProps, Snippet } from 'svelte';
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Dialog from '../primitives/Dialog/Dialog.svelte';
import type { DialogProps } from '../primitives/Dialog/index';
import Drawer from '../primitives/Drawer/Drawer.svelte';
import type { DrawerProps } from '../primitives/Drawer/index';
import { GuideController } from '../utils/guide.svelte';
import { lockBodyScroll, setFocusReturnPath } from '../utils/overlay';
import { overlayStack } from '../utils/overlay-stack.svelte';
import ModalFieldHarness from './__fixtures__/ModalFieldHarness.svelte';
import { manualAnimations } from './__fixtures__/manual-animations';
import NestedSurfaceHarness from './__fixtures__/NestedSurfaceHarness.svelte';
import StepSurfaceHarness from './__fixtures__/StepSurfaceHarness.svelte';
import SurfaceHarness from './__fixtures__/SurfaceHarness.svelte';
import { registerClosableGuest, topModalHost } from './modal-hosts';

// The modal-surface contract, run against each component in SURFACES — a new
// consumer of `createModalSurface` belongs in that list: lifecycle (deferred
// showModal, scroll lock, focus in and back out), the dismiss policy (Escape on
// both paths, native cancel/close, backdrop, close button, overlay stack,
// nested surfaces) and the composition of those handlers with a consumer's
// own. What only one surface has — Dialog's `<dialog>`-level backdrop click, its
// drag handle, Drawer's plain `onclick` spread — stays in that component's own
// suite.
//
// Same stack as the component suites: Svelte's own `mount`/`unmount`,
// @testing-library/dom + user-event, native vitest matchers. `showModal()` runs
// a microtask after mount, so tests `await tick()` before interacting.
//
// jsdom's `animate()` stub never finishes, so the panel outro — and with it the
// focus return and lock release at outro end — never completes on its own.
// `transitionDuration: 0` takes Svelte's no-duration path, which ends the
// transition synchronously; the tests that need outro end pass it.
// `manualAnimations()` finishes animations on demand instead, for the tests
// that need an outro which is still running, then ends or is interrupted.

type SurfaceProps = Partial<DialogProps> & Partial<DrawerProps>;

type Surface = {
  name: 'Dialog' | 'Drawer';
  component: Component<SurfaceProps>;
  /**
   * Props under which nothing inside is focusable. An untitled Dialog renders
   * no header at all; Drawer keeps its header, and the close button in it,
   * until `hideCloseButton` drops both.
   */
  noFocusable: SurfaceProps;
};

const SURFACES: Surface[] = [
  { name: 'Dialog', component: Dialog as unknown as Component<SurfaceProps>, noFocusable: {} },
  {
    name: 'Drawer',
    component: Drawer as unknown as Component<SurfaceProps>,
    noFocusable: { hideCloseButton: true }
  }
];

const body = (text = 'Surface body'): Snippet =>
  createRawSnippet(() => ({ render: () => `<p>${text}</p>` }));

const disposers: Array<() => void> = [];

afterEach(() => {
  while (disposers.length) disposers.pop()?.();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const escapeKeydown = () =>
  new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });

/** The surface promotes itself in a microtask after mount; a second one covers a nested surface. */
const settleFocus = async () => {
  await tick();
  await tick();
};

describe.each(SURFACES)('$name (modal surface contract)', ({ name, component, noFocusable }) => {
  // Mounts the object it is given, not a copy: a `$state` props object has to
  // stay the one the component reads, or a later write never reaches it.
  function render(props: SurfaceProps = {}) {
    props.children ??= body();
    const instance = mount(component, { target: document.body, props });
    const dispose = () => unmount(instance);
    disposers.push(dispose);
    flushSync();
    return () => {
      disposers.splice(disposers.indexOf(dispose), 1);
      dispose();
    };
  }

  const surface = () => screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement;
  const panel = () => screen.getByRole('document', { hidden: true });
  // The dimmed layer is a sibling of the panel, so a click on it never bubbles
  // through panel content — the path both surfaces share.
  const backdrop = () => surface().querySelector(':scope > [role="presentation"]') as HTMLElement;

  describe('lifecycle', () => {
    it('renders open and modal once the deferred showModal has run', async () => {
      render({ open: true, title: 'Filters', children: body('Narrow the list.') });
      await tick();

      const el = surface();
      expect(el.getAttribute('aria-modal')).toBe('true');
      expect(el.getAttribute('data-state')).toBe('open');
      expect(screen.getByRole('heading', { name: 'Filters', hidden: true })).toBeTruthy();
      expect(screen.getByText('Narrow the list.')).toBeTruthy();
      // `dialog.open` reflects that showModal() actually ran. It captures the
      // ref by value, so a call before bind:this assigned it is a silent no-op
      // that leaves the surface never modal.
      expect(el.open).toBe(true);
    });

    // `<header>` and `<footer>` outside a sectioning element are the page's banner
    // and contentinfo, and in Chromium a `<main>` around the `<dialog>` does not
    // change that. What a browser builds from the markup is asserted in
    // e2e/overlay-modal.spec.ts.
    it('holds none of the elements a page has one of', async () => {
      const footer = createRawSnippet(() => ({ render: () => '<button>Apply</button>' }));
      render({ open: true, title: 'Filters', footer });
      await tick();

      expect(screen.getByRole('button', { name: 'Apply', hidden: true })).toBeTruthy();
      expect(surface().querySelectorAll('main, header, footer')).toHaveLength(0);
    });

    it('opens when `open` flips to true after mount', async () => {
      const props = $state<SurfaceProps>({ open: false, children: body() });
      render(props);
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();

      props.open = true;
      flushSync();
      await tick();

      expect(surface().open).toBe(true);
      expect(document.body.style.overflow).toBe('hidden');
    });

    it('does not leak a body scroll lock when unmounted before the deferred showModal', async () => {
      const dispose = render({ open: true });
      // Teardown before the opener's tick().then callback has run: bind:this
      // has nulled the ref and onDestroy has already released, so a lock taken
      // in the callback could never be released (module-global refcount).
      dispose();
      await tick();

      expect(document.body.style.overflow).not.toBe('hidden');
    });

    it('unmounting a closed surface leaves a foreign scroll lock intact', async () => {
      // Another overlay holds the module-global lock. Destroying an instance
      // that never locked must not decrement that holder's share.
      const releaseForeign = lockBodyScroll();
      try {
        const dispose = render({ open: false });
        dispose();
        await tick();

        expect(document.body.style.overflow).toBe('hidden');
      } finally {
        releaseForeign();
      }
    });

    it('releases its own lock when destroyed while open, and only its own', async () => {
      const releaseForeign = lockBodyScroll();
      const dispose = render({ open: true });
      await tick();

      // No outro runs on destroy, so the onDestroy release is the only one.
      dispose();
      expect(document.body.style.overflow).toBe('hidden');
      releaseForeign();
      // Still hidden here would mean the destroyed instance kept its share.
      expect(document.body.style.overflow).toBe('');
    });

    it('returns focus to the opener and releases the lock at outro end', async () => {
      const user = userEvent.setup();
      const opener = document.createElement('button');
      opener.textContent = 'Open';
      document.body.appendChild(opener);
      opener.focus();

      render({ open: true, title: 'Filters', transitionDuration: 0 });
      await settleFocus();
      expect(document.activeElement).not.toBe(opener);
      expect(document.body.style.overflow).toBe('hidden');

      await user.keyboard('{Escape}');
      await tick();

      expect(document.activeElement).toBe(opener);
      expect(document.body.style.overflow).toBe('');
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    });
  });

  describe('Escape', () => {
    it('fires onClose on Escape (closeOnEscape defaults to true)', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({ open: true, onClose });
      await tick();

      await user.keyboard('{Escape}');

      expect(onClose).toHaveBeenCalledOnce();
    });

    it('does not fire onClose on Escape when closeOnEscape is false', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({ open: true, closeOnEscape: false, onClose });
      await tick();

      await user.keyboard('{Escape}');

      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    it('claims Escape at the window level when closeOnEscape is false and focus is outside', async () => {
      // With focus outside the <dialog> the element-level handler never sees
      // the key, and an unclaimed Escape reaches the UA's close watcher, which
      // closes a modal regardless of closeOnEscape. jsdom has no close watcher,
      // so the keydown's defaultPrevented flag is the oracle.
      const onClose = vi.fn();
      render({ open: true, closeOnEscape: false, onClose });
      await settleFocus();
      (document.activeElement as HTMLElement | null)?.blur();
      expect(document.activeElement).toBe(document.body);

      const key = escapeKeydown();
      document.body.dispatchEvent(key);

      expect(key.defaultPrevented).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    it('stays open when an inner widget already consumed the Escape', async () => {
      // What Select, Combobox, Menu and Popover do when Escape dismisses THEM:
      // handle it and mark it consumed. Select, Combobox and Popover are driven
      // for real further down.
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({
        open: true,
        onClose,
        children: createRawSnippet(() => ({
          render: () => `<button type="button" data-testid="inner">Operator</button>`
        }))
      });
      await tick();

      const inner = screen.getByTestId('inner');
      inner.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') event.preventDefault();
      });
      inner.focus();

      await user.keyboard('{Escape}');

      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    // Guests of the `<dialog>` sit in it next to the panel: the toasts, and an open
    // GuidePanel, which takes its Escape on the window, after the `<dialog>` has seen it.
    describe('in a guest', () => {
      async function guestIn(dialog: HTMLElement) {
        const guest = document.createElement('button');
        dialog.append(guest);
        guest.focus();
        return (event = escapeKeydown()) => {
          guest.dispatchEvent(event);
          flushSync();
          return event;
        };
      }

      it('closes the surface when the guest has not asked for it', async () => {
        const onClose = vi.fn();
        // Decided at the `<dialog>`: what a consumer stops there never gets to the window.
        render({ open: true, onClose, onkeydown: (event) => event.stopPropagation() });
        await settleFocus();
        const event = (await guestIn(surface()))();
        expect(onClose).toHaveBeenCalledOnce();
        expect(event.defaultPrevented).toBe(true);
      });

      it('reaches nothing below a surface that is closing', async () => {
        const animations = manualAnimations();
        const [below, onTop] = [vi.fn(), vi.fn()];
        render({ open: true, onClose: below });
        await settleFocus();
        render({ open: true, onClose: onTop });
        await settleFocus();
        const press = await guestIn(screen.getAllByRole('dialog', { hidden: true })[1]);
        press();
        expect(press().defaultPrevented).toBe(true);
        // Nor does it go to the guest any more, which leaves with the surface.
        disposers.push(registerClosableGuest({ isInFrontOf: () => true, close: vi.fn() }));
        expect(press().defaultPrevented).toBe(true);
        expect([onTop, below].map((spy) => spy.mock.calls.length)).toEqual([1, 0]);
        animations.restore();
      });

      it.each(['in the guest', 'on the page body'])(
        'closes a guest in front, with focus %s',
        async (where) => {
          const onClose = vi.fn();
          // A consumer's own `preventDefault` runs later and does not decide.
          render({ open: true, onClose, onkeydown: (event) => event.preventDefault() });
          await settleFocus();
          let inFront = true;
          const close = vi.fn();
          disposers.push(registerClosableGuest({ isInFrontOf: () => inFront, close }));
          const pressInGuest = await guestIn(surface());
          const press =
            where === 'in the guest'
              ? pressInGuest
              : () => {
                  const event = escapeKeydown();
                  document.body.dispatchEvent(event);
                  flushSync();
                  return event;
                };

          expect(press().defaultPrevented).toBe(true);
          expect(close).toHaveBeenCalledOnce();
          expect(onClose).not.toHaveBeenCalled();
          inFront = false;
          expect(press().defaultPrevented).toBe(true);
          expect(close).toHaveBeenCalledOnce();
          expect(onClose).toHaveBeenCalledOnce();
        }
      );
    });

    it.each([
      ['during a composition', { isComposing: true }],
      ['that ends one in Safari', { keyCode: 229 }]
    ])('leaves an Escape %s to the input method, on both paths', async (_, init) => {
      const onClose = vi.fn();
      render({ open: true, onClose });
      await settleFocus();
      const composing = () =>
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
      for (const target of [document.activeElement, document.body]) {
        const key = composing();
        target?.dispatchEvent(key);
        flushSync();
        expect(key.defaultPrevented).toBe(false);
      }
      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');

      document.activeElement?.dispatchEvent(escapeKeydown());
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('closes only the top surface of a stack, one per Escape', async () => {
      const onCloseLower = vi.fn();
      const onCloseUpper = vi.fn();
      render({ open: true, onClose: onCloseLower });
      await tick();
      render({ open: true, onClose: onCloseUpper });
      await settleFocus();
      (document.activeElement as HTMLElement | null)?.blur();

      document.body.dispatchEvent(escapeKeydown());
      flushSync();

      expect(onCloseUpper).toHaveBeenCalledOnce();
      expect(onCloseLower).not.toHaveBeenCalled();

      document.body.dispatchEvent(escapeKeydown());
      flushSync();

      expect(onCloseUpper).toHaveBeenCalledOnce();
      expect(onCloseLower).toHaveBeenCalledOnce();
    });

    it('keeps its place in the stack when a lower surface changes its props', async () => {
      // The overlay-stack registration depends on `open` alone. Were it to
      // re-run on another prop, the lower surface would unregister and register
      // again — on top — and the next window Escape would land on it instead.
      const onCloseLower = vi.fn();
      const onCloseUpper = vi.fn();
      const lower = $state<SurfaceProps>({ open: true, onClose: onCloseLower });
      render(lower);
      await tick();
      render({ open: true, onClose: onCloseUpper });
      await settleFocus();
      const top = overlayStack.topId;
      expect(top).not.toBeNull();

      lower.closeOnEscape = false;
      lower.closeOnBackdropClick = false;
      lower.onClose = vi.fn();
      flushSync();

      expect(overlayStack.topId).toBe(top);
      (document.activeElement as HTMLElement | null)?.blur();
      document.body.dispatchEvent(escapeKeydown());
      flushSync();
      expect(onCloseUpper).toHaveBeenCalledOnce();
    });
  });

  describe('native cancel and close', () => {
    it('vetoes the native cancel request when closeOnEscape is false', async () => {
      // Close requests that are not a keydown (back gesture, assistive tech)
      // arrive as a cancelable `cancel` on the <dialog>. jsdom never fires it,
      // so it is dispatched directly and the veto read off defaultPrevented.
      const onClose = vi.fn();
      render({ open: true, closeOnEscape: false, onClose });
      await tick();

      const cancel = new Event('cancel', { cancelable: true });
      surface().dispatchEvent(cancel);

      expect(cancel.defaultPrevented).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    it.each([true, false])(
      'hands the request to a guest in front, with closeOnEscape=%s',
      async (closeOnEscape) => {
        const onClose = vi.fn();
        render({ open: true, closeOnEscape, onClose });
        await tick();
        const close = vi.fn();
        disposers.push(
          registerClosableGuest({ isInFrontOf: (dialog) => dialog === surface(), close })
        );

        // From a file input in the content, whose picker was cancelled.
        const input = document.createElement('input');
        panel().append(input);
        input.dispatchEvent(new Event('cancel', { bubbles: true }));
        expect(close).not.toHaveBeenCalled();

        const cancel = new Event('cancel', { cancelable: true });
        surface().dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        expect(close).toHaveBeenCalledOnce();
        expect(onClose).not.toHaveBeenCalled();
      }
    );

    it('lets the native cancel request through when closeOnEscape is true', async () => {
      render({ open: true });
      await tick();

      const cancel = new Event('cancel', { cancelable: true });
      surface().dispatchEvent(cancel);

      expect(cancel.defaultPrevented).toBe(false);
    });
  });

  describe('pointer dismiss', () => {
    it('fires onClose when the close button is clicked', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      // Titled, no footer: the close control is the only button rendered.
      render({ open: true, title: 'Settings', onClose });
      await tick();

      await user.click(screen.getByRole('button', { hidden: true }));

      expect(onClose).toHaveBeenCalledOnce();
    });

    it('fires onClose on a backdrop click (closeOnBackdropClick defaults to true)', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({ open: true, onClose });
      await tick();

      await user.click(backdrop());

      expect(onClose).toHaveBeenCalledOnce();
    });

    it('does not fire onClose on a backdrop click when closeOnBackdropClick is false', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({ open: true, closeOnBackdropClick: false, onClose });
      await tick();

      await user.click(backdrop());

      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    it('does not fire onClose when the click originates inside the panel', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({ open: true, onClose, children: body('Panel content') });
      await tick();

      // A click on content bubbles up to the <dialog>; only a click on the
      // backdrop itself may dismiss.
      await user.click(screen.getByText('Panel content'));

      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });
  });

  // The props reach the shared controller as getters; a value captured at init
  // would keep answering with the mount-time setting. Each test changes a prop
  // after mount and expects the new value to decide.
  describe('props changed after mount', () => {
    it('honours closeOnEscape switched off after mount, on every Escape path', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const props = $state<SurfaceProps>({ open: true, title: 'Settings', onClose });
      render(props);
      await settleFocus();

      props.closeOnEscape = false;
      flushSync();

      await user.keyboard('{Escape}');
      (document.activeElement as HTMLElement | null)?.blur();
      const key = escapeKeydown();
      document.body.dispatchEvent(key);
      const cancel = new Event('cancel', { cancelable: true });
      surface().dispatchEvent(cancel);

      expect(key.defaultPrevented).toBe(true);
      expect(cancel.defaultPrevented).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    it('honours closeOnEscape switched on after mount', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const props = $state<SurfaceProps>({
        open: true,
        title: 'Settings',
        closeOnEscape: false,
        onClose
      });
      render(props);
      await settleFocus();

      props.closeOnEscape = true;
      flushSync();
      await user.keyboard('{Escape}');

      expect(onClose).toHaveBeenCalledOnce();
    });

    it('honours closeOnBackdropClick switched off, then on again, after mount', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const props = $state<SurfaceProps>({ open: true, onClose });
      render(props);
      await tick();

      props.closeOnBackdropClick = false;
      flushSync();
      await user.click(backdrop());
      expect(onClose).not.toHaveBeenCalled();

      props.closeOnBackdropClick = true;
      flushSync();
      await user.click(backdrop());
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('calls the onClose current at close time, not the one from mount', async () => {
      const user = userEvent.setup();
      const first = vi.fn();
      const second = vi.fn();
      const props = $state<SurfaceProps>({ open: true, onClose: first });
      render(props);
      await tick();

      props.onClose = second;
      flushSync();
      await user.keyboard('{Escape}');

      expect(first).not.toHaveBeenCalled();
      expect(second).toHaveBeenCalledOnce();
    });
  });

  // restProps contract on the <dialog> (docs/COMPONENT-API-CONVENTIONS.md):
  // the spread comes first so internal attributes win, so the behavioural
  // handlers are destructured out and composed — internal first, consumer
  // second. Each test pins both halves, because a regression in either
  // direction is silent.
  describe('consumer handlers composed with the internal ones', () => {
    it('runs a consumer onkeydown and still closes on Escape', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onkeydown = vi.fn();
      // Titled: the opener focuses the close button, so the key starts inside
      // the <dialog> and reaches the element-level handler under test.
      render({ open: true, title: 'Settings', onClose, onkeydown });
      await tick();

      await user.keyboard('{Escape}');

      expect(onkeydown).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('runs a consumer onclose and still routes the native close through onClose', async () => {
      const onClose = vi.fn();
      const onclose = vi.fn();
      render({ open: true, onClose, onclose });
      await tick();

      // The UA fires `close` for its own Escape handling, form[method=dialog]
      // and .close(), each time on a `<dialog>` it has closed already — which
      // jsdom's `close()` stub reproduces.
      surface().close();

      expect(onclose).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it('runs a consumer oncancel and still vetoes the request when closeOnEscape is false', async () => {
      const oncancel = vi.fn();
      render({ open: true, closeOnEscape: false, oncancel });
      await tick();

      const cancel = new Event('cancel', { cancelable: true });
      surface().dispatchEvent(cancel);

      expect(oncancel).toHaveBeenCalledOnce();
      expect(cancel.defaultPrevented).toBe(true);
    });

    it('leaves Tab to the browser, from the first and the last control alike', async () => {
      const onkeydown = vi.fn();
      render({ open: true, title: 'Settings', onkeydown });
      await tick();

      // One focusable control, so it is the first and the last. `showModal()`
      // keeps Tab off the page behind; a selector in the way loses whatever it
      // does not list.
      for (const shiftKey of [false, true]) {
        const event = new KeyboardEvent('keydown', {
          key: 'Tab',
          shiftKey,
          bubbles: true,
          cancelable: true
        });
        screen.getByRole('button', { hidden: true }).dispatchEvent(event);
        expect(event.defaultPrevented).toBe(false);
      }
      expect(onkeydown).toHaveBeenCalledTimes(2);
    });

    it('does not let a consumer preventDefault veto the Escape dismiss', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      render({ open: true, onClose, onkeydown: (event) => event.preventDefault() });
      await tick();

      await user.keyboard('{Escape}');

      // preventDefault is not a veto — `closeOnEscape={false}` is.
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  // Initial focus: the first control when there is one, otherwise the panel
  // itself, which carries tabindex="-1" for exactly this fallback. jsdom's
  // showModal stub performs no native dialog focusing steps, so everything
  // asserted here is our own focus management.
  describe('initial focus', () => {
    it('focuses the first focusable child when one exists (titled: the close button)', async () => {
      render({ open: true, title: 'Settings' });
      await settleFocus();

      expect(document.activeElement).toBe(screen.getByRole('button', { hidden: true }));
    });

    it('goes on to the first control when showModal() stops at the panel', async () => {
      // What Chromium and WebKit do: the panel's tabindex="-1" makes it the
      // first focusable element in the dialog.
      const native = HTMLDialogElement.prototype.showModal;
      vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (
        this: HTMLDialogElement
      ) {
        native.call(this);
        this.querySelector<HTMLElement>('[tabindex="-1"]')?.focus();
      });
      render({ open: true, title: 'Settings' });
      await settleFocus();

      expect(document.activeElement).toBe(screen.getByRole('button', { hidden: true }));
    });

    it('falls back to focusing the panel when nothing inside is focusable', async () => {
      render({ open: true, ...noFocusable });
      await settleFocus();

      expect(document.activeElement).toBe(panel());
      // Programmatically focusable only — never part of the Tab order.
      expect(panel().tabIndex).toBe(-1);
    });

    it('closes on Escape through the element-level handler in the fallback state', async () => {
      const user = userEvent.setup();
      const onClose = vi.fn();
      const onkeydown = vi.fn();
      render({ open: true, ...noFocusable, onClose, onkeydown });
      await settleFocus();

      await user.keyboard('{Escape}');

      // The consumer onkeydown is composed on the <dialog> itself, so its
      // firing proves the key originated inside the surface (panel focus).
      expect(onkeydown).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });
  });

  describe('overflowing content', () => {
    function overflowing() {
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(300);
      // The library's stylesheet is not in jsdom, so the box says it itself.
      return { body: '[overflow-y:auto]', content: '[overflow-y:auto]' };
    }
    const computed = window.getComputedStyle;
    beforeEach(() => {
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
        const style = computed.call(window, el, pseudo);
        if (!el.classList.contains('[overflow-y:auto]')) return style;
        return new Proxy(style, {
          get: (target, key) => {
            if (key === 'overflowY') return 'auto';
            const value = Reflect.get(target, key, target);
            return typeof value === 'function' ? value.bind(target) : value;
          }
        });
      });
    });

    it('makes the scrolling box a Tab stop, without taking initial focus from a control', async () => {
      render({ open: true, title: 'Terms', slotClasses: overflowing() });
      await settleFocus();

      const box = screen.getByRole('group', { name: 'Terms', hidden: true });
      expect(box.tabIndex).toBe(0);
      expect(document.activeElement).toBe(screen.getByRole('button', { hidden: true }));
    });

    it('starts on the scrolling box when there is no control', async () => {
      render({ open: true, ...noFocusable, slotClasses: overflowing() });
      await settleFocus();

      expect(panel().contains(document.activeElement)).toBe(true);
      expect((document.activeElement as HTMLElement).tabIndex).toBe(0);
    });

    it('adds no Tab stop to content that fits', async () => {
      render({ open: true, title: 'Terms' });
      await settleFocus();

      expect(surface().querySelectorAll('[tabindex="0"]')).toHaveLength(0);
      // The role is there all the same: it must not change while the box is open.
      const box = screen.getByRole('group', { hidden: true });
      expect(box.hasAttribute('aria-labelledby')).toBe(false);
    });

    it('names the scrolling box after the surface, by whatever heading that is named', async () => {
      const heading = (id: string, text: string) => {
        const el = document.createElement('h2');
        el.id = id;
        el.textContent = text;
        document.body.append(el);
      };
      heading('terms', 'Terms');
      heading('conditions', 'Conditions');
      const props = $state<SurfaceProps>({
        open: true,
        'aria-labelledby': 'terms',
        slotClasses: overflowing(),
        children: body()
      });
      render(props);
      await settleFocus();
      const group = (text: string) => screen.queryByRole('group', { name: text, hidden: true });
      expect(group('Terms')?.tabIndex).toBe(0);

      props['aria-labelledby'] = 'conditions';
      flushSync();
      expect(group('Conditions')?.tabIndex).toBe(0);
    });
  });

  // The consumer side of the surface: a real `bind:open` (SurfaceHarness), a
  // `setOpen` for the closes a consumer starts itself, and `getOpen` to read
  // `open` between two flushes.
  type Harness = { setOpen: (open: boolean) => void; getOpen: () => boolean };
  function renderHarness(props: Omit<ComponentProps<typeof SurfaceHarness>, 'surface'> = {}) {
    const instance = mount(SurfaceHarness, {
      target: document.body,
      props: { surface: name, ...props }
    });
    disposers.push(() => unmount(instance));
    flushSync();
    return instance as unknown as Harness;
  }

  const closeButton = () =>
    within(surface()).getByRole('button', { name: /^Close/, hidden: true }) as HTMLButtonElement;

  // The optimistic contract of the open-state family on these two surfaces:
  // `onClose` runs with `open` already false, and `open = true` written back
  // inside it — before any flush — leaves the surface exactly as it was. Every
  // path through `requestClose` offers it.
  describe('onClose veto', () => {
    const paths: Record<string, { before?: () => void; act: () => Promise<void> | void }> = {
      'Escape on the surface': { act: () => userEvent.setup().keyboard('{Escape}') },
      'Escape at the window': {
        before: () => (document.activeElement as HTMLElement | null)?.blur(),
        act: () => void document.body.dispatchEvent(escapeKeydown())
      },
      'a backdrop click': { act: () => backdrop().click() },
      'the close button': { act: () => closeButton().click() }
    };

    for (const [path, { before, act }] of Object.entries(paths)) {
      it(`keeps the surface as it was when onClose writes open back, on ${path}`, async () => {
        const onClose = vi.fn();
        const onClosed = vi.fn();
        const harness = renderHarness({
          vetoClose: true,
          onClose,
          onClosed,
          transitionDuration: 0
        });
        await settleFocus();
        before?.();

        const dialog = surface();
        const focused = document.activeElement;
        const stackTop = overlayStack.topId;
        const register = vi.spyOn(overlayStack, 'register');
        const stateWrites: Array<string | null> = [];
        const observer = new MutationObserver((records) => {
          for (const record of records) {
            stateWrites.push((record.target as Element).getAttribute('data-state'));
          }
        });
        observer.observe(dialog, { attributes: true, attributeFilter: ['data-state'] });
        disposers.push(() => observer.disconnect());
        const outroStart = vi.fn();
        panel().addEventListener('outrostart', outroStart);

        await act();
        flushSync();
        await tick();

        // `open` was already false when onClose ran …
        expect(onClose.mock.calls).toEqual([[false]]);
        // … and nothing between that write and the write-back reached the page.
        expect(harness.getOpen()).toBe(true);
        expect(surface()).toBe(dialog);
        expect(dialog.open).toBe(true);
        expect(dialog.getAttribute('data-state')).toBe('open');
        expect(stateWrites).toEqual([]);
        expect(outroStart).not.toHaveBeenCalled();
        expect(onClosed).not.toHaveBeenCalled();
        expect(document.activeElement).toBe(focused);
        expect(document.body.style.overflow).toBe('hidden');
        // Not re-registered, so it has not moved to the top of the stack either.
        expect(register).not.toHaveBeenCalled();
        expect(overlayStack.topId).toBe(stackTop);
      });
    }

    it('cannot veto a close the browser already performed: open goes false again and DEV warns', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const onClose = vi.fn();
      const onClosed = vi.fn();
      const harness = renderHarness({ vetoClose: true, onClose, onClosed, transitionDuration: 0 });
      await settleFocus();
      const dialog = surface();

      // form[method=dialog], `dialog.close()` and a close request the browser
      // does not let the page refuse all deliver `close` to a `<dialog>` that is
      // closed already. jsdom's `close()` stub removes `open` and dispatches it.
      dialog.close();

      expect(onClose).toHaveBeenCalledOnce();
      // Never `open === true` over a closed `<dialog>`:
      expect(dialog.open).toBe(false);
      expect(harness.getOpen()).toBe(false);
      const alreadyClosed = warn.mock.calls.filter((call) =>
        String(call[0]).includes('had already closed')
      );
      expect(alreadyClosed).toHaveLength(1);
      expect(alreadyClosed[0][0]).toContain(`[${name}]`);

      flushSync();
      await tick();

      // Nothing re-opens it; the close finishes like any other.
      expect(dialog.open).toBe(false);
      expect(harness.getOpen()).toBe(false);
      expect(onClosed).toHaveBeenCalledOnce();
      expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    });

    it('stays quiet on the native-close path when onClose accepts the close', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const harness = renderHarness({ transitionDuration: 0 });
      await settleFocus();

      surface().close();

      expect(harness.getOpen()).toBe(false);
      expect(warn.mock.calls.some((call) => String(call[0]).includes('had already closed'))).toBe(
        false
      );
    });
  });

  describe('onClosed', () => {
    function placeOpener() {
      const opener = document.createElement('button');
      opener.textContent = 'Open';
      document.body.appendChild(opener);
      opener.focus();
      return opener;
    }

    it('fires once the close has finished: dialog closed, lock released, focus back, entry gone', async () => {
      const opener = placeOpener();
      const depthBefore = overlayStack.depth;
      const order: string[] = [];
      let seen: Record<string, unknown> = {};
      const harness = renderHarness({
        transitionDuration: 0,
        onClose: (openInside) => order.push(`onClose open=${openInside}`),
        onClosed: () => {
          order.push('onClosed');
          seen = {
            open: harness.getOpen(),
            dialogOpen: (document.querySelector('dialog') as HTMLDialogElement | null)?.open,
            overflow: document.body.style.overflow,
            active: document.activeElement,
            depth: overlayStack.depth
          };
        }
      });
      await settleFocus();
      expect(document.activeElement).not.toBe(opener);

      await userEvent.setup().keyboard('{Escape}');

      expect(order).toEqual(['onClose open=false', 'onClosed']);
      expect(seen).toEqual({
        open: false,
        dialogOpen: false,
        overflow: '',
        active: opener,
        depth: depthBefore
      });
    });

    it('gives focus back to the trigger of the Popover whose panel held the opener', async () => {
      const trigger = document.createElement('button');
      const popover = document.createElement('div');
      const opener = document.createElement('button');
      popover.append(opener);
      document.body.append(trigger, popover);
      setFocusReturnPath(popover, () => [trigger]);
      opener.focus();
      renderHarness({ transitionDuration: 0 });
      await settleFocus();

      // showModal() closes the Popover, which unmounts its content.
      popover.remove();
      await userEvent.setup().keyboard('{Escape}');

      expect(document.activeElement).toBe(trigger);
    });

    it('gives focus back past a surface that has closed in the meantime', async () => {
      const opener = placeOpener();
      const first = renderHarness({ transitionDuration: 0 });
      await settleFocus();
      renderHarness({ transitionDuration: 0, title: 'Next step' });
      first.setOpen(false);
      flushSync();
      await settleFocus();
      expect(document.activeElement).not.toBe(opener);

      await userEvent.setup().keyboard('{Escape}');

      expect(document.querySelector('dialog')).toBeNull();
      expect(document.activeElement).toBe(opener);
    });

    it('fires at outro end, not at the close request', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const opener = placeOpener();
      const onClose = vi.fn();
      const onClosed = vi.fn();
      renderHarness({ transitionDuration: 100, onClose, onClosed });
      await animations.finish();
      await settleFocus();

      await userEvent.setup().keyboard('{Escape}');

      expect(onClose).toHaveBeenCalledOnce();
      expect(onClosed).not.toHaveBeenCalled();
      expect(surface().contains(document.activeElement)).toBe(true);

      await animations.finish();

      expect(onClosed).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(opener);
    });

    it('fires for a close you start with open = false, which onClose does not report', async () => {
      const onClose = vi.fn();
      const onClosed = vi.fn();
      const harness = renderHarness({ transitionDuration: 0, onClose, onClosed });
      await settleFocus();

      harness.setOpen(false);
      flushSync();

      expect(onClose).not.toHaveBeenCalled();
      expect(onClosed).toHaveBeenCalledOnce();
    });

    it('keeps a focus move made inside it', async () => {
      placeOpener();
      const next = document.createElement('button');
      next.textContent = 'Next';
      document.body.appendChild(next);
      renderHarness({ transitionDuration: 0, onClosed: () => next.focus() });
      await settleFocus();

      await userEvent.setup().keyboard('{Escape}');
      flushSync();
      await settleFocus();

      expect(document.activeElement).toBe(next);
    });

    it('does not fire for a close that a reopen interrupts before the outro ends', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const onClosed = vi.fn();
      const harness = renderHarness({ transitionDuration: 100, onClosed });
      await animations.finish();
      await settleFocus();

      await userEvent.setup().keyboard('{Escape}');
      harness.setOpen(true);
      flushSync();
      await animations.finish();

      expect(onClosed).not.toHaveBeenCalled();
      expect(surface().open).toBe(true);
      expect(surface().getAttribute('data-state')).toBe('open');

      // The close that does finish is reported, once.
      harness.setOpen(false);
      flushSync();
      await animations.finish();
      expect(onClosed).toHaveBeenCalledOnce();
    });

    it('takes focus again when a reopen interrupts the exit', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const opener = placeOpener();
      const harness = renderHarness({ transitionDuration: 100 });
      await animations.finish();
      await settleFocus();
      expect(document.activeElement).toBe(closeButton());

      harness.setOpen(false);
      flushSync();
      // What a browser does about the inert panel.
      (document.activeElement as HTMLElement).blur();
      const inertOnFocus: boolean[] = [];
      surface().addEventListener('focusin', () => inertOnFocus.push(panel().inert === true));
      harness.setOpen(true);
      flushSync();
      await animations.finish();

      expect(document.activeElement).toBe(closeButton());
      // Focus on something inert does not take, which jsdom would not tell.
      expect(inertOnFocus).toEqual([false]);

      harness.setOpen(false);
      flushSync();
      await animations.finish();
      expect(document.activeElement).toBe(opener);
    });

    it('is modal again when a reopen follows a close by the browser', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const harness = renderHarness({ transitionDuration: 100 });
      await animations.finish();
      await settleFocus();

      // As a form with method="dialog" does it.
      surface().close();
      flushSync();
      expect(surface().getAttribute('data-state')).toBe('closed');
      (document.activeElement as HTMLElement).blur();
      harness.setOpen(true);
      flushSync();
      expect(surface().open).toBe(true);
      expect(document.activeElement).toBe(closeButton());
      expect(document.body.style.overflow).toBe('hidden');

      // One lock, not two.
      harness.setOpen(false);
      flushSync();
      await animations.finish();
      expect(document.body.style.overflow).toBe('');
    });

    it('frees the page after an open, a close and an open in one go', async () => {
      const harness = renderHarness({ transitionDuration: 0 });
      harness.setOpen(false);
      flushSync();
      harness.setOpen(true);
      flushSync();
      await tick();
      await tick();
      expect(surface().open).toBe(true);
      expect(document.body.style.overflow).toBe('hidden');
      harness.setOpen(false);
      flushSync();
      await tick();
      expect(document.body.style.overflow).toBe('');
      expect(topModalHost()).toBeNull();
    });

    it('takes the toasts back from a dialog that opened in between', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const harness = renderHarness({ transitionDuration: 100 });
      await tick();
      const first = surface();
      first.close();
      flushSync();
      const second = mount(component, {
        target: document.body,
        props: { open: true, children: body('Discard changes?') }
      });
      disposers.push(() => unmount(second));
      flushSync();
      await tick();
      expect(topModalHost()).not.toBe(first);

      // `showModal()` puts it over the other one, which is inert then.
      harness.setOpen(true);
      flushSync();
      expect(first.open).toBe(true);
      expect(topModalHost()).toBe(first);
    });

    it('leaves focus that has stayed in the surface through such a reopen', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const harness = renderHarness({ transitionDuration: 100 });
      await animations.finish();
      await settleFocus();
      // Where a toast is while the surface is open: in it, but not in the panel.
      const guest = document.createElement('button');
      surface().append(guest);
      guest.focus();

      harness.setOpen(false);
      flushSync();
      harness.setOpen(true);
      flushSync();
      expect(document.activeElement).toBe(guest);
    });

    it('does not fire when the surface is destroyed while open', async () => {
      const onClosed = vi.fn();
      const instance = mount(SurfaceHarness, {
        target: document.body,
        props: { surface: name, onClosed, transitionDuration: 0 }
      });
      flushSync();
      await tick();

      unmount(instance);
      flushSync();
      await tick();

      expect(onClosed).not.toHaveBeenCalled();
    });

    it('does not fire when the surface is destroyed during its outro', async () => {
      const animations = manualAnimations();
      disposers.push(animations.restore);
      const onClosed = vi.fn();
      const instance = mount(SurfaceHarness, {
        target: document.body,
        props: { surface: name, onClosed, transitionDuration: 100 }
      });
      flushSync();
      await animations.finish();
      await settleFocus();

      await userEvent.setup().keyboard('{Escape}');
      unmount(instance);
      await animations.finish();

      expect(onClosed).not.toHaveBeenCalled();
    });

    it('fires once for two close requests in one flush', async () => {
      const onClose = vi.fn();
      const onClosed = vi.fn();
      renderHarness({ transitionDuration: 0, onClose, onClosed });
      await settleFocus();

      closeButton().dispatchEvent(escapeKeydown());
      backdrop().click();
      flushSync();
      await tick();

      expect(onClose).toHaveBeenCalledOnce();
      expect(onClosed).toHaveBeenCalledOnce();
    });

    it('fires once per surface for overlayStack.closeAll()', async () => {
      const lower = { onClose: vi.fn(), onClosed: vi.fn() };
      const upper = { onClose: vi.fn(), onClosed: vi.fn() };
      renderHarness({ transitionDuration: 0, ...lower });
      await tick();
      renderHarness({ transitionDuration: 0, ...upper });
      await settleFocus();

      overlayStack.closeAll();
      flushSync();
      await tick();

      for (const spies of [lower, upper]) {
        expect(spies.onClose).toHaveBeenCalledOnce();
        expect(spies.onClosed).toHaveBeenCalledOnce();
      }
    });

    it('fires once for an unbound open that the consumer mirrors in onClose', async () => {
      const onClose = vi.fn();
      const onClosed = vi.fn();
      const props = $state<SurfaceProps>({ open: true, title: 'Settings', transitionDuration: 0 });
      props.onClose = () => {
        onClose();
        props.open = false;
      };
      props.onClosed = onClosed;
      render(props);
      await settleFocus();

      await userEvent.setup().keyboard('{Escape}');
      flushSync();

      expect(onClose).toHaveBeenCalledOnce();
      expect(onClosed).toHaveBeenCalledOnce();
    });

    it('is back on top of the overlay stack when onClosed reopens it', async () => {
      const reopen: { harness?: Harness } = {};
      const harness = renderHarness({
        transitionDuration: 0,
        onClosed: () => reopen.harness?.setOpen(true)
      });
      reopen.harness = harness;
      await settleFocus();
      const depthOpen = overlayStack.depth;
      const topOpen = overlayStack.topId;
      expect(topOpen).toMatch(new RegExp(`^${name.toLowerCase()}-`));

      await userEvent.setup().keyboard('{Escape}');
      flushSync();

      expect(harness.getOpen()).toBe(true);
      expect(overlayStack.depth).toBe(depthOpen);
      expect(overlayStack.topId).toBe(topOpen);
    });

    // The outro runs here (100 ms): the reopen in `onClosed` then lands after
    // the registration effect has let go of the entry, so the surface takes a
    // new one, and the unmount in the same flush is the only release left.
    describe('when onClosed reopens it and unmounts it in one flush', () => {
      async function mountSteps(secondStep: boolean) {
        const animations = manualAnimations();
        disposers.push(animations.restore);
        const depthBefore = overlayStack.depth;
        const instance = mount(StepSurfaceHarness, {
          target: document.body,
          props: { surface: name, secondStep, transitionDuration: 100 }
        });
        disposers.push(() => {
          unmount(instance);
          // A leaked entry would sit above every later test's surface and
          // take its Escape away.
          while (overlayStack.depth > depthBefore) {
            overlayStack.unregister(overlayStack.topId as string);
          }
        });
        flushSync();
        await animations.finish();
        await settleFocus();
        return { animations, depthBefore };
      }

      it('leaves only the next step on the overlay stack', async () => {
        const { animations, depthBefore } = await mountSteps(true);

        await userEvent.setup().keyboard('{Escape}');
        await animations.finish();
        await settleFocus();

        expect(screen.getByRole('heading', { name: 'Step 2', hidden: true })).toBeTruthy();
        expect(overlayStack.depth).toBe(depthBefore + 1);

        await userEvent.setup().keyboard('{Escape}');
        await animations.finish();

        expect(document.querySelector('dialog')).toBeNull();
        expect(overlayStack.depth).toBe(depthBefore);
      });

      it('leaves nothing on the overlay stack without a next step', async () => {
        const { animations, depthBefore } = await mountSteps(false);

        await userEvent.setup().keyboard('{Escape}');
        await animations.finish();

        expect(document.querySelector('dialog')).toBeNull();
        expect(overlayStack.depth).toBe(depthBefore);
      });
    });

    it('ignores the close event of its own outro-end close() when onClosed has reopened it', async () => {
      const onClose = vi.fn();
      const reopen: { harness?: Harness } = {};
      const onClosed = vi.fn(() => reopen.harness?.setOpen(true));
      const harness = renderHarness({ transitionDuration: 0, onClose, onClosed });
      reopen.harness = harness;
      await settleFocus();
      const first = surface();

      await userEvent.setup().keyboard('{Escape}');
      flushSync();
      await settleFocus();
      expect(onClosed).toHaveBeenCalledOnce();
      expect(harness.getOpen()).toBe(true);
      expect(surface()).toBe(first);
      expect(first.open).toBe(true);

      // A browser's `close()` queues `close` a task later — after onClosed has
      // reopened the surface. jsdom's stub fires it synchronously, inside the
      // close, so the late one is dispatched here.
      first.dispatchEvent(new Event('close'));
      flushSync();

      expect(onClose).toHaveBeenCalledOnce();
      expect(harness.getOpen()).toBe(true);
      expect(first.getAttribute('data-state')).toBe('open');
    });

    it('ignores that close event between a reopen and its showModal(), too', async () => {
      const onClose = vi.fn();
      const harness = renderHarness({ transitionDuration: 0, onClose });
      await settleFocus();
      const first = surface();

      harness.setOpen(false);
      flushSync();
      expect(first.isConnected).toBe(false);

      harness.setOpen(true);
      flushSync();
      const second = surface();
      expect(second).not.toBe(first);
      expect(second.open).toBe(false);
      first.dispatchEvent(new Event('close'));
      flushSync();
      await settleFocus();

      expect(onClose).not.toHaveBeenCalled();
      expect(harness.getOpen()).toBe(true);
      expect(second.getAttribute('data-state')).toBe('open');
      expect(second.open).toBe(true);
    });
  });

  // A layer above the surface that never takes Escape: a GuideController
  // without its UI here, and a Sidebar with `closeOnEscape={false}` or a stack
  // entry of the consumer's own the same way. The surface yields the key to the
  // top of the stack, so it has to take it back when nobody claims it, or the
  // browser's close watcher closes the `<dialog>`. jsdom has no close watcher,
  // so the keydown's defaultPrevented flag is the oracle for that part.
  describe('Escape under a layer that does not take it', () => {
    function startHeadlessTour() {
      const guide = new GuideController({
        dev: false,
        storage: { load: () => [], save: () => {} }
      });
      guide.startTour({ id: 'tour', once: false, steps: [{ title: 'Welcome' }] });
      disposers.push(() => guide.stopTour());
      expect(overlayStack.topId).not.toMatch(new RegExp(`^${name.toLowerCase()}-`));
      return guide;
    }

    const inside = () => screen.getByRole('button', { name: 'Inside', hidden: true });

    function pressEscape(target: Element) {
      const key = escapeKeydown();
      target.dispatchEvent(key);
      flushSync();
      return key;
    }

    /** Stops the next keydown at the document, before it reaches the window. */
    function stopNextKeydownAtDocument() {
      const stop = (event: Event) => {
        event.stopPropagation();
        document.removeEventListener('keydown', stop);
      };
      document.addEventListener('keydown', stop);
    }

    it('holds the key with closeOnEscape off', async () => {
      const onClose = vi.fn();
      const harness = renderHarness({ closeOnEscape: false, onClose, transitionDuration: 0 });
      await settleFocus();
      startHeadlessTour();

      const key = pressEscape(inside());

      expect(key.defaultPrevented).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
      expect(harness.getOpen()).toBe(true);
      expect(surface().getAttribute('data-state')).toBe('open');
    });

    it('lets onClose veto the close', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const onClose = vi.fn();
      const onClosed = vi.fn();
      const harness = renderHarness({ vetoClose: true, onClose, onClosed, transitionDuration: 0 });
      await settleFocus();
      startHeadlessTour();

      const key = pressEscape(inside());
      await tick();

      expect(key.defaultPrevented).toBe(true);
      expect(onClose.mock.calls).toEqual([[false]]);
      expect(harness.getOpen()).toBe(true);
      expect(surface().open).toBe(true);
      expect(onClosed).not.toHaveBeenCalled();
      expect(warn.mock.calls.some((call) => String(call[0]).includes('had already closed'))).toBe(
        false
      );
    });

    it('closes the surface with closeOnEscape on, and leaves the layer above running', async () => {
      const onClose = vi.fn();
      const onClosed = vi.fn();
      const harness = renderHarness({ onClose, onClosed, transitionDuration: 0 });
      await settleFocus();
      const guide = startHeadlessTour();

      const key = pressEscape(inside());
      await tick();

      expect(key.defaultPrevented).toBe(true);
      expect(onClose).toHaveBeenCalledOnce();
      expect(harness.getOpen()).toBe(false);
      expect(onClosed).toHaveBeenCalledOnce();
      expect(guide.isTourActive).toBe(true);
    });

    it('leaves the key to a layer above that takes it at the window', async () => {
      const onClose = vi.fn();
      const harness = renderHarness({ onClose, transitionDuration: 0 });
      await settleFocus();
      const closeLayer = vi.fn();
      disposers.push(overlayStack.register('layer-of-your-own', closeLayer));
      const takeEscape = (event: KeyboardEvent) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        overlayStack.closeTop();
      };
      window.addEventListener('keydown', takeEscape);
      disposers.push(() => window.removeEventListener('keydown', takeEscape));

      pressEscape(inside());

      expect(closeLayer).toHaveBeenCalledOnce();
      expect(onClose).not.toHaveBeenCalled();
      expect(harness.getOpen()).toBe(true);
    });

    it('acts only on the Escape it yielded, not on the next keydown', async () => {
      const onClose = vi.fn();
      const harness = renderHarness({ onClose, transitionDuration: 0 });
      await settleFocus();
      startHeadlessTour();
      stopNextKeydownAtDocument();

      // Never reaches the window, so whatever the surface left there for it
      // is still in place when the next Escape arrives, from outside.
      pressEscape(inside());
      const next = pressEscape(document.body);

      expect(next.defaultPrevented).toBe(false);
      expect(onClose).not.toHaveBeenCalled();
      expect(harness.getOpen()).toBe(true);
    });

    for (const ending of ['it ran', 'the dispatch never reached it', 'the surface was destroyed']) {
      it(`removes the window listener it added once ${ending}`, async () => {
        const instance = mount(SurfaceHarness, { target: document.body, props: { surface: name } });
        let mounted = true;
        disposers.push(() => mounted && unmount(instance));
        flushSync();
        await settleFocus();
        startHeadlessTour();
        if (ending !== 'it ran') stopNextKeydownAtDocument();
        const add = vi.spyOn(window, 'addEventListener');
        const remove = vi.spyOn(window, 'removeEventListener');

        pressEscape(inside());
        if (ending === 'the dispatch never reached it') await new Promise((r) => setTimeout(r));
        if (ending === 'the surface was destroyed') {
          unmount(instance);
          mounted = false;
        }

        const added = add.mock.calls.filter(([type]) => type === 'keydown').map(([, fn]) => fn);
        expect(added).toHaveLength(1);
        expect(remove.mock.calls).toContainEqual(['keydown', added[0]]);
      });
    }
  });

  describe('DEV warning', () => {
    it('names the component when every close path is disabled', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({
        open: false,
        hideCloseButton: true,
        closeOnEscape: false,
        closeOnBackdropClick: false
      });

      const lines = warn.mock.calls.map((call) => String(call[0]));
      const closePaths = lines.filter((line) => line.includes('All close paths are disabled'));
      expect(closePaths).toHaveLength(1);
      expect(closePaths[0]).toContain(`[${name}]`);
      expect(closePaths[0]).toContain(`The ${name.toLowerCase()} is only closable`);
    });

    it('stays quiet while any one close path is left open', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render({ open: false, hideCloseButton: true, closeOnEscape: false });

      expect(warn.mock.calls.some((call) => String(call[0]).includes('All close paths'))).toBe(
        false
      );
    });
  });
});

// One surface inside the other's content: the inner `<dialog>` is a DOM
// descendant of the outer one, so an Escape inside the inner surface reaches the
// outer surface's element-level handler too, and only the inner one may act on
// it. The sibling stack test above cannot show this — its keydowns never meet.
describe.each(
  SURFACES.flatMap(({ name: outer }) => SURFACES.map(({ name: inner }) => ({ outer, inner })))
)('$inner nested inside a $outer', ({ outer, inner }) => {
  async function renderNested(innerCloseOnEscape: boolean) {
    const onOuterClose = vi.fn();
    const onInnerClose = vi.fn();
    const instance = mount(NestedSurfaceHarness, {
      target: document.body,
      props: { outer, inner, innerCloseOnEscape, onOuterClose, onInnerClose }
    });
    disposers.push(() => unmount(instance));
    flushSync();
    await settleFocus();

    const innerSurface = screen.getByRole('dialog', { name: 'Inner', hidden: true });
    const outerSurface = screen.getByRole('dialog', { name: 'Outer', hidden: true });
    expect(outerSurface.contains(innerSurface)).toBe(true);
    // The inner close button: focus inside the inner surface, whichever of the
    // two opener ticks moved focus last.
    const innerControl = within(innerSurface).getByRole('button', { name: /^Close/, hidden: true });
    innerControl.focus();
    return { onOuterClose, onInnerClose, innerSurface, outerSurface };
  }

  it('an Escape inside the inner surface closes the inner one only', async () => {
    const user = userEvent.setup();
    const { onOuterClose, onInnerClose, innerSurface, outerSurface } = await renderNested(true);

    await user.keyboard('{Escape}');

    expect(onInnerClose).toHaveBeenCalledOnce();
    expect(innerSurface.getAttribute('data-state')).toBe('closed');
    expect(onOuterClose).not.toHaveBeenCalled();
    expect(outerSurface.getAttribute('data-state')).toBe('open');
  });

  it('an Escape inside an inner surface that keeps it open closes neither', async () => {
    const user = userEvent.setup();
    const { onOuterClose, onInnerClose, innerSurface, outerSurface } = await renderNested(false);

    await user.keyboard('{Escape}');

    expect(onInnerClose).not.toHaveBeenCalled();
    expect(innerSurface.getAttribute('data-state')).toBe('open');
    expect(onOuterClose).not.toHaveBeenCalled();
    expect(outerSurface.getAttribute('data-state')).toBe('open');
  });

  it('goes with the outer surface without reporting a dismiss of its own', async () => {
    // A browser queues the `close` event of `.close()` as a task, so it arrives
    // when the inner surface is gone. jsdom's stub fires it inside the call.
    vi.spyOn(HTMLDialogElement.prototype, 'close').mockImplementation(function (
      this: HTMLDialogElement
    ) {
      this.removeAttribute('open');
      setTimeout(() => this.dispatchEvent(new Event('close')));
    });
    const onInnerClose = vi.fn();
    const onOuterClosed = vi.fn();
    const harness = mount(NestedSurfaceHarness, {
      target: document.body,
      props: { outer, inner, transitionDuration: 0, onInnerClose, onOuterClosed }
    }) as unknown as { closeOuter: () => void; getInnerOpen: () => boolean };
    disposers.push(() => unmount(harness));
    flushSync();
    await settleFocus();
    const innerSurface = screen.getByRole('dialog', { name: 'Inner', hidden: true });
    expect((innerSurface as HTMLDialogElement).open).toBe(true);
    const closed = vi.fn();
    innerSurface.addEventListener('close', closed);

    harness.closeOuter();
    flushSync();
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce());
    flushSync();

    expect(document.querySelector('dialog')).toBeNull();
    expect(onOuterClosed).toHaveBeenCalledOnce();
    expect(onInnerClose).not.toHaveBeenCalled();
    expect(harness.getInnerOpen()).toBe(true);
  });
});

// A real field inside a real surface. The raw-snippet test above stands in for
// any widget that consumes its Escape; these drive the two that sit in modal
// forms most often, so a change to either field's keydown handling that stops
// marking the event consumed shows up here as a closed surface.
describe.each(
  SURFACES.flatMap(({ name }) =>
    (['Select', 'Combobox'] as const).map((field) => ({ surface: name, field }))
  )
)('$field inside a $surface', ({ surface, field }) => {
  function render(onClose: () => void) {
    const instance = mount(ModalFieldHarness, {
      target: document.body,
      props: { surface, field, onClose }
    });
    disposers.push(() => unmount(instance));
    flushSync();
  }

  it('swallows its own Escape; the next Escape closes the surface and writes open back', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(onClose);
    await tick();

    const control = screen.getByRole('combobox', { hidden: true });
    await user.click(control);
    expect(control.getAttribute('aria-expanded')).toBe('true');

    await user.keyboard('{Escape}');

    expect(control.getAttribute('aria-expanded')).toBe('false');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { hidden: true }).getAttribute('data-state')).toBe('open');

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByTestId('bound-open').textContent).toBe('false');
  });
});

// Popover inside a modal surface leaves the top layer and runs its manual
// dismiss mode (`isAnchoredInModalDialog`) — and, open, joins the overlay
// stack. jsdom has no `:modal`, so the pseudo-class is answered from the `open`
// attribute the showModal stub sets — without it the Popover would stay in
// `auto` mode, where nothing light-dismisses or fires `toggle` in jsdom, and
// these tests would measure nothing.
function answerModalFromOpenAttribute() {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
    this: Element,
    selector: string
  ) {
    if (selector === ':modal') return this.tagName === 'DIALOG' && this.hasAttribute('open');
    return matches.call(this, selector);
  });
}

type FieldHarness = { closeSurface: () => void; hideField: () => void };

describe.each(SURFACES)('Popover inside a $name', ({ name: surface }) => {
  beforeEach(answerModalFromOpenAttribute);

  async function openPopover(props: Partial<ComponentProps<typeof ModalFieldHarness>> = {}) {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onFieldOpenChange = vi.fn();
    const onFieldEscape = vi.fn();
    const instance = mount(ModalFieldHarness, {
      target: document.body,
      props: { surface, field: 'Popover', onClose, onFieldOpenChange, onFieldEscape, ...props }
    });
    disposers.push(() => unmount(instance));
    flushSync();
    await settleFocus();

    const triggerButton = screen.getByRole('button', { name: 'Operator', hidden: true });
    await user.click(triggerButton);
    expect(screen.getByTestId('field-open').textContent).toBe('true');
    // The precondition the tests are about: inside the surface the panel is
    // not promoted to the top layer, so Escape is not the browser's to handle.
    const panel = screen.getByRole('dialog', { name: 'Operator options', hidden: true });
    expect(panel.hasAttribute('popover')).toBe(false);
    const harness = instance as unknown as FieldHarness;
    return { user, onClose, onFieldOpenChange, onFieldEscape, triggerButton, harness };
  }

  const surfaceState = () =>
    screen.getByRole('dialog', { name: 'Filters', hidden: true }).getAttribute('data-state');

  for (const focus of ['trigger', 'panel'] as const) {
    it(`swallows its own Escape with focus on the ${focus}; the next Escape closes the surface`, async () => {
      const { user, onClose, onFieldOpenChange, onFieldEscape, triggerButton } =
        await openPopover();
      if (focus === 'panel') screen.getByRole('button', { name: 'Inside', hidden: true }).focus();

      await user.keyboard('{Escape}');

      expect(screen.getByTestId('field-open').textContent).toBe('false');
      expect(onFieldOpenChange.mock.calls).toEqual([[true], [false]]);
      expect(onFieldEscape).toHaveBeenCalledOnce();
      expect(document.activeElement).toBe(triggerButton);
      expect(onClose).not.toHaveBeenCalled();
      expect(surfaceState()).toBe('open');

      await user.keyboard('{Escape}');

      expect(onClose).toHaveBeenCalledOnce();
      expect(screen.getByTestId('bound-open').textContent).toBe('false');
      expect(onFieldOpenChange).toHaveBeenCalledTimes(2);
      expect(onFieldEscape).toHaveBeenCalledOnce();
    });
  }

  it('closes alone on an Escape from another control of the surface; the next Escape closes the surface', async () => {
    const { user, onClose, onFieldOpenChange, onFieldEscape } = await openPopover();
    screen.getByRole('button', { name: 'Elsewhere', hidden: true }).focus();

    await user.keyboard('{Escape}');

    expect(screen.getByTestId('field-open').textContent).toBe('false');
    expect(onFieldOpenChange.mock.calls).toEqual([[true], [false]]);
    expect(onFieldEscape).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(surfaceState()).toBe('open');

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.getByTestId('bound-open').textContent).toBe('false');
    expect(onFieldEscape).toHaveBeenCalledOnce();
  });

  it('joins the overlay stack above the surface while open, and leaves it when it closes', async () => {
    const base = overlayStack.depth;
    const { user } = await openPopover();

    expect(overlayStack.depth).toBe(base + 2);
    expect(overlayStack.topId).toMatch(/^popover-/);

    await user.keyboard('{Escape}');

    expect(overlayStack.depth).toBe(base + 1);
    expect(overlayStack.topId).toMatch(new RegExp(`^${surface.toLowerCase()}-`));
  });

  it('leaves the stack when it unmounts while open', async () => {
    const base = overlayStack.depth;
    const { harness } = await openPopover();

    harness.hideField();
    flushSync();

    expect(overlayStack.depth).toBe(base + 1);
    expect(overlayStack.topId).toMatch(new RegExp(`^${surface.toLowerCase()}-`));
  });

  it('leaves the stack when the surface closes underneath it', async () => {
    const base = overlayStack.depth;
    const { harness } = await openPopover({ transitionDuration: 0 });

    harness.closeSurface();
    flushSync();
    await tick();

    expect(screen.queryByRole('dialog', { name: 'Filters', hidden: true })).toBeNull();
    expect(overlayStack.depth).toBe(base);
  });

  it('is closed first by overlayStack.closeAll(), the surface after it', async () => {
    const order: string[] = [];
    const { onFieldEscape } = await openPopover({
      onClose: () => order.push('surface onClose'),
      onFieldOpenChange: (open) => order.push(`popover onOpenChange(${open})`)
    });

    overlayStack.closeAll();
    flushSync();

    expect(order).toEqual([
      'popover onOpenChange(true)',
      'popover onOpenChange(false)',
      'surface onClose'
    ]);
    expect(screen.getByTestId('field-open').textContent).toBe('false');
    expect(onFieldEscape).not.toHaveBeenCalled();
  });

  it('leaves an Escape to a surface opened above it', async () => {
    const { onClose, onFieldOpenChange } = await openPopover();
    const onUpperClose = vi.fn();
    const upper = mount(SurfaceHarness, {
      target: document.body,
      props: { surface, title: 'Upper', onClose: onUpperClose }
    });
    disposers.push(() => unmount(upper));
    flushSync();
    await settleFocus();
    expect(overlayStack.topId).toMatch(new RegExp(`^${surface.toLowerCase()}-`));
    (document.activeElement as HTMLElement | null)?.blur();

    document.body.dispatchEvent(escapeKeydown());
    flushSync();

    expect(onUpperClose).toHaveBeenCalledOnce();
    expect(screen.getByTestId('field-open').textContent).toBe('true');
    expect(onFieldOpenChange.mock.calls).toEqual([[true]]);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('with closeOnEscape off, holds an Escape from another control: neither closes', async () => {
    const { onClose, onFieldOpenChange } = await openPopover({ fieldCloseOnEscape: false });
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere', hidden: true });
    elsewhere.focus();

    const key = escapeKeydown();
    elsewhere.dispatchEvent(key);
    flushSync();

    // Claimed: left unclaimed, it would reach the browser's close watcher,
    // which closes a modal `<dialog>` whatever its closeOnEscape says — the
    // part of a real browser jsdom does not model, so the flag is the oracle.
    expect(key.defaultPrevented).toBe(true);
    expect(screen.getByTestId('field-open').textContent).toBe('true');
    expect(onFieldOpenChange.mock.calls).toEqual([[true]]);
    expect(onClose).not.toHaveBeenCalled();
    expect(surfaceState()).toBe('open');
  });
});

// Menu and DatePicker open a Popover of their own, so inside a modal surface
// they run its manual mode and join the overlay stack through it.
describe.each(
  SURFACES.flatMap(({ name }) =>
    (['Menu', 'DatePicker'] as const).map((field) => ({ surface: name, field }))
  )
)('$field inside a $surface', ({ surface, field }) => {
  beforeEach(answerModalFromOpenAttribute);

  const expanded = () =>
    (field === 'Menu'
      ? screen.getByRole('button', { name: /Operator/, hidden: true })
      : screen.getByRole('button', { name: 'Open calendar', hidden: true })
    ).getAttribute('aria-expanded');

  const surfaceState = () =>
    screen.getByRole('dialog', { name: 'Filters', hidden: true }).getAttribute('data-state');

  async function openField() {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const instance = mount(ModalFieldHarness, {
      target: document.body,
      props: { surface, field, onClose }
    });
    disposers.push(() => unmount(instance));
    flushSync();
    await settleFocus();

    if (field === 'Menu') {
      await user.click(screen.getByRole('button', { name: /Operator/, hidden: true }));
    } else {
      screen.getByRole('textbox', { hidden: true }).focus();
      await user.keyboard('{ArrowDown}');
    }
    expect(expanded()).toBe('true');
    return { user, onClose };
  }

  it('takes its own Escape; the next Escape closes the surface', async () => {
    const { user, onClose } = await openField();

    await user.keyboard('{Escape}');

    expect(expanded()).toBe('false');
    expect(onClose).not.toHaveBeenCalled();
    expect(surfaceState()).toBe('open');

    await user.keyboard('{Escape}');

    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes alone on an Escape from another control of the surface', async () => {
    const { user, onClose } = await openField();
    screen.getByRole('button', { name: 'Elsewhere', hidden: true }).focus();

    await user.keyboard('{Escape}');

    expect(expanded()).toBe('false');
    expect(onClose).not.toHaveBeenCalled();
    expect(surfaceState()).toBe('open');
  });
});

// The condition is a modal `<dialog>`, not the library's own surfaces: a
// consumer's `<dialog>` opened with `showModal()` puts the Popover in manual
// mode too, and nothing of ours unmounts the Popover when it closes.
describe('Popover inside a plain modal <dialog>', () => {
  beforeEach(answerModalFromOpenAttribute);

  it('joins the overlay stack while open and leaves it when the <dialog> closes under it', async () => {
    const base = overlayStack.depth;
    const instance = mount(ModalFieldHarness, {
      target: document.body,
      props: { surface: 'native', field: 'Popover' }
    });
    disposers.push(() => unmount(instance));
    flushSync();
    const dialog = screen.getByRole('dialog', {
      name: 'Filters',
      hidden: true
    }) as HTMLDialogElement;
    expect(dialog.open).toBe(true);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Operator', hidden: true }));
    expect(screen.getByTestId('field-open').textContent).toBe('true');
    expect(overlayStack.depth).toBe(base + 1);

    dialog.close();
    flushSync();

    expect(overlayStack.depth).toBe(base);
  });

  // `:modal` is read once per open of the Popover, so after the `<dialog>`
  // closes and reopens under it, the Popover still counts as anchored in a
  // modal dialog but has no entry in the stack any more.
  async function reopenDialogUnderOpenPopover(fieldCloseOnEscape: boolean) {
    const instance = mount(ModalFieldHarness, {
      target: document.body,
      props: { surface: 'native', field: 'Popover', fieldCloseOnEscape }
    });
    disposers.push(() => unmount(instance));
    flushSync();
    const dialog = screen.getByRole('dialog', {
      name: 'Filters',
      hidden: true
    }) as HTMLDialogElement;
    const trigger = screen.getByRole('button', { name: 'Operator', hidden: true });
    await userEvent.setup().click(trigger);
    expect(screen.getByTestId('field-open').textContent).toBe('true');

    dialog.close();
    flushSync();
    dialog.showModal();
    flushSync();
    trigger.focus();
    return trigger;
  }

  it('takes Escape on its trigger after the <dialog> closed and reopened under it', async () => {
    const trigger = await reopenDialogUnderOpenPopover(true);

    const key = escapeKeydown();
    trigger.dispatchEvent(key);
    flushSync();

    // Claimed, so the reopened dialog's close watcher never sees it.
    expect(key.defaultPrevented).toBe(true);
    expect(screen.getByTestId('field-open').textContent).toBe('false');
  });

  it('with closeOnEscape off, leaves the reopened <dialog> its Escape', async () => {
    await reopenDialogUnderOpenPopover(false);
    const elsewhere = screen.getByRole('button', { name: 'Elsewhere', hidden: true });
    elsewhere.focus();

    const key = escapeKeydown();
    elsewhere.dispatchEvent(key);
    flushSync();

    // Out of the stack it is no layer that holds the key: the dialog's own
    // close watcher gets it, as for a Popover outside any modal dialog.
    expect(key.defaultPrevented).toBe(false);
    expect(screen.getByTestId('field-open').textContent).toBe('true');
  });
});
