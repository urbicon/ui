import { render } from 'svelte/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTimeZone, ZONES } from '../../../../blocks/src/lib/date/__fixtures__/time-zones';
import DateCell from './DateCell.svelte';

/**
 * Rendered through `svelte/server`: the cell has no state of its own, and what the
 * server writes is half of the contract — it runs in another time zone than the
 * reader, and hydration keeps its text.
 */

type Props = Record<string, unknown>;

function cell(value: unknown, props: Props = {}) {
  const { body } = render(DateCell, {
    props: { item: { id: 1, at: value }, dateKey: 'at', locale: 'en-US', ...props } as never
  });
  return {
    text: body.match(/<time[^>]*>([^<]*)</)?.[1].trim(),
    title: body.match(/title="([^"]*)"/)?.[1],
    datetime: body.match(/datetime="([^"]*)"/)?.[1]
  };
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('a day without a time', () => {
  describe.each(ZONES)('%s', (zone) => {
    const inZone = (props: Props = {}) => inTimeZone(zone, () => cell('2026-03-15', props));

    it('is that day', () => {
      expect(inZone().text).toBe('Mar 15, 2026');
      expect(inZone({ format: 'short' }).text).toBe('3/15/26');
      expect(inZone({ format: 'long' }).text).toBe('March 15, 2026');
    });

    it('is that day in the tooltip and for a machine, with no time made up', () => {
      expect(inZone().title).toBe('Sunday, March 15, 2026');
      expect(inZone().datetime).toBe('2026-03-15');
      expect(inZone({ showTime: true }).text).toBe('Mar 15, 2026');
    });

    it('is that day whichever time zone the column names', () => {
      for (const timezone of ['UTC', 'Pacific/Honolulu', 'Pacific/Kiritimati']) {
        expect(inZone({ timezone }).text).toBe('Mar 15, 2026');
        expect(inZone({ timezone }).title).toBe('Sunday, March 15, 2026');
      }
    });

    it('reaches a formatter of your own as local midnight', () => {
      const customFormat = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('/');
      expect(inZone({ customFormat }).text).toBe('2026/3/15');
    });
  });

  it('a moment has the same day in the tooltip as in the cell', () => {
    inTimeZone('UTC', () => {
      const drawn = cell('2026-03-15T23:30:00Z', { timezone: 'Asia/Kathmandu' });
      expect(drawn.text).toBe('Mar 16, 2026');
      expect(drawn.title).toContain('Monday, March 16, 2026');
    });
  });

  it('positive control: a moment has a time, and moves with the time zone', () => {
    inTimeZone('UTC', () => {
      const at = '2026-03-15T23:30:00Z';
      expect(cell(at).text).toBe('Mar 15, 2026');
      expect(cell(at).title).toMatch(/^Sunday, March 15, 2026.*11:30:00/);
      expect(cell(at).datetime).toBe('2026-03-15T23:30:00.000Z');
      expect(cell(at, { timezone: 'Europe/Berlin' }).text).toBe('Mar 16, 2026');
      expect(cell(at, { showTime: true }).text).toMatch(/^Mar 15, 2026.*11:30/);
      expect(cell(new Date(at)).text).toBe('Mar 15, 2026');
      expect(cell(Date.parse(at)).text).toBe('Mar 15, 2026');
    });
  });
});

describe('a time without an offset', () => {
  it.each(ZONES)('is read in the zone it is shown in, by a reader in %s', (zone) => {
    inTimeZone(zone, () => {
      const at = '2026-07-15T23:30';
      for (const timezone of [undefined, 'UTC', 'America/New_York', 'Pacific/Kiritimati']) {
        expect(cell(at, { showTime: true, timezone }).text).toMatch(/^Jul 15, 2026.*11:30/);
      }
      expect(cell(at, { timezone: 'America/New_York' }).datetime).toBe('2026-07-16T03:30:00.000Z');
    });
  });
});

describe("'local'", () => {
  it.each(['medium', 'relative'] as const)('is the zone of the reader, %s', (format) => {
    vi.spyOn(console, 'warn');
    for (const zone of ['UTC', 'America/Los_Angeles']) {
      inTimeZone(zone, () => {
        for (const at of [new Date('2021-03-15T03:00Z'), '2021-03-15T03:00Z', '2021-03-15T03:00']) {
          const drawn = cell(at, { format, showTime: true, timezone: 'local' });
          expect(drawn).toEqual(cell(at, { format, showTime: true }));
          expect(drawn.text).toMatch(/2021|21$/);
        }
      });
    }
    expect(console.warn).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });
});

describe('the year 1', () => {
  it.each(ZONES)('is a year like any other in %s', (zone) => {
    inTimeZone(zone, () => {
      const customFormat = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].join('/');
      expect(cell('0001-01-01').text).toBe('Jan 1, 1');
      expect(cell('0001-01-01').datetime).toBe('0001-01-01');
      expect(cell('0001-01-01', { customFormat }).text).toBe('1/1/1');
    });
  });
});

describe('relative', () => {
  const NOW = new Date(2026, 2, 15, 12);
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const relative = (value: unknown) => cell(value, { format: 'relative' }).text;
  const from = (ms: number) => relative(new Date(NOW.getTime() + ms));

  it.each([
    [2 * HOUR, 'in 2 hours', '2 hours ago'],
    [20 * MINUTE, 'in 20 minutes', '20 minutes ago'],
    [30 * HOUR, 'tomorrow', 'yesterday'],
    [2.2 * DAY, 'in 2 days', '2 days ago'],
    [90 * MINUTE, 'in 1 hour', '1 hour ago'],
    [7.4 * DAY, 'in 7 days', '7 days ago'],
    [23.9 * HOUR, 'in 23 hours', '23 hours ago'],
    [30_000, 'now', 'now']
  ])('%d ms away reads the same in both directions', (ms, ahead, behind) => {
    expect([from(ms), from(-ms)]).toEqual([ahead, behind]);
  });

  it('is a date from eight days on', () => {
    expect([from(8 * DAY), from(-8 * DAY)]).toEqual(['3/23/26', '3/7/26']);
  });

  it.each([
    // Monday, June 15, 2026. From 24 hours on, the words are those of the calendar.
    ['12:00', '2026-06-17T11:00', 'in 2 days'],
    ['23:30', '2026-06-17T00:30', 'in 2 days'],
    ['23:30', '2026-06-17T22:30', 'in 2 days'],
    ['12:00', '2026-06-16T13:00', 'tomorrow'],
    ['00:10', '2026-06-16T01:10', 'tomorrow'],
    ['00:10', '2026-06-16T23:10', 'tomorrow'],
    ['12:00', '2026-06-13T13:00', '2 days ago'],
    ['00:30', '2026-06-13T23:30', '2 days ago'],
    ['23:50', '2026-06-14T00:10', 'yesterday']
  ])('at %s, %s is %s', (clock, at, expected) => {
    vi.setSystemTime(new Date(`2026-06-15T${clock}`));
    expect(relative(new Date(at))).toBe(expected);
    // The same day without a time.
    expect(relative(at.slice(0, 10))).toBe(expected);
  });

  it.each(ZONES)('no moment is called by the name of another day in %s', (zone) => {
    const named = { yesterday: -1, today: 0, tomorrow: 1 };
    const dayIn = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
    const check = (now: number, at: number, text = '') => {
      const days = Math.round((dayIn(new Date(at)) - dayIn(new Date(now))) / DAY);
      if (Math.abs(at - now) < DAY) expect(text).toMatch(/hour|minute|now/);
      else if (text in named) expect(named[text as keyof typeof named]).toBe(days);
      else expect(Math.abs(days)).toBeGreaterThan(1);
    };
    inTimeZone(zone, () => {
      // Every fifth hour of the year, days of 23 and 25 hours included.
      for (let hour = 0; hour < 365 * 24; hour += 5) {
        const now = new Date(2026, 0, 1, hour).getTime();
        vi.setSystemTime(now);
        const at = now + ((hour % 7) - 3) * 9 * HOUR;
        check(now, at, relative(new Date(at)));
      }
    });
  });

  it('a day without a time is today where the reader is, whatever the column names', () => {
    inTimeZone('UTC', () => {
      vi.setSystemTime(new Date('2026-06-15T20:00:00Z'));
      const at = (day: string) =>
        cell(day, { format: 'relative', timezone: 'Pacific/Kiritimati' }).text;
      expect(at('2026-06-15')).toBe('today');
      expect(at('2026-06-16')).toBe('tomorrow');
    });
  });

  it('counts them in the zone of the column', () => {
    inTimeZone('UTC', () => {
      vi.setSystemTime(new Date('2026-06-15T23:00:00Z'));
      const at = new Date('2026-06-16T23:30:00Z');
      const inColumn = (timezone?: string) => cell(at, { format: 'relative', timezone }).text;
      expect(inColumn()).toBe('tomorrow');
      // There it is June 15, 19:00, and June 16.
      expect(inColumn('America/New_York')).toBe('tomorrow');
      // And there June 16, 01:00, and June 17.
      expect(inColumn('Europe/Berlin')).toBe('tomorrow');
      vi.setSystemTime(new Date('2026-06-15T21:00:00Z'));
      // June 15, 23:00, and June 17, 01:30.
      expect(inColumn('Europe/Berlin')).toBe('in 2 days');
      expect(inColumn()).toBe('tomorrow');
      // The date it turns into is that of the same zone.
      vi.setSystemTime(new Date('2026-07-15T12:00:00Z'));
      expect(inColumn('Europe/Berlin')).toBe('6/17/26');
      expect(inColumn()).toBe('6/16/26');
    });
  });

  it('counts days for a day', () => {
    // At noon, midnight of tomorrow is 12 hours ahead and that of today 12 behind.
    expect(relative('2026-03-15')).toBe('today');
    expect(relative('2026-03-16')).toBe('tomorrow');
    expect(relative('2026-03-14')).toBe('yesterday');
    expect(relative('2026-03-18')).toBe('in 3 days');
    expect(relative('2026-03-08')).toBe('7 days ago');
    expect(relative('2026-03-24')).toBe('3/24/26');
  });

  it.each(ZONES)('counts them across a clock change in %s', (zone) => {
    inTimeZone(zone, () => {
      const iso = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      for (let day = 1; day <= 365; day++) {
        for (const hour of [0, 12, 23]) {
          vi.setSystemTime(new Date(2026, 0, day, hour));
          expect(relative(iso(new Date(2026, 0, day + 2)))).toBe('in 2 days');
          expect(relative(iso(new Date(2026, 0, day - 1)))).toBe('yesterday');
        }
      }
    });
  });
});

describe('a value that is no date', () => {
  it.each([
    ['an invalid Date', new Date(Number.NaN)],
    ['a day that does not exist', '2026-02-30'],
    ['a time on such a day', '2026-02-30T09:00:00Z'],
    ['text', 'tba'],
    ['null', null],
    ['NaN', Number.NaN],
    ['an object', {}],
    ['a symbol', Symbol('s')],
    ['milliseconds beyond the last date', 9e15]
  ])('%s draws the fallback', (_name, value) => {
    for (const props of [{}, { format: 'relative' }, { onClick: () => {} }]) {
      expect(cell(value, { fallback: 'none', ...props })).toEqual({
        text: 'none',
        title: undefined,
        datetime: undefined
      });
    }
  });
});

describe('format="datetime"', () => {
  it('shows the time of a moment, and none for a day', () => {
    const at = '2026-03-15T14:30:00Z';
    const { text } = cell(at, { format: 'datetime', timezone: 'UTC' });
    expect(text).toBe(cell(at, { showTime: true, timezone: 'UTC' }).text);
    expect(text).toMatch(/2:30/);
    expect(cell('2026-03-15', { format: 'datetime' }).text).toBe('Mar 15, 2026');
  });
});

describe('milliseconds', () => {
  it('are a date from the first one on', () => {
    expect(cell(0, { timezone: 'UTC' })).toMatchObject({
      text: 'Jan 1, 1970',
      datetime: '1970-01-01T00:00:00.000Z'
    });
  });
});
