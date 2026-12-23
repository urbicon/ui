import { describe, expect, it } from 'vitest';
import type { Column, FilterOperator, TableItem } from '#lib/types/tableTypes.js';
import type { TableView } from '#lib/view/view.svelte.js';
import { inTimeZone, ZONES } from '../../../../../blocks/src/lib/date/__fixtures__/time-zones';
import type { TableState } from './types.js';
import { useFiltering } from './useFiltering.svelte.js';

/** Which rows a filter keeps, by what the row holds. */

type DataType = 'text' | 'number' | 'date';

function kept<V>(
  values: readonly V[],
  operator: FilterOperator,
  value: string,
  dataType?: DataType,
  /** The time zone of the column. */
  zone = 'local'
): V[] {
  const items = values.map((v, id) => ({ id, v }));
  const columns = [{ accessor: 'v', title: 'V', dataType }] as Column<TableItem>[];
  const state = { mode: 'client', items, columns, allColumns: columns } as unknown as TableState;
  const view = { search: '', filters: [{ column: 'v', operator, value }] } as unknown as TableView;
  return useFiltering(state, view, () => zone).filteredItems.map((item) => item.v as V);
}

const NOTHING: Array<[string, unknown]> = [
  ['undefined', undefined],
  ['null', null],
  ['NaN', Number.NaN],
  ['an invalid Date', new Date(Number.NaN)],
  ['an empty string', ''],
  ['a blank string', '  '],
  ['an empty array', []]
];

describe('a row without a value', () => {
  describe.each(NOTHING)('%s', (_name, nothing) => {
    it('is neither more nor less than a number', () => {
      for (const dataType of ['number', 'text', undefined] as const) {
        expect(kept([9, nothing, 50, 0, -1], 'lessThan', '10', dataType)).toEqual([9, 0, -1]);
        expect(kept([9, nothing, 50, 0], 'greaterThan', '10', dataType)).toEqual([50]);
        // The side of zero an empty value would fall on if it were read as one.
        expect(kept([9, nothing, -5], 'greaterThan', '-3', dataType)).toEqual([9]);
      }
    });

    it('is neither before nor after a day, nor on it', () => {
      const day = '2026-03-15';
      expect(kept([day, nothing], 'lessThan', '2026-03-16', 'date')).toEqual([day]);
      expect(kept([day, nothing], 'greaterThan', '2026-03-14', 'date')).toEqual([day]);
      expect(kept([day, nothing], 'equals', day, 'date')).toEqual([day]);
    });

    it('matches no text and no number either', () => {
      for (const operator of ['contains', 'startsWith', 'endsWith', 'equals'] as const) {
        expect(kept(['0', nothing, 'x'], operator, '0')).toEqual(['0']);
        expect(kept([0, nothing, 7], operator, '0', 'number')).toEqual([0]);
      }
      // Not even the text `String()` would make of it.
      expect(kept(['Nadia', nothing], 'contains', 'na')).toEqual(['Nadia']);
      expect(kept(['Invalid', nothing], 'startsWith', 'invalid')).toEqual(['Invalid']);
    });
  });
});

describe('numbers', () => {
  it('positive control: numbers, a bigint, and numbers as text', () => {
    expect(kept([5, 20n, '30', '4.5', -8], 'greaterThan', '4.6', 'number')).toEqual([5, 20n, '30']);
    expect(kept([5, 20n, '30', '4.5', -8], 'lessThan', '4.6', 'number')).toEqual(['4.5', -8]);
  });

  it('a date and a yes are no numbers', () => {
    expect(kept([new Date(2026, 2, 15), true, 3000], 'greaterThan', '2021')).toEqual([3000]);
    expect(kept([new Date(2026, 2, 15), false, 3000], 'lessThan', '9e15')).toEqual([3000]);
  });

  it('infinity is a number', () => {
    const { POSITIVE_INFINITY: up, NEGATIVE_INFINITY: down } = Number;
    expect(kept([1, up, down], 'greaterThan', '10', 'number')).toEqual([up]);
    expect(kept([1, up, down], 'lessThan', '10', 'number')).toEqual([1, down]);
  });
});

describe('a day is the day where the reader is', () => {
  describe.each(ZONES)('%s', (zone) => {
    const inZone = (check: () => void) => inTimeZone(zone, check);

    it('for text that names one', () =>
      inZone(() => {
        const days = ['2026-03-14', '2026-03-15', '2026-03-16'];
        expect(kept(days, 'equals', '2026-03-15', 'date')).toEqual([days[1]]);
        expect(kept(days, 'lessThan', '2026-03-15', 'date')).toEqual([days[0]]);
        expect(kept(days, 'greaterThan', '2026-03-15', 'date')).toEqual([days[2]]);
      }));

    it('for a Date, a timestamp and milliseconds, from its first moment to its last', () =>
      inZone(() => {
        const at = (day: number, ...clock: number[]) =>
          new Date(2026, 2, day, clock[0], clock[1], clock[2], clock[3]);
        const edges = [
          at(14, 23, 59, 59, 999),
          at(15, 0, 0, 0, 0),
          at(15, 23, 59, 59, 999),
          at(16, 0, 0, 0, 0)
        ];
        const spellings: Array<(d: Date) => unknown> = [
          (d) => d,
          (d) => d.toISOString(),
          (d) => d.getTime()
        ];
        for (const write of spellings) {
          const values = edges.map(write);
          const [before, first, last, after] = values;
          expect(kept(values, 'equals', '2026-03-15', 'date')).toEqual([first, last]);
          expect(kept(values, 'lessThan', '2026-03-15', 'date')).toEqual([before]);
          expect(kept(values, 'greaterThan', '2026-03-15', 'date')).toEqual([after]);
        }
      }));

    it('all year round, whatever the clock does', () =>
      inZone(() => {
        for (let i = 1; i < 366; i++) {
          const [before, day, after] = [i - 1, i, i + 1].map((n) => new Date(2026, 0, n));
          const last = new Date(after.getTime() - 1);
          const text = `2026-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
          expect(kept([before, day, last, after], 'equals', text, 'date'), text).toEqual([
            day,
            last
          ]);
          expect(kept([before, day, last, after], 'greaterThan', text, 'date'), text).toEqual([
            after
          ]);
        }
      }));
  });

  describe('in a column that names a time zone, the day there', () => {
    // Havana sets the clock back from 01:00 to 00:00, so one day a year has two midnights.
    const COLUMN_ZONES = [...ZONES, 'America/Havana'];

    it.each(ZONES)('midnight UTC is that day under UTC, read in %s', (reader) => {
      const [a, b] = [new Date('2021-03-15T00:00Z'), new Date('2021-03-16T00:00Z')];
      inTimeZone(reader, () => {
        const spellings: unknown[][] = [
          [a, b],
          [a.toISOString(), b.toISOString()],
          [a.getTime(), b.getTime()]
        ];
        for (const values of spellings) {
          expect(kept(values, 'equals', '2021-03-15', 'date', 'UTC')).toEqual([values[0]]);
          expect(kept(values, 'greaterThan', '2021-03-15', 'date', 'UTC')).toEqual([values[1]]);
          expect(kept(values, 'lessThan', '2021-03-16', 'date', 'UTC')).toEqual([values[0]]);
        }
      });
    });

    it.each(COLUMN_ZONES)('%s, as a reader who is there', (zone) => {
      // Around the start of every day of a year, against the clock of the engine.
      const starts = inTimeZone(zone, () =>
        Array.from({ length: 366 }, (_, i) => new Date(2026, 0, 1 + i).getTime())
      );
      for (let i = 0; i < 365; i++) {
        const [start, end] = [starts[i], starts[i + 1]];
        const day = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        const values = [start - 1, start, end - 1, end];
        expect(kept(values, 'equals', day, 'date', zone), day).toEqual([start, end - 1]);
        expect(kept(values, 'greaterThan', day, 'date', zone), day).toEqual([end]);
        expect(kept(values, 'lessThan', day, 'date', zone), day).toEqual([start - 1]);
      }
    });

    it('reads a time without an offset there', () => {
      const nine = '2026-07-15T09:00';
      const utc = (hour: number) => new Date(Date.UTC(2026, 6, 15, hour)).toISOString();
      expect(kept([nine], 'greaterThan', utc(12), 'date', 'America/New_York')).toEqual([nine]);
      expect(kept([nine], 'equals', utc(13), 'date', 'America/New_York')).toEqual([nine]);
      expect(kept([nine], 'lessThan', utc(14), 'date', 'America/New_York')).toEqual([nine]);
      expect(kept([utc(13)], 'equals', nine, 'date', 'America/New_York')).toEqual([utc(13)]);
    });
  });

  it('a day is compared to a day, and asks for no time zone', () => {
    const days = ['2026-03-14', '2026-03-15T23:30', '2026-03-16'];
    const items = days.map((v, id) => ({ id, v }));
    const columns = [{ accessor: 'v', title: 'V', dataType: 'date' }] as Column<TableItem>[];
    const state = { mode: 'client', items, columns, allColumns: columns } as unknown as TableState;
    const filters = [{ column: 'v', operator: 'equals', value: '2026-03-15' }];
    const view = { search: '', filters } as unknown as TableView;
    const getZone = (): string => {
      throw new Error('asked');
    };
    expect(useFiltering(state, view, getZone).filteredItems).toEqual([items[1]]);
    // Positive control: a moment has no day without one.
    items.push({ id: 3, v: '2026-03-15T09:00Z' });
    expect(() => useFiltering(state, view, getZone).filteredItems).toThrow('asked');
  });

  it('years before 100 are years', () => {
    // What .NET sends for a date nobody set.
    const values = ['0001-01-01', '0099-12-31', '1999-12-31', '0001-01-01T00:00:00'];
    for (const zone of ['local', 'UTC', 'America/Los_Angeles']) {
      expect(kept(values, 'equals', '0001-01-01', 'date', zone)).toEqual([values[0], values[3]]);
      expect(kept(values, 'lessThan', '1900-01-01', 'date', zone)).toEqual([
        values[0],
        values[1],
        values[3]
      ]);
    }
  });

  it('a value with a time of day is a moment, not a day', () => {
    const [early, late] = ['2026-03-15T08:00:00Z', '2026-03-15T10:00:00Z'].map((t) => new Date(t));
    expect(kept([early, late], 'greaterThan', '2026-03-15T09:00:00Z', 'date')).toEqual([late]);
    expect(kept([early, late], 'equals', '2026-03-15T10:00:00Z', 'date')).toEqual([late]);
  });

  it('reads timestamps as Postgres and Python write them', () => {
    const values = [
      '2026-03-15T09:00:00.123456+00:00',
      '2026-03-15 09:00:00.5+00',
      '2026-03-15T09:00:00+0000'
    ];
    expect(kept(values, 'greaterThan', '2026-03-15T08:59:59Z', 'date')).toEqual(values);
    expect(kept(values, 'lessThan', '2026-03-15T09:00:00.2Z', 'date')).toEqual([
      values[0],
      values[2]
    ]);
  });

  it('a day that does not exist matches nothing', () => {
    const days = ['2026-02-28', '2026-03-02'];
    for (const operator of ['equals', 'lessThan', 'greaterThan'] as const) {
      expect(kept(days, operator, '2026-02-30', 'date')).toEqual([]);
    }
    expect(kept(['2026-02-30', '2026-03-02'], 'equals', '2026-03-02', 'date')).toEqual([
      '2026-03-02'
    ]);
    const timed = ['2026-02-30T09:00:00Z', '2026-02-30T09:00', '2026-03-02T09:00:00Z'];
    expect(kept(timed, 'greaterThan', '2026-01-01', 'date')).toEqual([timed[2]]);
  });
});
