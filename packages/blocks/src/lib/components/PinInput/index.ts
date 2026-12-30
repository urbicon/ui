import type { HTMLAttributes } from 'svelte/elements';
import type { RemoteTextField } from '#lib/utils/remote-field.svelte.js';
import type { PinInputSlots, PinInputVariants } from './pin-input.variants';

/**
 * @summary One cell per digit, for codes that arrive by mail or app.
 * @description Segmented one-time-code / PIN entry — a row of single-character
 * cells with auto-advance, backspace-to-previous, paste-to-fill, and optional
 * masking. Purpose-built for the 2FA/OTP step: the first cell carries
 * `autocomplete="one-time-code"` on its own, so iOS offers an incoming SMS code
 * as a keyboard suggestion. The value is the concatenated string; `onComplete`
 * fires each time the row becomes complete.
 * Where the main pointer is a finger, a cell of any `size` is at least 44 px high (`--blocks-touch-target-min`),
 * unless a `min-h-*` in `slotClasses.cell` says otherwise; its width stays.
 *
 * The instance (`bind:this`) has one method, `focus()`: it puts the caret on
 * the first empty cell — cell 0 after a clear, the last cell when the row is
 * full — and does nothing while `disabled`; a `readonly` row stays a focus
 * target. The retry after a rejected code is `value = ''` followed by
 * `focus()`, in that order and in the same tick if you like; from inside
 * `onComplete` it wins over the row's own auto-advance. `autoFocus` is the
 * same call, made on mount and whenever it turns true.
 *
 * @tag form
 * @synonym input otp
 * @synonym one time password
 * @related Input
 * @related NumberInput
 *
 * @example
 * ```svelte
 * <script>
 *   let code = $state('');
 * </script>
 * <PinInput bind:value={code} length={6} onComplete={(v) => verify(v)} />
 * ```
 *
 * @example Masked, alphanumeric, grouped with a separator
 * ```svelte
 * <PinInput length={8} type="alphanumeric" mask separator="-" groupSize={4} />
 * ```
 *
 * @example Retry after a rejected code: clear, then focus()
 * ```svelte
 * <script lang="ts">
 *   let code = $state('');
 *   let error = $state('');
 *   let pin: ReturnType<typeof PinInput> | undefined = $state();
 *
 *   async function verify(v: string) {
 *     if (await verifyTwoFactor(v)) return;
 *     error = 'Incorrect code';
 *     code = '';
 *     pin?.focus();
 *   }
 * </script>
 * <PinInput bind:this={pin} bind:value={code} {error} onComplete={verify} />
 * ```
 */
export interface PinInputProps
  extends Omit<PinInputVariants, 'error' | 'messageType'>,
    // `class`, `id` and `aria-label` are modelled below; the rest of a div's
    // attributes reach the root. `aria-describedby` stays in and is merged
    // rather than spread, so a consumer hint adds to the error/helper chain.
    Omit<HTMLAttributes<HTMLDivElement>, 'class' | 'id' | 'aria-label'> {
  /**
   * Current value — the concatenated cell characters. Supports `bind:value`. A
   * reset of the surrounding form (Kit's default after a successful remote form
   * submit) keeps it and what the cells show; to clear the cells on reset, set
   * `value` to `""` from the form's `onreset`.
   */
  value?: string;
  /** Number of cells. @default 6 */
  length?: number;
  /**
   * Allowed characters and keyboard hint. `numeric` accepts `0-9` and sets a
   * numeric inputmode; `alphanumeric` also accepts `A-Z`/`a-z`. @default 'numeric'
   * @summary Which characters the field accepts — digits only, or letters too.
   */
  type?: 'numeric' | 'alphanumeric';
  /**
   * Render each filled cell as a masked dot (password style). For a standing PIN or
   * passcode, not for a throwaway SMS code — masking one buys no secrecy and costs the
   * user the ability to check what they typed.
   *
   * @summary Renders each filled cell as a dot instead of the character.
   * @default false
   */
  mask?: boolean;
  /** Placeholder character shown in every empty cell. @default '' */
  placeholder?: string;
  /**
   * Uppercase alphanumeric input as it is entered — keeps a code like `ABCD`
   * visually consistent regardless of caps lock. Ignored for `numeric`.
   * @default false
   */
  uppercase?: boolean;
  /**
   * Calls `focus()` on mount and whenever it turns true — the caret lands on
   * the first empty cell, and no later edit moves it again. Does nothing while
   * `disabled`. For the retry after a rejected code, call `focus()` on the
   * instance instead.
   * @default false
   */
  autoFocus?: boolean;

  /**
   * Render a separator between groups of `groupSize` cells (e.g. `123-456`).
   * A string is shown verbatim; omit for no separator.
   */
  separator?: string;
  /** Cells per group when `separator` is set. @default 3 */
  groupSize?: number;

  /** Blocks input and dims the whole row. @default false */
  disabled?: boolean;
  /** Shows the value but refuses edits; the cells stay focusable. @default false */
  readonly?: boolean;
  /**
   * Marks the label with an asterisk and sets `aria-required` on the cells. It does
   * not block a native submit — the value lives in component state, so validate it
   * yourself before you act on it.
   *
   * @default false
   */
  required?: boolean;

  /** Group label rendered above the cells and linked via `aria-labelledby`. */
  label?: string;
  /** Helper text below the cells — hidden when `error` is present. */
  helper?: string;
  /**
   * Error message below the cells. When set it overrides `helper`, colours the
   * cells danger, and sets `aria-invalid` on every cell.
   */
  error?: string;

  /** Fires after any change (typing, paste, backspace) with the full value. */
  onValueChange?: (value: string) => void;
  /**
   * Fires each time the row becomes complete, with the full value — so
   * correcting a rejected code fires it again. Not once per mount.
   */
  onComplete?: (value: string) => void;

  /** Shared `name` for a hidden input, for native form submission. */
  name?: string;

  /**
   * A SvelteKit remote form field to post the code to (`form.fields.code`), for
   * a schema that types it as a string. The hidden input takes the field's name
   * and posts the code, `""` while the cells are empty. `error` defaults to the
   * field's first issue message; an explicit `error` wins, `""` included. The
   * hidden input fires `input` for what the user enters, and `change` and
   * `focusout` when focus leaves, so `value()`, `dirty()` and `touched()` follow
   * and a form can validate in `oninput` or `onchange`. A change from your code
   * goes to the field's `set()` without an event; a `set()` from your code does
   * not reach the cells, so write `value` instead. A form reset keeps the code,
   * so Kit's reset after a successful submit reads it back into `value()`. With
   * `field` set, `name` is ignored, with a warning in development.
   */
  field?: RemoteTextField;

  /** Extra classes merged onto the root element. */
  class?: string;
  /** Remove all default tv() classes — only user-provided classes apply. */
  unstyled?: boolean;
  /**
   * Per-slot class overrides merged with tv() styles. Slots: root (what `class`
   * also targets) | label | requiredMark | group | cell | separator | message.
   */
  slotClasses?: Partial<Record<PinInputSlots, string>>;
  /** Apply a named preset registered via `<BlocksProvider presets={{ PinInput: {...} }}>`. */
  preset?: string;

  /**
   * Accessible name for the cell group when no visible `label` is set. Each
   * cell additionally announces its position ("Character 2 of 6").
   */
  'aria-label'?: string;
  /** Root id; the cells derive their ids and ARIA wiring from it. */
  id?: string;
}

export { default as PinInput } from './PinInput.svelte';
export { type PinInputVariants, pinInputVariants } from './pin-input.variants';
