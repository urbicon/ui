import type { DateCategory, DateRange } from '#lib/internal/date-grid/index.js';

/**
 * Categories and ranges are the date surfaces' SHARED vocabulary, defined once
 * in `internal/date-grid/date-grid.types.ts` and re-exported by every surface
 * that speaks it (#191). Until 2026-08-12 Calendar owned a
 * `CalendarEventCategory` and a `DateRange` of its own, and ResourceTimeline a
 * shape-identical `TimelineCategory` — a consumer moving categories between the
 * two mapped a type onto itself.
 *
 * `CalendarEventCategory.icon?: Snippet` did not survive the merge: nothing
 * ever rendered it, in either surface's legend, so it was decorative config the
 * component silently ignored. Compose your own legend (the `CalendarLegend`
 * sub-component, or ResourceTimeline's `legend` snippet) when you want icons.
 */
export type { DateCategory, DateRange };

/** A single calendar event/appointment. */
export interface CalendarEvent {
  /**
   * What names the event. Events that share one, as merged feeds can hand them over, are
   * all shown. To find the one a callback passes, give each a key of its own in `meta`:
   * an occurrence of a recurring event is a copy with another `id`, and keeps the `meta`.
   */
  id: string;
  /** Event title. */
  title: string;
  /** Start date/time. */
  start: Date;
  /**
   * End date/time. An all-day event includes the day `end` falls on. A timed one
   * (`allDay: false`) ends at the instant: at 00:00 it is over with the day before.
   *
   * A timed event with no `end`, or with one equal to `start`, is shown as a point
   * in time: the hour grid draws it one hour tall. An `end` before `start` is
   * ignored, for an all-day event too, and warns in DEV unless that all-day event
   * ends on the day it starts.
   */
  end?: Date;
  /**
   * Whether this is an all-day event. An explicit `false` is what marks an
   * event as happening AT a time: it then lands on the week/day time grid, and
   * the list-based views (agenda, month event list) print its clock time ahead
   * of the title and sort it after the day's all-day events.
   *
   * A timed event spanning several days states one time per row, the one that
   * is true for that day: `start` on its first day, "until <end>" on its last,
   * and nothing on the days in between — those rows carry the "Day 2 of 3" badge
   * instead.
   * @default true
   */
  allDay?: boolean;
  /** Category ID linking to a {@link DateCategory} in `categories`. */
  categoryId?: string;
  /** Optional description or status text. */
  description?: string;
  /** Optional secondary helper text. */
  helperText?: string;
  /** Arbitrary metadata for consumer use. */
  meta?: Record<string, unknown>;
  /** Recurrence rule for repeating events. */
  recurrence?: RecurrenceRule;
}

/**
 * Recurrence rule for repeating events. `start` anchors it: no occurrence is
 * earlier, and `start` itself is one only if the rule names its day.
 *
 * Every occurrence keeps the event's clock times and the number of days between
 * them, across a clock change too: a 22:00–06:00 shift always ends at 06:00.
 */
export interface RecurrenceRule {
  /** How often the event repeats. */
  frequency: 'daily' | 'weekly' | 'monthly' | 'yearly';
  /**
   * Repeat every N periods, counted from the one `start` is in (e.g. 2 = every 2
   * weeks). A week here runs from Monday to Sunday (RFC 5545), whatever the
   * calendar's `weekStartsOn` is. So `{ weekly, interval: 2, byDay: [6, 0] }` is
   * every other weekend, and a `start` on a Sunday is in the week that ends that
   * day: `byDay: [1]` with `interval: 2` then begins on the Monday 8 days later.
   * @default 1
   */
  interval?: number;
  /**
   * Weekdays the rule applies to — 0=Sun, 1=Mon, ..., 6=Sat. `7` is read as
   * Sunday and warns in DEV; any other value outside the range matches no day at
   * all and warns too. An empty array reads as "no restriction", not "exclude
   * everything".
   *
   * Its meaning depends on `frequency`, following RFC 5545:
   * - `weekly` — GENERATES one occurrence per listed day, in every interval-th
   *   week. `{ weekly, interval: 2, byDay: [1,2,3,4,5] }` = weekdays of every
   *   other week.
   * - `daily` — FILTERS the days the rule would otherwise produce.
   *   `{ daily, interval: 2, byDay: [1,2,3,4,5] }` = every other day, but only
   *   when it falls on a weekday.
   *
   * The two are not interchangeable once `interval` is involved.
   *
   * Only the occurrence's START day is tested, so on a multi-day event a
   * weekday-only rule still draws across the weekend. Read by `daily` and
   * `weekly` only; `monthly` uses `byMonthDay`, `yearly` repeats the start date.
   */
  byDay?: number[];
  /**
   * Specific day(s) of month, 1-31; without it, the day of `start`. Read by
   * `monthly` only. A month that does not have the day is skipped, so `[31]` names
   * seven days a year. `yearly` skips the same way: an event on 29 February is
   * shown in leap years.
   */
  byMonthDay?: number[];
  /** End date — recurrence stops after this date (inclusive). */
  until?: Date;
  /**
   * Maximum number of occurrences the series yields. Days removed by `byDay` or
   * `exceptions`, and days a month does not have, are not occurrences and do not
   * count against it — `{ daily, count: 3, byDay: [1..5] }` starting on a Sunday
   * yields the following Mon/Tue/Wed. The original start date counts when it is
   * itself an occurrence.
   */
  count?: number;
  /** Exception dates where the event does NOT occur. */
  exceptions?: Date[];
}

/** Selection value depending on selection mode. */
export type CalendarSelection = Date | DateRange | Date[];

/** Context passed to custom dayCell snippets. */
export interface DayCellContext {
  date: Date;
  events: CalendarEvent[];
  isToday: boolean;
  isSelected: boolean;
  isDisabled: boolean;
  isOutsideMonth: boolean;
  isFocused: boolean;
}

/** Metadata for a multi-day event on a specific date. */
export interface EventDayInfo {
  event: CalendarEvent;
  /** 0-based index: which day of the multi-day event this is. */
  dayIndex: number;
  /** Total duration in days. 1 for single-day events. */
  totalDays: number;
  /** Whether this date is the start of the event. */
  isStart: boolean;
  /** Whether this date is the end of the event. */
  isEnd: boolean;
}

/** Context passed to custom eventItem snippets. */
export interface EventItemContext {
  event: CalendarEvent;
  category?: DateCategory;
  /** 0-based index: which day of the multi-day event (only set for multi-day). */
  dayIndex?: number;
  /** Total duration in days (only set for multi-day, > 1). */
  totalDays?: number;
  /** Whether this date is the start of the event. */
  isStart?: boolean;
  /** Whether this date is the end of the event. */
  isEnd?: boolean;
}

/** A single time slot in the time grid. */
export interface TimeSlot {
  hour: number;
  minute: number;
  label: string;
}

/** A positioned event in the time grid. */
export interface PositionedEvent {
  event: CalendarEvent;
  /** Top offset as percentage of grid height. */
  top: number;
  /** Height as percentage of grid height. */
  height: number;
  /** Column index when events overlap (0-based). */
  column: number;
  /** Total number of overlapping columns. */
  totalColumns: number;
}

/** A segment of a multi-day event bar rendered within one week row. */
export interface MultiDayBarSegment<E = CalendarEvent> {
  /** The event this is a segment of. */
  event: E;
  /** 0-based start column in the 7-column grid. */
  startCol: number;
  /** Number of columns this segment spans. */
  spanCols: number;
  /** Whether this is the first visual segment of the event. */
  isFirstSegment: boolean;
  /** Whether this is the last visual segment of the event. */
  isLastSegment: boolean;
  /** Vertical row index for stacking (0, 1, 2, ...). */
  row: number;
}

/** Available view modes for the calendar. */
export type CalendarViewMode = 'month' | 'year' | 'week' | 'day' | 'agenda';

/** Context passed to custom header snippets. */
export interface HeaderContext {
  view: CalendarViewMode;
  month: number;
  year: number;
  title: string;
  navigate: (delta: number) => void;
  navigateMonth: (delta: number) => void;
  goToToday: () => void;
  canGoBack: boolean;
  canGoForward: boolean;
  /** Whether today is within `[minDate, maxDate]`; gate a custom Today control on it. */
  canGoToToday: boolean;
}
