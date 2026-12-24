// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buttonVariants } from '../Button/button.variants';
import { dialogVariants } from '../Dialog/dialog.variants';
import ConfirmDialog from './ConfirmDialog.svelte';
import type { ConfirmDialogProps } from './index';

// Interaction layer for ConfirmDialog — the async confirm/cancel choreography on
// top of Dialog. The dismiss matrix itself is Dialog's (covered in
// internal/modal-surface.svelte.test.ts and, for the `<dialog>`-level backdrop
// click, Dialog.svelte.test.ts); what's unique here is the confirm/cancel
// contract and the busy-lock: an async onConfirm keeps the dialog open + locked
// (spinner, no double-submit) until it resolves, then auto-closes. That needs a
// mounted DOM driven over time — a variant test can't reach it.
//
// Same stack as the Combobox pilot: svelte's own mount/unmount,
// @testing-library/dom + user-event, native vitest matchers. Dialog opens via
// showModal() a tick after mount, so tests `await tick()` once before driving.
// "Closed" is read from the dialog's data-state (open→'closed'), which flips
// synchronously — the panel's outro never finishes in jsdom (no WAAPI), so
// asserting DOM teardown would hang; the reactive attribute is the stable signal.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function renderConfirm(props: ConfirmDialogProps) {
  const instance = mount(ConfirmDialog, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

const dialogState = () => screen.getByRole('dialog', { hidden: true }).getAttribute('data-state');
const confirmBtn = (name = 'Delete') =>
  screen.getByRole('button', { name, hidden: true }) as HTMLButtonElement;
const cancelBtn = (name = 'Keep') =>
  screen.getByRole('button', { name, hidden: true }) as HTMLButtonElement;

const base = {
  title: 'Delete project?',
  description: 'This cannot be undone.',
  confirmLabel: 'Delete',
  cancelLabel: 'Keep'
} satisfies Partial<ConfirmDialogProps>;

type Intent = 'neutral' | 'primary' | 'danger';

const tokens = (classes: string) => new Set(classes.split(/\s+/).filter(Boolean));

/** Asserts `el` wears every token of `want` and none that only `other` has. */
function expectDressedAs(el: Element, want: Set<string>, other: Set<string>) {
  const worn = tokens(el.className);
  expect([...want].filter((t) => !worn.has(t))).toEqual([]);
  expect([...other].filter((t) => !want.has(t) && worn.has(t))).toEqual([]);
}

/**
 * Asserts the confirm button is dressed as `intent` and not as `insteadOf`.
 * Both sides are asked of buttonVariants with the arguments ConfirmDialog's
 * call site passes — the bare intent, every other axis left to its default —
 * so the expectation cannot drift from what the Button actually renders.
 */
function expectConfirmIntent(button: HTMLButtonElement, intent: Intent, insteadOf: Intent) {
  expectDressedAs(
    button,
    tokens(buttonVariants({ intent }).base()),
    tokens(buttonVariants({ intent: insteadOf }).base())
  );
}

/**
 * Asserts the header still belongs to the DIALOG's intent: the panel's
 * `data-intent` and the heading's tint both stay on `intent` while the confirm
 * button wears something else. Without this, rewiring the header to
 * `effectiveConfirmIntent` would leave the confirmIntent test green.
 */
function expectHeaderIntent(intent: Intent, insteadOf: Intent) {
  const panel = screen.getByRole('dialog', { hidden: true }).querySelector('[data-intent]');
  expect(panel?.getAttribute('data-intent')).toBe(intent);
  expectDressedAs(
    screen.getByRole('heading', { name: base.title, hidden: true }),
    tokens(dialogVariants({ intent }).title()),
    tokens(dialogVariants({ intent: insteadOf }).title())
  );
}

describe('ConfirmDialog (component interaction)', () => {
  it('renders a structured confirm dialog with title, description, and both buttons', async () => {
    renderConfirm({ ...base, open: true });
    await tick();

    expect(dialogState()).toBe('open');
    expect(screen.getByRole('dialog', { hidden: true }).getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Delete project?', hidden: true })).toBeTruthy();
    expect(screen.getByText('This cannot be undone.')).toBeTruthy();
    expect(confirmBtn()).toBeTruthy();
    expect(cancelBtn()).toBeTruthy();
  });

  it('keeps initial focus inside the dialog even when opened already loading', async () => {
    // ConfirmDialog can never hit Dialog's panel-focus fallback: `title` is
    // required (header + close button render) and the footer always carries
    // both buttons. This pins its worst focusability case — opened with
    // `loading` — where the close button is hidden and cancel is disabled;
    // the confirm button is busy but not `disabled`, so it stays the first
    // focusable and the opener lands there (focus never leaks to <body>).
    renderConfirm({ ...base, open: true, loading: true });
    // showDialogModal is deferred by a tick and focuses the first control itself.
    await tick();
    await tick();

    expect(document.activeElement).toBe(confirmBtn());
  });

  it('fires onConfirm and closes on confirm click', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    renderConfirm({ ...base, open: true, onConfirm });
    await tick();

    await user.click(confirmBtn());
    await tick();

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(dialogState()).toBe('closed');
  });

  it('fires onCancel and closes on cancel click', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    renderConfirm({ ...base, open: true, onConfirm, onCancel });
    await tick();

    await user.click(cancelBtn());
    await tick();

    expect(onCancel).toHaveBeenCalledOnce();
    expect(onConfirm).not.toHaveBeenCalled();
    expect(dialogState()).toBe('closed');
  });

  it('cancels via Escape (routed through onClose → handleCancel)', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderConfirm({ ...base, open: true, onCancel });
    await tick();

    await user.keyboard('{Escape}');
    await tick();

    expect(onCancel).toHaveBeenCalledOnce();
    expect(dialogState()).toBe('closed');
  });

  it('does not cancel on Escape when closeOnEscape is false', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderConfirm({ ...base, open: true, closeOnEscape: false, onCancel });
    await tick();

    await user.keyboard('{Escape}');

    expect(onCancel).not.toHaveBeenCalled();
    expect(dialogState()).toBe('open');
  });

  it('cancels on backdrop click', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderConfirm({ ...base, open: true, onCancel });
    await tick();

    // Clicking the <dialog> element itself (outside the panel) is the backdrop
    // dismiss path — ConfirmDialog forwards onClose=handleCancel.
    await user.click(screen.getByRole('dialog', { hidden: true }));
    await tick();

    expect(onCancel).toHaveBeenCalledOnce();
    expect(dialogState()).toBe('closed');
  });

  it('awaits an async onConfirm, locking against double-submit, then auto-closes on resolve', async () => {
    // The headline contract: while the confirm promise is pending the dialog
    // stays open + busy — a second confirm must not fire onConfirm again, and
    // cancel is disabled. Only on resolve does it close. The single guard is
    // Button's `loading` check (handleConfirm has none of its own): removing
    // `|| loading` from Button.handleClick fails this test — keep it that way.
    // Enter is driven as well as click: a keyboard re-submit on the button
    // that still has focus is the realistic double.
    const user = userEvent.setup();
    let resolveConfirm!: () => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConfirm = resolve;
        })
    );
    renderConfirm({ ...base, open: true, onConfirm });
    await tick();

    const confirm = confirmBtn();
    const cancel = cancelBtn();

    await user.click(confirm);
    // Pending: onConfirm fired once, the button reports busy, cancel is locked.
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(confirm.getAttribute('aria-busy')).toBe('true');
    expect(cancel.disabled).toBe(true);
    expect(dialogState()).toBe('open');

    // Double-submit guard: a second click and an Enter while busy are no-ops.
    // The structural half of "the button keeps focus" is what is pinned here:
    // confirm is busy, not `disabled`. jsdom does not model the focus drop a
    // disabled button causes in browsers, so activeElement only confirms that
    // the Enter below lands on the button — it cannot fail for the drop.
    await user.click(confirm);
    expect(confirm.disabled).toBe(false);
    expect(document.activeElement).toBe(confirm);
    await user.keyboard('{Enter}');
    expect(onConfirm).toHaveBeenCalledOnce();

    // Resolve → the try/finally sets open=false and clears busy.
    resolveConfirm();
    await tick();
    await tick();

    expect(dialogState()).toBe('closed');
  });

  it('stays open and re-enables when an async onConfirm rejects, reporting via onError', async () => {
    // The failure contract: a rejecting onConfirm skips the auto-close (the
    // dialog stays open for retry/cancel), clears busy, and hands the error to
    // onError instead of letting it escape as an unhandled rejection.
    const user = userEvent.setup();
    let rejectConfirm!: (reason: unknown) => void;
    const onConfirm = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectConfirm = reject;
        })
    );
    const onError = vi.fn();
    renderConfirm({ ...base, open: true, onConfirm, onError });
    await tick();

    const confirm = confirmBtn();
    await user.click(confirm);
    expect(confirm.getAttribute('aria-busy')).toBe('true');

    const failure = new Error('server said no');
    rejectConfirm(failure);
    await tick();
    await tick();

    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(failure);
    expect(dialogState()).toBe('open');
    // busy cleared → the confirm button is live again and cancel is unlocked.
    expect(confirm.getAttribute('aria-busy')).not.toBe('true');
    expect(cancelBtn().disabled).toBe(false);

    // Retry is functional: a second confirm click fires onConfirm again.
    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it('stays open and re-enables when onConfirm throws synchronously', async () => {
    // Same failure contract for a sync throw: `await onConfirm()` evaluates the
    // call inside the try block, so the throw lands in the same catch as a
    // rejection — no auto-close, busy cleared, error handed to onError.
    const user = userEvent.setup();
    const failure = new Error('sync boom');
    const onConfirm = vi.fn(() => {
      throw failure;
    });
    const onError = vi.fn();
    renderConfirm({ ...base, open: true, onConfirm, onError });
    await tick();

    const confirm = confirmBtn();
    await user.click(confirm);
    await tick();

    expect(onError).toHaveBeenCalledWith(failure);
    expect(dialogState()).toBe('open');
    expect(confirm.getAttribute('aria-busy')).not.toBe('true');
    expect(cancelBtn().disabled).toBe(false);

    await user.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  describe('the failure message', () => {
    const alert = () => screen.queryByRole('alert', { hidden: true })?.textContent?.trim();
    const failing = () => Promise.reject(new Error('foreign key'));

    async function settle() {
      await tick();
      await tick();
      flushSync();
    }

    beforeEach(() => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('shows without onError, and goes with the next attempt (#622)', async () => {
      const user = userEvent.setup();
      let attempt = failing;
      renderConfirm({ ...base, open: true, onConfirm: () => attempt() });
      await tick();
      expect(alert()).toBeUndefined();

      await user.click(confirmBtn());
      await settle();
      expect(alert()).toBe('Something went wrong. Please try again.');
      expect(dialogState()).toBe('open');

      attempt = () => new Promise(() => {});
      await user.click(confirmBtn());
      flushSync();
      expect(alert()).toBeUndefined();
    });

    it('stays out of the way of an onError', async () => {
      renderConfirm({ ...base, open: true, onConfirm: failing, onError: () => {} });
      await tick();
      await userEvent.setup().click(confirmBtn());
      await settle();
      expect(alert()).toBeUndefined();
    });

    it('is gone when the dialog opens again', async () => {
      const props = $state({ ...base, open: true, transitionDuration: 0, onConfirm: failing });
      renderConfirm(props);
      await tick();
      await userEvent.setup().click(confirmBtn());
      await settle();
      expect(alert()).toBeDefined();

      props.open = false;
      await settle();
      props.open = true;
      await settle();
      expect(dialogState()).toBe('open');
      expect(alert()).toBeUndefined();
    });

    it('does not wait for the next opening when the dialog closed under a pending onConfirm', async () => {
      let reject!: (error: unknown) => void;
      const onConfirm = () =>
        new Promise<void>((_, rej) => {
          reject = rej;
        });
      const props = $state({ ...base, open: true, transitionDuration: 0, onConfirm });
      renderConfirm(props);
      await tick();
      await userEvent.setup().click(confirmBtn());

      props.open = false;
      await settle();
      reject(new Error('offline'));
      await settle();
      props.open = true;
      await settle();
      expect(dialogState()).toBe('open');
      expect(alert()).toBeUndefined();
    });
  });

  it('contains a rejection without onError: DEV console.error, no unhandled rejection', async () => {
    // Without an onError handler the catch still keeps the rejection, logged
    // DEV-only, so nothing escapes the ignored onclick promise. The process listener guards the actual debt symptom.
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const failure = new Error('boom');
      renderConfirm({ ...base, open: true, onConfirm: () => Promise.reject(failure) });
      await tick();

      await user.click(confirmBtn());
      await tick();
      // Unhandled-rejection detection runs after the microtask queue drains —
      // yield a macrotask before asserting the listener stayed silent.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(consoleError).toHaveBeenCalledWith('[ConfirmDialog] onConfirm rejected:', failure);
      expect(unhandled).not.toHaveBeenCalled();
      expect(dialogState()).toBe('open');
      expect(confirmBtn().getAttribute('aria-busy')).not.toBe('true');
    } finally {
      process.off('unhandledRejection', unhandled);
      consoleError.mockRestore();
    }
  });

  it('locks both buttons and blocks dismissal while the external loading flag is set', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    renderConfirm({ ...base, open: true, loading: true, onConfirm, onCancel });
    await tick();

    const confirm = confirmBtn();
    expect(confirm.getAttribute('aria-busy')).toBe('true');
    expect(cancelBtn().disabled).toBe(true);

    // Confirm is guarded by its loading state; Escape is disabled (closeOnEscape
    // && !isLoading resolves to false), so neither handler runs.
    await user.click(confirm);
    await user.keyboard('{Escape}');

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(dialogState()).toBe('open');
  });

  it('keeps the external loading lock when focus drops to <body> and Escape follows', async () => {
    // The chain the busy path never hits: focus sits on Cancel, the consumer's
    // `loading` flips, Cancel becomes disabled and the browser drops focus to
    // <body>. jsdom does not model that drop (focus stays on the disabled
    // button, blur() is a no-op there), so the Escape is dispatched on <body>
    // directly — which is all the drop changes: the <dialog>'s own handler
    // never sees the key. Dialog has to claim it at the window and veto the
    // UA's `cancel` request, or the modal closes with onCancel never fired.
    // Oracles: the two defaultPrevented flags — jsdom has no close watcher
    // that could close anything.
    const onCancel = vi.fn();
    const props = $state<ConfirmDialogProps>({ ...base, open: true, onCancel });
    renderConfirm(props);
    await tick();
    await tick();
    cancelBtn().focus();
    expect(document.activeElement).toBe(cancelBtn());

    props.loading = true;
    flushSync();
    expect(cancelBtn().disabled).toBe(true);

    const escapeKey = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    });
    document.body.dispatchEvent(escapeKey);
    const cancel = new Event('cancel', { cancelable: true });
    screen.getByRole('dialog', { hidden: true }).dispatchEvent(cancel);

    expect(escapeKey.defaultPrevented).toBe(true);
    expect(cancel.defaultPrevented).toBe(true);
    expect(onCancel).not.toHaveBeenCalled();
    expect(dialogState()).toBe('open');
  });

  it('forwards the styling contract (class, slotClasses, unstyled) to the underlying Dialog', async () => {
    // ConfirmDialog owns no tv() config — unstyled/slotClasses/preset resolve
    // against the inner Dialog. This guards the pass-through (P1 styling-
    // contract fix: ConfirmDialog previously declared none of the trio).
    renderConfirm({
      ...base,
      open: true,
      class: 'confirm-root-marker',
      slotClasses: { title: 'confirm-title-marker' }
    });
    await tick();

    // Dialog applies `class` to the visible root slot (the panel), not the
    // full-viewport <dialog> wrapper — same as every multi-slot component.
    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.querySelector('.confirm-root-marker')).toBeTruthy();
    const heading = screen.getByRole('heading', { name: 'Delete project?', hidden: true });
    expect(heading.className).toContain('confirm-title-marker');
    // Styled mode: default tv() classes are still present alongside the override.
    expect(heading.className).toContain('font-semibold');
  });

  it('unstyled strips the Dialog defaults and keeps only slotClasses', async () => {
    renderConfirm({
      ...base,
      open: true,
      unstyled: true,
      slotClasses: { title: 'bare-title' }
    });
    await tick();

    const heading = screen.getByRole('heading', { name: 'Delete project?', hidden: true });
    expect(heading.className).toContain('bare-title');
    expect(heading.className).not.toContain('font-semibold');
  });

  it('forwards arbitrary HTML attributes (data-*, aria-label) to the underlying dialog element', async () => {
    // ConfirmDialogProps now extends HTMLDialogAttributes (mirroring Dialog/Drawer),
    // so consumer-supplied attributes flow through rest props onto the inner Dialog
    // and land on the same <dialog> element Dialog itself spreads onto — the hook the
    // e2e overlay-modal spec needs. Before this the interface was closed, forcing the
    // spec to target ConfirmDialog by text/structure. The props object below also
    // type-checks the pass-through: `data-testid` and `aria-label` are only valid
    // ConfirmDialog props because of the HTMLDialogAttributes extension.
    renderConfirm({
      ...base,
      open: true,
      'data-testid': 'confirm-delete',
      'aria-label': 'Confirm deletion'
    });
    await tick();

    const dialog = screen.getByRole('dialog', { hidden: true });
    expect(dialog.getAttribute('data-testid')).toBe('confirm-delete');
    expect(dialog.getAttribute('aria-label')).toBe('Confirm deletion');
  });

  it('dresses the confirm button as the dialog intent — a neutral dialog gets a filled neutral confirm', async () => {
    // The confirm button follows `intent` with no promotion in between, so a
    // neutral dialog confirms in filled neutral. Reinstating the old
    // `intent === 'neutral' ? 'primary' : intent` mapping fails exactly here.
    renderConfirm({ ...base, open: true, intent: 'neutral' });
    await tick();

    expectConfirmIntent(confirmBtn(), 'neutral', 'primary');
  });

  it('lets confirmIntent override the dialog intent on the button alone', async () => {
    renderConfirm({ ...base, open: true, intent: 'neutral', confirmIntent: 'danger' });
    await tick();

    expectConfirmIntent(confirmBtn(), 'danger', 'neutral');
    expectHeaderIntent('neutral', 'danger');
  });

  it('defaults to a danger confirm when no intent is given', async () => {
    renderConfirm({ ...base, open: true });
    await tick();

    expectConfirmIntent(confirmBtn(), 'danger', 'neutral');
  });
});

// `onClosed` reports the end of either exit, after the callback that started
// it. The panel outro has to end for it, so these pass `transitionDuration: 0`
// (Svelte's no-duration path ends it synchronously).
describe('ConfirmDialog (onClosed)', () => {
  function placeOpener() {
    const opener = document.createElement('button');
    opener.textContent = 'Opener';
    document.body.appendChild(opener);
    opener.focus();
    return opener;
  }

  const deferred = () => {
    let resolve!: () => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };

  it('fires after onCancel, once the close has finished and focus is back', async () => {
    const opener = placeOpener();
    const order: string[] = [];
    renderConfirm({
      ...base,
      open: true,
      transitionDuration: 0,
      onCancel: () => order.push('onCancel'),
      onClosed: () => order.push(`onClosed, focus back: ${document.activeElement === opener}`)
    });
    await tick();

    await userEvent.setup().click(cancelBtn());
    flushSync();

    expect(order).toEqual(['onCancel', 'onClosed, focus back: true']);
  });

  it('fires after onConfirm resolves, once the close has finished', async () => {
    const pending = deferred();
    const order: string[] = [];
    renderConfirm({
      ...base,
      open: true,
      transitionDuration: 0,
      onConfirm: async () => {
        await pending.promise;
        order.push('onConfirm resolved');
      },
      onClosed: () => order.push('onClosed')
    });
    await tick();

    await userEvent.setup().click(confirmBtn());
    expect(order).toEqual([]);

    pending.resolve();
    await tick();
    await tick();

    expect(order).toEqual(['onConfirm resolved', 'onClosed']);
  });

  it('fires on no close path while onConfirm is pending, and once after it settles', async () => {
    const user = userEvent.setup();
    const pending = deferred();
    const onCancel = vi.fn();
    const onClosed = vi.fn();
    renderConfirm({
      ...base,
      open: true,
      transitionDuration: 0,
      onCancel,
      onClosed,
      onConfirm: () => pending.promise
    });
    await tick();
    await user.click(confirmBtn());

    // Escape, a backdrop click and the cancel button are all shut while busy.
    await user.keyboard('{Escape}');
    const dialog = screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement;
    (dialog.querySelector(':scope > [role="presentation"]') as HTMLElement).click();
    cancelBtn().click();
    flushSync();
    expect(dialogState()).toBe('open');

    // What still gets through: the browser closing the <dialog> itself — a
    // close request it does not let the page refuse. jsdom's close() stub
    // stands in for it; the close then finishes like any other.
    dialog.close();
    flushSync();
    await tick();
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
    expect(onClosed).not.toHaveBeenCalled();

    pending.resolve();
    await tick();
    await tick();

    expect(onClosed).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('after a forced close under a pending onConfirm that rejects, fires after onError', async () => {
    const pending = deferred();
    const order: string[] = [];
    renderConfirm({
      ...base,
      open: true,
      transitionDuration: 0,
      onConfirm: () => pending.promise,
      onError: () => order.push('onError'),
      onClosed: () => order.push('onClosed')
    });
    await tick();
    await userEvent.setup().click(confirmBtn());

    (screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement).close();
    flushSync();
    await tick();
    expect(order).toEqual([]);

    pending.reject(new Error('offline'));
    await tick();
    await tick();

    expect(order).toEqual(['onError', 'onClosed']);
  });
});
