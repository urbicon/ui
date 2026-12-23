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
    [7.9 * DAY, 'in 7 days', '7 days ago'],
    [23.9 * HOUR, 'in 23 hours', '23 hours ago'],
    [30_000, 'now', 'now']
  ])('%d ms away reads the same in both directions', (ms, ahead, behind) => {
    expect([from(ms), from(-ms)]).toEqual([ahead, behind]);
  });

  it('is a date from eight days on', () => {
    expect([from(8 * DAY), from(-8 * DAY)]).toEqual(['3/23/26', '3/7/26']);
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
