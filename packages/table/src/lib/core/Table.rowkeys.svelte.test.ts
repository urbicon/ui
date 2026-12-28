// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InternalTableContext } from '../stores/TableStore.svelte';
import { normalizeItems } from '../utils';
import TableHarness from './__fixtures__/TableHarness.svelte';

/**
 * Row identity and row keys, across every way the table draws a row.
 *
 * Two different things, and the matrix below checks both on each layout:
 *
 * - The **identity** is what selection, expansion, `activeRowId` and live
 *   updates match on. It is the row's `id`, so two rows with one `id` are one
 *   row to all four; a row without a usable `id` gets a string no numeric id
 *   can equal.
 * - The **key** is what the lists and the row's `data-row-key` are built on, and it is
 *   unique whatever the data says: a repeated `{#each}` key throws, and takes
 *   the whole table with it.
 */

type AnyRow = Record<string, unknown>;

/** Every row set names the identity it expects, position by position. */
const ROW_SETS: Record<string, { rows: AnyRow[]; ids: Array<string | number> }> = {
  // Positive control: the case every other one is measured against.
  'unique ids': {
    rows: [
      { id: 1, name: 'a', team: 'x' },
      { id: 2, name: 'b', team: 'y' },
      { id: 3, name: 'c', team: 'x' },
      { id: 4, name: 'd', team: 'y' }
    ],
    ids: [1, 2, 3, 4]
  },
  'no ids': {
    rows: [
      { name: 'a', team: 'x' },
      { name: 'b', team: 'y' },
      { name: 'c', team: 'x' },
      { name: 'd', team: 'y' }
    ],
    ids: ['__index:0', '__index:1', '__index:2', '__index:3']
  },
  'a row without an id among numeric ids': {
    rows: [
      { id: 1, name: 'a', team: 'x' },
      { id: 2, name: 'b', team: 'y' },
      { id: 3, name: 'c', team: 'x' },
      { name: 'd', team: 'y' }
    ],
    ids: [1, 2, 3, '__index:3']
  },
  'one id on several rows': {
    rows: [
      { id: 1, name: 'a', team: 'x' },
      { id: 2, name: 'b', team: 'y' },
      { id: 1, name: 'c', team: 'x' },
      { id: 1, name: 'd', team: 'y' }
    ],
    ids: [1, 2, 1, 1]
  },
  'repeated ids and rows without one': {
    rows: [
      { id: 1, name: 'a', team: 'x' },
      { name: 'b', team: 'y' },
      { id: 1, name: 'c', team: 'x' },
      { name: 'd', team: 'y' }
    ],
    ids: [1, '__index:1', 1, '__index:3']
  },
  'a number and the string that reads like it': {
    rows: [
      { id: 1, name: 'a', team: 'x' },
      { id: '1', name: 'b', team: 'x' },
      { id: 2, name: 'c', team: 'y' },
      { id: '2', name: 'd', team: 'y' }
    ],
    ids: [1, '1', 2, '2']
  },
  'ids of a type that cannot identify a row': {
    rows: [
      { id: null, name: 'a', team: 'x' },
      { id: { oid: 7 }, name: 'b', team: 'y' },
      { id: true, name: 'c', team: 'x' },
      { id: 7n, name: 'd', team: 'y' }
    ],
    ids: ['__index:0', '__index:1', '__index:2', '__index:3']
  },
  'repeated edge values': {
    rows: [
      { id: Number.NaN, name: 'a', team: 'x' },
      { id: Number.NaN, name: 'b', team: 'x' },
      { id: '', name: 'c', team: 'y' },
      { id: '', name: 'd', team: 'y' }
    ],
    ids: ['__index:0', '__index:1', '', '']
  },
  'ids spelled like the fallback': {
    rows: [
      { id: '__index:9', name: 'a', team: 'x' },
      { id: '__index:9', name: 'b', team: 'y' },
      { name: 'c', team: 'x' },
      { id: -1, name: 'd', team: 'y' }
    ],
    ids: ['__index:9', '__index:9', '__index:2', -1]
  }
};

/** Rows of a manual server page go through the same store slot as `items`. */
const LAYOUTS: Record<string, (rows: AnyRow[]) => Record<string, unknown>> = {
  flat: (items) => ({ items }),
  grouped: (items) => ({ items, viewDefaults: { groupBy: 'team' } }),
  virtualized: (items) => ({ items, virtualized: true, virtualHeight: '400px' }),
  'server page': (items) => ({
    items: undefined,
    source: { processing: 'server', items, total: 40 }
  })
};

const COLUMNS = [
  { accessor: 'name', title: 'Name', sortable: true },
  { accessor: 'team', title: 'Team' }
];

const detail = createRawSnippet(() => ({ render: () => '<div class="detail">detail</div>' }));

let target: HTMLElement | undefined;
let comp: Record<string, unknown> | undefined;
let ctx: InternalTableContext;
let restoreViewport: () => void;

function mountTable(props: Record<string, unknown>): HTMLElement {
  target = document.createElement('div');
  document.body.appendChild(target);
  // Descriptors, not a spread: a spread reads a reactive getter once.
  const all = Object.defineProperties(
    { columns: COLUMNS, onReady: (c: InternalTableContext) => (ctx = c) },
    Object.getOwnPropertyDescriptors(props)
  );
  comp = mount(TableHarness, { target, props: all as never }) as Record<string, unknown>;
  flushSync();
  return target;
}

const desktopRows = () => [
  ...(target as HTMLElement).querySelectorAll<HTMLElement>(
    '[data-table-layout="desktop"] tbody tr[data-row-index]'
  )
];
const cards = () => [
  ...(target as HTMLElement).querySelectorAll<HTMLElement>(
    '[data-table-layout="mobile"] [data-testid^="mobile-card-"]'
  )
];
const nameOf = (row: HTMLElement) =>
  row.querySelector('[data-testid$="-name"]')?.textContent?.trim();
/** The names on the desktop rows, sorted — a grouped table orders them by group. */
const names = () => desktopRows().map(nameOf).sort();
const rowNamed = (name: string) => {
  const row = desktopRows().find((candidate) => nameOf(candidate) === name);
  if (!row) throw new Error(`no row named "${name}"`);
  return row;
};
const namesWhere = (selector: string) =>
  desktopRows()
    .filter((row) => row.matches(selector))
    .map(nameOf)
    .sort();
/** Names of every row that shares its identity with the row at `index`. */
const sharing = ({ rows, ids }: (typeof ROW_SETS)[string], index: number) =>
  rows
    .filter((_, i) => ids[i] === ids[index])
    .map((row) => row.name)
    .sort();

beforeEach(() => {
  // The duplicate-id warning has its own tests below.
  vi.spyOn(console, 'warn').mockImplementation(() => {});

  // jsdom lays nothing out: without a height the virtualizer renders no row
  // and every assertion here would hold over an empty list.
  let owner: object = HTMLElement.prototype;
  while (!Object.getOwnPropertyDescriptor(owner, 'clientHeight')) {
    owner = Object.getPrototypeOf(owner);
  }
  const original = Object.getOwnPropertyDescriptor(owner, 'clientHeight') as PropertyDescriptor;
  Object.defineProperty(owner, 'clientHeight', { configurable: true, get: () => 400 });
  restoreViewport = () => Object.defineProperty(owner, 'clientHeight', original);
});

afterEach(async () => {
  if (comp) {
    try {
      await unmount(comp);
    } catch {
      // A table that threw while rendering cannot be taken down cleanly.
    }
  }
  target?.remove();
  document.body.replaceChildren();
  comp = undefined;
  target = undefined;
  restoreViewport();
  vi.restoreAllMocks();
});

describe.each(Object.entries(LAYOUTS))('%s', (layout, propsFor) => {
  describe.each(Object.entries(ROW_SETS))('%s', (_, set) => {
    it('draws every row once, in both layouts, each under a key of its own', () => {
      mountTable(propsFor(set.rows));

      expect(names()).toEqual(['a', 'b', 'c', 'd']);
      expect(cards()).toHaveLength(4);

      const keys = desktopRows().map((row) => row.dataset.rowKey);
      expect(new Set(keys).size).toBe(4);
    });

    it('selects by identity: the clicked row and the rows that share its id', () => {
      mountTable({ ...propsFor(set.rows), selectionMode: 'multi' });

      for (let i = 0; i < set.rows.length; i++) {
        const row = rowNamed(set.rows[i].name as string);
        row.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
        flushSync();

        expect([...ctx.state.selectedIds]).toEqual([set.ids[i]]);
        expect(namesWhere('[aria-selected="true"]')).toEqual(sharing(set, i));
        expect(ctx.selectedItems.map((item) => item.name).sort()).toEqual(sharing(set, i));

        ctx.deselectAll();
        flushSync();
      }
    });

    it('takes the same identity by keyboard as by mouse', () => {
      mountTable({ ...propsFor(set.rows), selectionMode: 'multi' });

      for (let i = 0; i < set.rows.length; i++) {
        const row = rowNamed(set.rows[i].name as string);
        row.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        flushSync();

        expect([...ctx.state.selectedIds]).toEqual([set.ids[i]]);

        ctx.deselectAll();
        flushSync();
      }
    });

    it('select-all takes every row, and gives every row back', () => {
      mountTable({ ...propsFor(set.rows), selectionMode: 'multi' });

      ctx.toggleAll();
      flushSync();
      expect(ctx.allSelected).toBe(true);
      expect(namesWhere('[aria-selected="true"]')).toEqual(['a', 'b', 'c', 'd']);

      ctx.toggleAll();
      flushSync();
      expect(ctx.state.selectedIds.size).toBe(0);
    });

    it('expands by identity', () => {
      mountTable({ ...propsFor(set.rows), expandable: true, expandedRowContent: detail });

      for (let i = 0; i < set.rows.length; i++) {
        const toggle = () =>
          rowNamed(set.rows[i].name as string)
            .querySelector<HTMLButtonElement>('.table-expand-button')
            ?.click();
        toggle();
        flushSync();
        expect(namesWhere('[aria-expanded="true"]')).toEqual(sharing(set, i));
        toggle();
        flushSync();
        expect(namesWhere('[aria-expanded="true"]')).toEqual([]);
      }
    });

    it('keeps the identity through sorting and filtering', () => {
      mountTable({ ...propsFor(set.rows), selectionMode: 'multi' });
      ctx.selectItem(set.ids[3]);
      flushSync();
      const selected = sharing(set, 3);
      expect(namesWhere('[aria-selected="true"]')).toEqual(selected);

      ctx.setSort({ column: 'name', direction: 'desc' });
      flushSync();
      if (layout === 'flat' || layout === 'virtualized') {
        expect(desktopRows().map(nameOf)).toEqual(['d', 'c', 'b', 'a']);
      }
      expect(namesWhere('[aria-selected="true"]')).toEqual(selected);

      // The server arm hands the rows through; there is nothing to filter here.
      if (layout === 'server page') return;
      ctx.setSearch('d');
      flushSync();
      expect(names()).toEqual(['d']);
      expect(namesWhere('[aria-selected="true"]')).toEqual(['d']);
    });

    it('survives an insert, an update and a delete from a live feed', () => {
      mountTable({ ...propsFor(set.rows), enableLiveUpdates: true });

      ctx.pushInsert({ name: 'without id', team: 'x' });
      ctx.pushInsert({ id: 99, name: 'with id', team: 'y' });
      ctx.applyAllUpdates();
      flushSync();
      expect(names()).toEqual(['a', 'b', 'c', 'd', 'with id', 'without id'].sort());
      expect(new Set(desktopRows().map((row) => row.dataset.rowKey)).size).toBe(6);

      ctx.pushUpdate(set.ids[0], { team: 'y' });
      ctx.applyAllUpdates();
      flushSync();
      expect(names()).toHaveLength(6);

      ctx.pushDelete(set.ids[0]);
      ctx.applyAllUpdates();
      flushSync();
      const gone = sharing(set, 0);
      expect(names()).toEqual(
        ['a', 'b', 'c', 'd', 'with id', 'without id'].filter((name) => !gone.includes(name)).sort()
      );
    });
  });
});

describe('the fallback identity', () => {
  const rows = (...labels: string[]) => labels.map((name) => ({ name, team: 'x' }));

  it('is the position in the list, under a prefix', () => {
    mountTable({
      items: rows('a', 'b'),
      selectionMode: 'multi',
      initialSelectedIds: ['__index:1']
    });
    expect(namesWhere('[aria-selected="true"]')).toEqual(['b']);
  });

  it('is not reached by a bare number: a position stored by an older version selects nothing', () => {
    // The numbers sit in storage under `prefs.persistSelection` and in
    // consumers' own state. On a table with ids they name real rows, so a row
    // without one must not answer to them.
    mountTable({ items: rows('a', 'b'), selectionMode: 'multi', initialSelectedIds: [0, 1] });
    expect(namesWhere('[aria-selected="true"]')).toEqual([]);
  });

  it('stays with its row when the page turns', () => {
    mountTable({
      items: rows('a', 'b', 'c', 'd'),
      selectionMode: 'multi',
      viewDefaults: { pageSize: 2 }
    });
    ctx.selectItem('__index:2');
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual([]);
    ctx.goToPage(2);
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual(['c']);
  });

  it('stays with its row when rows are appended to `items`', () => {
    let items = $state.raw(rows('a', 'b'));
    mountTable({
      get items() {
        return items;
      },
      selectionMode: 'multi'
    });
    ctx.selectItem('__index:1');
    flushSync();
    items = [...items, ...rows('c')];
    flushSync();
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(namesWhere('[aria-selected="true"]')).toEqual(['b']);
  });

  it.each<[string, (list: AnyRow[], picked: AnyRow, foreign: AnyRow) => AnyRow[]]>([
    ['a copy of it is appended', (list, picked) => [...list, { ...picked, name: 'copy' }]],
    [
      'two copies of it are appended',
      (list, picked) => [...list, { ...picked, name: 'copy' }, { ...picked, name: 'copy' }]
    ],
    [
      'a copy of it takes the place of an earlier row',
      (list, picked) => [{ ...picked, name: 'copy' }, ...list.slice(1)]
    ],
    ['a row of another table is appended', (list, _, foreign) => [...list, foreign]],
    [
      'a row of another table takes the place of an earlier row',
      (list, _, foreign) => [foreign, ...list.slice(1)]
    ]
  ])('stays with its row when %s', (_, change) => {
    // What a table hands out carries the number its row had there.
    const foreign = normalizeItems<AnyRow>(rows('x', 'y', 'foreign'))[2];
    let picked: AnyRow = {};
    let items = $state.raw<AnyRow[]>(rows('a', 'b', 'c'));
    mountTable({
      get items() {
        return items;
      },
      selectionMode: 'multi',
      onSelectionChange: (selected: AnyRow[]) => (picked = selected[0])
    });
    ctx.selectItem('__index:2');
    flushSync();
    expect([picked.__index, foreign.__index]).toEqual(['__index:2', '__index:2']);

    items = change(items, picked, foreign);
    flushSync();
    expect(desktopRows()).toHaveLength(items.length);
    expect(namesWhere('[aria-selected="true"]')).toEqual(['c']);
    expect(ctx.selectedItems.map((item) => item.name)).toEqual(['c']);
  });

  it('is the position again once a live insert came in, as after the next fetch', () => {
    let items = $state.raw<AnyRow[]>(rows('a', 'b', 'c'));
    mountTable({
      get items() {
        return items;
      },
      selectionMode: 'multi',
      enableLiveUpdates: true
    });
    ctx.selectItem('__index:2');
    ctx.pushDelete('__index:0');
    ctx.applyAllUpdates();
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual(['c']);

    ctx.pushInsert({ name: 'd', team: 'x' });
    ctx.applyAllUpdates();
    flushSync();
    expect(ctx.state.items.map((item) => item.__index)).toEqual([
      '__index:0',
      '__index:1',
      '__index:2'
    ]);
    ctx.setSelectedIds(['__index:1']);
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual(['c']);

    items = rows('b', 'c', 'd');
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual(['c']);
  });

  it('is on the rows a callback hands out, and such a row can go back in', () => {
    const picked: AnyRow[][] = [];
    mountTable({
      items: rows('a', 'b'),
      selectionMode: 'multi',
      enableLiveUpdates: true,
      onSelectionChange: (items: AnyRow[]) => picked.push(items)
    });
    ctx.selectItem('__index:1');
    flushSync();
    const row = picked.at(-1)?.[0] as AnyRow;
    expect(row.__index).toBe('__index:1');

    // "Duplicate this row": a copy without an id is a new row, not a second
    // drawing of the old one.
    ctx.pushInsert({ ...row, name: 'copy of b' });
    ctx.applyAllUpdates();
    flushSync();
    expect(names()).toEqual(['a', 'b', 'copy of b']);
    expect(namesWhere('[aria-selected="true"]')).toEqual(['b']);
  });

  it('holds for rows a consumer writes through the context', () => {
    mountTable({ items: rows('a'), selectionMode: 'multi' });
    ctx.selectItem('__index:0');
    ctx.state.items = [...rows('b'), ...ctx.state.items, ...rows('c')];
    flushSync();
    expect(names()).toEqual(['a', 'b', 'c']);
    expect(namesWhere('[aria-selected="true"]')).toEqual(['a']);

    ctx.setSelectedIds([ctx.state.items[2].__index as string]);
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual(['c']);
  });

  it('gives way to an id the row is saved under', () => {
    let items = $state.raw<AnyRow[]>(rows('a', 'b'));
    mountTable({
      get items() {
        return items;
      },
      selectionMode: 'multi'
    });
    items = [items[0], { ...ctx.state.items[1], id: 42 }];
    flushSync();
    expect(rowNamed('b').dataset.rowKey).toBe('42');
    ctx.selectItem(42);
    flushSync();
    expect(namesWhere('[aria-selected="true"]')).toEqual(['b']);
    expect(ctx.selectedItems).toEqual([{ id: 42, name: 'b', team: 'x' }]);
  });

  it('draws an empty row for an entry that is no object at all', () => {
    mountTable({ items: [null, { id: 1, name: 'a', team: 'x' }, undefined] as unknown[] });
    expect(desktopRows()).toHaveLength(3);
  });
});

describe('the duplicate-id warning', () => {
  const duplicateWarnings = () =>
    vi.mocked(console.warn).mock.calls.filter(([message]) => /share/.test(String(message)));

  it('names the ids once, however many rows carry them', () => {
    mountTable({
      items: Array.from({ length: 60 }, (_, i) => ({ id: i % 3 ? i : 'dup', name: `n${i}` })),
      viewDefaults: { pageSize: 100 }
    });
    expect(duplicateWarnings()).toHaveLength(1);
    expect(duplicateWarnings()[0][1]).toEqual(['dup']);
  });

  it('speaks again for new ids, and not for a refresh with the same ones', () => {
    let items = $state.raw<AnyRow[]>([
      { id: 1, name: 'a' },
      { id: 1, name: 'b' }
    ]);
    mountTable({
      get items() {
        return items;
      }
    });
    expect(duplicateWarnings()).toHaveLength(1);

    items = items.map((row) => ({ ...row }));
    flushSync();
    expect(duplicateWarnings()).toHaveLength(1);

    items = [...items, { id: 2, name: 'c' }, { id: 2, name: 'd' }];
    flushSync();
    expect(duplicateWarnings()).toHaveLength(2);
    expect(duplicateWarnings()[1][1]).toEqual([1, 2]);
  });

  it('is silent for unique ids, for rows without one, and for 1 beside "1"', () => {
    mountTable({ items: [{ id: 1 }, { id: '1' }, {}, {}, { id: null }] });
    expect(duplicateWarnings()).toHaveLength(0);
  });
});
