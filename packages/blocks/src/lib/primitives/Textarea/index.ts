import type { HTMLTextareaAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { RemoteTextField } from '#lib/utils/remote-field.svelte.js';
import type { TextareaSlots, TextareaVariants } from './textarea.variants';

/**
 * @summary Multi-line text that grows with what you write.
 * @description A multi-line text input. `autoResize` lets it grow with its text, up to `maxRows`;
 * `showCounter` counts the characters against `maxlength`. `label`, `helper` and the validation
 * `error` work as on `Input`.
 * @tag form
 *
 * @example
 * ```svelte
 * <Textarea label="Description" placeholder="Tell us more..." bind:value={text} />
 * ```
 *
 * @example
 * ```svelte
 * <Textarea label="Bio" maxlength={280} showCounter autoResize />
 * ```
 */
export interface TextareaProps
  extends Omit<TextareaVariants, 'error' | 'messageType' | 'counterState' | 'variant'>,
    Omit<HTMLTextareaAttributes, 'size' | 'class' | 'children'> {
  /**
   * Visual style.
   * - `outlined` (default) — visible border, surface-base background
   * - `filled` — surface-interactive fill, no border
   * - `ghost` — transparent until hover/focus
   * - `underline` — bottom-line only, no border-box (editorial style)
   * - `bare` — no frame, no fill, no padding, no fixed height: the field reads as
   *   the text it sits in. `size` keeps only the type step, and focus is an
   *   outline in `--blocks-focus-ring-color`
   *
   * @default 'outlined'
   * @summary Visual style of the field: bordered, filled, transparent, a bottom line, or nothing.
   */
  variant?: TextareaVariants['variant'];

  /** Label text displayed above the textarea, auto-linked via `for`/`id`. */
  label?: string;

  /** Error message below the textarea. Overrides `helper` and forces danger border styling. */
  error?: string;

  /** Helper text below the textarea. Hidden when `error` is set. */
  helper?: string;

  /**
   * A SvelteKit remote form field to post the text to (`form.fields.note`), for
   * a schema that types it as a string. The textarea takes the field's name and
   * shows its own `value`, not what the form still holds from an earlier use.
   * `error` defaults to the field's first issue message; an explicit `error`
   * wins, `""` included. The form hears what the user types as events of the
   * textarea, so `value()`, `dirty()` and `touched()` follow. A change from your
   * code goes to the field's `set()` without an event; a `set()` from your code
   * does not reach the textarea, so write `value` instead. A form reset keeps the
   * text, so Kit's reset after a successful submit reads it back into `value()`.
   * With `field` set, `name` is ignored, with a warning in development.
   */
  field?: RemoteTextField;

  /** Show a live character counter. Requires `maxlength`; shows the current count against the limit (e.g. `42/280`). */
  showCounter?: boolean;

  /** Character threshold (percentage of maxlength) at which the counter turns warning color. @default 0.9 */
  counterWarningThreshold?: number;

  /**
   * Automatically grow the textarea height to fit content. Disables manual resize handle.
   * @default false
   */
  autoResize?: boolean;

  /**
   * Minimum height in text rows: sets `rows` (without `autoResize`, a `rows` attribute
   * takes precedence) and, with `autoResize`, the floor the height never shrinks below.
   * The `size` axis brings its own min-height (`md`: 7rem) and the taller of the two wins,
   * so at `md` values below 4 change nothing.
   * @default 3
   */
  minRows?: number;

  /**
   * Grows with its content and scrolls after `maxRows` rows (`autoResize` only). The size's
   * min-height (see `minRows`) still sets the floor, so a cap below it shows the floor.
   */
  maxRows?: number;

  /** @default false */
  disabled?: boolean;

  /** @default false */
  readonly?: boolean;

  /** Adds a required asterisk to the label and sets the native `required` attribute. @default false */
  required?: boolean;

  /**
   * Micro-interaction preset applied to the textarea element. Only applies
   * while not disabled.
   * @default 'none'
   */
  mint?: MintProp;

  /** Extra classes merged onto the root wrapper element. */
  class?: string;

  /** Remove all default tv() classes. Only user-provided classes apply. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with tv() styles. Slots: wrapper (root —
   * what `class` also targets) | base (the `<textarea>` element) | label |
   * requiredMark | footer | message | counter.
   */
  slotClasses?: Partial<Record<TextareaSlots, string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Textarea: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;
}

export { default as Textarea } from './Textarea.svelte';
export { type TextareaVariants, textareaVariants } from './textarea.variants';
