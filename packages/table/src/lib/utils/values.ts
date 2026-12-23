/**
 * How the table reads a value out of the data: what counts as none, what as a
 * number, what as a point in time, and which of two values stands first. Sorting,
 * filtering, the summary row and the date cell all ask here, so they agree on a
 * row they all look at.
 */

import { isoToDate } from '@urbicon-ui/blocks/date';

/**
 * `String(value)` for a value out of the data. `String` throws on an object
 * without a prototype and on one whose `toString` is a field, and both can
 * arrive as plain JSON; a throw while rendering takes the whole table down.
 */
export function toText(value: unknown): string {
  try {
    return String(value);
  } catch {
    return Object.prototype.toString.call(value);
  }
}

/**
 * Whether a row has no value here. Beside `undefined` and `null` that is `NaN`, an
 * invalid `Date`, and text or a list with nothing in it, which `Number()` would turn
 * into a zero nobody entered.
 */
export function isEmptyValue(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'number') return Number.isNaN(value);
  if (value instanceof Date) return Number.isNaN(value.getTime());
  return (typeof value === 'string' || Array.isArray(value)) && toText(value).trim() === '';
}

/** `Number(value)`, except that an empty value is `NaN` and nothing throws. */
export function toNumber(value: unknown): number {
  if (isEmptyValue(value)) return Number.NaN;
  try {
    return Number(value);
  } catch {
    return Number.NaN;
  }
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * ISO-8601 date + time. The number of fractional digits is open and the minutes of
 * the offset may be missing: Postgres and Python write timestamps like that.
 */
const ISO_DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:(Z)|([+-]\d{2})(?::?(\d{2}))?)?$/i;

/** Whether a value names a calendar day and no time: `2026-03-15`. */
export function isCalendarDay(value: unknown): value is string {
  return typeof value === 'string' && ISO_DAY.test(value.trim());
}

/**
 * The first moment of a `YYYY-MM-DD` day where the reader is, or `null` when the
 * text is no such day (`2026-02-30`). `new Date('2026-03-15')` is midnight in UTC
 * instead, which west of Greenwich is the evening before.
 */
export function parseCalendarDay(text: string): Date | null {
  if (!isCalendarDay(text)) return null;
  try {
    return isoToDate(text.trim());
  } catch {
    return null;
  }
}

/**
 * A value as epoch milliseconds, or `NaN` when it is no point in time: a `Date`, a
 * number (already milliseconds), a calendar day or an ISO-8601 timestamp. One
 * without an offset is local time.
 *
 * Any other text is `NaN` rather than handed to the lenient half of `Date.parse`,
 * which differs from engine to engine and so must not decide which rows a filter
 * shows or where one stands. What does reach `Date.parse` is rewritten to the one
 * form it is specified for.
 */
export function toInstant(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') return Number.NaN;

  const text = value.trim();
  if (ISO_DAY.test(text)) return parseCalendarDay(text)?.getTime() ?? Number.NaN;
  const match = ISO_DATE_TIME.exec(text);
  if (!match) return Number.NaN;
  const [, day, minutes, seconds = '00', fraction = '', utc, hours, offsetMinutes = '00'] = match;
  const offset = utc ? 'Z' : hours ? `${hours}:${offsetMinutes}` : '';
  const millis = fraction.padEnd(3, '0').slice(0, 3);
  return Date.parse(`${day}T${minutes}:${seconds}.${millis}${offset}`);
}

/**
 * How many decimals a number needs: 2 for `4.75`, 0 for `12`, 7 for `1e-7`. Read off
 * 15 significant digits, which is as many as a decimal keeps on its way through
 * binary; what `0.1 * 3` has beyond them (`0.30000000000000004`) is not in the data.
 */
export function countDecimals(value: number): number {
  if (Number.isInteger(value)) return 0;
  const [digits, exponent = '0'] = String(Number(value.toPrecision(15))).split('e');
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent));
}

/**
 * The sum in decimals: `0.1` and `0.2` make `0.3`, and a column of amounts adds up to
 * the cent. Each addition loses a little to binary, so what is lost is collected on
 * the side (Neumaier's summation) and the rest rounded to the decimals the numbers
 * have.
 */
export function sumDecimals(numbers: readonly number[]): number {
  let sum = 0;
  let lost = 0;
  let decimals = 0;
  for (const number of numbers) {
    const next = sum + number;
    lost += Math.abs(sum) >= Math.abs(number) ? sum - next + number : number - next + sum;
    sum = next;
    decimals = Math.max(decimals, countDecimals(number));
  }
  if (!Number.isFinite(sum)) return sum;
  // `toFixed` goes no further than 100, and nothing that small is an amount.
  if (decimals > 100) return sum + lost;
  // `+ 0`, because a remainder just below zero rounds to `-0`.
  return Number((sum + lost).toFixed(decimals)) + 0;
}

/** Where values of different kinds stand to each other; the last one is not reversed. */
const RANK = { number: 0, date: 1, boolean: 2, text: 3, empty: 4 } as const;

type SortKey =
  | { rank: typeof RANK.number; value: number | bigint }
  | { rank: typeof RANK.date; value: number }
  | { rank: typeof RANK.boolean; value: boolean }
  | { rank: typeof RANK.text; value: string }
  | { rank: typeof RANK.empty; value: null };

/**
 * What a value is compared by. `dataType` is what the column says it holds, and it
 * decides about text: numbers and dates often arrive as strings, and `'4.70'` is
 * only known to be smaller than `'4.8'` where the column is one of numbers.
 */
function toSortKey(value: unknown, dataType: string | undefined): SortKey {
  if (isEmptyValue(value)) return { rank: RANK.empty, value: null };
  if (dataType === 'date') {
    const instant = toInstant(value);
    if (!Number.isNaN(instant)) return { rank: RANK.date, value: instant };
  }
  if (value instanceof Date) return { rank: RANK.date, value: value.getTime() };
  if (typeof value === 'number' || typeof value === 'bigint') return { rank: RANK.number, value };
  if (typeof value === 'boolean') return { rank: RANK.boolean, value };
  if (dataType === 'number') {
    const number = toNumber(value);
    if (!Number.isNaN(number)) return { rank: RANK.number, value: number };
  }
  return { rank: RANK.text, value: toText(value) };
}

/**
 * A total order over any mixture of values: by kind first, then within the kind.
 * Compared with `<` and never by subtraction, which has no answer for two
 * infinities and none for a `bigint` next to a number.
 */
function compareSortKeys(a: SortKey, b: SortKey, collator: Intl.Collator): number {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.rank === RANK.text) return collator.compare(a.value, b.value as string);
  if (a.rank === RANK.empty) return 0;
  const other = b.value as typeof a.value;
  return a.value < other ? -1 : a.value > other ? 1 : 0;
}

/**
 * The items ordered by the value `read` finds in each. Rows without a value stand
 * at the end in both directions, and rows that tie keep the order they came in.
 * Each value is read once, up front, not once per comparison.
 */
export function sortByValue<T>(
  items: readonly T[],
  read: (item: T) => unknown,
  {
    dataType,
    direction,
    collator
  }: { dataType?: string; direction: 'asc' | 'desc'; collator: Intl.Collator }
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  return items
    .map((item) => ({ item, key: toSortKey(read(item), dataType) }))
    .sort((a, b) => {
      const order = compareSortKeys(a.key, b.key, collator);
      const oneIsEmpty = a.key.rank === RANK.empty || b.key.rank === RANK.empty;
      return oneIsEmpty ? order : sign * order;
    })
    .map(({ item }) => item);
}
