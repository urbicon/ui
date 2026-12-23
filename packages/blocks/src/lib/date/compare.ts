/**
 * Date comparison predicates and time-stripping helpers.
 *
 * All functions operate on **local** calendar days (no UTC conversion), so a
 * `Date` constructed in the user's timezone compares the way they see it on a
 * wall calendar. Part of the Svelte-free, server-capable `@urbicon-ui/blocks/date`
 * layer.
 */

/** Strip the time component, returning local midnight of the same calendar day. */
export function stripTime(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Check whether two dates fall on the same calendar day (ignoring time). */
export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Check whether a date is a weekend day (Saturday or Sunday).
 *
 * Weekend is defined as Saturday + Sunday regardless of `weekStartsOn` — the
 * day a week is laid out from does not change which days are non-working. A
 * locale-specific weekend (e.g. Friday + Saturday) is intentionally out of
 * scope; add an explicit option if a consumer ever needs it.
 */
export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

/** Check whether a date falls within a range (inclusive on both ends, order-independent). */
export function isInRange(date: Date, start: Date, end: Date): boolean {
  const d = stripTime(date).getTime();
  const s = stripTime(start).getTime();
  const e = stripTime(end).getTime();
  return d >= Math.min(s, e) && d <= Math.max(s, e);
}

/**
 * Clamp a date into optional `[minDate, maxDate]` day boundaries — the
 * day-level sibling of `clampMonth`. Comparison is on calendar days (time is
 * stripped from both sides), so a date already inside the range is returned
 * unchanged (keeping its own time-of-day) while an out-of-range date snaps to
 * local midnight of the nearest boundary. Either bound may be omitted.
 */
export function clampDate(date: Date, minDate?: Date, maxDate?: Date): Date {
  const day = stripTime(date);
  if (minDate && day < stripTime(minDate)) return stripTime(minDate);
  if (maxDate && day > stripTime(maxDate)) return stripTime(maxDate);
  return date;
}

/** Check whether a date belongs to the given month and year. */
export function isInMonth(date: Date, month: number, year: number): boolean {
  return date.getMonth() === month && date.getFullYear() === year;
}

/** The length of a UTC day. A local one can be an hour shorter or longer. */
export const DAY_MS = 86_400_000;

/**
 * A calendar day as a whole number: consecutive days differ by exactly 1, however
 * long the clock makes them. Counted from the local date read as UTC, which has no
 * clock changes; {@link dayFromNumber} turns it back into a local `Date`.
 */
export function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
}

/** The start of the calendar day a {@link dayNumber} stands for, in local time. */
export function dayFromNumber(day: number): Date {
  const utc = new Date(day * DAY_MS);
  return new Date(utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate());
}

/**
 * DST-safe count of whole calendar days from `a` to `b`.
 * Positive when `b` is after `a`.
 */
export function daysBetween(a: Date, b: Date): number {
  return dayNumber(b) - dayNumber(a);
}

/**
 * The start of the calendar day after `date`: what a day-by-day walk steps with.
 *
 * Built from the date's parts, because carrying a `Date` forward does not work.
 * Where the clock moves at midnight (Chile, Egypt, Lebanon) one day a year starts
 * at 01:00, and `setDate` keeps that hour for every day after it, so the walk is
 * past its last day before it has listed it.
 */
export function nextDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}

/**
 * The last calendar day a timed span ending at `end` covers. An end at the very
 * start of a day (00:00) closes the day before, it does not open another one.
 */
export function lastDayBefore(end: Date): Date {
  return stripTime(new Date(end.getTime() - 1));
}
