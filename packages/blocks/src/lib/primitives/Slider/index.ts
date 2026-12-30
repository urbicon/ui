import type { HTMLAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { RemoteNumberField } from '#lib/utils/remote-field.svelte.js';
import type { SliderSlots, SliderVariants } from './slider.variants';

/** A labelled tick mark on the slider track. */
export interface SliderMark {
  /** Where the mark sits. Two marks on one value both render, one over the other. */
  value: number;
  label?: string;
}

/**
 * Display texts for the three range status zones (validRange/recommendedRange).
 * Only shown when `validRange` and/or `recommendedRange` are set. Missing
 * texts fall back to the UIB i18n localization.
 */
export interface SliderRangeStatusText {
  /** Value is within the recommended range. */
  insideRecommended?: string;
  /** Value is within the valid range but outside the recommended range. */
  insideValidOnly?: string;
  /** Value is outside the valid range. */
  outsideValid?: string;
}

/**
 * @summary Drag to a value, or to a range between two.
 * @description A numeric value between `min` and `max`, or with `range` two of them as `[number,
 * number]`. Values snap to `step`, and `marks` put labelled ticks along the track.
 *
 * Optional `validRange` and `recommendedRange` paint the track as a three-zone
 * gradient (red/yellow/green) and show a live status text that is also announced
 * via an ARIA live region. Both props are optional and additive — a slider
 * without `validRange`/`recommendedRange` behaves exactly as before.
 * @tag form
 *
 * @example
 * ```svelte
 * <Slider label="Volume" bind:value={volume} />
 * ```
 *
 * @example
 * ```svelte
 * <Slider label="Price range" range bind:value={priceRange} min={0} max={500} step={10} showValue />
 * ```
 *
 * @example
 * ```svelte
 * <Slider
 *   label="Consumption share of heating costs"
 *   bind:value={share}
 *   min={0}
 *   max={100}
 *   step={5}
 *   validRange={[50, 100]}
 *   recommendedRange={[60, 80]}
 *   formatValue={(v) => `${v} %`}
 * />
 * ```
 */
export interface SliderProps
  extends Omit<SliderVariants, 'error' | 'messageType' | 'markLabels' | 'rangeStatus'>,
    Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'class'> {
  /**
   * Current value. Number for single, [min, max] tuple for range. Supports `bind:value`.
   * Without one the thumb stands in the middle of `min` and `max`, as a native
   * range input's does, and a range spans both; that is what a form posts.
   */
  value?: number | [number, number];

  /** Minimum allowed value. @default 0 */
  min?: number;

  /** Maximum allowed value. The thumb reaches it also where the steps from `min` do not. @default 100 */
  max?: number;

  /** Snap to increments of this value. @default 1 */
  step?: number;

  /** Enable range mode with two thumbs. @default false */
  range?: boolean;

  /** Text label displayed above the slider. */
  label?: string;

  /** Show the current value next to the label. @default false */
  showValue?: boolean;

  /** Format function for the displayed value. */
  formatValue?: (value: number | [number, number]) => string;

  /** Tick marks along the track. Their labels take one line below it, whatever follows. */
  marks?: SliderMark[];

  /** Error message below the slider. Overrides `helper`. */
  error?: string;

  /** Helper text below the slider. Hidden when `error` is set. */
  helper?: string;

  /**
   * Valid value range (e.g. a legal limit). Values outside it style track and
   * thumb in the `outOfValidRangeIntent` color (default: `danger`). Status
   * changes are announced via an ARIA live region. If the range lies outside
   * `[min, max]`, a console warning is emitted — the visible `min`/`max` are
   * NOT shifted automatically.
   */
  validRange?: [number, number];

  /**
   * Recommended value range (UX recommendation, softer than `validRange`).
   * Values inside appear green, values outside yellow (warning). Typically
   * `recommendedRange ⊂ validRange`, but this is not enforced.
   */
  recommendedRange?: [number, number];

  /**
   * Intent applied outside the `validRange`. `'warning'` for softer limits
   * (recommendation, not a violation), `'danger'` for hard limits.
   * @default 'danger'
   */
  outOfValidRangeIntent?: 'danger' | 'warning';

  /**
   * Custom status texts for the three zones. Defaults to the UIB i18n
   * localization (`bt('slider.rangeStatus.*')`).
   */
  rangeStatusText?: SliderRangeStatusText;

  /** @default false */
  disabled?: boolean;

  /** Shared `name` for hidden inputs for form submission. */
  name?: string;

  /**
   * A SvelteKit remote form field to post the value to (`form.fields.volume`),
   * for a schema that types it as a number; ignored with `range`, which takes
   * {@link SliderProps.minField} and {@link SliderProps.maxField}. The hidden
   * input takes the field's name, so the server receives a number. `error`
   * defaults to the field's first issue message; an explicit `error` wins, `""`
   * included. The hidden input fires `input` for what the user enters, and
   * `change` and `focusout` when focus leaves, so `value()`, `dirty()` and
   * `touched()` follow and a form can validate in `oninput` or `onchange`. A
   * change from your code goes to the field's `set()` without an event; a
   * `set()` from your code does not reach the slider, so write `value` instead.
   * A form reset keeps the value, so Kit's reset after a successful submit reads
   * it back into `value()`. With `field` set, `name` is ignored, with a warning
   * in development.
   */
  field?: RemoteNumberField;

  /**
   * With `range`, a SvelteKit remote form field for the lower thumb
   * (`form.fields.minPrice`), for a schema that types it as a number. Its hidden
   * input takes the field's name instead of `{name}_min`. `error` defaults to
   * this field's first issue message, then {@link SliderProps.maxField}'s; an
   * explicit `error` wins, `""` included. Events and `set()` work as with
   * {@link SliderProps.field}. A form reset keeps the range. Ignored without
   * `range`. With `minField` set, `name` is ignored for the lower thumb, with a
   * warning in development.
   */
  minField?: RemoteNumberField;

  /**
   * With `range`, a SvelteKit remote form field for the upper thumb
   * (`form.fields.maxPrice`), the upper half's {@link SliderProps.minField}:
   * its hidden input takes the field's name instead of `{name}_max`, and its
   * first issue message is the `error` when the min field has none.
   */
  maxField?: RemoteNumberField;

  /** Fires after the value changes. Receives the new value. */
  onValueChange?: (value: number | [number, number]) => void;

  /**
   * Micro-interaction preset applied to the slider's interactive area (the
   * `base` slot — not the visual `track` slot). Only applies while not
   * disabled.
   * @default 'none'
   */
  mint?: MintProp;

  /** Extra classes merged onto the root wrapper. */
  class?: string;

  /** Remove all default tv() classes. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with tv() styles. Slots: wrapper (root —
   * what `class` also targets) | header | label | valueText | base (the
   * interactive track container) | track | range | thumb | mark | boundaryTick
   * | rangeStatus | rangeStatusIcon | message.
   */
  slotClasses?: Partial<Record<SliderSlots, string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Slider: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;
}

export { default as Slider } from './Slider.svelte';
export { type SliderVariants, sliderVariants } from './slider.variants';
