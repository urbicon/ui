import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableColumns } from '#lib/factories/index.js';
import type { Column, TableItem } from '#lib/types/tableTypes.js';
import type { SummaryType } from '#lib/utils/summary-types.js';
import type { SummaryConfig } from '../TableStore.svelte.js';
import type { TableState } from './types.js';
import { useSummary } from './useSummary.svelte.js';

/** What the summary row computes over a column, and how it writes the result. */

type Options = {
  column?: Partial<Column<TableItem>>;
  formatter?: SummaryConfig['formatter'];
  locale?: string;
};

function summarize(values: readonly unknown[], type: SummaryType, options: Options = {}) {
  const items = values.map((v, id) => ({ id, v }));
  const columns = [{ accessor: 'v', title: 'V', ...options.column }] as Column<TableItem>[];
  const summaryConfigs = [{ column: 'v', type, formatter: options.formatter }];
  const state = {
    columns,
    allColumns: columns,
    summaryConfigs,
    showSummary: true,
    effectiveGroupBy: null
  } as unknown as TableState;
  const summary = useSummary(
    state,
    () => items,
    () => ({}),
    () => options.locale ?? 'en'
  );
  const value = summary.summaryData.v;
  return { value, text: summary.getFormattedSummaryValue('v', value) };
}
const text = (...args: Parameters<typeof summarize>) => summarize(...args).text;
const value = (...args: Parameters<typeof summarize>) => summarize(...args).value;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the summary shows what the values add up to', () => {
  it('positive control: whole numbers', () => {
    expect(text([1, 2, 6], 'sum')).toBe('9');
    expect(text([1, 2, 5], 'avg')).toBe('2.67');
    expect(text([1, 2, 6], 'min')).toBe('1');
    expect(text([1, 2, 6], 'max')).toBe('6');
    expect(text([1, 2, 6], 'count')).toBe('3');
  });

  it('keeps the decimals of the values', () => {
    expect(text([4.7, 3.6], 'sum')).toBe('8.3');
    expect(text([4.75, 3.6], 'min')).toBe('3.6');
    expect(text([4.75, 3.6], 'max')).toBe('4.75');
    expect(text([0.0005, 0.001], 'max')).toBe('0.001');
  });

  it('adds no decimals the values do not have', () => {
    expect(value([0.1, 0.2], 'sum')).toBe(0.3);
    expect(text([0.1, 0.2], 'sum')).toBe('0.3');
    expect(text([1.1, 2.2, -3.3], 'sum')).toBe('0');
    // Not -0, which a formatter would write as such.
    expect(value([0.3, -0.1, -0.2], 'sum')).toBe(0);
    expect(text([0.3, -0.1, -0.2], 'sum')).toBe('0');
    // Values that are themselves the result of a calculation.
    expect(text([0.1 * 3, 19.99 * 3], 'sum')).toBe('60.27');
    expect(text([0.1 * 3, 19.99 * 3], 'max')).toBe('59.97');
    expect(text([4.35 * 100, 4.35 * 100], 'avg')).toBe('435');
    expect(text([0.1, 0.2, 0.3], 'avg')).toBe('0.2');
  });

  it('an average has two decimals, or as many as the values', () => {
    expect(text([10, 0, 0], 'avg')).toBe('3.33');
    expect(text([1, 2], 'avg')).toBe('1.5');
    expect(text([0.001, 0.002, 0.004], 'avg')).toBe('0.002');
    expect(text([1.0004, 1.0008], 'avg')).toBe('1.0006');
  });

  it('writes the number as a cell without a formatter does', () => {
    for (const number of [2026, 98000, 4.7, -1234.5, 1e-7, 1e21, 0]) {
      for (const type of ['sum', 'min', 'max', 'avg'] as const) {
        if (type === 'avg' && number === 1e-7) continue;
        expect(text([number], type, { locale: 'de' })).toBe(String(number));
      }
    }
    expect(text(Array(1500).fill(1), 'count', { locale: 'de' })).toBe('1500');
  });

  it('stops at two decimals where the values have no last one', () => {
    const ratios = [5 / 12, 3 / 7, 2 / 9];
    expect(text(ratios, 'avg')).toBe('0.36');
    expect(text(ratios, 'sum')).toBe('1.07');
    expect(text(ratios, 'max')).toBe('0.43');
    expect(text(ratios, 'min')).toBe('0.22');
    // One of them decides for the column; what a formatter gets is not cut.
    expect(text([5 / 12, 0.125], 'sum')).toBe('0.54');
    expect(value(ratios, 'max')).toBe(3 / 7);
    expect(value(ratios, 'avg')).toBeCloseTo(0.355820105820106, 14);
    // Positive control: many decimals, but a last one.
    expect(text([0.12345678, 1.5], 'max')).toBe('1.5');
    expect(text([0.12345678, 1.5], 'sum')).toBe('1.62345678');
    expect(text([12345678901.23, 0.01], 'sum')).toBe('12345678901.24');
    expect(text([1234567890.123, 0.001], 'sum')).toBe('1234567890.124');
    // 4500000015.834001 in binary, which has the digits of a division and is none.
    expect(text([1500000005.278 * 3, 0.001], 'sum')).toBe('4500000015.835');
    // 0.19047619047619: the fifteenth digit is a zero.
    expect(text([4 / 21], 'max')).toBe('0.19');
  });

  it('finds a division in any mixture of them', () => {
    let seed = 11;
    const next = (below: number) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return 1 + Math.floor((seed / 2 ** 32) * below);
    };
    for (let round = 0; round < 300; round++) {
      const ratios = Array.from(
        { length: 2 + (round % 40) },
        () => (next(500) * 7) / 11 / next(90)
      );
      for (const type of ['sum', 'avg', 'min', 'max'] as const) {
        expect(text(ratios, type)).toMatch(/^\d+(\.\d{1,2})?$/);
      }
    }
  });

  it('a long column adds up to the last decimal', () => {
    let seed = 7;
    const units = Array.from({ length: 50_000 }, () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    });
    const exact = Number(units.reduce((sum, unit) => sum + BigInt(unit), 0n));
    for (const decimals of [2, 5, 8]) {
      const values = units.map((unit) => unit / 10 ** decimals);
      expect(value(values, 'sum'), `${decimals} decimals`).toBe(exact / 10 ** decimals);
    }
  });

  it('the smallest numbers do not stop it', () => {
    expect(value([1e-150, 2e-150], 'sum')).toBeCloseTo(3e-150, 160);
    expect(value([1e-150, 2e-150], 'sum')).toBeGreaterThan(0);
    expect(text([1e-150, 2e-150], 'sum')).toBe('3e-150');
  });

  it('infinity stays infinity', () => {
    const { POSITIVE_INFINITY: up, NEGATIVE_INFINITY: down } = Number;
    expect(value([1.5, up, 2], 'sum')).toBe(up);
    expect(value([1, down], 'min')).toBe(down);
    expect(text([up, down], 'sum')).toBe('–');
  });
});

describe('what counts as a value', () => {
  it('nothing is no zero', () => {
    const values = [5, null, undefined, '', '  ', Number.NaN, new Date(Number.NaN), [], 7];
    expect(value(values, 'min')).toBe(5);
    expect(value(values, 'avg')).toBe(6);
    expect(value(values, 'count')).toBe(2);
  });

  it('numbers as text and as bigint are numbers', () => {
    expect(value(['4.70', 3n, 1], 'sum')).toBe(8.7);
    expect(value(['4.70', 3n, 1], 'max')).toBe(4.7);
  });

  it('a column without a number shows a dash, and names a value in development', () => {
    const circular: Record<string, unknown> = { big: 1n };
    circular.self = circular;
    for (const odd of ['$95', circular, Symbol('s'), Object.create(null)]) {
      vi.mocked(console.warn).mockClear();
      expect(text([odd], 'sum')).toBe('–');
      expect(vi.mocked(console.warn).mock.calls.flat().join()).toContain('no numeric values');
    }
  });

  it('a value that cannot become a number is left out', () => {
    for (const odd of [Symbol('s'), Object.create(null), { valueOf: 1, toString: 1 }]) {
      expect(value([2, odd, 5], 'sum')).toBe(7);
      expect(value([2, odd, 5], 'max')).toBe(5);
      expect(value([2, odd, 5], 'count')).toBe(3);
    }
  });

  it('the number of rows does not matter to min and max', () => {
    // More than a call takes arguments: that is 200 000 in Node, a million in Bun.
    const values = Array(1_000_000).fill(5);
    expect(value([...values, 9], 'max')).toBe(9);
    expect(value([...values, 1], 'min')).toBe(1);
  });
});

describe('the format of the column', () => {
  const money = (options = {}) =>
    TableColumns.number('v', 'V', { format: 'currency', ...options }) as Column<TableItem>;

  it.each([
    ['sum', '€8.30'],
    ['avg', '€4.15'],
    ['min', '€3.60'],
    ['max', '€4.70']
  ] as const)('TableColumns.number formats the %s like its cells', (type, expected) => {
    expect(text([4.7, 3.6], type, { column: money() })).toBe(expected);
  });

  it('never the count', () => {
    expect(text([4.7, 3.6], 'count', { column: money() })).toBe('2');
    const formatter = (v: unknown) => `€ ${Number(v).toFixed(2)}`;
    expect(text([4.7, 3.6], 'count', { column: { formatter } })).toBe('2');
    // Positive control: the same formatter writes the sum.
    expect(text([4.7, 3.6], 'sum', { column: { formatter } })).toBe('€ 8.30');
  });

  it('with every option the cell takes', () => {
    const column = (options: object) => ({ column: money(options) });
    expect(text([4.7, 3.6], 'sum', column({ currency: 'USD' }))).toBe('$8.30');
    expect(text([4.7, 3.6], 'sum', column({ decimals: 0 }))).toBe('€8');
    expect(text([4.7, 3.6], 'sum', column({ format: 'integer' }))).toBe('8');
    expect(text([40, 2.5], 'sum', column({ format: 'percentage', decimals: 1 }))).toBe('42.5%');
    expect(text([4.7], 'sum', column({ format: 'decimal', suffix: ' kg' }))).toBe('4.70 kg');
    expect(
      text([4.7], 'sum', column({ customFormatter: (n: number) => `<${n}>`, prefix: '~' }))
    ).toBe('~<4.7>');
  });

  it('in the language of the table, or the one the column names', () => {
    const inGerman = '8,30 €';
    const plain = (s: string) => s.replace(/\s/g, ' ');
    expect(plain(text([4.7, 3.6], 'sum', { column: money(), locale: 'de' }))).toBe(inGerman);
    expect(plain(text([4.7, 3.6], 'sum', { column: money({ locale: 'de' }), locale: 'en' }))).toBe(
      inGerman
    );
  });

  it('hands a formatter of your own the language', () => {
    const formatter = (v: unknown, _item: unknown, locale: string) => `${v} ${locale}`;
    expect(text([1, 2], 'sum', { column: { formatter }, locale: 'fr' })).toBe('3 fr');
  });

  it('a formatter on the summary goes first, for the count too', () => {
    const formatter = (n: number) => `= ${n}`;
    expect(text([4.7, 3.6], 'sum', { column: money(), formatter })).toBe('= 8.3');
    expect(text([4.7, 3.6], 'count', { column: money(), formatter })).toBe('= 2');
  });
});
