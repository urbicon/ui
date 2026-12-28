import { describe, expect, it, vi } from 'vitest';
import type { SummaryConfig } from '#lib/stores/TableStore.svelte.js';
import type { Column, TableItem } from '#lib/types/tableTypes.js';
import {
  dropInvalidSummaryConfigs,
  findColumnById,
  formatCellValue,
  getNestedValue,
  isSummaryConfigShape,
  normalizeItems,
  normalizeSummaryConfigs,
  resolveColumnLabel,
  resolveRowId,
  resolveRowKey,
  splitSearchSegments
} from './index';
import { isSummaryType, SUMMARY_TYPES } from './summary-types';

describe('resolveColumnLabel', () => {
  it('prefers menuTitle over title', () => {
    const column: Column = { id: 'actions', title: '', menuTitle: 'Aktionen' };
    expect(resolveColumnLabel(column)).toBe('Aktionen');
  });

  it('uses title when no menuTitle is set', () => {
    const column: Column = { accessor: 'name', title: 'Name' };
    expect(resolveColumnLabel(column)).toBe('Name');
  });

  it('humanizes the id when title is empty (icon-only columns)', () => {
    expect(resolveColumnLabel({ id: 'actions', title: '' })).toBe('Actions');
    expect(resolveColumnLabel({ id: 'quickActions', title: '' })).toBe('Quick Actions');
    expect(resolveColumnLabel({ id: 'quick-actions', title: '' })).toBe('Quick Actions');
    expect(resolveColumnLabel({ id: 'quick_actions', title: '' })).toBe('Quick Actions');
  });

  it('humanizes the implicit string-accessor id', () => {
    const column: Column = { accessor: 'createdAt', title: '' };
    expect(resolveColumnLabel(column)).toBe('Created At');
  });

  it('never returns an empty label for a resolvable column', () => {
    expect(resolveColumnLabel({ id: 'x', title: '' })).toBe('X');
  });
});

describe('findColumnById', () => {
  // Also the engine behind TableProvider's DEV warn for a view sort column
  // that matches no column (the Provider effect itself needs render infra).
  const columns: Column[] = [
    { accessor: 'name', title: 'Name' },
    { id: 'deptCode', accessor: () => 'x', title: 'Dept' },
    { id: 'actions', title: '' }
  ];

  it('resolves string-accessor, explicit-id, and synthetic columns', () => {
    expect(findColumnById(columns, 'name')).toBe(columns[0]);
    expect(findColumnById(columns, 'deptCode')).toBe(columns[1]);
    expect(findColumnById(columns, 'actions')).toBe(columns[2]);
  });

  it('returns undefined for an unknown id (seeded-sort warn path)', () => {
    expect(findColumnById(columns, 'salary')).toBeUndefined();
    expect(findColumnById([], 'name')).toBeUndefined();
  });
});

describe('getNestedValue', () => {
  it('returns a top-level value', () => {
    expect(getNestedValue({ name: 'Alice' }, 'name')).toBe('Alice');
  });

  it('resolves dot-notation paths', () => {
    const item = { address: { city: 'Berlin' } };
    expect(getNestedValue(item, 'address.city')).toBe('Berlin');
  });

  it('returns undefined for missing keys', () => {
    expect(getNestedValue({ name: 'Alice' }, 'age')).toBeUndefined();
  });

  it('returns undefined for null/undefined item', () => {
    expect(getNestedValue(null, 'name')).toBeUndefined();
    expect(getNestedValue(undefined, 'name')).toBeUndefined();
  });

  it('returns undefined for empty key', () => {
    expect(getNestedValue({ name: 'Alice' }, '')).toBeUndefined();
  });

  it('handles deeply nested paths', () => {
    const item = { a: { b: { c: { d: 42 } } } };
    expect(getNestedValue(item, 'a.b.c.d')).toBe(42);
  });

  it('returns undefined when intermediate is null', () => {
    const item = { a: { b: null } };
    expect(getNestedValue(item, 'a.b.c')).toBeUndefined();
  });
});

describe('formatCellValue', () => {
  const FORMAT = { locale: 'en', yes: 'Yes', no: 'No' };

  it('returns string representation of primitive values', () => {
    const col: Column = { accessor: 'name', title: 'Name' };
    expect(formatCellValue({ name: 'Alice' }, col, FORMAT)).toBe('Alice');
    expect(formatCellValue({ name: 42 }, col, FORMAT)).toBe('42');
  });

  it('returns empty string for null/undefined values', () => {
    const col: Column = { accessor: 'name', title: 'Name' };
    expect(formatCellValue({ name: null }, col, FORMAT)).toBe('');
    expect(formatCellValue({ name: undefined }, col, FORMAT)).toBe('');
    expect(formatCellValue({}, col, FORMAT)).toBe('');
  });

  it('formats booleans as Yes/No', () => {
    const col: Column = { accessor: 'active', title: 'Active' };
    expect(formatCellValue({ active: true }, col, FORMAT)).toBe('Yes');
    expect(formatCellValue({ active: false }, col, FORMAT)).toBe('No');
  });

  it('uses custom formatter when provided', () => {
    const col: Column = {
      accessor: 'price',
      title: 'Price',
      formatter: (v) => `$${Number(v).toFixed(2)}`
    };
    expect(formatCellValue({ price: 9.5 }, col, FORMAT)).toBe('$9.50');
  });

  it('formats a Date in the locale it is given, not the host locale', () => {
    // The default path for a plain `Date` column — no `component: DateCell`
    // needed, so this is what most tables actually render. It used to call
    // `toLocaleDateString()` with no argument, which follows the *runtime*
    // locale: the server process on one side of hydration, the browser on the
    // other. Two locales, asserted against each other, so the test cannot pass
    // by accident on a host that happens to match.
    const col: Column = { accessor: 'created', title: 'Created' };
    const item = { created: new Date('2026-03-12T10:30:00Z') };

    expect(formatCellValue(item, col, { ...FORMAT, locale: 'de-DE' })).toBe('12.3.2026');
    expect(formatCellValue(item, col, { ...FORMAT, locale: 'en-US' })).toBe('3/12/2026');
  });

  it('still reports an unparseable Date rather than formatting it', () => {
    const col: Column = { accessor: 'created', title: 'Created' };
    expect(formatCellValue({ created: new Date('nonsense') }, col, FORMAT)).toBe('Invalid Date');
  });

  it('falls back to default when formatter returns null', () => {
    const col: Column = {
      accessor: 'name',
      title: 'Name',
      formatter: () => null
    };
    expect(formatCellValue({ name: 'Alice' }, col, FORMAT)).toBe('Alice');
  });

  it('uses a function accessor when defined', () => {
    const col: Column<{ user: { name: string } }> = {
      id: 'userName',
      accessor: (item) => item.user.name,
      title: 'Name'
    };
    expect(formatCellValue({ user: { name: 'Alice' } }, col, FORMAT)).toBe('Alice');
  });
});

describe('a value that `String` cannot convert', () => {
  it.each([
    ['whose toString is a field', { toString: 'n/a' }],
    ['without a prototype', Object.assign(Object.create(null), { x: 1 })]
  ])('an object %s prints like any other object', (_, value) => {
    expect(() => String(value)).toThrow(TypeError);
    const column: Column = { accessor: 'name', title: 'Name' };
    expect(formatCellValue({ name: value }, column, { locale: 'en', yes: 'Yes', no: 'No' })).toBe(
      '[object Object]'
    );
  });
});

describe('normalizeItems', () => {
  it('preserves items that already have an id', () => {
    const items = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' }
    ];
    const result = normalizeItems(items);
    expect(result[0]).toBe(items[0]);
    expect(result[1]).toBe(items[1]);
    expect(result[0]).not.toHaveProperty('__index');
  });

  const stampsOf = (items: object[]) => items.map((item) => (item as { __index?: string }).__index);

  it.each([
    ['missing', undefined],
    ['null', null],
    ['NaN', Number.NaN],
    ['an object', {}],
    ['a boolean', true],
    ['a bigint', 1n]
  ])('stamps the position on a row whose id is %s', (_, id) => {
    const items = [
      { id, name: 'Alice' },
      { id, name: 'Bob' }
    ];
    const result = normalizeItems(items);
    expect(stampsOf(result)).toEqual(['__index:0', '__index:1']);
    expect(result.map(resolveRowId)).toEqual(['__index:0', '__index:1']);
    expect(result[0].name).toBe('Alice');
    expect(stampsOf(items)).toEqual([undefined, undefined]);
  });

  it('handles mixed items (some with id, some without)', () => {
    const items = [{ id: 'a', name: 'Alice' }, { name: 'Bob' }, { id: 42, name: 'Charlie' }];
    const result = normalizeItems(items);
    expect(result[0]).toBe(items[0]);
    expect(result[2]).toBe(items[2]);
    expect(stampsOf(result)).toEqual([undefined, '__index:1', undefined]);
  });

  it('gives a repeated id a key of its own and leaves its identity alone', () => {
    const items = [{ id: 1 }, { id: 1 }, { id: '1' }, { id: 1 }];
    const result = normalizeItems(items);
    expect(result[0]).toBe(items[0]);
    expect(result.map(resolveRowId)).toEqual([1, 1, '1', 1]);
    expect(result.map(resolveRowKey)).toEqual(['1', '__index:1', '__index:2', '__index:3']);
  });

  it('keeps the id of a repeated row whose class defines it as a getter', () => {
    class Person {
      name = 'x';
      get id() {
        return 7;
      }
    }
    const rows = [new Person(), new Person()] as unknown as TableItem[];
    expect(normalizeItems(rows).map(resolveRowId)).toEqual([7, 7]);
  });

  it('numbers a list by position, whatever stamp its rows bring', () => {
    const [a, b, c] = normalizeItems<TableItem>([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);
    for (const list of [
      // Handed back in another order, short of one, with a copy behind, in the
      // middle and in the place of another, and with a row of a longer table.
      [c, a, b],
      [b, c],
      [a, b, c, { ...a }],
      [{ name: 'a' }, { ...c }, { name: 'b' }, { name: 'c' }],
      [{ ...c }, { name: 'b' }, { name: 'c' }],
      [{ name: 'a' }, { name: 'x', __index: '__index:3' }, { name: 'c' }, { name: 'd' }]
    ]) {
      const result = normalizeItems<TableItem>(list);
      expect(result.map(resolveRowId)).toEqual(list.map((_, i) => `__index:${i}`));
      expect(result.map((row) => row.name)).toEqual(list.map((row) => row.name));
    }
    // A row whose stamp already says so is the same object.
    expect(normalizeItems([a, b])[1]).toBe(b);
  });

  it('knows a row by its own id, and drops the stamp it brings', () => {
    const [saved, other] = normalizeItems<TableItem>([{ id: 42, __index: '__index:1' }, {}]);
    expect(saved).toEqual({ id: 42 });
    expect(saved).not.toHaveProperty('__index');
    expect([saved, other].map(resolveRowKey)).toEqual(['42', '__index:1']);
  });

  it('takes an id that reads like a stamp for what it is, an id', () => {
    const items: TableItem[] = [{ id: '__index:1' }, { name: 'no id' }];
    const result = normalizeItems(items);
    expect(result[0]).toBe(items[0]);
    expect(result.map(resolveRowId)).toEqual(['__index:1', '__index:2']);
  });

  it('leaves held rows their stamps, and gives a new one a number no row had', () => {
    const [a, b, c] = normalizeItems<TableItem>([{ name: 'a' }, { name: 'b' }, { name: 'c' }]);

    // "a" is gone, and a row without a stamp stands in front, one behind.
    const second = normalizeItems([{ name: 'd' }, b, c, { name: 'e' }], 1);
    expect(second.map(resolveRowId)).toEqual([
      '__index:1.0',
      '__index:1',
      '__index:2',
      '__index:1.3'
    ]);
    expect(second[1]).toBe(b);

    // "d" is gone as well, and its number with it. The copy of "b" is a new row.
    const third = normalizeItems([...second.slice(1), { name: 'f' }, { ...b }], 2);
    expect(third.map(resolveRowId).slice(0, 4)).toEqual([
      '__index:1',
      '__index:2',
      '__index:1.3',
      '__index:2.3'
    ]);
    expect(new Set(third.map(resolveRowKey)).size).toBe(5);
    expect(a.__index).toBe('__index:0');
  });

  it('leaves a held row its stamp when a copy in front has a repeated id', () => {
    const [saved, row] = normalizeItems<TableItem>([{ id: 1 }, { name: 'b' }]);
    const result = normalizeItems([saved, { ...row, id: 1 }, row], 1);
    expect(result[2]).toBe(row);
    expect(result.map(resolveRowKey)).toEqual(['1', '__index:1.3', '__index:1']);
  });

  it('keeps every held row the same object, a repeated id included', () => {
    const list = normalizeItems<TableItem>([{ id: 1 }, {}, { id: 1 }, { id: 2 }]);
    normalizeItems(list, 1).forEach((row, i) => {
      expect(row).toBe(list[i]);
    });
  });

  it.each([undefined, 1])(
    'never repeats a key, whatever ids and stamps come in (write %s)',
    (write) => {
      // A small alphabet, so that collisions are the rule: every list of four
      // rows over ids and stamps that spell each other.
      const parts: TableItem[] = [
        { id: 0 },
        { id: '0' },
        { id: '__index:0' },
        { id: '__index:1.3' },
        {},
        { __index: '__index:0' },
        { __index: '__index:4' },
        { __index: '__index:1.3' },
        { id: 0, __index: '__index:1' },
        { __index: 2 }
      ];
      let lists = 0;
      const walk = (list: TableItem[]) => {
        if (list.length === 4) {
          lists++;
          const keys = normalizeItems(list, write).map(resolveRowKey);
          if (new Set(keys).size !== 4) throw new Error(`${JSON.stringify(list)} gave ${keys}`);
          return;
        }
        for (const part of parts) walk([...list, part]);
      };
      walk([]);
      expect(lists).toBe(10 ** 4);
    }
  );

  it('returns empty array for empty input', () => {
    expect(normalizeItems([])).toEqual([]);
  });

  it('preserves id: 0 as a valid id (does not assign __index)', () => {
    const items = [{ id: 0, name: 'Zero' }];
    const result = normalizeItems(items);
    expect(result[0]).toBe(items[0]);
    expect(result[0]).not.toHaveProperty('__index');
  });
});

describe('normalizeSummaryConfigs', () => {
  it('collapses duplicates last-wins, keeping the first occurrence position', () => {
    const result = normalizeSummaryConfigs([
      { column: 'age', type: 'sum' },
      { column: 'salary', type: 'count' },
      { column: 'age', type: 'avg' }
    ]);
    expect(result).toEqual([
      { column: 'age', type: 'avg' },
      { column: 'salary', type: 'count' }
    ]);
  });

  it('returns a fresh array even when nothing collapses', () => {
    // The seed path relies on this: the consumer's defaults array must never
    // alias the state.
    const input = [{ column: 'age', type: 'sum' as const }];
    const result = normalizeSummaryConfigs(input);
    expect(result).toEqual(input);
    expect(result).not.toBe(input);
  });

  it('passes an empty set through', () => {
    expect(normalizeSummaryConfigs([])).toEqual([]);
  });

  it('drops an element whose type is outside the vocabulary (compile-bypassing input)', () => {
    // A JS consumer or storage junk can hand the funnel anything; the invalid
    // element must fall out here so no writer path can seed a poisoned state.
    const result = normalizeSummaryConfigs([
      { column: 'age', type: 'median' } as unknown as SummaryConfig,
      { column: 'salary', type: 'sum' }
    ]);
    expect(result).toEqual([{ column: 'salary', type: 'sum' }]);
  });
});

describe('summary vocabulary (#251)', () => {
  it('isSummaryType accepts exactly the five codes', () => {
    for (const entry of SUMMARY_TYPES) expect(isSummaryType(entry.value)).toBe(true);
    for (const junk of ['median', 'average', '', 'SUM', null, undefined, 3, {}]) {
      expect(isSummaryType(junk), String(junk)).toBe(false);
    }
  });

  it('isSummaryConfigShape checks vocabulary membership, not just "is a string"', () => {
    expect(isSummaryConfigShape({ column: 'a', type: 'avg' })).toBe(true);
    // The old guard accepted this — that acceptance is what crashed the table.
    expect(isSummaryConfigShape({ column: 'a', type: 'median' })).toBe(false);
    expect(isSummaryConfigShape({ column: 7, type: 'avg' })).toBe(false);
    expect(isSummaryConfigShape('junk')).toBe(false);
    expect(isSummaryConfigShape(null)).toBe(false);
  });

  it('isSummaryConfigShape rejects a non-function formatter — storage JSON cannot carry one', () => {
    // A `"formatter": "boom"` from a hand-edited or foreign storage entry
    // would pass a column/type-only guard and crash in the summary render
    // (`config.formatter(value)` on a string). A real function stays legal
    // for the setter path.
    expect(isSummaryConfigShape({ column: 'a', type: 'avg', formatter: 'boom' })).toBe(false);
    expect(isSummaryConfigShape({ column: 'a', type: 'avg', formatter: () => '' })).toBe(true);
  });

  it('dropInvalidSummaryConfigs keeps the valid rest in order and warns per drop (DEV)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const kept = dropInvalidSummaryConfigs([
        { column: 'a', type: 'min' },
        { column: 'b', type: 'median' },
        null,
        42,
        { column: 'c', type: 'max' }
      ]);
      expect(kept).toEqual([
        { column: 'a', type: 'min' },
        { column: 'c', type: 'max' }
      ]);
      // Not silent: three invalid elements, three DEV warnings — the tolerance
      // is for the reader's table, not for the bug that wrote the value.
      expect(warn).toHaveBeenCalledTimes(3);
    } finally {
      warn.mockRestore();
    }
  });
});

describe('splitSearchSegments', () => {
  it('returns single unhighlighted segment when no search term', () => {
    const result = splitSearchSegments('Hello World', '');
    expect(result).toEqual([{ text: 'Hello World', highlighted: false }]);
  });

  it('returns single unhighlighted segment when no text', () => {
    const result = splitSearchSegments('', 'search');
    expect(result).toEqual([{ text: '', highlighted: false }]);
  });

  it('highlights a single match', () => {
    const result = splitSearchSegments('Hello World', 'World');
    expect(result).toEqual([
      { text: 'Hello ', highlighted: false },
      { text: 'World', highlighted: true }
    ]);
  });

  it('highlights case-insensitively', () => {
    const result = splitSearchSegments('Hello World', 'world');
    expect(result).toEqual([
      { text: 'Hello ', highlighted: false },
      { text: 'World', highlighted: true }
    ]);
  });

  it('highlights multiple occurrences', () => {
    const result = splitSearchSegments('foo bar foo', 'foo');
    expect(result).toEqual([
      { text: 'foo', highlighted: true },
      { text: ' bar ', highlighted: false },
      { text: 'foo', highlighted: true }
    ]);
  });

  it('highlights the entire text when it equals the search term', () => {
    const result = splitSearchSegments('test', 'test');
    expect(result).toEqual([{ text: 'test', highlighted: true }]);
  });

  it('returns unhighlighted text when search term is not found', () => {
    const result = splitSearchSegments('Hello World', 'xyz');
    expect(result).toEqual([{ text: 'Hello World', highlighted: false }]);
  });

  it('escapes regex special characters in search term', () => {
    const result = splitSearchSegments('price is $10.00', '$10.00');
    expect(result).toEqual([
      { text: 'price is ', highlighted: false },
      { text: '$10.00', highlighted: true }
    ]);
  });

  it('handles search term at the start of text', () => {
    const result = splitSearchSegments('Hello World', 'Hello');
    expect(result).toEqual([
      { text: 'Hello', highlighted: true },
      { text: ' World', highlighted: false }
    ]);
  });

  it('handles adjacent matches without gaps', () => {
    const result = splitSearchSegments('aaa', 'a');
    expect(result).toHaveLength(3);
    expect(result.every((s) => s.highlighted)).toBe(true);
  });
});
