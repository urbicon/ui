import type { HTMLInputAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { InteractiveTier } from '#lib/utils/index.js';
import type { RemoteBooleanField } from '#lib/utils/remote-field.svelte.js';
import type { ToggleSlots, ToggleVariants } from './toggle.variants';

/**
 * @summary On or off, with the switch to say which.
 * @description A switch for a setting that applies at once; for a choice that waits for a submit
 * use `Checkbox`. It is a native checkbox with `role="switch"`, so a form gets its `value` while
 * it is on. `variant="dot"` draws a small dot in place of the track.
 * @tag form
 * @synonym switch
 * @related Checkbox
 *
 * @example
 * ```svelte
 * <Toggle label="Enable notifications" bind:checked />
 * ```
 *
 * @example
 * ```svelte
 * <Toggle
 *   intent="success"
 *   size="lg"
 *   withBorder
 *   onCheckedChange={(val) => console.log('toggled', val)}
 * />
 * ```
 *
 * @example
 * ```svelte
 * <div class="space-y-2">
 *   <Toggle label="Email notifications" />
 *   <Toggle label="Push notifications" />
 * </div>
 * ```
 */
export interface ToggleProps
  extends Omit<ToggleVariants, 'checked' | 'error'>,
    Omit<HTMLInputAttributes, 'type' | 'size' | 'checked' | 'class' | 'children'> {
  /**
   * Current on/off state. Supports two-way binding via `bind:checked`. A
   * reset of the surrounding form (Kit's default after a successful remote
   * form submit) keeps it; to switch it off on reset, set `checked` to
   * `false` from the form's `onreset`.
   * @summary Whether the switch is on.
   */
  checked?: boolean;

  /** Text label displayed to the right of the toggle track. */
  label?: string;

  /** Helper text shown below the control. Hidden when `error` is set. Useful for explaining side-effects of the toggle. */
  helper?: string;

  /**
   * Error message shown below the control. Replaces `helper`, flags the
   * hidden input `aria-invalid`, and marks the unchecked track with the
   * danger colour — e.g. for a consent toggle that must be switched on.
   * @summary Error message under the control; also marks the off state with the danger colour.
   */
  error?: string;

  /** Prevent interaction and dim the control. */
  disabled?: boolean;

  /** Mark the native input as required for form validation. */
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
   * included; a `set()` from your code does not reach the toggle, so write
   * `checked` instead. A form reset keeps the state, so Kit's reset after a
   * successful submit reads it back into `value()`. With `field` set, `name`
   * is ignored, with a warning in development.
   */
  field?: RemoteBooleanField;

  /** The value submitted when checked; ignored with `field`. Defaults to `'on'`. */
  value?: string;

  /** Extra classes merged onto the outermost wrapper element. */
  class?: string;

  /** Strip all default variant classes. Use with `slotClasses` for a fully custom look. The track exposes `data-state` for conditional styling. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with (or replacing, when `unstyled`) the
   * default styles. Slots: wrapper (root — what `class` also targets) | control
   * (the `<label>` wrapping the input) | track | thumb | label | message.
   */
  slotClasses?: Partial<Record<ToggleSlots, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Toggle: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;

  /**
   * Micro-interaction preset applied to the track. Only applies while not
   * disabled.
   * @default 'none'
   */
  mint?: MintProp;

  /** Fired after the checked state changes. Receives the new `checked` value. */
  onCheckedChange?: (checked: boolean) => void;

  /** Explicit `id` to link `<label>` and `<input>`. Auto-generated if omitted. */
  id?: string;

  /** Draw a subtle border around the track. Helps distinguish the control on busy backgrounds. */
  withBorder?: boolean;

  /**
   * Semantic radius tier. Default `commit` — a toggle declares status
   * (on/off identity), and reads as a pill. Set to `modify` (usually via a
   * wrapping `<Toolbar tier="modify">` propagating through TierContext) for
   * inline-toolbar contexts where the Pill feels oversized — the track and
   * thumb shrink to a soft-rectangle.
   *
   * Inherited from TierContext when omitted; falls back to `commit` outside
   * of any tier-aware container.
   * @summary Corner-radius tier — how round the control reads.
   */
  tier?: InteractiveTier;

  /**
   * Visual style of the control. Reach for `dot` where the switch pill is
   * visually too loud — dense settings rows, inline toolbars.
   *
   * @default 'default'
   * @summary Switch-pill or a small monochrome dot.
   */
  variant?: ToggleVariants['variant'];
}

export { default as Toggle } from './Toggle.svelte';
export { type ToggleVariants, toggleVariants } from './toggle.variants';
