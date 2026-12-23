import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Column, TableItem } from '#lib/types/tableTypes.js';
import { sortByValue } from '#lib/utils/values.js';
import type { TableView } from '#lib/view/view.svelte.js';
import { inTimeZone, ZONES } from '../../../../../blocks/src/lib/date/__fixtures__/time-zones';
import type { TableState } from './types.js';
import { useSorting } from './useSorting.svelte.js';

/**
 * The order the table puts values in.
 *
 * One rule carries the rest: the order is total. Whatever a column holds, any two
 * values have one answer and three never contradict each other — a comparison that
 * breaks this scrambles rows it is not even about. Rows without a value stand at the
 * end in both directions.
 */

type DataType = 'text' | 'number' | 'date' | 'boolean';
type Options = {
  direction?: 'asc' | 'desc';
  dataType?: DataType;
  locale?: string;
  /** The time zone of the column, `'local'` by default. */
  zone?: string;
};

function sorted<V>(
  values: readonly V[],
  { direction = 'asc', dataType, locale = 'en', zone = 'local' }: Options = {}
): V[] {
  const items = values.map((v, id) => ({ id, v }));
  const columns = [{ accessor: 'v', title: 'V', dataType }] as Column<TableItem>[];
  const state = { mode: 'client', columns, allColumns: columns } as unknown as TableState;
  const view = { sort: { column: 'v', direction } } as unknown as TableView;
  return useSorting(
    state,
    view,
    () => items as TableItem[],
    () => locale,
    () => zone
  ).sortedItems.map((item) => item.v as V);
}

const both = <V>(values: readonly V[], options: Omit<Options, 'direction'> = {}) => [
  sorted(values, { ...options, direction: 'asc' }),
  sorted(values, { ...options, direction: 'desc' })
];

afterEach(() => {
  vi.restoreAllMocks();
});

const NOTHING: Array<[string, unknown]> = [
  ['undefined', undefined],
  ['null', null],
  ['NaN', Number.NaN],
  ['an invalid Date', new Date(Number.NaN)],
  ['an empty string', ''],
  ['a blank string', '  '],
  ['an empty array', []]
];

describe('a row without a value stands at the end', () => {
  it('positive control: rows that all have one', () => {
    expect(both([3, 10, 7, 1])).toEqual([
      [1, 3, 7, 10],
      [10, 7, 3, 1]
    ]);
    expect(both(['otto', 'zoe', 'anna'])).toEqual([
      ['anna', 'otto', 'zoe'],
      ['zoe', 'otto', 'anna']
    ]);
  });

  it.each(NOTHING)('%s, among numbers', (_name, nothing) => {
    expect(both([10, nothing, 1, 7, -2, 0])).toEqual([
      [-2, 0, 1, 7, 10, nothing],
      [10, 7, 1, 0, -2, nothing]
    ]);
  });

  it.each(NOTHING)('%s, among text', (_name, nothing) => {
    expect(both(['zoe', nothing, 'anna', '-', 'otto'])).toEqual([
      ['-', 'anna', 'otto', 'zoe', nothing],
      ['zoe', 'otto', 'anna', '-', nothing]
    ]);
  });

  it.each(NOTHING)('%s, among dates', (_name, nothing) => {
    const [a, b] = [new Date(1), new Date(2)];
    expect(both([b, nothing, a], { dataType: 'date' })).toEqual([
      [a, b, nothing],
      [b, a, nothing]
    ]);
  });

  it('several of them keep the order they came in', () => {
    const values = [null, 2, '', Number.NaN, 1, undefined];
    expect(both(values)).toEqual([
      [1, 2, null, '', Number.NaN, undefined],
      [2, 1, null, '', Number.NaN, undefined]
    ]);
  });
});

describe('numbers', () => {
  it('a bigint is compared by its size, also against a number', () => {
    expect(sorted([9n, 1000n, 20n])).toEqual([9n, 20n, 1000n]);
    expect(sorted([30, 9n, 10.5, 1000n, -1n])).toEqual([-1n, 9n, 10.5, 30, 1000n]);
  });

  it('a bigint next to the largest exact number keeps its last digit', () => {
    const large = 2n ** 53n;
    expect(sorted([large + 1n, 2 ** 53 - 1, large])).toEqual([2 ** 53 - 1, large, large + 1n]);
  });

  it('infinity is the largest number, twice over', () => {
    const { POSITIVE_INFINITY: up, NEGATIVE_INFINITY: down } = Number;
    expect(sorted([up, 5, down, up, 1, down])).toEqual([down, down, 1, 5, up, up]);
  });

  it('a number column reads the numbers a database sends as text', () => {
    const values = ['10', '4.70', '4.8', '-5', '9', '-10', '1e3'];
    expect(sorted(values, { dataType: 'number' })).toEqual([
      '-10',
      '-5',
      '4.70',
      '4.8',
      '9',
      '10',
      '1e3'
    ]);
    expect(sorted([10, '9', 8n, '9.5'], { dataType: 'number' })).toEqual([8n, '9', '9.5', 10]);
  });

  it('text that is no number follows them', () => {
    expect(sorted(['n/a', 3, '$5', 1], { dataType: 'number' })).toEqual([1, 3, '$5', 'n/a']);
  });
});

describe('text', () => {
  it('follows the alphabet, not the code points', () => {
    expect(sorted(['Zoe', 'anna', 'Ärzte', 'Otto'], { locale: 'de' })).toEqual([
      'anna',
      'Ärzte',
      'Otto',
      'Zoe'
    ]);
  });

  it('follows the alphabet of the language of the table', () => {
    const values = ['nz', 'ña', 'na'];
    expect(sorted(values, { locale: 'en' })).toEqual(['na', 'ña', 'nz']);
    expect(sorted(values, { locale: 'es' })).toEqual(['na', 'nz', 'ña']);
  });

  it('counts the digits in a word', () => {
    expect(sorted(['Room 10', 'Room 9', 'Room 101'])).toEqual(['Room 9', 'Room 10', 'Room 101']);
  });

  it('builds the comparison once, not per pair', () => {
    const collator = vi.spyOn(Intl, 'Collator');
    sorted(Array.from({ length: 500 }, (_, i) => `row ${(i * 7919) % 500}`));
    expect(collator.mock.calls.length).toBeLessThanOrEqual(1);
  });
});

describe('dates', () => {
  it.each(ZONES)('a date column puts days, instants and Dates on one line in %s', (zone) => {
    inTimeZone(zone, () => {
      // A day starts where the reader is; the instants are built from there.
      const at = (day: number, hour: number) => new Date(2026, 2, day, hour);
      const values = [
        at(17, 9).toISOString(),
        '2026-03-16',
        at(15, 23),
        at(16, 5).getTime(),
        '2026-03-17',
        '2026-03-16T04:00',
        '2026-03-15'
      ];
      const inOrder = [6, 2, 1, 5, 3, 4, 0].map((i) => values[i]);
      expect(sorted(values, { dataType: 'date' })).toEqual(inOrder);
      expect(sorted(values, { dataType: 'date', direction: 'desc' })).toEqual(inOrder.reverse());
    });
  });

  it.each([...ZONES, 'America/Havana'])('in a column that names %s, as a reader there', (zone) => {
    // Days and times without an offset between moments, through both clock changes.
    let seed = 20260315;
    const random = (below: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * below);
    };
    const values = Array.from({ length: 600 }, (_, i) => {
      const text = new Date(Date.UTC(2026, 0, 1, 0, random(365 * 24 * 60))).toISOString();
      return [text, text.slice(0, 10), text.slice(0, 16)][i % 3];
    });
    const there = inTimeZone(zone, () => sorted(values, { dataType: 'date' }));
    for (const reader of ['UTC', 'Asia/Kathmandu', 'America/New_York']) {
      const here = inTimeZone(reader, () => sorted(values, { dataType: 'date', zone }));
      expect(here).toEqual(there);
    }
  });

  it('days among themselves have one order everywhere, and ask for no time zone', () => {
    const collator = new Intl.Collator('en');
    const sort = (values: string[]) => {
      const getZone = vi.fn(() => 'UTC');
      const order = sortByValue(values, (value) => value, {
        dataType: 'date',
        direction: 'asc',
        collator,
        getZone
      });
      return { order, asked: getZone.mock.calls.length };
    };
    const days = ['2026-03-16', '2026-03-15T09:00', '2026-03-15'];
    expect(sort(days)).toEqual({ order: [days[2], days[1], days[0]], asked: 0 });
    // Positive control: next to a moment there is no order without one.
    expect(sort([...days, '2026-03-15T12:00Z']).asked).toBe(1);
  });

  it('years before 100 come before all others', () => {
    const values = ['1950-01-01', '0099-01-01', '0001-01-01', '1901-01-01', '0100-01-01'];
    const inOrder = [2, 1, 4, 3, 0].map((i) => values[i]);
    expect(sorted(values, { dataType: 'date' })).toEqual(inOrder);
    // Next to a moment, where they need a time zone.
    const moment = '1920-01-01T00:00Z';
    for (const zone of ['local', 'America/Los_Angeles']) {
      expect(sorted([...values, moment], { dataType: 'date', zone })).toEqual([
        ...inOrder.slice(0, 4),
        moment,
        values[0]
      ]);
    }
  });

  it('a Date is a date whatever the column says', () => {
    // As text the weekday would decide: "Fri" before "Mon" before "Sun".
    const [sunday, monday, friday] = [15, 16, 20].map((day) => new Date(2026, 2, day));
    expect(sorted([friday, sunday, monday])).toEqual([sunday, monday, friday]);
  });

  it('offsets are read, not spelled', () => {
    const early = '2026-03-15T09:00:00+05:00';
    const late = '2026-03-15T08:00:00Z';
    expect(sorted([late, early], { dataType: 'date' })).toEqual([early, late]);
  });

  it('timestamps as Postgres and Python write them', () => {
    // Trailing zeros dropped, so the number of digits differs from row to row.
    const values = [
      '2026-03-15T09:00:03+00:00',
      '2026-03-15T09:00:01.123456+00:00',
      '2026-03-15 09:00:02.5+00',
      '2026-03-15T09:00:00.9+00:00',
      '2026-03-15T09:00:01.25Z'
    ];
    expect(sorted(values, { dataType: 'date' })).toEqual([3, 1, 4, 2, 0].map((i) => values[i]));
  });

  it('text that is no date follows them', () => {
    const values = ['tba', '2026-03-15', '2026-02-30T09:00Z', '2026-02-30'];
    expect(sorted(values, { dataType: 'date' })).toEqual([
      '2026-03-15',
      '2026-02-30',
      '2026-02-30T09:00Z',
      'tba'
    ]);
  });
});

describe('any mixture', () => {
  it('numbers come first, then dates, yes and no, and text', () => {
    const date = new Date(2026, 2, 15);
    expect(both(['zoe', true, null, date, 7, false, 'anna'])).toEqual([
      [7, date, false, true, 'anna', 'zoe', null],
      ['zoe', 'anna', true, false, date, 7, null]
    ]);
  });

  const bare = Object.assign(Object.create(null), { x: 1 });
  const stubborn = { toString: 'n/a' };
  const POOL: unknown[] = [
    ...NOTHING.map(([, value]) => value),
    ...[0, -0, 1, 1.5, -3, 1e21, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY],
    ...[0n, 1n, -3n, 2n ** 53n + 1n, 2 ** 53],
    ...[true, false, Symbol('s'), Symbol('t'), bare, stubborn, { a: 1 }, [2], [1, 2]],
    ...[new Date(0), new Date(1e12), '2026-03-15', '2026-03-15T09:00:00Z', '2026-13-45'],
    ...['a', 'A', 'ä', 'b', 'null', 'NaN', '10', '9', '1.25', '1.5', '-1', 'a10', 'a9', '\u0000']
  ];
  const TYPES: Array<DataType | undefined> = [undefined, 'text', 'number', 'date', 'boolean'];

  /** What the table makes of two rows: which stands first, or neither (they keep their order). */
  const order = (a: unknown, b: unknown, options: Options) => {
    if (Object.is(a, b)) return 0;
    const there = sorted([a, b], options)[0];
    const back = sorted([b, a], options)[0];
    if (!Object.is(there, back)) return 0;
    return Object.is(there, a) ? -1 : 1;
  };

  it.each(TYPES)('three values never contradict each other (dataType %s)', (dataType) => {
    const n = POOL.length;
    const matrix = POOL.map((a) => POOL.map((b) => order(a, b, { dataType })));
    const broken: string[] = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        for (let k = 0; k < n; k++) {
          // Indifference included: a = b and b < c has to give a < c.
          if (matrix[i][j] <= 0 && matrix[j][k] <= 0) {
            const strict = matrix[i][j] < 0 || matrix[j][k] < 0;
            if (strict ? matrix[i][k] >= 0 : matrix[i][k] !== 0) broken.push(`${i} ${j} ${k}`);
          }
        }
      }
    }
    expect(broken.length).toBe(0);
  });

  it.each(TYPES)('shuffled rows come out in one order (dataType %s)', (dataType) => {
    let seed = 20261223;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 2 ** 32;
    };
    // Rows that tie keep the order they arrived in, so they are compared as a set.
    const signature = (values: unknown[], direction: 'asc' | 'desc') => {
      const runs: string[] = [];
      let run: number[] = [];
      values.forEach((value, i) => {
        if (i > 0 && order(values[i - 1], value, { dataType, direction }) !== 0) {
          runs.push(run.sort((a, b) => a - b).join());
          run = [];
        }
        run.push(POOL.findIndex((candidate) => Object.is(candidate, value)));
      });
      return [...runs, run.sort((a, b) => a - b).join()].join(' | ');
    };
    for (const direction of ['asc', 'desc'] as const) {
      const expected = signature(sorted(POOL, { dataType, direction }), direction);
      for (let round = 0; round < 25; round++) {
        const shuffled = [...POOL];
        for (let i = shuffled.length - 1; i > 0; i--) {
          const j = Math.floor(random() * (i + 1));
          [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }
        expect(signature(sorted(shuffled, { dataType, direction }), direction)).toBe(expected);
      }
    }
  });
});
