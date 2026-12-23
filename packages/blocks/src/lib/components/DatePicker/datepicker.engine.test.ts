import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toIso } from '#lib/date/index.js';
import {
  formatDateInput,
  formatDateRangeInput,
  isDateAllowed,
  parseDateInput,
  parseDateRangeInput
} from './datepicker.engine';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('formatDateInput', () => {
  it('formats with de-DE default mask', () => {
    expect(formatDateInput(new Date(2026, 2, 15), 'de-DE')).toBe('15.03.2026');
  });

  it('formats with en-US default mask', () => {
    expect(formatDateInput(new Date(2026, 2, 15), 'en-US')).toBe('03/15/2026');
  });

  it('returns empty string for Invalid Date and warns', () => {
    const invalid = new Date('not-a-date');
    expect(formatDateInput(invalid, 'de-DE')).toBe('');
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('Invalid Date'),
      expect.any(Object)
    );
  });

  it('falls back to ISO when Intl rejects options', () => {
    const result = formatDateInput(new Date(2026, 2, 15), 'de-DE', {
      year: 'wrong' as Intl.DateTimeFormatOptions['year']
    });
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('formatDateRangeInput', () => {
  it('emits both halves with a fixed en-dash separator', () => {
    // We deliberately don't use Intl#formatRange so the output round-trips
    // through parseDateRangeInput — both halves are always fully formatted.
    const result = formatDateRangeInput(new Date(2026, 2, 15), new Date(2026, 4, 22), 'de-DE');
    expect(result).toBe('15.03.2026 – 22.05.2026');
  });

  it('emits both halves for same-year ranges (no collapsing)', () => {
    const result = formatDateRangeInput(new Date(2026, 2, 15), new Date(2026, 2, 22), 'de-DE');
    expect(result).toBe('15.03.2026 – 22.03.2026');
  });

  it('emits both halves for same-day ranges', () => {
    const result = formatDateRangeInput(new Date(2026, 2, 15), new Date(2026, 2, 15), 'de-DE');
    expect(result).toBe('15.03.2026 – 15.03.2026');
  });

  it('returns empty and warns for Invalid Date inputs', () => {
    expect(formatDateRangeInput(new Date('invalid'), new Date(2026, 2, 22), 'de-DE')).toBe('');
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('parseDateInput — locale-aware', () => {
  it('parses de-DE DD.MM.YYYY', () => {
    const result = parseDateInput('15.03.2026', 'de-DE');
    expect(result).toBeInstanceOf(Date);
    expect(result!.getFullYear()).toBe(2026);
    expect(result!.getMonth()).toBe(2);
    expect(result!.getDate()).toBe(15);
  });

  it('parses en-US MM/DD/YYYY', () => {
    const result = parseDateInput('03/15/2026', 'en-US');
    expect(result).toBeInstanceOf(Date);
    expect(result!.getMonth()).toBe(2);
    expect(result!.getDate()).toBe(15);
  });

  it('parses 1-digit day and month (de-DE)', () => {
    const result = parseDateInput('5.3.2026', 'de-DE');
    expect(result!.getMonth()).toBe(2);
    expect(result!.getDate()).toBe(5);
  });

  it('rejects DD.MM.YYYY in en-US locale (strict mask)', () => {
    expect(parseDateInput('15.03.2026', 'en-US')).toBeNull();
  });

  it('rejects out-of-range days (Feb 30)', () => {
    expect(parseDateInput('30.02.2026', 'de-DE')).toBeNull();
  });

  it('rejects garbage strings', () => {
    expect(parseDateInput('foo', 'de-DE')).toBeNull();
    expect(parseDateInput('hello world', 'de-DE')).toBeNull();
  });

  it('returns null for empty input', () => {
    expect(parseDateInput('', 'de-DE')).toBeNull();
    expect(parseDateInput('   ', 'de-DE')).toBeNull();
  });

  it('falls back to ISO YYYY-MM-DD as local-tz date', () => {
    const result = parseDateInput('2026-03-15', 'de-DE');
    expect(result).toBeInstanceOf(Date);
    expect(result!.getFullYear()).toBe(2026);
    expect(result!.getMonth()).toBe(2);
    expect(result!.getDate()).toBe(15);
  });

  it('rejects ISO with out-of-range day', () => {
    expect(parseDateInput('2026-02-30', 'de-DE')).toBeNull();
  });

  // `YYYY-MM-DD` has four digits for the year, unpadded: what the picker posts
  // for the year 202 is no date, and the calendar throws on it.
  it.each([
    ['de-DE', undefined, '28.02.202'],
    ['de-DE', undefined, '28.02.026'],
    ['de-DE', undefined, '28.02.0202'],
    ['de-DE', undefined, '28.02.0026'],
    ['de-DE', undefined, '0202-02-28'],
    ['de-DE', undefined, '202-02-28'],
    ['de-DE', undefined, '28.02.6'],
    ['de-DE', undefined, '28.02.20260'],
    ['ko', undefined, '202. 2. 28.'],
    ['hu', undefined, '202. 02. 28.'],
    ['fa', undefined, '۲۰۲/۲/۲۸'],
    ['de-DE', { day: 'numeric', month: 'long', year: 'numeric' }, '28. Februar 202']
  ] as [string, Intl.DateTimeFormatOptions | undefined, string][])(
    'rejects a year without two or four digits, or before 1000: %s %o %s',
    (locale, format, text) => {
      expect(parseDateInput(text, locale, format)).toBeNull();
      expect(parseDateRangeInput(`${text} – ${text}`, locale, format)).toBeNull();
    }
  );

  it('takes the first year with four digits', () => {
    expect(parseDateInput('01.01.1000', 'de-DE')?.getFullYear()).toBe(1000);
    expect(parseDateInput('1000-01-01', 'de-DE')?.getFullYear()).toBe(1000);
  });

  it('pivots 2-digit year around current century with warning', () => {
    const now = new Date().getFullYear();
    const century = Math.floor(now / 100) * 100;
    const result = parseDateInput('15.03.26', 'de-DE');
    expect(result!.getFullYear()).toBe(century + 26);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('2-digit year'),
      expect.any(Object)
    );
  });

  it('round-trips formatted output through parseDateInput (de-DE)', () => {
    const original = new Date(2026, 5, 7);
    const formatted = formatDateInput(original, 'de-DE');
    const parsed = parseDateInput(formatted, 'de-DE');
    expect(parsed!.getTime()).toBe(original.getTime());
  });

  it('round-trips formatted output through parseDateInput (en-US)', () => {
    const original = new Date(2026, 5, 7);
    const formatted = formatDateInput(original, 'en-US');
    const parsed = parseDateInput(formatted, 'en-US');
    expect(parsed!.getTime()).toBe(original.getTime());
  });

  it('round-trips formatted output through parseDateInput (en-GB)', () => {
    const original = new Date(2026, 5, 7);
    const formatted = formatDateInput(original, 'en-GB');
    const parsed = parseDateInput(formatted, 'en-GB');
    expect(parsed!.getTime()).toBe(original.getTime());
  });
});

// What the picker writes into its field has to read back as the same day, or an
// edit to one part of it moves the others.
describe('formatter and parser are inverse', () => {
  const LOCALES = [
    ...[
      'de',
      'en-US',
      'de-CH',
      'en-GB',
      'fr',
      'ja',
      'tr',
      'he',
      'ar',
      'ar-EG',
      'ar-SA',
      'fa',
      'th'
    ],
    ...[
      'hi',
      'ko',
      'zh-CN',
      'hu',
      'cs',
      'bg',
      'bn',
      'mr',
      'ne',
      'my',
      'ur',
      'ru',
      'el',
      'vi',
      'lt'
    ],
    ...[
      'hi-u-nu-deva',
      'en-u-nu-fullwide',
      'th-u-ca-buddhist',
      'ja-u-ca-japanese',
      'fa-u-ca-persian'
    ]
  ];
  const FORMATS: [string, Intl.DateTimeFormatOptions | undefined][] = [
    ['the default', undefined],
    ['a long month', { day: 'numeric', month: 'long', year: 'numeric' }],
    ['a short month', { day: '2-digit', month: 'short', year: 'numeric' }],
    ['a two-digit year', { day: '2-digit', month: '2-digit', year: '2-digit' }],
    ['dateStyle medium', { dateStyle: 'medium' }],
    [
      'a calendar of its own',
      { day: 'numeric', month: 'numeric', year: 'numeric', calendar: 'buddhist' }
    ]
  ];
  const DAYS = [1926, 1999, 2000, 2024, 2026, 2100].flatMap((year) =>
    Array.from({ length: 12 }, (_, month) => [1, 9, 15, 28].map((d) => new Date(year, month, d)))
  );
  const days = DAYS.flat();

  it.each(FORMATS)('in every locale under %s', (_, format) => {
    const broken: string[] = [];
    for (const locale of LOCALES) {
      for (const day of days) {
        const text = formatDateInput(day, locale, format);
        const read = parseDateInput(text, locale, format, day);
        if (read?.getTime() !== day.getTime()) broken.push(`${locale} ${toIso(day)} "${text}"`);
      }
    }
    expect(broken).toEqual([]);
  });

  it.each(FORMATS)('for a range in every locale under %s', (_, format) => {
    const broken: string[] = [];
    const range = { start: new Date(2026, 2, 5), end: new Date(2027, 11, 22) };
    for (const locale of LOCALES) {
      const text = formatDateRangeInput(range.start, range.end, locale, format);
      const read = parseDateRangeInput(text, locale, format, range);
      if (
        read?.start.getTime() !== range.start.getTime() ||
        read.end.getTime() !== range.end.getTime()
      ) {
        broken.push(`${locale} "${text}"`);
      }
    }
    expect(broken).toEqual([]);
  });

  it('writes the Gregorian year the calendar grid counts in, whatever the locale prefers', () => {
    expect(formatDateInput(new Date(2026, 2, 15), 'th')).toBe('15/03/2026');
  });

  it('reads every decimal digit the platform has, and ASCII ones in any locale', () => {
    // `NumberFormat` is the oracle for which characters spell 0 to 9.
    const systems = Intl.supportedValuesOf('numberingSystem').filter((nu) =>
      /^\p{Nd}+$/u.test(new Intl.NumberFormat('en', { numberingSystem: nu }).format(7))
    );
    expect(systems.length).toBeGreaterThan(20);
    for (const nu of systems) {
      const digits = new Intl.NumberFormat('en', {
        numberingSystem: nu,
        useGrouping: false,
        minimumIntegerDigits: 2
      });
      const text = `${digits.format(19)}.${digits.format(8)}.${digits.format(2037)}`;
      expect(parseDateInput(text, 'de-DE')?.getTime(), nu).toBe(new Date(2037, 7, 19).getTime());
    }
    expect(parseDateInput('2026/03/15', 'fa')?.getTime()).toBe(new Date(2026, 2, 15).getTime());
  });

  it('falls back to the local calendar day when Intl rejects the options', () => {
    const format = { year: 'wrong' as Intl.DateTimeFormatOptions['year'] };
    expect(formatDateInput(new Date(2026, 2, 15), 'de-DE', format)).toBe('2026-03-15');
  });
});

describe('parseDateInput — what a hand types', () => {
  const long = { day: 'numeric', month: 'long', year: 'numeric' } as const;

  it.each([
    ['15. april 2026', new Date(2026, 3, 15)],
    ['15.04.2026', new Date(2026, 3, 15)],
    ['2026-04-15', new Date(2026, 3, 15)]
  ])('reads %s under a long month', (text, day) => {
    expect(parseDateInput(text, 'de-DE', long)?.getTime()).toBe(day.getTime());
  });

  it.each(['15. Foo 2026', '31. April 2026'])('rejects %s under a long month', (text) => {
    expect(parseDateInput(text, 'de-DE', long)).toBeNull();
  });

  it('rejects a narrow month, which names several', () => {
    expect(
      parseDateInput('15. J 2026', 'de-DE', { day: 'numeric', month: 'narrow', year: 'numeric' })
    ).toBeNull();
  });

  it.each([
    ['bg', '15.03.2026'],
    ['ko', '2026.3.15']
  ])('takes a %s date without the literal that ends the mask', (locale, text) => {
    expect(parseDateInput(text, locale)?.getTime()).toBe(new Date(2026, 2, 15).getTime());
  });

  it('keeps the century of the held date while its two-digit year stands', () => {
    const held = new Date(1960, 4, 6);
    expect(parseDateInput('07.05.60', 'de-DE', undefined, held)?.getFullYear()).toBe(1960);
    expect(parseDateInput('07.05.61', 'de-DE', undefined, held)?.getFullYear()).toBe(
      parseDateInput('07.05.61', 'de-DE')?.getFullYear()
    );
  });
});

describe('parseDateRangeInput', () => {
  it('parses en-dash separated range', () => {
    const result = parseDateRangeInput('15.03.2026 – 22.03.2026', 'de-DE');
    expect(result).not.toBeNull();
    expect(result!.start.getDate()).toBe(15);
    expect(result!.end.getDate()).toBe(22);
  });

  it('parses hyphen separated range (whitespace required)', () => {
    const result = parseDateRangeInput('15.03.2026 - 22.03.2026', 'de-DE');
    expect(result).not.toBeNull();
  });

  it('parses "bis" separator (German)', () => {
    const result = parseDateRangeInput('15.03.2026 bis 22.03.2026', 'de-DE');
    expect(result).not.toBeNull();
    expect(result!.start.getDate()).toBe(15);
    expect(result!.end.getDate()).toBe(22);
  });

  it('rejects inverted ranges', () => {
    expect(parseDateRangeInput('22.03.2026 – 15.03.2026', 'de-DE')).toBeNull();
  });

  it('splits at the range separator, not at a comma inside a date', () => {
    const long = { day: 'numeric', month: 'long', year: 'numeric' } as const;
    const range = parseDateRangeInput('March 15, 2026 - March 22, 2026', 'en-US', long);
    expect(range?.start.getTime()).toBe(new Date(2026, 2, 15).getTime());
    expect(range?.end.getTime()).toBe(new Date(2026, 2, 22).getTime());
    const single = parseDateRangeInput('March 15, 2026', 'en-US', long);
    expect(single?.end.getTime()).toBe(new Date(2026, 2, 15).getTime());
  });

  it('accepts single date as a single-day range', () => {
    const result = parseDateRangeInput('15.03.2026', 'de-DE');
    expect(result).not.toBeNull();
    expect(result!.start.getDate()).toBe(15);
    expect(result!.end.getDate()).toBe(15);
  });

  it('rejects if one half is unparseable', () => {
    expect(parseDateRangeInput('15.03.2026 – foo', 'de-DE')).toBeNull();
  });

  it('does NOT split intra-date slashes (en-US)', () => {
    // "3/15/2026 – 5/22/2026" must split only on the em-dash, not on
    // the slashes inside each date. Restrictive separator regex fix.
    const result = parseDateRangeInput('3/15/2026 – 5/22/2026', 'en-US');
    expect(result).not.toBeNull();
    expect(result!.start.getMonth()).toBe(2);
    expect(result!.end.getMonth()).toBe(4);
  });

  it('does NOT split intra-date slashes (en-GB)', () => {
    const result = parseDateRangeInput('15/03/2026 – 22/05/2026', 'en-GB');
    expect(result).not.toBeNull();
    expect(result!.start.getDate()).toBe(15);
    expect(result!.end.getDate()).toBe(22);
  });

  it('round-trips formatDateRangeInput output through parseDateRangeInput (de-DE)', () => {
    const start = new Date(2026, 2, 15);
    const end = new Date(2026, 4, 22);
    const formatted = formatDateRangeInput(start, end, 'de-DE');
    const parsed = parseDateRangeInput(formatted, 'de-DE');
    expect(parsed!.start.getTime()).toBe(start.getTime());
    expect(parsed!.end.getTime()).toBe(end.getTime());
  });

  it('round-trips formatDateRangeInput output through parseDateRangeInput (en-US)', () => {
    const start = new Date(2026, 2, 15);
    const end = new Date(2026, 4, 22);
    const formatted = formatDateRangeInput(start, end, 'en-US');
    const parsed = parseDateRangeInput(formatted, 'en-US');
    expect(parsed!.start.getTime()).toBe(start.getTime());
    expect(parsed!.end.getTime()).toBe(end.getTime());
  });

  it('round-trips formatDateRangeInput output through parseDateRangeInput (en-GB)', () => {
    const start = new Date(2026, 2, 15);
    const end = new Date(2026, 4, 22);
    const formatted = formatDateRangeInput(start, end, 'en-GB');
    const parsed = parseDateRangeInput(formatted, 'en-GB');
    expect(parsed!.start.getTime()).toBe(start.getTime());
    expect(parsed!.end.getTime()).toBe(end.getTime());
  });

  it('round-trips same-day formatDateRangeInput output', () => {
    const d = new Date(2026, 2, 15);
    const formatted = formatDateRangeInput(d, d, 'de-DE');
    const parsed = parseDateRangeInput(formatted, 'de-DE');
    expect(parsed!.start.getTime()).toBe(d.getTime());
    expect(parsed!.end.getTime()).toBe(d.getTime());
  });
});

describe('isDateAllowed', () => {
  const day = (y: number, m: number, d: number) => new Date(y, m, d);

  it('allows date with no constraints', () => {
    expect(isDateAllowed(day(2026, 2, 15), {})).toBe(true);
  });

  it('respects minDate (inclusive)', () => {
    expect(isDateAllowed(day(2026, 2, 14), { minDate: day(2026, 2, 15) })).toBe(false);
    expect(isDateAllowed(day(2026, 2, 15), { minDate: day(2026, 2, 15) })).toBe(true);
    expect(isDateAllowed(day(2026, 2, 16), { minDate: day(2026, 2, 15) })).toBe(true);
  });

  it('respects maxDate (inclusive)', () => {
    expect(isDateAllowed(day(2026, 2, 16), { maxDate: day(2026, 2, 15) })).toBe(false);
    expect(isDateAllowed(day(2026, 2, 15), { maxDate: day(2026, 2, 15) })).toBe(true);
    expect(isDateAllowed(day(2026, 2, 14), { maxDate: day(2026, 2, 15) })).toBe(true);
  });

  it('rejects the days a Set of toIso keys lists', () => {
    const blocked = new Set([day(2026, 2, 15)].map(toIso));
    const isDateDisabled = (d: Date) => blocked.has(toIso(d));
    expect(isDateAllowed(day(2026, 2, 15), { isDateDisabled })).toBe(false);
    expect(isDateAllowed(day(2026, 2, 16), { isDateDisabled })).toBe(true);
  });

  it('respects isDateDisabled callback', () => {
    const onlyWeekdays = (d: Date) => d.getDay() === 0 || d.getDay() === 6;
    // 2026-03-15 is a Sunday
    expect(isDateAllowed(day(2026, 2, 15), { isDateDisabled: onlyWeekdays })).toBe(false);
    // 2026-03-16 is a Monday
    expect(isDateAllowed(day(2026, 2, 16), { isDateDisabled: onlyWeekdays })).toBe(true);
  });

  it('treats date as allowed when isDateDisabled throws (with warning)', () => {
    const buggy = () => {
      throw new Error('boom');
    };
    expect(isDateAllowed(day(2026, 2, 15), { isDateDisabled: buggy })).toBe(true);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('isDateDisabled callback threw'),
      expect.any(Object)
    );
  });

  it('rejects Invalid Date', () => {
    expect(isDateAllowed(new Date('invalid'), {})).toBe(false);
  });

  it('warns and ignores Invalid minDate instead of silently disabling', () => {
    const invalid = new Date('invalid');
    expect(isDateAllowed(day(2026, 2, 15), { minDate: invalid })).toBe(true);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('minDate is Invalid Date'),
      expect.any(Object)
    );
  });

  it('warns and ignores Invalid maxDate instead of silently disabling', () => {
    const invalid = new Date('invalid');
    expect(isDateAllowed(day(2026, 2, 15), { maxDate: invalid })).toBe(true);
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('maxDate is Invalid Date'),
      expect.any(Object)
    );
  });

  it('an Invalid Date in a toIso-keyed list blocks no valid day', () => {
    // `toIso(Invalid Date)` is 'NaN-NaN-NaN', a key no valid day produces.
    const blocked = new Set([new Date('invalid'), day(2026, 2, 15)].map(toIso));
    const isDateDisabled = (d: Date) => blocked.has(toIso(d));
    expect(isDateAllowed(day(2026, 2, 15), { isDateDisabled })).toBe(false);
    expect(isDateAllowed(day(2026, 2, 16), { isDateDisabled })).toBe(true);
  });

  it('warns when minDate > maxDate', () => {
    isDateAllowed(day(2026, 2, 15), {
      minDate: day(2026, 5, 1),
      maxDate: day(2026, 2, 1)
    });
    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining('minDate > maxDate'),
      expect.any(Object)
    );
  });
});
