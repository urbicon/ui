/**
 * How the table reads a value out of the data: what counts as none, what as a
 * number, what as a point in time, and which of two values stands first. Sorting,
 * filtering, the summary row and the date cell all ask here, so they agree on a
 * row they all look at.
 */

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
 * The `title` of text that stands on one line and may be cut there: the text the way
 * the line shows it. With its line breaks Chromium takes the title for a description
 * that differs from the content, and a screen reader hears the whole text twice.
 */
export function toLineTitle(text: string): string | undefined {
  // A `formatter` can hand out what its type rules out, `undefined` or a number.
  const line = toText(text ?? '')
    .replace(/[ \t\n\r\f]+/g, ' ')
    .trim();
  return line === '' || /^(\[object \w+\],?)+$/.test(line) ? undefined : line;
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

const DAY_MS = 86_400_000;

/**
 * ISO-8601: a day, or a day and a time. The number of fractional digits is open and
 * the minutes of the offset may be missing: Postgres and Python write timestamps
 * like that.
 */
const ISO_DATE =
  /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::(\d{2})(?:\.(\d+))?)?(?:(Z)|([+-]\d{2})(?::?(\d{2}))?)?)?$/i;

/** What a value says about time. */
export type DateValue = {
  /**
   * Epoch milliseconds. Where the value is no moment, the ones its clock would show in
   * UTC. `NaN` for a date that does not exist (`2026-02-30`).
   */
  ms: number;
  /** Whether it is a moment. A day and a time without an offset need a zone to be one. */
  isMoment: boolean;
  /** Whether it is a calendar day without a time. */
  isDay: boolean;
};

/**
 * Reads a `Date`, a number (epoch milliseconds) or ISO-8601 text; `null` for anything
 * else. Other text is not handed to the lenient half of `Date.parse`, which differs
 * from engine to engine and so must not decide which rows a filter shows or where one
 * stands. What does reach it is rewritten to the one form it is specified for.
 */
export function readDate(value: unknown): DateValue | null {
  if (value instanceof Date) return { ms: value.getTime(), isMoment: true, isDay: false };
  if (typeof value === 'number') return { ms: value, isMoment: true, isDay: false };
  if (typeof value !== 'string') return null;

  const match = ISO_DATE.exec(value.trim());
  if (!match) return null;
  const [, day, time, seconds = '00', fraction = '', utc, hours, offsetMinutes = '00'] = match;
  // Engines read February 30 as March 2, or not at all. Up to the 28th, every month has it.
  const date = Number(day.slice(8));
  const exists = date <= 28 || new Date(day).getUTCDate() === date;
  const millis = fraction.padEnd(3, '0').slice(0, 3);
  const offset = hours ? `${hours}:${offsetMinutes}` : 'Z';
  return {
    ms: exists ? Date.parse(`${day}T${time ?? '00:00'}:${seconds}.${millis}${offset}`) : Number.NaN,
    isMoment: !!(utc || hours),
    isDay: !time
  };
}

/** A time zone as `Intl` takes it: the one of the runtime is no zone at all there. */
export function toIntlTimeZone(zone: string | undefined): string | undefined {
  return zone === 'local' ? undefined : zone;
}

const offsetFormats = new Map<string, Intl.DateTimeFormat>();

/** How far the clock of a zone is ahead of UTC at a moment, in milliseconds. */
function offsetAt(moment: number, zone: string): number {
  let format = offsetFormats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' });
    offsetFormats.set(zone, format);
  }
  // "3/15/2026, GMT-07:00". An engine may write a bare "GMT" for zero.
  const match = /([+-])(\d+):(\d+)(?::(\d+))?$/.exec(format.format(moment));
  if (!match) return 0;
  const [, sign, hours, minutes, seconds = 0] = match;
  return (
    Number(`${sign}1`) * ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000
  );
}

/**
 * The moment a date names in a time zone, `'local'` being the one of the runtime. As in
 * `new Date(…)`, a time the clock skips is later by as much as it skips, so that a
 * day without a midnight starts at 01:00; of a time that comes twice, it is the first.
 */
export function toMoment({ ms, isMoment }: DateValue, zone: string): number {
  if (isMoment || zone === 'UTC' || Number.isNaN(ms)) return ms;
  // ISO-8601 text without its `Z` is local time.
  if (zone === 'local') return Date.parse(new Date(ms).toISOString().slice(0, -1));
  // With the offset of the day before and of the day after, one of which is the right one.
  const [first, second] = [ms - DAY_MS, ms + DAY_MS]
    .map((near) => ms - offsetAt(near, zone))
    .sort((a, b) => a - b);
  return first + offsetAt(first, zone) >= ms ? first : second;
}

/** The calendar day of a moment in a time zone, as a number: consecutive days are one apart. */
export function toDayNumber(moment: number, zone: string): number {
  // The runtime tells its own offset in whole minutes, which all are since 1972.
  const offset =
    zone === 'local' ? -new Date(moment).getTimezoneOffset() * 60_000 : offsetAt(moment, zone);
  return Math.floor((moment + offset) / DAY_MS);
}

/**
 * Whether a date lies before (`-1`), in (`0`) or after (`1`) the time a filter value
 * covers: a whole day, or one moment. `NaN` where either is no date. Days, and times
 * without an offset, compare as they are written; `getZone` is asked only where a
 * moment is involved.
 */
export function toDateComparison(text: string, getZone: () => string) {
  const wanted = readDate(text);
  if (!wanted || Number.isNaN(wanted.ms)) return () => Number.NaN;

  const compare = (at: number, start: number, end: number) => (at < start ? -1 : at < end ? 0 : 1);
  const next = { ...wanted, ms: wanted.ms + (wanted.isDay ? DAY_MS : 1) };
  let covered: { zone: string; start: number; end: number } | undefined;

  return (value: unknown): number => {
    const date = readDate(value);
    if (!date || Number.isNaN(date.ms)) return Number.NaN;
    if (!wanted.isMoment && !date.isMoment) return compare(date.ms, wanted.ms, next.ms);

    if (!covered) {
      const zone = getZone();
      const start = toMoment(wanted, zone);
      // Where the clock changes, a day is not 24 hours long.
      covered = { zone, start, end: wanted.isDay ? toMoment(next, zone) : start + 1 };
    }
    return compare(toMoment(date, covered.zone), covered.start, covered.end);
  };
}

/**
 * How many decimals a number needs: 2 for `4.75`, 0 for `12`, 7 for `1e-7`. Counted in 15
 * significant digits, which is as many as a decimal keeps on its way through binary; what
 * `0.1 * 3` has after them (`0.30000000000000004`) is not in the data.
 */
function countDecimals(value: number): number {
  // Most numbers have few, and this is faster than text.
  for (let decimals = 0, unit = 1; decimals <= 6; decimals++, unit *= 10) {
    const scaled = value * unit;
    if (Math.abs(scaled) >= 1e15) break;
    if (Math.round(scaled) / unit === value) return decimals;
  }
  if (!Number.isFinite(value)) return 0;
  const [digits, exponent = '0'] = String(Number(value.toPrecision(15))).split('e');
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(exponent));
}

/**
 * The most decimals any of the numbers has. `isQuotient` when one of them uses up its
 * digits, as `5 / 12` does: it has no last decimal to show, only one to stop at. One
 * digit in ten is a zero that is not written, so 14 of the 15 will do.
 */
export function measureDecimals(numbers: readonly number[]) {
  let most = 0;
  let isQuotient = false;
  for (const number of numbers) {
    const decimals = countDecimals(number);
    most = Math.max(most, decimals);
    if (decimals > 2) {
      isQuotient ||= decimals + Math.floor(Math.log10(Math.abs(number))) + 1 >= 14;
    }
  }
  return { most, isQuotient };
}

/** A number with so many decimals at most. */
export function roundTo(value: number, decimals: number): number {
  // `toFixed` goes no further than 100. `+ 0`, because it can leave a `-0`.
  return decimals > 100 ? value : Number(value.toFixed(decimals)) + 0;
}

/**
 * The sum of numbers with so many decimals: `0.1` and `0.2` make `0.3`, and a column of
 * amounts adds up to the cent. Each addition loses a little to binary, so what is lost
 * is collected on the side (Neumaier's summation) and the rest rounded.
 */
export function sumDecimals(numbers: readonly number[], decimals: number): number {
  let sum = 0;
  let lost = 0;
  for (const number of numbers) {
    const next = sum + number;
    lost += Math.abs(sum) >= Math.abs(number) ? sum - next + number : number - next + sum;
    sum = next;
  }
  return Number.isFinite(sum) ? roundTo(sum + lost, decimals) : sum;
}

/** Where values of different kinds stand to each other; the last one is not reversed. */
const RANK = { number: 0, date: 1, boolean: 2, text: 3, empty: 4 } as const;

type SortKey =
  | { rank: typeof RANK.number; value: number | bigint }
  | { rank: typeof RANK.date; value: number; date: DateValue }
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
  if (dataType === 'date' || value instanceof Date) {
    const date = readDate(value);
    if (date && !Number.isNaN(date.ms)) return { rank: RANK.date, value: date.ms, date };
  }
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
 *
 * Days, and times without an offset, have one order in every zone. `getZone` is asked
 * only where they stand next to moments.
 */
export function sortByValue<T>(
  items: readonly T[],
  read: (item: T) => unknown,
  {
    dataType,
    direction,
    collator,
    getZone
  }: {
    dataType?: string;
    direction: 'asc' | 'desc';
    collator: Intl.Collator;
    getZone: () => string;
  }
): T[] {
  const sign = direction === 'asc' ? 1 : -1;
  const rows = items.map((item) => ({ item, key: toSortKey(read(item), dataType) }));

  const dates = rows.map(({ key }) => key).filter((key) => key.rank === RANK.date);
  if (dates.some((key) => key.date.isMoment) && dates.some((key) => !key.date.isMoment)) {
    const zone = getZone();
    for (const key of dates) key.value = toMoment(key.date, zone);
  }

  return rows
    .sort((a, b) => {
      const order = compareSortKeys(a.key, b.key, collator);
      const oneIsEmpty = a.key.rank === RANK.empty || b.key.rank === RANK.empty;
      return oneIsEmpty ? order : sign * order;
    })
    .map(({ item }) => item);
}
