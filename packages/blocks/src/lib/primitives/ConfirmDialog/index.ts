import type { Snippet } from 'svelte';
import type { HTMLDialogAttributes } from 'svelte/elements';
import type { DialogIntent } from '../Dialog';
import type { DialogSlots } from '../Dialog/dialog.variants';

/**
 * Intent applied to the confirm button — the full {@link DialogIntent} palette,
 * `neutral` included. The accent belongs to the primary action, so a neutral
 * dialog's confirm button is a filled neutral one: the surface says "this is
 * the action", the words say what it does.
 */
export type ConfirmIntent = DialogIntent;

/**
 * @summary The "are you sure" that replaces the browser's own — styleable, focused, dismissible.
 * @description Pre-configured Dialog for confirming a single, often
 * destructive action. Replaces the native `window.confirm()` with a
 * styleable, keyboard-accessible modal that matches the design system's
 * intent palette.
 *
 * `onConfirm` may be `async`; while the returned promise is pending the
 * dialog locks itself (no backdrop dismiss, no escape, confirm button
 * shows a spinner). Auto-closes on resolve; on reject it stays open,
 * re-enables and says that the action failed. Pass `onError` to say it yourself.
 *
 * @tag overlay
 * @synonym alert dialog
 * @related Dialog
 *
 * @example
 * ```svelte
 * <script>
 *   let confirmOpen = $state(false);
 * </script>
 * <Button intent="danger" onclick={() => (confirmOpen = true)}>Delete</Button>
 * <ConfirmDialog
 *   bind:open={confirmOpen}
 *   title="Delete project?"
 *   description="This cannot be undone."
 *   intent="danger"
 *   confirmLabel="Delete"
 *   onConfirm={async () => { await deleteProject(id); }}
 *   onError={() => toaster.danger('The project could not be deleted')}
 * />
 * ```
 */
export interface ConfirmDialogProps
  extends Omit<HTMLDialogAttributes, 'children' | 'open' | 'title' | 'draggable'> {
  /** Controls visibility. Supports bind:open. */
  open?: boolean;

  /** Heading shown in the dialog header. */
  title: string;

  /**
   * What confirming does, rendered above the footer and always read out when
   * the dialog opens. `children` takes richer markup and is read out while it is
   * a message, so with a field in there the consequence belongs here.
   * @summary What confirming does. Always read out when the dialog opens.
   */
  description?: string;

  /**
   * Intent of the dialog. It tints the header title and icon for every value
   * except `neutral`, which leaves them in the resting tone, and it is what the
   * confirm button wears by default — `neutral` reaches that button unchanged,
   * as a filled neutral confirm, because the accent belongs to the primary
   * action rather than to every confirmation.
   * @default 'danger'
   * @summary Dresses the confirm button, and tints the header title for every intent but neutral.
   */
  intent?: DialogIntent;

  /**
   * Override for the confirm button alone, leaving the header strip on
   * {@link ConfirmDialogProps.intent}. Defaults to that `intent`; pass
   * `'primary'` to put the accent on a neutral dialog's confirm button.
   */
  confirmIntent?: ConfirmIntent;

  /** Label of the confirm button. Defaults to the localized `button.confirm`. */
  confirmLabel?: string;

  /** Label of the cancel button. Defaults to the localized `button.cancel`. */
  cancelLabel?: string;

  /**
   * Confirm handler. May return a promise — the dialog stays open and shows
   * a loading state while it resolves, then auto-closes on success. If the
   * promise rejects the dialog stays open, re-enables and shows a message; see
   * {@link ConfirmDialogProps.onError}.
   */
  onConfirm?: () => void | Promise<void>;

  /**
   * Fired when an async `onConfirm` rejects (or a sync one throws). The
   * dialog stays open and re-enables so the user can retry or cancel. With a
   * handler the message is yours (toast, inline text) and the dialog shows
   * none. Without one it shows the localized `confirmDialog.failed` until the
   * next confirm or the close, and logs the error DEV-only (`console.error`).
   * The rejection never escapes as an unhandled one.
   */
  onError?: (error: unknown) => void;

  /** Fired when the user cancels (button, backdrop, or Escape). */
  onCancel?: () => void;

  /**
   * Fires once the dialog has finished closing, after either exit:
   * `onConfirm` resolved, or `onCancel`. The exit animation has ended and
   * focus is back on the element that had it before the dialog opened, or on
   * what stood behind it if that one is gone (the trigger of the Popover it was
   * in, or the opener of the surface it was in). With neither, as when
   * `onConfirm` deletes the row the opener was in, it is on the page body, and
   * yours to set here. Never while an `onConfirm` is pending: should the
   * browser close the dialog in that window (a close request it does not let
   * the page refuse), `onClosed` waits until `onConfirm` settles. Not for a close
   * interrupted by reopening before the animation ends, nor when the dialog
   * is destroyed while open or mid-close. The place to move focus elsewhere
   * or open a follow-up surface.
   */
  onClosed?: () => void;

  /**
   * Externally controlled loading flag. Combined with the internal `busy`
   * flag from an async `onConfirm`. While truthy, the confirm button is busy
   * (spinner, still focusable, clicks dropped), the cancel button is
   * disabled, and dismissal is blocked — Escape, backdrop and the close
   * button. A close request that is not a key press (back gesture,
   * assistive tech) is vetoed twice; the browser honours the third without
   * user activation, and that arrives as an ordinary close.
   * @default false
   */
  loading?: boolean;

  /** Whether the backdrop click cancels. @default true */
  closeOnBackdropClick?: boolean;

  /** Whether Escape cancels. @default true */
  closeOnEscape?: boolean;

  /**
   * Override the enter/exit animation duration in milliseconds, forwarded to
   * the underlying {@link Dialog}. Defaults to the overlay token
   * `--blocks-overlay-enter-duration` / `--blocks-overlay-exit-duration`
   * (200ms / 180ms). Respects `prefers-reduced-motion`.
   */
  transitionDuration?: number;

  /**
   * Override the enter/exit easing function, forwarded to the underlying
   * {@link Dialog}. Defaults to the overlay token easing (`quintOut`).
   */
  transitionEasing?: (t: number) => number;

  /** Optional richer markup rendered below `description`. */
  children?: Snippet;

  // ── Styling & attribute contract (forwarded to the underlying Dialog) ──
  // ConfirmDialog is a pre-configured Dialog, so it does not own a tv()
  // config — `unstyled` and `slotClasses` resolve against the inner Dialog's
  // slots. `preset` is the exception: it is resolved here, under the
  // `ConfirmDialog` key, and handed down as instance `slotClasses`.
  // Extending `HTMLDialogAttributes` (mirroring Dialog/Drawer) additionally
  // lets consumers attach arbitrary `data-*` / `aria-*` / native `<dialog>`
  // attributes: they are gathered as rest props and spread onto the inner
  // Dialog, landing on the same `<dialog>` element Dialog itself uses (e.g.
  // `data-testid` for an e2e hook). Rest props are spread first, so they can
  // never clobber ConfirmDialog's own computed props/handlers.

  /**
   * Extra classes merged onto the dialog **panel** — the card, not the
   * full-viewport `<dialog>` shell around it. Forwarded to
   * {@link DialogProps.class}, which lands on the same element.
   */
  class?: string;

  /**
   * Strip the underlying Dialog's default styles. Combine with `slotClasses`
   * for a fully custom appearance. @default false
   */
  unstyled?: boolean;

  /**
   * Per-slot class overrides, forwarded to the underlying Dialog.
   * Slots: dialog | backdrop | panel | content | header | title | body | footer.
   */
  slotClasses?: Partial<Record<DialogSlots, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ ConfirmDialog: {...} }}>`.
   * Resolved against the **`ConfirmDialog`** key, not `Dialog`: a preset written
   * for the confirmation would otherwise style every dialog under the provider.
   * `defaults.Dialog` still applies — the resolved preset reaches Dialog as
   * instance `slotClasses`, so it wins over the provider's dialog-wide defaults
   * and loses to `slotClasses` / `class` written on this component.
   * A preset's `overrides` rules are matched against what you wrote here plus
   * Dialog's own variant defaults. Dialog's three axes (`size`, `placement`,
   * `intent`) are all received rather than derived, so no such mismatch exists
   * today — see #360 for the shape it takes where an axis is derived.
   */
  preset?: string;
}

export { default as ConfirmDialog } from './ConfirmDialog.svelte';
