import type { Snippet } from 'svelte';
import type { HTMLAttributes, HTMLInputAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { InteractiveTier } from '#lib/utils/index.js';
import type { RemoteSelectField } from '#lib/utils/remote-field.svelte.js';
import type {
  RadioGroupSlots,
  RadioGroupVariants,
  RadioItemSlots,
  RadioItemVariants
} from './radioGroup.variants';

/**
 * @summary Pick exactly one, with all the options in sight.
 * @description Native radio inputs under one name, built from `RadioItem`: the form gets the
 * chosen `value`, and the arrow keys move the selection. `label`, `helper` and `error` belong to
 * the whole group. For a long list of options use `Select`, to switch a view `SegmentGroup`.
 * @tag form
 * @related Checkbox
 * @related Select
 *
 * @example
 * ```svelte
 * <RadioGroup label="Plan" bind:value={plan}>
 *   <RadioItem value="free" label="Free" />
 *   <RadioItem value="pro" label="Pro" description="Best for teams" />
 * </RadioGroup>
 * ```
 */
export interface RadioGroupProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'class'> {
  /** RadioItem children to render inside the group. */
  children: Snippet;

  /**
   * Currently selected value. Supports two-way binding via `bind:value`. A reset
   * of the surrounding form (Kit's default after a successful remote form
   * submit) keeps it, and the radio under it stays checked; to clear the group
   * on reset, set `value` to `undefined` from the form's `onreset`.
   */
  value?: string;

  /** Shared `name` attribute for all radio inputs. Auto-generated if omitted. */
  name?: string;

  /**
   * A SvelteKit remote form field to post the choice to (`form.fields.plan`),
   * for a schema that types it as a string or as an enum of the items' values.
   * Every radio takes the field's name, so the checked one posts its value;
   * nothing checked posts nothing, which the server receives as `undefined`.
   * `required` blocks an empty submit as it does with `name`. `error` defaults
   * to the field's first issue message; an explicit `error` wins, `""`
   * included. The choice reaches the field's `set()` on every change after
   * mount, so its `value()` and `dirty()` follow the group; a `set()` from your
   * code does not reach the group, so write `value` instead (one that has run by
   * the time the server renders the page does reach it there, as a choice that
   * was sent and refused would). A form reset keeps the choice, so Kit's reset
   * after a successful submit reads it back into `value()`. With `field` set,
   * `name` is ignored, with a warning in development.
   */
  field?: RemoteSelectField;

  /** Stack direction for the radio items. @default 'vertical' */
  orientation?: 'horizontal' | 'vertical';

  /** Visual size propagated to all child RadioItems. @default 'md' */
  size?: RadioItemVariants['size'];

  /** Semantic color propagated to all child RadioItems. @default 'primary' */
  intent?: RadioItemVariants['intent'];

  /** Visual weight propagated to all child RadioItems. @default 'outlined' */
  variant?: RadioItemVariants['variant'];

  /**
   * Semantic radius tier propagated to every RadioItem. Default `commit`
   * — radio indicators read as identity circles. Set to `modify` (or
   * inherit via TierContext from a wrapping `<Toolbar tier="modify">`)
   * for inline-toolbar contexts where a circle feels oversized.
   *
   * @default 'commit'
   */
  tier?: InteractiveTier;

  /** Disable all radio items in the group. */
  disabled?: boolean;

  /**
   * Require a selection: marks the label with an asterisk, sets `aria-required`
   * on the group, and puts the constraint on the radios themselves — so an
   * empty group blocks the form's submit like a native required control.
   * @summary Require a selection; an empty group blocks the form's submit.
   */
  required?: boolean;

  /** Error message below the group. Replaces `helper` and sets `aria-invalid`. */
  error?: string;

  /** Hint text below the group. Hidden when `error` is set. */
  helper?: string;

  /** Group label displayed above the radio items. */
  label?: string;

  /** Fired after the selected value changes. Receives the new value. */
  onValueChange?: (value: string) => void;

  /** Extra classes merged onto the root wrapper element. */
  class?: string;

  /** Remove all default tv() classes. Only user-provided classes apply. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with tv() styles. Slots: root (what `class`
   * also targets) | group | label | requiredMark | message.
   */
  slotClasses?: Partial<Record<RadioGroupSlots, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ RadioGroup: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;

  /**
   * Micro-interaction preset applied to each RadioItem (per-item via
   * context). Only applies while the item is not disabled.
   * @default 'none'
   */
  mint?: MintProp;

  /** Explicit `id` for the group element. Auto-generated if omitted. */
  id?: string;
}

/** Reactive context exposed to child RadioItem components via `getRadioGroupContext()`. */
export interface RadioGroupContext {
  readonly name: string;
  readonly size: NonNullable<RadioItemVariants['size']>;
  readonly intent: NonNullable<RadioItemVariants['intent']>;
  readonly variant: NonNullable<RadioItemVariants['variant']>;
  readonly tier: InteractiveTier;
  readonly disabled: boolean;
  readonly error: boolean;
  readonly value: string | undefined;
  readonly mint: MintProp;
  /**
   * Passed to every radio input, which is what makes the group's `required`
   * real: HTML treats a radio group as required when any radio of the `name`
   * carries the attribute, so the browser blocks an empty submit itself.
   */
  readonly required: boolean;
  select: (value: string) => void;
}

/**
 * Individual radio option inside a RadioGroup.
 * Renders a hidden native `<input type="radio">` for form semantics and a styled visual indicator.
 * The indicator exposes a `data-state` attribute (`checked | unchecked`) for CSS-based custom styling.
 *
 * @example
 * ```svelte
 * <RadioItem value="dark" label="Dark Mode" description="Easier on the eyes" />
 * ```
 */
export interface RadioItemProps
  extends Omit<HTMLInputAttributes, 'type' | 'size' | 'checked' | 'class' | 'children' | 'value'> {
  /** The value submitted when this item is selected. Must be unique within the group. */
  value: string;

  /** Text label displayed next to the radio indicator. */
  label?: string;

  /** Secondary text below the label for additional context. */
  description?: string;

  /** Disable this individual item (in addition to group-level `disabled`). */
  disabled?: boolean;

  /** Extra classes merged onto the item wrapper element. */
  class?: string;

  /** Remove all default tv() classes for this item. */
  unstyled?: boolean;

  /** Per-slot class overrides for this item. */
  slotClasses?: Partial<Record<RadioItemSlots, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ RadioItem: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;

  /** Explicit `id` for the radio input. Auto-generated if omitted. */
  id?: string;
}

export { default as RadioGroup } from './RadioGroup.svelte';
export { default as RadioItem } from './RadioItem.svelte';
export {
  type RadioGroupVariants,
  type RadioItemVariants,
  radioGroupVariants,
  radioItemVariants
} from './radioGroup.variants';
