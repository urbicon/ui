/**
 * The scale views: their periods, the steps between them, and what fits where on a lane. The
 * widths are given, so nothing here needs a layout.
 */

import { describe, expect, it, vi } from 'vitest';
import { inTimeZone, ZONES } from '#lib/date/__fixtures__/time-zones.js';
import { toIso } from '#lib/date/index.js';
import {
  formatPeriodTitle,
  getTimelineWindow,
  layoutTimeline,
  shiftTimelinePeriod
} from './resource-timeline.engine';
import {
  getScaleLines,
  getTimelineSegments,
  layoutScaleLane,
  placeScaleLines,
  type ScaleLaneOptions
} from './resource-timeline.scale';
import type { TimelineScaleView, TimelineSpanContext } from './resource-timeline.types';

const day = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const windowOf = (iso: string, view: TimelineScaleView) => getTimelineWindow(day(iso), view, 14, 1);
const year = windowOf('2026-06-17', 'year');

describe('the period of a view', () => {
  it.each([
    ['2026-02-10', 'month', '2026-02-01', '2026-02-28'],
    ['2028-02-10', 'month', '2028-02-01', '2028-02-29'],
    ['2026-01-31', 'quarter', '2026-01-01', '2026-03-31'],
    ['2026-12-31', 'quarter', '2026-10-01', '2026-12-31'],
    ['2026-06-17', 'year', '2026-01-01', '2026-12-31']
  ] as const)('%s in a %s runs from %s to %s', (at, view, start, end) => {
    const win = windowOf(at, view);
    expect([toIso(win.start), toIso(win.end)]).toEqual([start, end]);
  });

  it.each([
    ['2026-03-31', 'month', -1, '2026-02-28'],
    ['2026-01-31', 'month', 1, '2026-02-28'],
    ['2026-12-15', 'month', 1, '2027-01-15'],
    ['2026-11-30', 'quarter', 1, '2027-02-28'],
    ['2026-02-01', 'quarter', -1, '2025-11-01'],
    ['2028-02-29', 'year', 1, '2029-02-28']
  ] as const)('%s, one %s by %i, is %s', (from, view, delta, to) => {
    expect(toIso(shiftTimelinePeriod(day(from), view, delta))).toBe(to);
  });

  it('is named by what it covers', () => {
    expect(formatPeriodTitle(windowOf('2026-06-17', 'month'), 'month', 'en')).toBe('June 2026');
    expect(formatPeriodTitle(year, 'year', 'en')).toBe('2026');
    expect(formatPeriodTitle(windowOf('2026-06-17', 'quarter'), 'quarter', 'en')).toMatch(
      /^April\s–\sJune 2026$/
    );
  });
});

describe('getTimelineSegments', () => {
  it('cuts a month into its weeks, each named by its first day', () => {
    // 1 July 2026 is a Wednesday.
    const segments = getTimelineSegments(windowOf('2026-07-10', 'month'), 'month', 1, 'en');
    expect(segments.map(({ label, days }) => [label, days])).toEqual([
      ['1', 5],
      ['6', 7],
      ['13', 7],
      ['20', 7],
      ['27', 5]
    ]);
  });

  it('starts the weeks on the day you name', () => {
    const sunday = getTimelineSegments(windowOf('2026-07-10', 'month'), 'month', 0, 'en');
    expect(sunday.map(({ label }) => label)).toEqual(['1', '5', '12', '19', '26']);
  });

  // In Egypt the clock skips midnight on 29 April 2033, the last day of a week, and the 30th is
  // a week of its own.
  it.each(ZONES)('covers the month to its last day in %s', (zone) => {
    const labels = inTimeZone(zone, () =>
      getTimelineSegments(windowOf('2033-04-10', 'month'), 'month', 6, 'en').map((s) => s.label)
    );
    expect(labels).toEqual(['1', '2', '9', '16', '23', '30']);
  });

  it('cuts a year into months as wide as their days', () => {
    const segments = getTimelineSegments(year, 'year', 1, 'en');
    expect(segments).toHaveLength(12);
    expect(segments[1]).toMatchObject({ label: 'Feb', days: 28, left: (31 / 365) * 100 });
    expect(segments.reduce((sum, { days }) => sum + days, 0)).toBe(365);
  });

  it('writes one letter where a month has no room for more', () => {
    const letters = getTimelineSegments(year, 'year', 1, 'en', true).map(({ label }) => label);
    expect(letters.join('')).toBe('JFMAMJJASOND');
  });
});

describe('layoutScaleLane', () => {
  type Entry = [from: string, to: string, label?: number];
  const spansOf = (entries: Entry[]) =>
    layoutTimeline<Entry>({
      resources: [{ id: 'a', label: 'A' }],
      items: entries,
      getResourceId: () => 'a',
      getRange: ([start, end]) => ({ start, end }),
      getId: ([from]) => from,
      window: year
    })[0].spans;
  // 730px for 365 days: 2px a day.
  const place = (entries: Entry[], options: Partial<ScaleLaneOptions<Entry>> = {}) =>
    layoutScaleLane(spansOf(entries), {
      dayCount: 365,
      trackWidth: 730,
      labelWidth: ({ item }: TimelineSpanContext<Entry>) => item[2] ?? 0,
      ...options
    });
  const rowsOf = (entries: Entry[], options?: Partial<ScaleLaneOptions<Entry>>) =>
    place(entries, options).items.map(({ row }) => row);

  it('puts a period on the lane as a share of the year', () => {
    const [bar] = place([['2026-01-01', '2026-03-31']]).items;
    expect(bar).toMatchObject({ left: 0, width: (90 / 365) * 100, row: 0 });
    expect(bar.beside).toBeUndefined();
  });

  it('gives a single day a mark, however wide the lane is', () => {
    const entries: Entry[] = [['2026-06-01', '2026-06-01', 50]];
    expect(place(entries).items[0].beside).toBeDefined();
    expect(place(entries, { trackWidth: 365 * 60 }).items[0].beside).toBeDefined();
  });

  it('gives a period a mark only where a label has no room in its bar', () => {
    const entries: Entry[] = [['2026-06-01', '2026-06-10', 50]];
    expect(place(entries).items[0].beside).toBeDefined(); // 20px
    expect(place(entries, { trackWidth: 1825 }).items[0].beside).toBeUndefined(); // 50px
  });

  it('keeps two periods that meet in one row, and stacks two that share a day', () => {
    expect(
      rowsOf([
        ['2026-01-01', '2026-03-31'],
        ['2026-04-01', '2026-12-31']
      ])
    ).toEqual([0, 0]);
    expect(
      rowsOf([
        ['2026-01-01', '2026-04-01'],
        ['2026-04-01', '2026-12-31']
      ])
    ).toEqual([0, 1]);
  });

  it('stacks two marks only when their labels would run into each other', () => {
    const twoDays = (label: number): Entry[] => [
      ['2026-03-01', '2026-03-01', label],
      ['2026-05-01', '2026-05-01', label]
    ];
    // 61 days, so 122px apart.
    expect(rowsOf(twoDays(60))).toEqual([0, 0]);
    expect(rowsOf(twoDays(110))).toEqual([0, 1]);
  });

  it('leaves the upper row to the periods, whatever comes first', () => {
    const { items } = place([
      ['2026-01-10', '2026-01-10', 80],
      ['2026-02-01', '2026-12-31']
    ]);
    expect(items.map(({ span, row }) => [span.id, row])).toEqual([
      ['2026-01-10', 1],
      ['2026-02-01', 0]
    ]);
  });

  it('writes a label before its mark near the end of the lane', () => {
    expect(place([['2026-12-20', '2026-12-20', 60]]).items[0].beside?.side).toBe('before');
    expect(place([['2026-12-31', '2026-12-31']]).items[0].beside?.side).toBe('before');
    expect(place([['2026-01-01', '2026-01-01', 60]]).items[0].beside?.side).toBe('after');
  });

  it('writes a label away from a line, when there is room', () => {
    const near: Entry[] = [['2026-06-10', '2026-06-10', 60]];
    // 12 June, 4px after the mark's centre and so within its padding.
    const line = [(162.5 / 365) * 100];
    expect(place(near).items[0].beside?.side).toBe('after');
    expect(place(near, { lines: line }).items[0].beside?.side).toBe('before');
    // A line on either side leaves nothing to choose.
    const both = [(140 / 365) * 100, ...line];
    expect(place(near, { lines: both }).items[0].beside?.side).toBe('after');
  });

  it('limits a label that fits nowhere to the room there is', () => {
    const { beside } = place([['2026-07-02', '2026-07-02', 900]]).items[0];
    expect(beside?.room).toBeGreaterThan(300);
    expect(beside?.room).toBeLessThan(365);
  });

  it('counts what lands past the last row, marks first', () => {
    const { items, overflow, rows } = place(
      [
        ['2026-01-01', '2026-12-31'],
        ['2026-03-01', '2026-03-01', 40]
      ],
      { maxRows: 1 }
    );
    expect(items.map(({ span }) => span.id)).toEqual(['2026-01-01']);
    expect([overflow, rows]).toEqual([1, 1]);
  });
});

describe('reference lines', () => {
  it('stand in the middle of their day, in order, and only inside the window', () => {
    const lines = getScaleLines(
      [
        { date: '2026-12-31', label: 'Last' },
        { date: day('2026-01-01'), label: 'First', color: 'red' },
        { date: '2027-01-01', label: 'Next year' }
      ],
      year,
      { date: day('2026-06-17'), label: 'Today' }
    );
    expect(lines.map(({ label, isToday }) => [label, isToday])).toEqual([
      ['First', false],
      ['Today', true],
      ['Last', false]
    ]);
    expect(lines[0]).toMatchObject({ left: (0.5 / 365) * 100, color: 'red' });
  });

  it('leave out a date nobody can read, and say so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getScaleLines([{ date: 'soon', label: 'Deadline' }], year, undefined)).toEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"Deadline"'));
    warn.mockRestore();
  });

  it('stack their labels where two would overlap', () => {
    const lines = getScaleLines(
      [
        { date: '2026-06-01', label: 'A' },
        { date: '2026-06-10', label: 'B' },
        { date: '2026-12-30', label: 'C' }
      ],
      year,
      undefined
    );
    const placed = placeScaleLines(lines, 730, () => 50);
    expect(placed.lines.map(({ label, row, side }) => [label, row, side])).toEqual([
      ['A', 0, 'after'],
      ['B', 1, 'after'],
      ['C', 0, 'before']
    ]);
    // A label may go as far as the edge of the lane.
    for (const { left, side, room } of placed.lines) {
      const at = (left / 100) * 730;
      expect(room).toBeCloseTo((side === 'after' ? 730 - at : at) - 4);
    }
    expect(placed.rows).toBe(2);
    expect(placeScaleLines([], 730, () => 50).rows).toBe(0);
  });
});
