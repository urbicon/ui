import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { RemoteMultiSelectField, RemoteSelectField } from '#lib/utils/remote-field.svelte.js';
import type { SelectValue } from '../Select/index';
import type { ComboboxSlots, ComboboxVariants } from './combobox.variants';

/** A single combobox option with label, value, and optional disabled state. */
export interface ComboboxOption<T extends SelectValue = string> {
  label: string;
  value: T;
  disabled?: boolean;
  /**
   * Trailing secondary text on the option row — a facet count ("24"), a unit,
   * a price. It is part of the option's text content, so the row's accessible
   * name reads "Noir 24" rather than dropping the number.
   *
   * A string, not a number: formatting and locale belong to the caller
   * (`String(count)`, or an `Intl.NumberFormat` result). Ignored while
   * `customOption` draws the row — that snippet owns the whole row. Not matched
   * by the built-in filter, which reads `label` only.
   */
  hint?: string;
}

/** A labelled group of combobox options (parity with Select's `groups`). */
export interface ComboboxGroup<T extends SelectValue = string> {
  label: string;
  options: ComboboxOption<T>[];
}

/**
 * Shared props for both single- and multi-select Combobox modes. The
 * mode-specific shapes (`value`, `onValueChange`, and the multi-only tag props)
 * live on {@link ComboboxSingleProps} / {@link ComboboxMultipleProps} and narrow
 * against `multiple`.
 */
interface ComboboxBaseProps<T extends SelectValue = string>
  extends Omit<ComboboxVariants, 'error' | 'variant'>,
    Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /**
   * Visual style, at parity with Input / Textarea / Select.
   * - `outlined` (default) — visible border, surface-base background
   * - `filled` — surface-interactive fill, no border
   * - `ghost` — transparent until hover/focus
   * - `underline` — bottom-line only, no border-box
   * - `bare` — no frame, no fill, no padding, no fixed height: an inline
   *   autocomplete that reads as the text it sits in. `size` keeps only the
   *   type step, and focus is an outline in `--blocks-focus-ring-color`
   *
   * @default 'outlined'
   * @summary How the search field (single) or the tokenizer box (multi) is framed.
   */
  variant?: ComboboxVariants['variant'];
  /** Array of selectable options. Each needs a unique `value`. */
  options?: ComboboxOption<T>[];
  /**
   * Grouped options with section labels, at parity with Select. Takes precedence
   * over `options` when set. Filtering runs per group; groups whose options all
   * filter out are hidden, and keyboard navigation flows across the flattened,
   * still-visible options exactly as it does for a flat list. Each option needs
   * a `value` that is unique across all groups.
   */
  groups?: ComboboxGroup<T>[];
  /**
   * The text typed into the field, and after a pick the option's label.
   * Supports `bind:query` for external control (e.g. server-side filtering).
   * While a single value is selected the field shows that value's label,
   * whatever `query` holds, and setting `value` from code does not write
   * `query`: it takes the field's text again once the user focuses the field.
   */
  query?: string;
  /** Placeholder shown when the input is empty. Without one: "Search…", in the active locale. */
  placeholder?: string;
  /** Field label rendered above the input. */
  label?: string;
  /** Helper text shown below the field. Hidden when an error is set. */
  helper?: string;
  /**
   * Error message — replaces helper text, flags the field as invalid
   * (`aria-invalid`) and paints the shared danger frame on the input (single
   * mode) or the tokenizer control (multi). The string prop shadows the boolean
   * `error` variant axis, which the component derives from it (mirrors Input /
   * Select) — that is what the `Omit` above is for.
   */
  error?: string;
  /**
   * Marks the field as required: the asterisk on the label, and a submit held
   * back until an option is picked. Text typed without a pick is not enough.
   * @default false
   *
   * In multi-select mode this is visual only — the transient search input
   * carries no native `required` (it is cleared after each pick), so enforce a
   * minimum selection in your submit handler.
   */
  required?: boolean;
  /** Custom filter replacing the built-in case-insensitive label match. Return `true` to include an option. Ignored when `queryFn` is set (the server filters). */
  filter?: (option: ComboboxOption<T>, query: string) => boolean;

  /**
   * Open the closed option list: whatever the user types becomes selectable as
   * a value of its own, with `options` / `groups` / `queryFn` left as the
   * suggestion set. A trailing row ("Use “Kino 46”", localized) appears once the
   * trimmed query is non-empty and no option the field knows carries that label
   * case-insensitively — including `groups`, `queryFn` results and the labels
   * behind the current selection, but not a `disabled` option, whose label names
   * nothing that can be picked. Nor does it appear for the value of a tag or of a
   * disabled option. It is an ordinary option: the arrow keys reach
   * it, Enter picks it, and `onValueChange` receives the trimmed query. Enter
   * with no option highlighted picks it too, or the option whose label was
   * typed; a tag that is already there stays. In multi-select the row obeys `maxItems` like any unselected option — at the cap it
   * renders disabled and Enter on it does nothing until a tag is removed. While
   * an async `queryFn` request is in flight no row is offered; it returns with
   * the results.
   *
   * **String values only.** The selected value is the query text, so the prop is
   * typed away for a numeric or boolean `T` — `Combobox<number>` cannot mint a
   * number out of free text, and a caller who needs one parses the string
   * themselves in `onValueChange`.
   *
   * The stored label is the raw query, not the row's prompt: the input (single
   * mode) and the tag (multi) read "Kino 46". A value picked this way therefore
   * needs no `seedOptions` entry on a later mount, and the DEV orphan warning
   * stays quiet for every string value while this is set. In `queryFn` mode a
   * pre-bound single value is exempt: there it is an id whose label is still
   * coming from the server, so it follows the async rule and needs
   * `seedOptions` until the results supply the label.
   *
   * `customOption` is not called for this row — it renders the built-in prompt,
   * since the option behind it is in none of your arrays. For a row that renders
   * differently, or a value that is not the query text, leave `allowCustom` off
   * and append an option of your own instead.
   *
   * @default false
   * @summary Lets the user keep what they typed as the value when no option matches.
   */
  allowCustom?: T extends string ? boolean : never;

  /**
   * Server-side search (analogous to the Table remote-mode API). When set, the
   * Combobox stops filtering client-side and instead calls `queryFn` — debounced
   * by {@link debounceMs} — on each query change, replacing the option list with
   * the resolved result. The `AbortSignal` is aborted when a newer query
   * supersedes an in-flight request, so a slow stale response never clobbers a
   * fresh one. Aborted rejections are swallowed; other rejections end the
   * loading state, leave the previous options in place, and are reported via
   * `onError`. `options`/`groups` are ignored in this mode. The selected
   * option's label is cached so it survives result sets that no longer
   * contain it. Each option of a result needs a unique `value`.
   */
  queryFn?: (query: string, signal: AbortSignal) => Promise<ComboboxOption<T>[]>;
  /** Debounce applied to `queryFn` in milliseconds. @default 250 */
  debounceMs?: number;
  /** Text shown in the listbox while an async `queryFn` request is in flight. Without one: "Loading…", in the active locale. */
  loadingText?: string;
  /**
   * Fired when `queryFn` rejects (aborted / superseded requests are ignored).
   * The loading state ends and the previous option list stays in place — use
   * this to surface the failure (toast, inline message). Without a handler
   * the rejection is logged DEV-only (`console.warn`) and swallowed in
   * production; it never escapes as an unhandled promise rejection.
   */
  onError?: (error: unknown) => void;
  /**
   * Label seed for pre-selected values whose options are not (yet) in the
   * option list — the async-mode pattern of binding `value` on mount before
   * any `queryFn` result has arrived. Consulted as the LAST lookup source when
   * resolving a selected value's label (current options first, then the option
   * last seen behind that value, then this seed), so it can never shadow a
   * live option, and it works identically for single and multi selection.
   * Without a matching seed such a value renders as its raw `String(value)`
   * (and warns DEV-only).
   * Declarative and idempotent — not a second selection source: `value` alone
   * decides what is selected; `seedOptions` only supplies labels. A string value
   * under `allowCustom` needs no seed and raises no DEV warning — there the
   * value is its own label, in the input and on the tag alike. The exception is
   * `queryFn` mode, where a pre-bound single value still needs a seed until the
   * server supplies its label. An option seen earlier outranks the seed: where
   * the same value means something else in another context (city `1` of another
   * country), remount the Combobox with `{#key country}`.
   */
  seedOptions?: ComboboxOption<T>[];
  /**
   * Show a clear button in place of the chevron while a value is selected. Clicking it
   * resets the value (`null`, or `[]` in multi mode); Escape only closes the list.
   * @default false
   * @summary A clear button that resets the value. Escape does not reset it.
   */
  clearable?: boolean;
  /** Disable the entire combobox. @default false */
  disabled?: boolean;
  /**
   * Focus the field as it mounts, and in a `Dialog` or `Drawer` as that opens.
   * The list stays closed until a click or a key.
   */
  autofocus?: boolean;
  /** Shared `name` for a hidden input for native form submission. In multi-select mode one hidden input is emitted per selected value. */
  name?: string;
  /** Text displayed when the filter produces no matches. Without one: "No results found", in the active locale. */
  noResultsText?: string;
  /**
   * Controls the open state of the listbox. Supports `bind:open`. A click or Tab
   * into the field opens it, `focus()` from code does not: set `open` as well
   * where it should.
   * @default false
   */
  open?: boolean;
  /**
   * Fires when the listbox opens or closes from user interaction (a click or
   * Tab into the field, typing, chevron toggle, selection, Escape, Tab-out,
   * outside click). Receives the new open state — use it e.g. to lazy-load
   * options on first open. Not called when the consumer writes `bind:open`
   * directly.
   */
  onOpenChange?: (open: boolean) => void;
  /** Custom option renderer. Receives the option and whether it is selected. */
  customOption?: Snippet<[ComboboxOption<T>, boolean]>;

  // ── Dismiss behavior ─────────────────────────────────
  /**
   * Whether the listbox closes on Escape key. Default `true`.
   * Set to `false` for inline contexts where Escape should be intercepted
   * by an outer widget (e.g. a row editor that wants to revert on Escape).
   */
  closeOnEscape?: boolean;
  /**
   * Whether the listbox closes on outside click, and when focus moves to
   * another element without a key. Default `true`. Set to `false` to pin the
   * listbox open while the consumer manages dismissal explicitly. Tab closes
   * it either way.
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
   * Micro-interaction preset applied to the search input (the
   * `role="combobox"` element). Only applies while not disabled.
   * @default 'none'
   */
  mint?: MintProp;
  /** Extra classes merged onto the root wrapper element. */
  class?: string;
  /** Remove all default tv() classes — only user-provided classes apply. @default false */
  unstyled?: boolean;
  /** Per-slot class overrides merged with tv() styles. Slots: base | label | requiredMark |
   *  inputWrapper | input | message | helper | listbox | option | optionActive | optionSelected |
   *  optionHint | optionCheck | group | groupLabel | loading | noResults | clear | chevron |
   *  control | search | tag | tagLabel | tagRemove */
  slotClasses?: Partial<Record<ComboboxSlots, string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Combobox: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;
  /** Deterministic HTML `id` for the component. Auto-generated when omitted. */
  id?: string;
}

/**
 * Single-select arm (the default). `value` is `T | null`, and `onValueChange`
 * receives the new value or `null` on clear. Selecting an option closes the
 * listbox and mirrors the picked label back into the input.
 */
export interface ComboboxSingleProps<T extends SelectValue = string> extends ComboboxBaseProps<T> {
  /**
   * Whether several options can be picked. By default it is one, and `value` is
   * that one or `null`.
   */
  multiple?: false;
  /** Currently selected value. Supports `bind:value` for two-way binding. @default null */
  value?: T | null;
  /** Fires after the selected value changes. Receives the new value or `null` on clear. */
  onValueChange?: (value: T | null) => void;
  /**
   * A SvelteKit remote form field to post the choice to (`form.fields.city`).
   * Single choice takes a string field: the hidden input takes the field's name
   * and posts the value (a custom one under `allowCustom` included), `""` while
   * nothing is selected. With `multiple` it takes a string-array field: one
   * hidden input per value carries the field's name, so the server receives a
   * `string[]`, and an empty selection posts nothing, which the server receives
   * as `undefined` (give the schema a default of `[]`). `error` defaults to the
   * field's first issue message; an explicit `error` wins, `""` included. The
   * hidden input fires `input` and `change` for what the user picks and
   * `focusout` when focus leaves, so `value()`, `dirty()` and `touched()` follow
   * and a form can validate in `oninput` or `onchange`. A change from your code
   * goes to the field's `set()` without an event; a `set()` from your code does
   * not reach the Combobox, so write `value` instead. With `field` set, `name`
   * is ignored, with a warning in development.
   */
  field?: RemoteSelectField;

  // Multi-only props are declared `never` here so the discriminated union keeps
  // a uniform key set (the arms differ only in type) — without this TypeScript
  // stops treating it as a clean discriminated union and the destructured
  // `value` collapses to an unwritable intersection type.
  /** Disallowed in single mode — only relevant for multi-select. */
  maxItems?: never;
  /** Disallowed in single mode — only relevant for multi-select. */
  onRemoveTag?: never;
  /** Disallowed in single mode — only relevant for multi-select. */
  customTag?: never;
}

/**
 * Multi-select arm. `value` is an array of the selected values, rendered as
 * removable tag chips below the search input. Selecting an option adds a tag and
 * keeps the listbox open so several picks flow without re-opening; the search
 * query is cleared after each pick. Backspace on an empty query removes the last
 * tag.
 */
export interface ComboboxMultipleProps<T extends SelectValue = string>
  extends ComboboxBaseProps<T> {
  /** Several options can be picked, and `value` is a list. */
  multiple: true;
  /** Currently selected values. Supports `bind:value`. @default [] */
  value?: T[];
  /** Fires after the selection changes. Receives the new array. */
  onValueChange?: (value: T[]) => void;
  // The single arm's text again: the generated docs keep one arm's JSDoc per prop name.
  /**
   * A SvelteKit remote form field to post the choice to (`form.fields.city`).
   * Single choice takes a string field: the hidden input takes the field's name
   * and posts the value (a custom one under `allowCustom` included), `""` while
   * nothing is selected. With `multiple` it takes a string-array field: one
   * hidden input per value carries the field's name, so the server receives a
   * `string[]`, and an empty selection posts nothing, which the server receives
   * as `undefined` (give the schema a default of `[]`). `error` defaults to the
   * field's first issue message; an explicit `error` wins, `""` included. The
   * hidden input fires `input` and `change` for what the user picks and
   * `focusout` when focus leaves, so `value()`, `dirty()` and `touched()` follow
   * and a form can validate in `oninput` or `onchange`. An empty selection has no
   * input to leave, so `touched()` stays `false` with it. A change from your code
   * goes to the field's `set()` without an event; a `set()` from your code does
   * not reach the Combobox, so write `value` instead. With `field` set, `name`
   * is ignored, with a warning in development.
   */
  field?: RemoteMultiSelectField;
  /**
   * Cap the number of selected values. Once reached, options that aren't already
   * selected become non-selectable (and are skipped by keyboard navigation) until
   * a tag is removed; already-selected options can still be toggled off.
   */
  maxItems?: number;
  /**
   * Fires when a single value is removed from the selection — via the tag's
   * remove button, Backspace on an empty query, or toggling a selected option
   * off. Receives the removed value. `onValueChange` fires alongside it with the
   * resulting array; use `onRemoveTag` for per-tag side effects (analytics, exit
   * animations). Note: the bulk clear button does NOT fire this per tag — it
   * signals through `onValueChange([])` only.
   */
  onRemoveTag?: (value: T) => void;
  /**
   * Custom tag renderer replacing the default chip. Receives the selected option
   * and a `remove` callback — call it to drop the tag (fires `onRemoveTag` +
   * `onValueChange`). Use it to render a `<Badge>` or any bespoke chip.
   *
   * Positional args: `(option, remove)`.
   */
  customTag?: Snippet<[ComboboxOption<T>, () => void]>;
}

/**
 * @summary Type to filter, then pick — a searchable list for when the options are many.
 * @description Searchable menu (autocomplete) combining a text input with a
 * filterable option list. Implements the ARIA combobox pattern with keyboard
 * navigation, custom filtering, and two-way bindable state. Single-select by
 * default; pass `multiple` for an array-bound multi-select that renders picks as
 * removable tag chips.
 * Where the main pointer is a finger, the field is at least 44 px high (`--blocks-touch-target-min`),
 * unless a `min-h-*` in `slotClasses.input` (`control` with `multiple`) says otherwise;
 * `bare` keeps no height of its own, and the options keep theirs.
 *
 * @tag form
 * @related Select
 * @related Input
 * @related Menu
 *
 * @example
 * ```svelte
 * <Combobox
 *   options={[
 *     { label: 'Apple', value: 'apple' },
 *     { label: 'Banana', value: 'banana' },
 *     { label: 'Cherry', value: 'cherry' }
 *   ]}
 *   bind:value={selected}
 *   placeholder="Search fruit…"
 * />
 * ```
 *
 * @example Numeric IDs — the generic value type keeps `value` typed as `number`
 * ```svelte
 * <Combobox
 *   options={tenants.map((t) => ({ label: t.name, value: t.id }))}
 *   bind:value={tenantId}
 * />
 * ```
 *
 * @example Multi-select with removable tags
 * ```svelte
 * <Combobox
 *   options={skills}
 *   multiple
 *   bind:value={selectedSkills}
 *   maxItems={5}
 *   placeholder="Add skills…"
 * />
 * ```
 *
 * @example Grouped options — filtering hides empty groups automatically
 * ```svelte
 * <Combobox
 *   groups={[
 *     { label: 'Fruit', options: [{ label: 'Apple', value: 'apple' }] },
 *     { label: 'Veg', options: [{ label: 'Carrot', value: 'carrot' }] }
 *   ]}
 *   bind:value={food}
 * />
 * ```
 *
 * @example Suggestions, not a closed list — `allowCustom` keeps what was typed
 * ```svelte
 * <Combobox
 *   label="Venue"
 *   options={venues}
 *   bind:value={venue}
 *   allowCustom
 *   clearable
 *   placeholder="Search or type a venue…"
 * />
 * ```
 */
export type ComboboxProps<T extends SelectValue = string> =
  ComboboxSingleProps<T> | ComboboxMultipleProps<T>;

/** Backwards-compatible alias for {@link ComboboxOption} (legacy name). */
export type ComboboxOptionType<T extends SelectValue = string> = ComboboxOption<T>;

export { default as Combobox } from './Combobox.svelte';
export { type ComboboxVariants, comboboxVariants } from './combobox.variants';
