/**
 * Date formatting and parsing utilities for DatePicker.
 * Uses native Intl.DateTimeFormat — no external dependencies.
 *
 * @internal Engine functions are an internal API of the DatePicker
 * component. They are exported for testing and re-use by sibling
 * components in this package but are not part of the public surface;
 * the supported entry points are the `DatePicker` and `DateRangePicker`
 * Svelte components themselves.
 */

import { toIso } from '#lib/date/index.js';
import type { DateRange } from '../Calendar/calendar.types';

export type DateFormatOptions = Intl.DateTimeFormatOptions;

const defaultFormat: DateFormatOptions = {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric'
};

/**
 * Text a picker was asked to commit and could not. `reason` is the key of the
 * message shown for it. `parsed` is what the text names where only the allowed
 * dates stand against it: those can change.
 */
export type RefusedText<Parsed> =
  | { text: string; reason: 'invalidDate' | 'invalidRange' }
  | { text: string; reason: 'outOfRange'; parsed: Parsed };

function isValid(date: Date): boolean {
  return !Number.isNaN(date.getTime());
}

/**
 * The one formatter behind the written text and the mask that reads it back.
 * Gregorian in every locale: `th`, `fa` and, depending on the ICU build, `ar-SA`
 * default to a calendar that counts other years or months than the grid and the
 * parser do.
 */
function dateFormatter(locale: string, options: DateFormatOptions): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat(locale, { ...options, calendar: 'gregory' });
}

/**
 * The locale tag with the calendar the field writes in, for the `Calendar` below
 * it: untagged, its header under `th` would read 2569 beside a field that reads
 * 2026.
 */
export function gregorianLocale(locale: string): string {
  try {
    return new Intl.Locale(locale, { calendar: 'gregory' }).toString();
  } catch {
    // Not a BCP 47 tag; `Intl` reports it where the tag is formatted with.
    return locale;
  }
}

/**
 * Format a Date as a locale-aware string. Guards Invalid Date and Intl
 * errors with logging instead of silent fallback.
 */
export function formatDateInput(date: Date, locale: string, options?: DateFormatOptions): string {
  if (!isValid(date)) {
    console.warn('[DatePicker] formatDateInput received Invalid Date', { date, locale });
    return '';
  }
  try {
    return dateFormatter(locale, options ?? defaultFormat).format(date);
  } catch (err) {
    console.warn('[DatePicker] Intl.DateTimeFormat failed — falling back to ISO', {
      locale,
      options,
      err
    });
    return toIso(date);
  }
}

/**
 * Format a date range. Deliberately concatenates the two halves with a
 * fixed " – " (U+2013, en-dash with spaces) separator instead of
 * `Intl.DateTimeFormat#formatRange`. The native API would collapse
 * shared components (year/month) and break round-trip parsing — the
 * range "Mar 15 – 22, 2026" cannot be split back into two valid dates
 * because the first half has no year. The fixed separator keeps
 * `formatDateRangeInput` and `parseDateRangeInput` symmetric.
 */
export function formatDateRangeInput(
  start: Date,
  end: Date,
  locale: string,
  options?: DateFormatOptions
): string {
  if (!isValid(start) || !isValid(end)) {
    console.warn('[DatePicker] formatDateRangeInput received Invalid Date', { start, end, locale });
    return '';
  }
  const fmt = options ?? defaultFormat;
  const s = formatDateInput(start, locale, fmt);
  const e = formatDateInput(end, locale, fmt);
  if (!s || !e) return '';
  return `${s} – ${e}`;
}

type DateField = 'year' | 'month' | 'day';

interface LocaleMask {
  pattern: RegExp;
  /** What each capture group of `pattern` holds. */
  fields: DateField[];
  /** January to December as the mask writes them, `null` where it writes a number. */
  monthNames: string[] | null;
}

const BIDI_CONTROLS = /\p{Bidi_Control}/gu;

function buildLocaleMask(locale: string, options: DateFormatOptions): LocaleMask | null {
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = dateFormatter(locale, options);
  } catch (err) {
    console.warn('[DatePicker] buildLocaleMask failed to construct Intl formatter', {
      locale,
      options,
      err
    });
    return null;
  }
  const partsOf = (month: number) =>
    formatter
      .formatToParts(new Date(2024, month, 5))
      .map(({ type, value }) => ({ type, value: value.replace(BIDI_CONTROLS, '') }));

  const parts = partsOf(0);
  const fields: DateField[] = [];
  let monthNames: LocaleMask['monthNames'] = null;
  let pattern = '^\\s*';
  for (const [i, { type, value }] of parts.entries()) {
    if (type === 'day') {
      pattern += '(\\p{Nd}{1,2})';
      fields.push(type);
    } else if (type === 'month') {
      if (/^\p{Nd}+$/u.test(value)) {
        pattern += '(\\p{Nd}{1,2})';
      } else {
        pattern += '(.+?)';
        monthNames = Array.from(
          { length: 12 },
          (_, month) => partsOf(month).find((part) => part.type === 'month')?.value ?? ''
        );
      }
      fields.push(type);
    } else if (type === 'year') {
      pattern += '(\\p{Nd}{4}|\\p{Nd}{2})';
      fields.push(type);
    } else if (type === 'literal') {
      const literal = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
      // What ends the mask separates nothing (`15.03.2026 г.`), so a hand may leave it out.
      pattern += i === parts.length - 1 ? `(?:${literal})?` : literal;
    } else {
      return null;
    }
  }
  if (fields.length !== 3) return null;
  return { pattern: new RegExp(`${pattern}\\s*$`, 'u'), fields, monthNames };
}

/**
 * The number a run of decimal digits spells, in any script. `Number('٣')` is
 * `NaN`; Unicode assigns the digits of every script as ten consecutive code
 * points from zero up, so a digit's value is its distance from the start of the
 * run it sits in, modulo ten.
 */
function parseUnicodeDigits(digits: string): number {
  let result = 0;
  for (const digit of digits) {
    const codePoint = digit.codePointAt(0) ?? 0;
    let start = codePoint;
    while (/\p{Nd}/u.test(String.fromCodePoint(start - 1))) start -= 1;
    result = result * 10 + ((codePoint - start) % 10);
  }
  return result;
}

/** Month index of a typed name; `undefined` for none, or for a narrow one several months share. */
function monthOfName(typed: string, names: string[], locale: string): number | undefined {
  const { compare } = new Intl.Collator(locale, { sensitivity: 'accent', ignorePunctuation: true });
  const matches = names.flatMap((name, month) => (compare(name, typed) === 0 ? [month] : []));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * The year two typed digits mean: the held date's while they are its own, which
 * is what a field formatted with `year: '2-digit'` shows for it, else the one
 * within 50 years of today. That one warns, so DOB-flow bugs surface quickly: a
 * user typing "01.01.74" in 2026 gets 2074, probably not what they meant.
 */
function expandYear(twoDigits: number, held: Date | undefined): number {
  if (held && held.getFullYear() % 100 === twoDigits) return held.getFullYear();
  const now = new Date().getFullYear();
  let year = twoDigits + Math.floor(now / 100) * 100;
  if (year - now > 50) year -= 100;
  else if (now - year > 50) year += 100;
  console.warn(
    '[DatePicker] 2-digit year expanded via pivot — pass a 4-digit year to avoid ambiguity',
    { input: twoDigits, resolved: year }
  );
  return year;
}

/**
 * The local midnight of a calendar day, `null` for one that does not exist or
 * that `YYYY-MM-DD` cannot carry: `toIso` writes the year unpadded, so one
 * before 1000 would post as no date, and `isoToDate` in the calendar throws on it.
 */
function existingDay(year: number, monthIndex: number, day: number): Date | null {
  if (year < 1000) return null;
  const date = new Date(year, monthIndex, day);
  const exists =
    date.getFullYear() === year && date.getMonth() === monthIndex && date.getDate() === day;
  return exists ? date : null;
}

function parseLocaleDate(
  input: string,
  locale: string,
  options: DateFormatOptions,
  held: Date | undefined
): Date | null {
  const mask = buildLocaleMask(locale, options);
  const match = mask?.pattern.exec(input);
  if (!mask || !match) return null;
  const typed = (field: DateField) => match[mask.fields.indexOf(field) + 1];
  const month = mask.monthNames
    ? monthOfName(typed('month'), mask.monthNames, locale)
    : parseUnicodeDigits(typed('month')) - 1;
  if (month === undefined) return null;
  const year = parseUnicodeDigits(typed('year'));
  // By the digits typed, not by the number: `0026` is the year 26.
  const twoDigits = [...typed('year')].length === 2;
  return existingDay(
    twoDigits ? expandYear(year, held) : year,
    month,
    parseUnicodeDigits(typed('day'))
  );
}

/**
 * Parse a single date from user input: the mask `options` writes, then the
 * locale's numeric one, then a strict YYYY-MM-DD parsed in LOCAL timezone.
 * Returns `null` for anything that can't be unambiguously parsed.
 *
 * Reads back whatever {@link formatDateInput} writes with the same locale and
 * options, as long as the mask holds a day, a month and a year and nothing else:
 * a weekday, an era or a narrow month leaves the two fallbacks.
 *
 * @param held - The date the field held before the edit. Two typed year digits
 *   that are its own mean its year, not the one nearest today.
 */
export function parseDateInput(
  input: string,
  locale: string,
  options?: DateFormatOptions,
  held?: Date
): Date | null {
  const text = input.replace(BIDI_CONTROLS, '').trim();
  if (!text) return null;
  for (const mask of options ? [options, defaultFormat] : [defaultFormat]) {
    const date = parseLocaleDate(text, locale, mask, held);
    if (date) return date;
  }
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  return iso ? existingDay(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])) : null;
}

/**
 * Range separator: only UNAMBIGUOUS ones.
 *
 * - U+2013 EN DASH, U+2212 MINUS SIGN, U+2014 EM DASH: always treated
 *   as range separators (none of these appear inside a date component).
 * - Hyphen / slash / "bis" / "to": only when surrounded by whitespace,
 *   so `15.03.2026 - 22.03.2026` splits but `15/03/2026` (a locale's
 *   intra-date separator) stays whole.
 * - Comma: requires whitespace after it.
 */
const rangeSeparator = /\s+(?:-|\/|bis|to)\s+|\s*,\s+|\s*[–—−]\s*/gi;

/**
 * Parse a date range string like "15.03.2026 – 22.03.2026": the first separator
 * with a date on either side of it splits the range, so a comma inside a date
 * ("March 15, 2026") does not. A single date with no separator is accepted as a
 * single-day range (`{ start: d, end: d }`). Rejects inverted ranges (start
 * after end).
 *
 * @param held - The range the field held before the edit, see {@link parseDateInput}.
 */
export function parseDateRangeInput(
  input: string,
  locale: string,
  options?: DateFormatOptions,
  held?: DateRange
): DateRange | null {
  const single = parseDateInput(input, locale, options, held?.start);
  if (single) return { start: single, end: single };
  for (const separator of input.matchAll(rangeSeparator)) {
    const end = parseDateInput(
      input.slice(separator.index + separator[0].length),
      locale,
      options,
      held?.end
    );
    const start =
      end && parseDateInput(input.slice(0, separator.index), locale, options, held?.start);
    if (start && end) return start.getTime() > end.getTime() ? null : { start, end };
  }
  return null;
}

export interface DateConstraints {
  minDate?: Date;
  maxDate?: Date;
  isDateDisabled?: (date: Date) => boolean;
}

function stripTime(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

/**
 * Whether a typed date passes min/max/isDateDisabled. Only the pickers' text
 * input runs through here; a calendar click is checked by the date grid's own
 * `isDisabled`.
 *
 * Defensive against bad inputs:
 * - Invalid `minDate` / `maxDate` are ignored with a warning instead of
 *   silently disabling the constraint.
 * - Throws from `isDateDisabled` are caught and logged; the date is
 *   then treated as allowed. The date grid does not catch them.
 *
 * Note: if `minDate > maxDate` after stripping time, every date is
 * out-of-range. We warn once on that configuration to surface the bug.
 */
export function isDateAllowed(date: Date, constraints: DateConstraints): boolean {
  if (!isValid(date)) return false;
  const { minDate, maxDate, isDateDisabled } = constraints;

  let minBound: number | undefined;
  if (minDate) {
    if (!isValid(minDate)) {
      console.warn('[DatePicker] minDate is Invalid Date — ignoring constraint', { minDate });
    } else {
      minBound = stripTime(minDate).getTime();
    }
  }

  let maxBound: number | undefined;
  if (maxDate) {
    if (!isValid(maxDate)) {
      console.warn('[DatePicker] maxDate is Invalid Date — ignoring constraint', { maxDate });
    } else {
      maxBound = endOfDay(maxDate).getTime();
    }
  }

  if (minBound !== undefined && maxBound !== undefined && minBound > maxBound) {
    console.warn('[DatePicker] minDate > maxDate — no date will satisfy both constraints', {
      minDate,
      maxDate
    });
  }

  if (minBound !== undefined && date.getTime() < minBound) return false;
  if (maxBound !== undefined && date.getTime() > maxBound) return false;

  if (isDateDisabled) {
    try {
      if (isDateDisabled(date)) return false;
    } catch (err) {
      console.warn('[DatePicker] isDateDisabled callback threw — treating date as allowed', {
        date,
        err
      });
    }
  }

  return true;
}
