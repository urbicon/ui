import type { HTMLInputAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { InteractiveTier } from '#lib/utils/index.js';
import type { RemoteBooleanField } from '#lib/utils/remote-field.svelte.js';
import type { CheckboxSlots, CheckboxVariants } from './checkbox.variants';

/**
 * @summary A box you tick, including the half-ticked state for partial selections.
 * @description A native checkbox under the drawn box, so it submits with its form. `indeterminate`
 * is only a look, for a "select all" over a partial selection: the form still gets `checked`, and
 * the next click of the user ends it. For a setting that applies at once use `Toggle`.
 * @tag form
 * @related Toggle
 * @related RadioGroup
 *
 * @example
 * ```svelte
 * <Checkbox label="Accept terms" bind:checked />
 * ```
 *
 * @example
 * ```svelte
 * <Checkbox
 *   label="Select all"
 *   indeterminate
 *   onCheckedChange={(val) => console.log(val)}
 * />
 * ```
 *
 * @example
 * ```svelte
 * <div class="space-y-2">
 *   <Checkbox label="Email updates" />
 *   <Checkbox label="SMS alerts" />
 * </div>
 * ```
 */
export interface CheckboxProps
  extends Omit<CheckboxVariants, 'error' | 'checked' | 'indeterminate'>,
    Omit<HTMLInputAttributes, 'type' | 'size' | 'checked' | 'class' | 'children'> {
  /**
   * Current checked state. Supports two-way binding via `bind:checked`. A
   * reset of the surrounding form (Kit's default after a successful remote
   * form submit) keeps it; to clear it on reset, set `checked` to `false` from
   * the form's `onreset`.
   * @summary Whether the box is checked.
   */
  checked?: boolean;

  /**
   * Visual-only third state showing a dash icon. Resets to unchecked on next
   * user toggle. Does not affect the submitted form value. Supports
   * `bind:indeterminate`.
   * @summary Visual-only third state showing a dash; the submitted value stays unchecked.
   */
  indeterminate?: boolean;

  /** Text label displayed to the right of the checkbox box. */
  label?: string;

  /** Hint text shown below the control. Hidden when `error` is set. */
  helper?: string;

  /** Error message that replaces `helper`, styles the message red, and sets `aria-invalid` on the input. */
  error?: string;

  /** Prevent interaction and dim the control. */
  disabled?: boolean;

  /**
   * Mark the native input as required for form validation. Also draws the
   * family's required marker beside the label text (never beside the box); it
   * needs a `label` to sit after, and `slotClasses.requiredMark: 'hidden'`
   * takes it away.
   */
  required?: boolean;

  /** The `name` attribute of the underlying `<input>`. Used for form submission. */
  name?: string;

  /**
   * A SvelteKit remote form field to post the state to (`form.fields.subscribe`),
   * for a schema that types it as a boolean. The native checkbox takes the
   * field's name and posts `on`, whatever `value` says, so the server receives
   * `true` when checked; unchecked posts nothing, which the server receives as
   * `undefined` (give the schema a default of `false`), as with Kit's own
   * `as('checkbox')`. `error` defaults to the field's first issue
   * message; an explicit `error` wins, `""` included. The state reaches the
   * field's `set()` on every change after mount, a programmatic `checked`
   * included; a `set()` from your code does not reach the checkbox, so write
   * `checked` instead. A form reset keeps the state, so Kit's reset after a
   * successful submit reads it back into `value()`. With `field` set, `name`
   * is ignored, with a warning in development.
   */
  field?: RemoteBooleanField;

  /** The value submitted when checked; ignored with `field`. Defaults to `'on'`. */
  value?: string;

  /** Extra classes merged onto the wrapper element. */
  class?: string;

  /** Strip all default variant classes. Use with `slotClasses` for a fully custom look. The box exposes `data-state` for conditional styling. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with (or replacing, when `unstyled`) the
   * default styles. Slots: wrapper (root — what `class` also targets) | control |
   * box | icon | label | requiredMark | message.
   */
  slotClasses?: Partial<Record<CheckboxSlots, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Checkbox: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;

  /**
   * Micro-interaction preset applied to the box (the visible control, not
   * the sr-only input). Click-triggered engine mints listen on the
   * surrounding label; `ripple` ignites only on the box itself. Only
   * applies while not disabled.
   * @default 'none'
   * @summary Decorative feedback effect on the checkbox box.
   */
  mint?: MintProp;

  /** Fired after the checked state changes. Receives the new `checked` value. */
  onCheckedChange?: (checked: boolean) => void;

  /** Explicit `id` to link `<label>` and `<input>`. Auto-generated if omitted. */
  id?: string;

  /**
   * Semantic radius tier. Default `modify` — checkbox is an input-tap
   * surface. Inherited from TierContext when omitted; falls back to
   * `modify` outside of any tier-aware container.
   * @summary Corner rounding, inherited from a surrounding container when unset.
   */
  tier?: InteractiveTier;
}

export { default as Checkbox } from './Checkbox.svelte';
export { type CheckboxVariants, checkboxVariants } from './checkbox.variants';
