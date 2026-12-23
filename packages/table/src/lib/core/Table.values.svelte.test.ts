// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableColumns } from '../factories';
import type { InternalTableContext } from '../stores/TableStore.svelte';
import { SUMMARY_TYPES } from '../utils/summary-types';
import LocaleTableHarness from './__fixtures__/LocaleTableHarness.svelte';

/**
 * What the table makes of the values in its rows, on the mounted table: that the
 * engines hold together, take the language of the app, and stay out of the way of a
 * server. The rules themselves are in `stores/concerns/{sort-order,filter-values,
 * summary-values}.test.ts`.
 */

let comp: Record<string, unknown> | undefined;
let ctx: InternalTableContext;

function mountTable(props: Record<string, unknown>) {
  comp = mount(LocaleTableHarness, {
    target: document.body,
    props: {
      locale: 'en',
      onReady: (c: InternalTableContext) => (ctx = c),
      ...props
    } as never
  }) as Record<string, unknown>;
  flushSync();
}

/** Rows holding the given values, named n0, n1, … */
const rowsOf = (values: readonly unknown[]) =>
  values.map((v, i) => ({ id: i + 1, name: `n${i}`, v }));
const COLUMNS = [
  { accessor: 'name', title: 'Name' },
  { accessor: 'v', title: 'V', groupable: true, summable: true }
];

/** The rows on the desktop, top to bottom, by the column asked for. */
const cells = (column = 'name') =>
  [...document.querySelectorAll('[data-table-layout="desktop"] tbody tr[data-row-index]')].map(
    (row) => row.querySelector(`[data-testid$="-${column}"]`)?.textContent?.trim()
  );
/** Text with the no-break spaces `Intl` writes made plain. */
const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const total = () =>
  plain(document.querySelector('tfoot [data-testid="summary-cell-v"]')?.textContent);

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(async () => {
  if (comp) {
    try {
      await unmount(comp);
    } catch {
      // A table that threw while rendering cannot be taken down cleanly.
    }
  }
  comp = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('no value stops the table from computing', () => {
  const ODD: Array<[string, unknown]> = [
    ['a number', 7],
    ['null', null],
    ['NaN', Number.NaN],
    ['an invalid Date', new Date(Number.NaN)],
    ['a bigint', 7n],
    ['a symbol', Symbol('s')],
    ['a function', () => 1],
    ['an object', { a: 1n }],
    ['an object without a prototype', Object.assign(Object.create(null), { x: 1 })],
    ['an object whose toString is a field', { toString: 'n/a', valueOf: 1 }]
  ];
  const OPERATORS = [
    'contains',
    'equals',
    'startsWith',
    'endsWith',
    'greaterThan',
    'lessThan'
  ] as const;

  it.each(ODD)('%s', (_name, value) => {
    for (const dataType of ['text', 'number', 'date'] as const) {
      const columns = [COLUMNS[0], { ...COLUMNS[1], dataType }];
      mountTable({ items: rowsOf([value, 3, value, 1]), columns });
      expect(cells()).toHaveLength(4);

      for (const direction of ['asc', 'desc'] as const) {
        ctx.setSort({ column: 'v', direction });
        flushSync();
        expect(cells().sort()).toEqual(['n0', 'n1', 'n2', 'n3']);
      }

      ctx.setSearch('n2');
      flushSync();
      expect(cells()).toEqual(['n2']);
      ctx.setSearch('');

      for (const operator of OPERATORS) {
        ctx.addFilter({ column: 'v', operator, value: '2' });
        flushSync();
        const found = cells();
        if (operator === 'greaterThan') expect(found).toContain('n1');
        if (operator === 'lessThan') expect(found).toContain('n3');
        ctx.clearAllFilters();
      }

      for (const { value: type } of SUMMARY_TYPES) {
        ctx.setSummaryConfigs([{ column: 'v', type }]);
        flushSync();
        expect(total()).not.toBe('');
      }

      ctx.setGroupBy('v');
      flushSync();
      expect(cells()).toHaveLength(4);

      void unmount(comp as Record<string, unknown>);
      comp = undefined;
      document.body.replaceChildren();
    }
  });
});

describe('the language of the app', () => {
  const words = rowsOf(['nz', 'ña', 'na']);
  const sort = { viewDefaults: { sort: { column: 'v', direction: 'asc' } } };

  it('decides the order of text', () => {
    mountTable({ items: words, columns: COLUMNS, ...sort });
    expect(cells('v')).toEqual(['na', 'ña', 'nz']);
  });

  it('decides it in Spanish too', () => {
    mountTable({ locale: 'es', items: words, columns: COLUMNS, ...sort });
    expect(cells('v')).toEqual(['na', 'nz', 'ña']);
  });

  it('orders the rows anew when it changes', () => {
    const props = $state({ locale: 'en', items: words, columns: COLUMNS, ...sort });
    comp = mount(LocaleTableHarness, {
      target: document.body,
      props: props as never
    }) as Record<string, unknown>;
    flushSync();
    expect(cells('v')).toEqual(['na', 'ña', 'nz']);
    props.locale = 'es';
    flushSync();
    expect(cells('v')).toEqual(['na', 'nz', 'ña']);
  });

  it('reaches the formatter of a column, in the row and in the total', () => {
    const formatter = (v: unknown, _item: unknown, locale: string) => `${v} (${locale})`;
    mountTable({
      locale: 'fr',
      items: rowsOf([1, 2]),
      columns: [COLUMNS[0], { ...COLUMNS[1], formatter }],
      prefs: { defaults: { summaries: [{ column: 'v', type: 'sum' }] } }
    });
    expect(cells('v')).toEqual(['1 (fr)', '2 (fr)']);
    expect(total()).toBe('∑ 3 (fr)');
  });

  it('writes the total', () => {
    const summaries = { defaults: { summaries: [{ column: 'v', type: 'sum' }] } };
    mountTable({ locale: 'de', items: rowsOf([1234.5, 0.25]), columns: COLUMNS, prefs: summaries });
    expect(total()).toBe('∑ 1.234,75');
  });
});

describe('groups', () => {
  /** Group names on the desktop, top to bottom. */
  const groups = () =>
    [
      ...document.querySelectorAll(
        '[data-table-layout="desktop"] tbody tr[id^="grouped-item-"]:not([data-row-index])'
      )
    ].map((row) => row.id.slice('grouped-item-'.length));

  const items = [
    { id: 1, name: 'a', team: 'Öl', v: 2 },
    { id: 2, name: 'b', team: null, v: 5 },
    { id: 3, name: 'c', team: 'Zug', v: null },
    { id: 4, name: 'd', team: 'Öl', v: 10 },
    { id: 5, name: 'e', team: 'apfel', v: '' },
    { id: 6, name: 'f', team: 'Öl', v: null }
  ];
  const columns = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'team', title: 'Team' },
    { accessor: 'v', title: 'V', dataType: 'number' }
  ];
  const grouped = (column: string, direction: 'asc' | 'desc') =>
    mountTable({
      locale: 'de',
      items,
      columns,
      viewDefaults: { groupBy: 'team', sort: { column, direction } },
      prefs: { defaults: { summaries: [{ column: 'v', type: 'sum' }] } }
    });

  it('stand in alphabetical order, rows without one at the end either way', () => {
    grouped('team', 'asc');
    expect(groups()).toEqual(['apfel', 'Öl', 'Zug', 'Unassigned']);
  });

  it('reversed', () => {
    grouped('team', 'desc');
    expect(groups()).toEqual(['Zug', 'Öl', 'apfel', 'Unassigned']);
  });

  it('keep the order of the sort inside, rows without a value last', () => {
    grouped('v', 'desc');
    expect(groups()[0]).toBe('Öl');
    expect(cells().slice(0, 3)).toEqual(['d', 'a', 'f']);
  });

  it('add up on their own, with a dash where there is nothing to add', () => {
    grouped('team', 'asc');
    const sums = [
      ...document.querySelectorAll(
        '[data-table-layout="desktop"] [data-testid^="summary-row-"] [data-testid="summary-cell-v"]'
      )
    ].map((cell) => plain(cell.textContent));
    expect(sums).toEqual(['∑ –', '∑ 12', '∑ –', '∑ 5']);
  });
});

describe('the format of a number column reaches its total', () => {
  const money = [COLUMNS[0], TableColumns.number('v', 'V', { format: 'currency' })];
  const summary = (type: string) => ({
    items: rowsOf([4.7, 3.6]),
    columns: money,
    prefs: { defaults: { summaries: [{ column: 'v', type }] } }
  });
  const band = () => plain(document.querySelector('[data-table-layout="mobile"]')?.textContent);

  it('on the desktop and in the cards', () => {
    mountTable(summary('sum'));
    expect(cells('v')).toEqual(['€4.70', '€3.60']);
    expect(total()).toBe('∑ €8.30');
    expect(band()).toContain('€8.30');
  });

  it('and leaves the count alone', () => {
    mountTable(summary('count'));
    expect(total()).toBe('# 2');
    expect(band()).not.toContain('€2');
  });
});

describe('a server that sorts and filters has the last word', () => {
  it('its rows stay as they came', () => {
    const items = rowsOf([null, 10, 'Zoe', 2, 'anna', '']);
    mountTable({
      items: undefined,
      source: { processing: 'server', items, total: 60 },
      columns: COLUMNS,
      viewDefaults: {
        sort: { column: 'v', direction: 'asc' },
        filters: [{ column: 'v', operator: 'lessThan', value: '5' }],
        search: 'zz'
      }
    });
    expect(cells()).toEqual(['n0', 'n1', 'n2', 'n3', 'n4', 'n5']);
  });
});
