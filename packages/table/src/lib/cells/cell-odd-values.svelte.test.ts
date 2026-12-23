// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import TableHarness from '../core/__fixtures__/TableHarness.svelte';
import { TableColumns } from '../factories';

/**
 * A field the column did not expect. Rows come out of JSON columns and foreign
 * APIs, so a cell meets values nobody typed; it may draw something useless, but
 * it must not throw — that would take every other row down with it.
 */

/** What the columns were told; the rows below keep to the `id` only. */
type Row = { id: number; v: string };

const row = (item: Row) => item.v;
const CELLS = {
  'a plain column': { accessor: 'v', title: 'V' },
  text: TableColumns.text<Row>('v', 'V'),
  number: TableColumns.number<Row>('v', 'V'),
  date: TableColumns.date<Row>('v', 'V'),
  'relative date': TableColumns.date<Row>('v', 'V', { format: 'relative', onClick: () => {} }),
  link: TableColumns.link<Row>('v', 'V', { maxLength: 5 }),
  'link, address and label from functions': TableColumns.link<Row>('v', 'V', {
    href: row,
    text: row,
    maxLength: 5
  }),
  status: TableColumns.status<Row>('v', 'V', { statusKey: 'v' }),
  copy: TableColumns.copy<Row>('v', 'V', { valueKey: 'v' }),
  avatar: TableColumns.userAvatar<Row>('v', 'V', { nameKey: 'v', emailKey: 'v', avatarKey: 'v' })
};

const VALUES: Array<[string, unknown]> = [
  ['a string', 'abc'],
  ['null', null],
  ['undefined', undefined],
  ['NaN', Number.NaN],
  ['a bigint', 7n],
  ['an invalid Date', new Date(Number.NaN)],
  ['a day that does not exist', '2026-02-30'],
  ['an object', { a: 1 }],
  ['an array', [1, 2]],
  ['a symbol', Symbol('s')],
  ['an object whose toString is a field', { toString: 'n/a' }],
  ['an object without a prototype', Object.assign(Object.create(null), { x: 1 })]
];

let comp: Record<string, unknown> | undefined;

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

it.each(
  Object.entries(CELLS).flatMap(([cell, column]) =>
    VALUES.map(([name, value]) => [cell, name, column, value] as const)
  )
)('%s draws %s', (_cell, _name, column, value) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  comp = mount(TableHarness, {
    target: document.body,
    props: {
      items: [
        { id: 1, v: value },
        { id: 2, v: 'the other row' }
      ],
      columns: [{ accessor: 'id', title: 'Id' }, column]
    } as never
  }) as Record<string, unknown>;
  flushSync();
  expect(document.querySelectorAll('tbody tr[data-row-index]')).toHaveLength(2);
  expect(document.querySelectorAll('[data-testid^="mobile-card-"]')).toHaveLength(2);
});
