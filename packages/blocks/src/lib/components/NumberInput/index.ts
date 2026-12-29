import type { Snippet } from 'svelte';
import type { InputProps } from '#lib/primitives/Input/index.js';
import type { RemoteNumberField } from '#lib/utils/remote-field.svelte.js';
import type { NumberInputSlots } from './numberinput.variants';

/**
 * @summary A number field with bounds, steppers and arrow-key stepping.
 * @description Generic numeric input with min/max/step bounds, stepper buttons,
 * and Arrow-key / mouse-wheel increment. Built on {@link Input}, so it inherits
 * labels, validation, sizes and variants. Values are plain numbers (not minor
 * units) — {@link CurrencyInput} is the domain-specific specialization for money.
 *
 * One separator, `.` or `,`, is the decimal one. With both in the text the last
 * one is and the other groups (`1.234,50`, `1,234.50`), as spaces and
 * apostrophes do, and a unit behind the number is left out (`85 m²`). Text that
 * spells no number stays in the field: `value` is `null`, the submit is held
 * back, and leaving the field shows a message, over which your `error` wins.
 *
 * After an edit the field clamps to `[min, max]` when it is left and on Enter;
 * the stepper and Arrow keys clamp immediately. Set {@link precision} to fix the
 * number of decimal places.
 *
 * @tag form
 * @related Input
 * @related CurrencyInput
 * @related Slider
 * @stability beta
 *
 * @example
 * ```svelte
 * <script>
 *   let qty = $state(1);
 * </script>
 * <NumberInput label="Quantity" bind:value={qty} min={0} max={99} step={1} />
 * ```
 *
 * @example Decimal step with fixed precision
 * ```svelte
 * <NumberInput label="Rate" bind:value={rate} min={0} max={1} step={0.05} precision={2} />
 * ```
 */
export interface NumberInputProps
  // NumberInput owns these and does not forward them: the raw string `value`, the
  // fixed `type`/`inputmode`, and `children`. `clearable`/`onClear` are omitted too —
  // Input's clear button would replace the stepper and, worse, write only Input's
  // internal string value, drifting the numeric model out of sync. The handlers it
  // attaches itself (input/focus/blur/keydown/wheel) stay in: a consumer's runs after
  // NumberInput's own.
  extends Omit<
    InputProps,
    'value' | 'type' | 'inputmode' | 'clearable' | 'onClear' | 'children' | 'field'
  > {
  /**
   * Current numeric value. `null` when the field is empty or its text spells no
   * number. Supports `bind:value`.
   * Because of that, setting `null` does not remove a text that spells none: a
   * form reset does, and so does a `{#key}` around the field.
   * A reset of the surrounding form (Kit's default after a successful remote
   * form submit) keeps it; to clear the field on reset, set `value` from the
   * form's `onreset`.
   */
  value?: number | null;
  // Redeclared from InputProps so the inheritance is a documented contract
  // rather than an accident of the Omit list.
  /**
   * Micro-interaction preset, forwarded to the inner Input.
   * @default 'none'
   */
  mint?: InputProps['mint'];
  /**
   * Field surface, forwarded to the inner Input.
   * @default 'outlined'
   */
  variant?: InputProps['variant'];
  /**
   * Field height, padding and type size, forwarded to the inner Input.
   * @default 'md'
   */
  size?: InputProps['size'];
  /**
   * Tone of the field frame, forwarded to the inner Input. `error` overrides it.
   * @default 'default'
   */
  intent?: InputProps['intent'];
  /**
   * Corner-radius tier, forwarded to the inner Input. Read from the wrapping
   * `TierContext` when unset.
   * @default 'modify'
   */
  tier?: InputProps['tier'];
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ NumberInput: {...} }}>`.
   * Resolved against the **`NumberInput`** key, not `Input`: a preset written for
   * the number field would otherwise style every text field under the provider.
   * `defaults.Input` still applies — the resolved preset reaches Input as
   * instance `slotClasses`, so it wins over the provider's input-wide defaults
   * and loses to `slotClasses` / `class` written on this component.
   * A preset's `overrides` rules are matched against what you wrote here plus
   * Input's own variant defaults; an axis Input derives or coerces for itself
   * (`tier`, `messageType`, `error`, `hasRightIcon`, `iconPosition`) can match
   * the wrong state — #360.
   */
  preset?: string;
  /** Minimum allowed value. Clamped on step / Arrow, and on blur / Enter after an edit. */
  min?: number;
  /** Maximum allowed value. Clamped on step / Arrow, and on blur / Enter after an edit. */
  max?: number;
  /** Increment applied by the stepper buttons, Arrow keys, and wheel. @default 1 */
  step?: number;
  /**
   * Fixed number of decimal places for display and rounding. When unset, the
   * value is shown as typed and the step's own decimals drive rounding.
   * @summary Fixed number of decimal places. Unset shows the value as typed.
   */
  precision?: number;
  /** Hide the up/down stepper buttons (Arrow keys + wheel still work). @default false */
  hideStepper?: boolean;
  /** Shared `name` for a hidden input for native form submission. */
  name?: string;
  /**
   * A SvelteKit remote form field to post the number to
   * (`form.fields.quantity`), for a schema that types it as a number. The hidden
   * input takes the field's name, so the server receives a number and an empty
   * field as `undefined`. `error` defaults to the field's first issue message;
   * an explicit `error` wins, `""` included. The hidden input fires `input` for
   * what the user enters, and `change` and `focusout` when focus leaves, so
   * `value()`, `dirty()` and `touched()` follow and a form can validate in
   * `oninput` or `onchange`. A change from your code goes to the field's `set()`
   * without an event; a `set()` from your code does not reach the input, so
   * write `value` instead. A form reset keeps the number, so Kit's reset after a
   * successful submit reads it back into `value()`. With `field` set, `name` is
   * ignored, with a warning in development.
   */
  field?: RemoteNumberField;
  /** Fires after the value changes (typing, stepper, Arrow, wheel, or clamp). */
  onValueChange?: (value: number | null) => void;
  /** A custom right-side adornment. Overrides the stepper — pair with `hideStepper` or provide your own controls. */
  rightIcon?: Snippet;
  /**
   * Per-slot class overrides. Carries NumberInput's own two slots — `stepper`
   * (the button column) and `stepperButton` — on top of every {@link InputProps}
   * slot. One record reaches both: the stepper is painted here and the rest
   * travels on to the inner field. From `<BlocksProvider>`, everything under
   * `NumberInput` reaches both halves; `defaults.Input` reaches the field only.
   */
  slotClasses?: Partial<
    Record<NumberInputSlots | keyof NonNullable<InputProps['slotClasses']>, string>
  >;
}

export { default as NumberInput } from './NumberInput.svelte';
