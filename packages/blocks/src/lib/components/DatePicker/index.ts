import type { HTMLAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { MonthIndex, WeekdayIndex } from '#lib/utils/date.js';
import type { RemoteTextField } from '#lib/utils/remote-field.svelte.js';
import type { DateRange } from '../Calendar/calendar.types';
import type { DateFormatOptions } from './datepicker.engine';
import type { DatePickerSlots } from './datepicker.variants';

// ─── DatePickerProps ─────────────────────────────────────────

/**
 * @summary A date field with a calendar to pick from.
 * @description An input with a calendar popup for a single date, picked or typed: in the display
 * format, the numeric one of the `locale`, or as `YYYY-MM-DD`. `minDate`, `maxDate` and
 * `isDateDisabled` hold for both: a typed day they exclude is refused.
 *
 * The `value` prop accepts either a `Date` or an ISO timestamp string —
 * useful when surrounding state is hydrated from JSON or a SQL driver
 * that serialises timestamps as strings. `onValueChange` always reports
 * back a `Date` (or `undefined`); use `toDateInputValue` from
 * `@urbicon-ui/blocks` to project it back into a string state.
 * @tag form
 * @synonym date input
 * @related DateRangePicker
 * @related Calendar
 * @related Input
 *
 * @example
 * ```svelte
 * <DatePicker
 *   bind:value={selectedDate}
 *   label="Date of birth"
 *   placeholder="Select a date"
 *   locale="en-US"
 *   clearable
 * />
 * ```
 *
 * @example ISO string state (e.g. from JSON / Drizzle timestamp)
 * ```svelte
 * <script>
 *   import { DatePicker, toDateInputValue } from '@urbicon-ui/blocks';
 *   let isoDate = $state('2026-04-22T08:00:00Z');
 * </script>
 * <DatePicker
 *   value={isoDate}
 *   onValueChange={(d) => (isoDate = toDateInputValue(d))}
 *   label="Period start"
 * />
 * ```
 *
 * @example Weekends and holidays closed — a list becomes a `Set` of `toIso` keys
 * ```svelte
 * <script lang="ts">
 *   import { toIso } from '@urbicon-ui/blocks/date';
 *
 *   const holidays = new Set([new Date(2026, 11, 24), new Date(2026, 11, 25)].map(toIso));
 * </script>
 *
 * <DatePicker
 *   bind:value={deadline}
 *   label="Deadline"
 *   minDate={new Date()}
 *   maxDate={new Date(2026, 11, 31)}
 *   isDateDisabled={(d) => holidays.has(toIso(d)) || d.getDay() === 0 || d.getDay() === 6}
 *   required
 *   error={deadlineError}
 * />
 * ```
 */
export interface DatePickerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /**
   * Currently selected date. Supports bind:value.
   * Accepts a `Date`, an ISO timestamp string, or `null` / `undefined`.
   * Internally coerced to a `Date`; the picker emits `Date` instances
   * via {@link DatePickerProps.onValueChange}. When both `bind:value` and
   * `onValueChange` are wired, both fire on every user-driven change —
   * pick one to drive side-effects (saves, analytics) to avoid duplicates.
   * Typing or picking the day the value already falls on is no change: it
   * keeps its time of day. A reset of the surrounding form (Kit's default after a successful remote
   * form submit) keeps it and discards a typed date not yet committed; to
   * clear the picker on reset, set `value` from the form's `onreset`.
   */
  value?: Date | string | null;

  // === Display ===
  /** Label above the input. */
  label?: string;
  /** Placeholder when no date is selected. */
  placeholder?: string;
  /**
   * Intl.DateTimeFormat options for the displayed date, always in the Gregorian
   * calendar. A typed date is read in this format, spelled-out months included,
   * in the locale's numeric one, or as `YYYY-MM-DD`; with a weekday in the
   * format, only in the latter two.
   */
  displayFormat?: DateFormatOptions;

  // === Validation ===
  /** Error message shown below the input. */
  error?: string;
  /** Helper text shown below the input. */
  helper?: string;
  /** Mark input as required. @default false */
  required?: boolean;

  // === Behavior ===
  /** Allow clearing the selected date. @default true */
  clearable?: boolean;
  /** Close popover after selecting a date. @default true */
  closeOnSelect?: boolean;

  // ── Dismiss behavior ─────────────────────────────────
  /** Whether the popover closes on Escape key. @default true */
  closeOnEscape?: boolean;
  /** Whether the popover closes on outside click. @default true */
  closeOnClickOutside?: boolean;
  /**
   * Fires after Escape closes the popover. Notification only — does NOT
   * govern whether close happens. That is controlled by `closeOnEscape`.
   */
  onEscape?: () => void;
  /**
   * Fires after an outside click closes the popover. Notification only —
   * does NOT govern whether close happens. That is controlled by
   * `closeOnClickOutside`.
   */
  onClickOutside?: () => void;

  // === Calendar passthrough ===
  /**
   * BCP 47 locale tag for date formatting — month names, weekday names and the
   * header title. Defaults to `'auto'`, which follows the active
   * `<I18nProvider>` locale, so an app that already declares its language does
   * not have to repeat it here. SSR-safe: the locale comes from context, so the
   * server and the client resolve the same tag (`Intl` with `undefined` would
   * follow the runtime and disagree across hydration). Falls back to the base
   * locale (`en`) when no provider is mounted. Pass an explicit tag
   * (e.g. `'de-DE'`, `'ja-JP'`) to override.
   * @default 'auto'
   * @summary Which language the month and weekday names are rendered in.
   */
  locale?: string;
  /** First day of the week. 0 = Sunday, 1 = Monday. @default 1 */
  weekStartsOn?: WeekdayIndex;
  /** Show ISO week numbers. @default false */
  showWeekNumbers?: boolean;
  /** Show days from adjacent months. @default true */
  showOutsideDays?: boolean;
  /**
   * Always show 6 week rows, so the overlay keeps its height while paging
   * months. Set `false` to let it shrink to 4 or 5 rows.
   * @default true
   */
  fixedWeeks?: boolean;
  /** Earliest selectable date. */
  minDate?: Date;
  /** Latest selectable date. */
  maxDate?: Date;
  /**
   * Disables every day it returns `true` for, on top of `minDate`/`maxDate` — the one way
   * to disable single days, whether a rule (weekends) or a list (holidays). The calendar
   * cannot pick a disabled day, though its arrow keys land on it, and a typed one is
   * rejected as out of range when it is committed. It receives a `Date` of its own for
   * each day — read only its calendar day. It runs again when `$state` it reads changes.
   * Compare calendar days, not `Date` objects (`list.includes(d)` matches nothing): keep a
   * list as a `Set` of `toIso` keys from `@urbicon-ui/blocks/date` and pass
   * `(d) => blocked.has(toIso(d))`. It must not throw; the calendar does not catch it.
   * While the list is loading, disable every day rather than none: a typed date that was
   * refused is taken as soon as it is allowed, and stays when it is disabled again.
   */
  isDateDisabled?: (date: Date) => boolean;

  // === Variants ===
  /** Visual style of the calendar popup. @default 'default' */
  calendarVariant?: 'default' | 'bordered' | 'ghost';
  /** Input variant. @default 'outlined' */
  inputVariant?: 'outlined' | 'filled' | 'ghost' | 'underline';
  /** Component size. @default 'md' */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';

  // === Callbacks ===
  /**
   * Fires when the selected date changes. A typed date refused as outside the
   * allowed ones is taken, and reported here, once `minDate`, `maxDate` or
   * `isDateDisabled` changes to allow it, or once the picker is enabled again.
   * To discard it from your code, reset the form or remount the picker: writing
   * the `value` it already has changes nothing. Change limits in the form's
   * `onreset`, not in a reset button's `onclick`, which runs before the reset.
   */
  onValueChange?: (value: Date | undefined) => void;
  /** Fires when the popover opens or closes. */
  onOpenChange?: (open: boolean) => void;

  // === Standard ===
  /** Disable the entire picker. @default false */
  disabled?: boolean;
  /**
   * Micro-interaction preset forwarded to the inner Input.
   * @default 'none'
   */
  mint?: MintProp;
  /** Extra classes merged onto the positioning wrapper, the `base` slot. */
  class?: string;
  /** Strip the default tv() classes of the wrapper AND of the Input, Popover and Calendar it renders; `slotClasses` and `class` then stand alone. */
  unstyled?: boolean;
  /**
   * Per-slot class overrides. `base` is the positioning wrapper the field and
   * the popover anchor sit in, `iconButton` the clear / open-calendar buttons
   * in the field's right-icon area. The field itself is an `Input` and the
   * overlay a `Calendar`; restyle those under their own names.
   */
  slotClasses?: Partial<Record<DatePickerSlots, string>>;
  /** Apply a named preset registered on `<BlocksProvider>`. */
  preset?: string;
  /** Default month shown when the picker opens without a value. `0`–`11`. */
  defaultMonth?: MonthIndex;
  /** Default year shown when the picker opens without a value. */
  defaultYear?: number;

  // === Form integration ===
  /**
   * Shared `name` for native form submission. When set, a hidden input
   * is rendered carrying the serialized date — matching what the user
   * picked, so the visible input's locale-formatted display string is
   * never submitted instead.
   *
   * Empty / unset values submit as `""` so the field still appears in
   * the FormData payload. Typed text that was refused, as no date or as one
   * outside the allowed dates, makes the field invalid, so the browser holds
   * the submit back; a form with `novalidate` submits `""` for it. `value`
   * keeps the last date taken.
   */
  name?: string;

  /**
   * A SvelteKit remote form field to post the date to (`form.fields.due`), for a
   * schema that types the date as a string. The hidden input takes the field's
   * name and posts what {@link DatePickerProps.valueFormat} writes, an empty
   * field as `""`. `error` defaults to the field's first issue message, below a
   * parse error of the typed text; an explicit `error` wins, `""` included. The
   * hidden input fires `input` and `change` for what the user picks or types and
   * `focusout` when focus leaves, so `value()`, `dirty()` and `touched()` follow
   * and a form can validate in `oninput` or `onchange`. A change from your code
   * goes to the field's `set()` without an event; a `set()` from your code does
   * not reach the picker, so write `value` instead. Give `value` a state of its
   * own, not `field.value()`: refused text sets the field to `""`, which would
   * come back as an empty `value` and take the text and its message with it. A
   * form reset keeps the date, so Kit's reset after a successful submit reads it
   * back into `value()`. With `field` set, `name` is ignored, with a warning in
   * development.
   */
  field?: RemoteTextField;

  /**
   * Format used to serialise the date for the hidden form input.
   * - `'date'` (default): `YYYY-MM-DD` in the local timezone — matches
   *   the native `<input type="date">` payload and Zod schemas like
   *   `z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((v) => new Date(v))`.
   * - `'iso'`: full ISO-8601 with `Z` suffix (UTC). Use this when the
   *   downstream schema expects a parseable timestamp string (e.g. a
   *   Drizzle `timestamp({ withTimezone: true, mode: 'date' })` column).
   *
   * Only relevant when {@link DatePickerProps.name} or {@link DatePickerProps.field} is set.
   * @default 'date'
   */
  valueFormat?: 'date' | 'iso';
}

// ─── DateRangePickerProps ────────────────────────────────────

/**
 * @summary From and to, in two clicks on one calendar.
 * @description A date range in one input with a calendar popup: a start and an end, picked with
 * two clicks or typed. A form gets both through hidden inputs, `{name}_start` and `{name}_end`.
 * The two ends keep to `minDate`, `maxDate` and `isDateDisabled`; the days between them may be
 * disabled ones. For a single date use `DatePicker`.
 * @tag form
 * @related DatePicker
 * @related Calendar
 * @standalone
 *
 * @example Booked nights closed — a list becomes a `Set` of `toIso` keys
 * ```svelte
 * <script lang="ts">
 *   import { toIso } from '@urbicon-ui/blocks/date';
 *
 *   const booked = new Set([new Date(2026, 6, 10), new Date(2026, 6, 11)].map(toIso));
 * </script>
 *
 * <DateRangePicker
 *   bind:value={stay}
 *   label="Check-in / check-out"
 *   isDateDisabled={(d) => booked.has(toIso(d))}
 * />
 * ```
 */
export interface DateRangePickerProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /**
   * Currently selected date range. Supports bind:value. A reset of the
   * surrounding form (Kit's default after a successful remote form submit)
   * keeps it and discards a typed range not yet committed; to clear the picker
   * on reset, set `value` from the form's `onreset`.
   */
  value?: DateRange;

  // === Display ===
  /** Label above the input. */
  label?: string;
  /** Placeholder when no range is selected. */
  placeholder?: string;
  /**
   * Intl.DateTimeFormat options for displayed dates, always in the Gregorian
   * calendar. A typed range is read in this format, spelled-out months included,
   * in the locale's numeric one, or as `YYYY-MM-DD`; with a weekday in the
   * format, only in the latter two.
   */
  displayFormat?: DateFormatOptions;

  // === Validation ===
  /**
   * Error message shown below the input. While set, it takes the place of the
   * picker's own message for a range it cannot parse or that falls outside the
   * allowed dates.
   */
  error?: string;
  /** Helper text shown below the input. */
  helper?: string;
  /**
   * Mark input as required: the label gets an asterisk and the text field the
   * native `required` attribute.
   * @default false
   */
  required?: boolean;

  // === Behavior ===
  /**
   * Allow clearing the selected range: a clear button appears in the field
   * while it holds a range.
   * @default true
   */
  clearable?: boolean;
  /** Close popover after selecting both dates. @default true */
  closeOnSelect?: boolean;

  // ── Dismiss behavior ─────────────────────────────────
  /** Whether the popover closes on Escape key. @default true */
  closeOnEscape?: boolean;
  /** Whether the popover closes on outside click. @default true */
  closeOnClickOutside?: boolean;
  /** Notification only — does NOT govern close behavior. */
  onEscape?: () => void;
  /** Notification only — does NOT govern close behavior. */
  onClickOutside?: () => void;

  // === Calendar passthrough ===
  /**
   * BCP 47 locale tag for date formatting — month names, weekday names and the
   * header title. Defaults to `'auto'`, which follows the active
   * `<I18nProvider>` locale, so an app that already declares its language does
   * not have to repeat it here. SSR-safe: the locale comes from context, so the
   * server and the client resolve the same tag (`Intl` with `undefined` would
   * follow the runtime and disagree across hydration). Falls back to the base
   * locale (`en`) when no provider is mounted. Pass an explicit tag
   * (e.g. `'de-DE'`, `'ja-JP'`) to override.
   * @default 'auto'
   * @summary Which language the month and weekday names are rendered in.
   */
  locale?: string;
  /** First day of the week. 0 = Sunday, 1 = Monday. @default 1 */
  weekStartsOn?: WeekdayIndex;
  /** Show ISO week numbers. @default false */
  showWeekNumbers?: boolean;
  /** Show days from adjacent months. @default true */
  showOutsideDays?: boolean;
  /**
   * Always show 6 week rows, so the overlay keeps its height while paging
   * months. Set `false` to let it shrink to 4 or 5 rows.
   * @default true
   */
  fixedWeeks?: boolean;
  /** Earliest selectable date. */
  minDate?: Date;
  /** Latest selectable date. */
  maxDate?: Date;
  /**
   * Disables every day it returns `true` for, on top of `minDate`/`maxDate` — the one way
   * to disable single days, whether a rule (weekends) or a list (holidays). Only a range's
   * two ends are checked: the calendar cannot start or end a range on a disabled day, and a
   * typed range with a disabled end is rejected as out of range, but a range may span
   * disabled days. It receives a `Date` of its own for each day — read only its calendar
   * day. It runs again when `$state` it reads changes. Compare calendar days, not `Date`
   * objects (`list.includes(d)` matches nothing): keep a list as a `Set` of `toIso` keys
   * from `@urbicon-ui/blocks/date` and pass `(d) => blocked.has(toIso(d))`. It must not
   * throw; the calendar does not catch it. While the list is loading, disable every day
   * rather than none: a typed range that was refused is taken as soon as it is allowed,
   * and stays when a day of it is disabled again.
   */
  isDateDisabled?: (date: Date) => boolean;

  // === Variants ===
  /** Visual style of the calendar popup. @default 'default' */
  calendarVariant?: 'default' | 'bordered' | 'ghost';
  /** Input variant. @default 'outlined' */
  inputVariant?: 'outlined' | 'filled' | 'ghost' | 'underline';
  /** Component size. @default 'md' */
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';

  // === Callbacks ===
  /**
   * Fires when the selected range changes. In the calendar the user clicks
   * twice, once for the start and once for the end, and it fires on the
   * second click, once the range is complete (start ≠ end). The intermediate
   * `{ start: d, end: d }` state after the first click is not reported; use
   * `bind:value` if you need it. A typed range refused as outside the allowed
   * dates is taken, and reported here, once `minDate`, `maxDate` or
   * `isDateDisabled` changes to allow it, or once the picker is enabled again.
   * To discard it from your code, reset the form or remount the picker: writing
   * the `value` it already has changes nothing. Change limits in the form's
   * `onreset`, not in a reset button's `onclick`, which runs before the reset.
   */
  onValueChange?: (value: DateRange | undefined) => void;
  /** Fires when the popover opens or closes. */
  onOpenChange?: (open: boolean) => void;

  // === Standard ===
  /** Disable the entire picker. @default false */
  disabled?: boolean;
  /**
   * Micro-interaction preset forwarded to the inner Input.
   * @default 'none'
   */
  mint?: MintProp;
  /** Extra classes merged onto the positioning wrapper, the `base` slot. */
  class?: string;
  /** Strip the default tv() classes of the wrapper AND of the Input, Popover and Calendar it renders; `slotClasses` and `class` then stand alone. */
  unstyled?: boolean;
  /**
   * Per-slot class overrides. `base` is the positioning wrapper the field and
   * the popover anchor sit in, `iconButton` the clear / open-calendar buttons
   * in the field's right-icon area. The field itself is an `Input` and the
   * overlay a `Calendar`; restyle those under their own names.
   */
  slotClasses?: Partial<Record<DatePickerSlots, string>>;
  /** Apply a named preset registered on `<BlocksProvider>`. */
  preset?: string;
  /** Default month shown when the picker opens without a value. `0`–`11`. */
  defaultMonth?: MonthIndex;
  /** Default year shown when the picker opens without a value. */
  defaultYear?: number;

  // === Form integration ===
  /**
   * Shared base `name` for native form submission. When set, two hidden
   * inputs are rendered — `{name}_start` and `{name}_end` — each
   * carrying the serialized date, so the visible input's locale-formatted
   * display string is never submitted instead.
   *
   * Empty range submits both halves as `""`. Typed text that was refused, as
   * no range or as one with an end outside the allowed dates, makes the field
   * invalid, so the browser holds the submit back; a form with `novalidate`
   * submits `""` for both halves. `value` keeps the last range taken.
   *
   * The `_start` / `_end` convention reflects the picker's domain language — date ranges read
   * naturally as start/end rather than min/max.
   */
  name?: string;

  /**
   * A SvelteKit remote form field for the range's start (`form.fields.from`),
   * for a schema that types it as a string. The start's hidden input takes the
   * field's name instead of `{name}_start` and posts what
   * {@link DateRangePickerProps.valueFormat} writes, an empty range as `""`.
   * `error` defaults to this field's first issue message, then
   * {@link DateRangePickerProps.endField}'s, both below a parse error of the
   * typed text; an explicit `error` wins, `""` included. The hidden input fires
   * `input` for what the user enters, and `change` and `focusout` when focus
   * leaves, so `value()`, `dirty()` and `touched()` follow and a form can
   * validate in `oninput` or `onchange`. A change from your code goes to the
   * field's `set()` without an event; a `set()` from your code does not reach
   * the picker, so write `value` instead. Give `value` a state of its own, not
   * one built from the fields' `value()`: refused text sets both fields to `""`,
   * which would come back as an empty `value` and take the text and its message
   * with it. A form reset keeps the range, so Kit's reset after a successful
   * submit reads both halves back into their fields' `value()`. With
   * `startField` set, `name` is ignored for the start, with a warning in
   * development.
   */
  startField?: RemoteTextField;

  /**
   * A SvelteKit remote form field for the range's end (`form.fields.to`), the
   * end half's {@link DateRangePickerProps.startField}: its hidden input
   * takes the field's name instead of `{name}_end`, and its first issue message
   * is the `error` when the start field has none.
   */
  endField?: RemoteTextField;

  /**
   * Format used to serialise both range halves for the hidden form inputs.
   * - `'date'` (default): `YYYY-MM-DD` in the local timezone — matches
   *   the native `<input type="date">` payload and Zod schemas like
   *   `z.string().regex(/^\d{4}-\d{2}-\d{2}$/).transform((v) => new Date(v))`.
   * - `'iso'`: full ISO-8601 with `Z` suffix (UTC). Use this when the
   *   downstream schema expects a parseable timestamp string (e.g. a
   *   Drizzle `timestamp({ withTimezone: true, mode: 'date' })` column).
   *
   * Only relevant when {@link DateRangePickerProps.name}, {@link DateRangePickerProps.startField} or {@link DateRangePickerProps.endField} is set.
   * @default 'date'
   */
  valueFormat?: 'date' | 'iso';
}

// ─── Preset type ─────────────────────────────────────────────

export interface DatePickerPreset {
  label: string;
  value: Date;
}

export interface DateRangePreset {
  label: string;
  value: DateRange;
}

// ─── Re-exports ──────────────────────────────────────────────

export type { DateRange } from '../Calendar/calendar.types';
export { default as DatePicker } from './DatePicker.svelte';
export { default as DateRangePicker } from './DateRangePicker.svelte';
export type { DateFormatOptions } from './datepicker.engine';
