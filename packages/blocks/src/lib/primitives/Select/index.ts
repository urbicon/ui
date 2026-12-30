import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { RemoteMultiSelectField, RemoteSelectField } from '#lib/utils/remote-field.svelte.js';
import type { SelectSlots, SelectVariants } from './select.variants';

/**
 * Primitive value types accepted by Select / Combobox options.
 * Strings are the default; numbers and booleans cover form fields
 * bound to numeric IDs or yes/no flags without forcing the consumer
 * to convert back and forth at every call site.
 */
export type SelectValue = string | number | boolean;

/** A single select option. */
export interface SelectOption<T extends SelectValue = string> {
  label: string;
  /**
   * What the Select reports and binds. Options with the same value are one
   * choice: they are selected together, and the trigger shows the label of the
   * first. That fits an option listed under both "Recent" and "All"; two
   * different labels on one value are a mistake in the data (DEV warns).
   */
  value: T;
  disabled?: boolean;
  /**
   * Trailing secondary text on the option row — a facet count ("24"), a unit,
   * a price. It is part of the option's text content, so the row's accessible
   * name reads "Noir 24" rather than dropping the number.
   *
   * A string, not a number: formatting and locale belong to the caller
   * (`String(count)`, or an `Intl.NumberFormat` result). Ignored while
   * `customItem` draws the row — that snippet owns the whole row.
   */
  hint?: string;
}

/** A labelled group of options. */
export interface SelectGroup<T extends SelectValue = string> {
  label: string;
  options: SelectOption<T>[];
}

/**
 * Configuration for an explicit "no value" option rendered at the top of the listbox.
 * Selecting it sets `value` to `null` and fires `onValueChange(null)`.
 *
 * Pass a string to use it as the label, or an object for additional control:
 *   `nullOption="No selection"`
 *   `nullOption={{ label: 'Leave unassigned' }}`
 */
export interface NullOptionConfig {
  /** Label shown both in the listbox row and the trigger when `value` is `null`. */
  label: string;
  /** Disables selection of the null option (rare, but allowed for symmetry). */
  disabled?: boolean;
}

/**
 * @description Form-focused listbox with label, validation, keyboard navigation, and optional
 * multi-select. Single-select by default; pass `multiple` for an array-bound multi-select.
 * Custom render hooks (`customTrigger`, `customTriggerContent`, `customItem`) cover advanced
 * UI like icon-only triggers, badge-counter chrome, or complex per-option layouts.
 * Where the main pointer is a finger, the trigger is at least 44 px high (`--blocks-touch-target-min`),
 * unless a `min-h-*` in `slotClasses.trigger` says otherwise; `bare` keeps no height of
 * its own, and the options keep theirs.
 *
 * @tag form
 * @related Combobox
 * @related Menu
 * @related Input
 *
 * @example Single-select with form integration
 * ```svelte
 * <Select
 *   label="Country"
 *   options={[
 *     { label: 'Germany', value: 'de' },
 *     { label: 'France', value: 'fr' },
 *     { label: 'Spain', value: 'es' },
 *   ]}
 *   bind:value={country}
 *   placeholder="Choose a country"
 * />
 * ```
 *
 * @example Numeric IDs — the generic value type keeps `value` typed as `number`
 * ```svelte
 * <Select
 *   label="Tenant"
 *   options={tenants.map((t) => ({ label: t.name, value: t.id }))}
 *   bind:value={tenantId}
 * />
 * ```
 *
 * @example Multi-select with checkboxes
 * ```svelte
 * <Select
 *   label="Tags"
 *   options={tags}
 *   multiple
 *   selectionIndicator="checkbox"
 *   bind:value={selectedTags}
 * />
 * ```
 *
 * @example Custom trigger (icon-only, with counter)
 * ```svelte
 * <Select {options} multiple bind:value bind:open>
 *   {#snippet customTrigger(selected, isOpen, clear)}
 *     <Button variant="ghost" size="sm">
 *       <ListFilterIcon />
 *       {#if selected.length > 0}
 *         <Badge size="xs">{selected.length}</Badge>
 *       {/if}
 *     </Button>
 *   {/snippet}
 * </Select>
 * ```
 *
 * @example Grouped options
 * ```svelte
 * <Select
 *   label="Role"
 *   groups={[
 *     { label: 'Engineering', options: [
 *       { label: 'Frontend', value: 'fe' },
 *       { label: 'Backend', value: 'be' }
 *     ]},
 *     { label: 'Design', options: [
 *       { label: 'UX', value: 'ux' },
 *       { label: 'Visual', value: 'vis' }
 *     ]}
 *   ]}
 *   bind:value={role}
 *   required
 *   error={roleError}
 * />
 * ```
 */
/**
 * Shared props for both single and multi Select modes. Mode-specific shapes
 * (value, onValueChange, multiPlaceholder, nullOption, selectionIndicator)
 * live on `SelectSingleProps` / `SelectMultipleProps` and narrow against
 * `multiple`.
 */
interface SelectBaseProps<T extends SelectValue = string>
  extends Omit<SelectVariants, 'error' | 'messageType' | 'selected' | 'open' | 'variant'>,
    Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'class'> {
  /**
   * Visual style.
   * - `outlined` (default) — visible border, surface-base background
   * - `filled` — surface-interactive fill, no border (compact toolbars)
   * - `ghost` — transparent until hover/focus (dense menus, inline editors)
   * - `underline` — bottom-line only, no border-box (editorial knob-strips,
   *   docs playgrounds)
   * - `bare` — no frame, no fill, no padding, no fixed height: an inline word
   *   choice that keeps the listbox role. `size` keeps only the type step, and
   *   focus is an outline in `--blocks-focus-ring-color`
   *
   * @default 'outlined'
   * @summary How the closed trigger is framed.
   */
  variant?: SelectVariants['variant'];

  /** Flat list of selectable options. */
  options?: SelectOption<T>[];

  /** Grouped options with section labels. Takes precedence over `options`. */
  groups?: SelectGroup<T>[];

  /**
   * Whether the listbox closes after a selection is made.
   * Defaults to `true` in single-select and `false` in multi-select — the
   * multi-select default lets users tick multiple options without re-opening,
   * matching the established multi-select pattern.
   */
  closeOnSelect?: boolean;

  /**
   * Text shown when no value is selected. Never shown in single mode alongside
   * `nullOption`: `value` defaults to `null`, which is that option's own value,
   * so the trigger names the null option from the start and the placeholder has
   * no state left to describe. Without one: "Select...", in the active locale.
   * @summary Text shown when nothing is selected — superseded by nullOption in single mode.
   */
  placeholder?: string;

  /** Label text displayed above the select, auto-linked via `id`. */
  label?: string;

  /** Error message below the select. Overrides `helper` and forces danger styling. */
  error?: string;

  /** Helper text below the select. Hidden when `error` is set. */
  helper?: string;

  /** Show a clear button when a value is selected. @default false */
  clearable?: boolean;

  /** @default false */
  disabled?: boolean;
  /**
   * Focus the trigger as it mounts, and in a `Dialog` or `Drawer` as that
   * opens. The list stays closed until a click or a key.
   */
  autofocus?: boolean;

  /**
   * Marks the field as mandatory: adds the asterisk to the label and sets
   * `aria-required` on the trigger. When `name` is set (and the field is not
   * disabled), an empty Select also blocks native form submission — the hidden
   * form-bridge input is exempt from constraint validation, so an invisible
   * required input participates in its place while nothing is selected. Focus
   * then returns to the trigger, which means no native validation bubble; pass
   * `error` to tell the reader what is wrong.
   * @default false
   * @summary Mandatory field — asterisk, aria-required, and a blocked empty submit when name is set.
   */
  required?: boolean;

  /** Shared `name` for a hidden input for native form submission. */
  name?: string;

  /**
   * Controls whether the listbox is open. Supports `bind:open` for parents that
   * need to coordinate open/close (e.g. attaching a custom trigger button outside
   * the Select wrapper). @default false
   */
  open?: boolean;

  /**
   * Fires when the listbox opens or closes from user interaction (trigger
   * click, keyboard, selection, Escape, Tab-out, outside click). Receives the
   * new open state — use it e.g. to lazy-load options on first open. Not
   * called when the consumer writes `bind:open` directly.
   */
  onOpenChange?: (open: boolean) => void;

  /**
   * When true, the listbox is rendered into the browser top layer via the native
   * `popover` API, so it cannot be clipped by `overflow: auto` ancestors. When
   * false, the listbox stays in the regular DOM flow — useful inside other
   * popovers/portals to avoid double-portaling. A scroll box that holds its
   * offset parent then clips it, so the list flips and caps its height to stay
   * inside that box.
   * @default true
   */
  usePortal?: boolean;

  /**
   * Whether the listbox matches the trigger's width. Set `false` for icon-only
   * or compact triggers where the listbox should size to its content instead.
   * @default true
   */
  syncWidth?: boolean;

  // ── Render hooks ─────────────────────────────────────
  /**
   * Replace the entire trigger button (chevron, label, clear control) with a
   * custom element. Receives the selected options, current open state, and a
   * `clear` callback. Use this for icon-only triggers, badge-counter triggers,
   * or any non-standard chrome.
   *
   * The Select makes the first visible control in the snippet its trigger: a
   * click, a tap and the keys of the default trigger open and close the list, and
   * the control receives `role="combobox"` with its ARIA attributes. Draw it
   * ahead of any other control, such as a button that removes a value; the others
   * keep their own click. It is named by the Select's `label`, else by an
   * `aria-label` of its own, the Select's `aria-label` or its text, in that
   * order. A snippet without a control works too: the element around it takes
   * the focus.
   *
   * The control needs no handler. An `onclick` that sets a bound `open` still
   * works when it does so right away. One that sets it after an `await`, or a
   * handler on `pointerdown`, is at odds with the click: one of the two undoes
   * the other.
   *
   * Positional args: `(selected, open, clear)`.
   */
  customTrigger?: Snippet<[SelectOption<T>[], boolean, () => void]>;

  /**
   * Replace only the trigger's text/label area (chevron and clear button stay
   * intact). Receives the selected options. Useful for showing icons next to
   * the label, badges with counts, or formatted multi-select summaries while
   * keeping the standard outlined-Select chrome.
   *
   * It receives the *selected* options, which is `[]` for a `null` value even
   * where `nullOption` is set — the null option is a row, not a selection — so
   * a custom trigger renders nothing exactly where the default one says "All
   * strands"; render your own `nullOption` label for the empty case.
   *
   * Positional args: `(selected)`.
   */
  customTriggerContent?: Snippet<[SelectOption<T>[]]>;

  /**
   * Replace the default per-option rendering. Receives the option, its
   * selection state, and a `toggle` callback (call to select/deselect).
   * The outer `<div role="option">` container is still owned by Select for
   * ARIA correctness — the snippet renders the option's visible contents.
   *
   * Positional args: `(option, isSelected, toggle)`.
   */
  customItem?: Snippet<[SelectOption<T>, boolean, () => void]>;

  // ── Dismiss behavior ─────────────────────────────────
  /**
   * Whether the listbox closes on Escape key. Default `true`.
   * Set to `false` for inline contexts where Escape should be intercepted
   * by an outer widget (e.g. a row editor that wants to revert on Escape).
   */
  closeOnEscape?: boolean;
  /**
   * Whether the listbox closes on outside click. Default `true`.
   * Set to `false` to pin the listbox open while the consumer manages
   * dismissal explicitly. Tab closes it either way.
   */
  closeOnClickOutside?: boolean;
  /**
   * Fires after Escape closes the listbox. Use for analytics or to clear
   * ephemeral state on dismiss. Does NOT control whether the listbox
   * closes — that is governed by `closeOnEscape`.
   */
  onEscape?: () => void;
  /**
   * Fires after an outside click closes the listbox. Use for analytics
   * or side-effects on dismiss. Does NOT control whether the listbox
   * closes — that is governed by `closeOnClickOutside`.
   */
  onClickOutside?: () => void;

  /**
   * Micro-interaction preset applied to the trigger — the default trigger
   * button, or the wrapper around a `customTrigger`. Only applies while
   * not disabled.
   * @default 'none'
   */
  mint?: MintProp;

  /** Extra classes merged onto the root wrapper element. */
  class?: string;

  /** Remove all default tv() classes. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with tv() styles. Slots: wrapper (root —
   * what `class` also targets) | base | trigger | triggerText | placeholder |
   * chevron | clear | listbox | option | optionLabel | optionHint | optionCheck |
   * optionCheckbox | group | groupLabel | label | requiredMark | message.
   */
  slotClasses?: Partial<Record<SelectSlots, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Select: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;

  /**
   * Explicit `id` for the component. Auto-generated if omitted.
   *
   * The id lands on the component's wrapper, which is not a labelable element.
   * The focusable trigger is derived from it as `` `${id}-trigger` `` — that is
   * the id an external `<label for>` has to address, since a `for` pointing at
   * the wrapper focuses nothing.
   */
  id?: string;
}

/**
 * Single-select arm. `value` is `T | null`, `selectionIndicator` excludes
 * `'checkbox'` (a checkmark or no indicator), `nullOption` is available,
 * `multiPlaceholder` is *not* — there's never more than one selected label
 * to summarize.
 */
export interface SelectSingleProps<T extends SelectValue = string> extends SelectBaseProps<T> {
  /**
   * Whether several options can be picked. By default it is one, and `value` is
   * that one or `null`.
   */
  multiple?: false;

  /** Currently selected value. Supports `bind:value`. @default null */
  value?: T | null;

  /** Fires after the selected value changes. Receives the new value or `null` on clear. */
  onValueChange?: (value: T | null) => void;

  /**
   * A SvelteKit remote form field to post the choice to (`form.fields.country`).
   * Single choice takes a string field: the hidden input takes the field's name
   * and posts the value, `""` while nothing is selected. With `multiple` it
   * takes a string-array field: one hidden input per value carries the field's
   * name, so the server receives a `string[]`, and an empty selection posts
   * nothing, which the server receives as `undefined` (give the schema a default
   * of `[]`). `required` blocks an empty submit as it does with `name`. `error`
   * defaults to the field's first issue message; an explicit `error` wins, `""`
   * included. The hidden input fires `input` and `change` for what the user
   * picks and `focusout` when focus leaves, so `value()`, `dirty()` and
   * `touched()` follow and a form can validate in `oninput` or `onchange`. A
   * change from your code goes to the field's `set()` without an event; a
   * `set()` from your code does not reach the Select, so write `value` instead.
   * With `field` set, `name` is ignored, with a warning in development.
   */
  field?: RemoteSelectField;

  /**
   * Render an explicit "no value" option as the first row of the listbox.
   * Selecting it sets the bound value to `null`. When `value` is `null`,
   * the trigger displays this label instead of the placeholder.
   *
   * Pass a string to use it as the label, or a `NullOptionConfig` for more control.
   * Ignored when `groups` is set — group structures own their option list.
   */
  nullOption?: string | NullOptionConfig;

  /**
   * Selection indicator rendered next to each option.
   * - `'checkmark'` — trailing check icon
   * - `'none'` — no indicator (typical when using `customItem`)
   * @default 'checkmark'
   */
  selectionIndicator?: 'checkmark' | 'none';

  /** Disallowed in single mode — only relevant for multi-select. */
  multiPlaceholder?: never;
}

/**
 * Multi-select arm. `value` is `T[]`, `selectionIndicator` also takes
 * `'checkbox'` and defaults to it, `multiPlaceholder` is available,
 * `nullOption` is *not* — clearing in multi mode empties the array instead
 * of binding a null sentinel.
 */
export interface SelectMultipleProps<T extends SelectValue = string> extends SelectBaseProps<T> {
  /** Several options can be picked, and `value` is a list. */
  multiple: true;

  /** Currently selected values. Supports `bind:value`. @default [] */
  value?: T[];

  /** Fires after the selection changes. Receives the new array. */
  onValueChange?: (value: T[]) => void;

  // The single arm's text again: the generated docs keep one arm's JSDoc per prop name.
  /**
   * A SvelteKit remote form field to post the choice to (`form.fields.country`).
   * Single choice takes a string field: the hidden input takes the field's name
   * and posts the value, `""` while nothing is selected. With `multiple` it
   * takes a string-array field: one hidden input per value carries the field's
   * name, so the server receives a `string[]`, and an empty selection posts
   * nothing, which the server receives as `undefined` (give the schema a default
   * of `[]`). `required` blocks an empty submit as it does with `name`. `error`
   * defaults to the field's first issue message; an explicit `error` wins, `""`
   * included. The hidden input fires `input` and `change` for what the user
   * picks and `focusout` when focus leaves, so `value()`, `dirty()` and
   * `touched()` follow and a form can validate in `oninput` or `onchange`. An
   * empty selection has no input to leave, so `touched()` stays `false` with it.
   * A change from your code goes to the field's `set()` without an event; a
   * `set()` from your code does not reach the Select, so write `value` instead.
   * With `field` set, `name` is ignored, with a warning in development.
   */
  field?: RemoteMultiSelectField;

  /** Disallowed in multi mode — clearing empties the array. */
  nullOption?: never;

  /**
   * Selection indicator rendered next to each option.
   * - `'checkbox'` — leading checkbox box
   * - `'checkmark'` — trailing check icon (quieter alternative)
   * - `'none'` — no indicator (typical when using `customItem`)
   * @default 'checkbox'
   */
  selectionIndicator?: 'checkbox' | 'checkmark' | 'none';

  /**
   * Placeholder shown when one or more values are picked. Pass a string for
   * a static label ("3 selected") or a function that receives the currently
   * selected options and returns a custom string. When unset, the trigger
   * lists the selected labels comma-separated.
   */
  multiPlaceholder?: string | ((selected: SelectOption<T>[]) => string);
}

/**
 * Discriminated union over `multiple`. Consumers pick a single shape at the
 * call site and the value type narrows accordingly — `<Select multiple bind:value>`
 * binds to `T[]`, `<Select bind:value>` binds to `T | null`. See
 * `SelectSingleProps` / `SelectMultipleProps` for the per-mode details.
 *
 * @summary Choose from a list — one value, or several.
 * @tag form
 * @synonym dropdown
 * @synonym listbox
 * @related Combobox
 * @related Menu
 * @related Input
 */
export type SelectProps<T extends SelectValue = string> =
  SelectSingleProps<T> | SelectMultipleProps<T>;

export { default as Select } from './Select.svelte';
export { type SelectVariants, selectVariants } from './select.variants';
