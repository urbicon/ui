// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { InternalTableContext } from '#lib/stores/TableStore.svelte.js';
import type { Column } from '#lib/types/tableTypes.js';
import TableHarness from './__fixtures__/TableHarness.svelte';

/**
 * Where the keyboard is after a key: the row that has the focus, the row that
 * holds the tab stop, and whether a key was the grid's at all.
 */

type Row = { id: number; name: string; team: string };

const rowsOf = (from: number, count: number): Row[] =>
  Array.from({ length: count }, (_, i) => ({
    id: from + i,
    name: `n${from + i}`,
    team: i < count / 2 ? 'x' : 'y'
  }));

const COLUMNS: Column[] = [
  { accessor: 'name', title: 'Name' },
  { accessor: 'team', title: 'Team' }
];

let dispose: (() => void) | undefined;
let ctx: InternalTableContext;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function mountTable(props: Record<string, unknown>) {
  const all = {
    items: rowsOf(1, 6),
    columns: COLUMNS,
    selectionMode: 'multi',
    onReady: (ready: InternalTableContext) => (ctx = ready)
  };
  Object.defineProperties(all, Object.getOwnPropertyDescriptors(props));
  const instance = mount(TableHarness, { target: document.body, props: all as never });
  dispose = () => unmount(instance);
  flushSync();
}

const find = (selector: string): HTMLElement => {
  const el = document.querySelector<HTMLElement>(`[data-table-layout="desktop"] ${selector}`);
  if (!el) throw new Error(`nothing matches ${selector}`);
  return el;
};
const row = (index: number) => find(`tbody tr[data-row-index="${index}"]`);
const focused = () => (document.activeElement as HTMLElement | null)?.dataset.rowIndex;
const focusedKey = () => (document.activeElement as HTMLElement | null)?.dataset.rowKey;
const tabStops = () =>
  [
    ...document.querySelectorAll<HTMLElement>(
      '[data-table-layout="desktop"] tbody tr[tabindex="0"]'
    )
  ].map((el) => el.dataset.rowIndex);

async function press(el: HTMLElement, key: string, init: KeyboardEventInit = {}) {
  el.focus();
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
  el.dispatchEvent(event);
  flushSync();
  await tick();
  await tick();
  flushSync();
  return event;
}

describe('the arrow keys step from the row they are pressed in', () => {
  it('on a row that got the focus from a click or a script', async () => {
    mountTable({});
    await press(row(3), 'ArrowDown');
    expect(focused()).toBe('4');
    expect(tabStops()).toEqual(['4']);
    await press(row(2), 'ArrowUp');
    expect(focused()).toBe('1');
  });

  it('on a control inside a row', async () => {
    mountTable({});
    await press(row(2).querySelector('input') as HTMLElement, 'ArrowDown');
    expect(focused()).toBe('3');
    await press(row(2).querySelector('input') as HTMLElement, 'ArrowUp');
    expect(focused()).toBe('1');
  });

  it('on a group header, to the rows next to it', async () => {
    mountTable({ viewDefaults: { groupBy: 'team' } });
    const second = find('tr[data-group-key="y"] [data-group-toggle]');
    await press(second, 'ArrowDown');
    expect(focused()).toBe('3');
    await press(second, 'ArrowUp');
    expect(focused()).toBe('2');
  });

  it('and not up from the first group header, which has no row above', async () => {
    mountTable({ viewDefaults: { groupBy: 'team' } });
    const first = find('tr[data-group-key="x"] [data-group-toggle]');
    const event = await press(first, 'ArrowUp');
    expect(document.activeElement).toBe(first);
    expect(event.defaultPrevented).toBe(false);
    await press(first, 'ArrowDown');
    expect(focused()).toBe('0');
  });

  it('on a control in an expanded detail, to the rows next to it', async () => {
    mountTable({
      expandedRowContent: createRawSnippet(() => ({ render: () => '<button data-in>in</button>' }))
    });
    ctx.toggleExpand(2);
    flushSync();
    await press(find('[data-in]'), 'ArrowDown');
    expect(focused()).toBe('2');
    await press(find('[data-in]'), 'ArrowUp');
    expect(focused()).toBe('1');
  });

  it('on a control in a table inside a detail, whose rows are not the grid’s', async () => {
    const inner =
      '<table><tbody><tr data-row-index="0"><td><button data-in>in</button></td></tr></tbody></table>';
    mountTable({ expandedRowContent: createRawSnippet(() => ({ render: () => inner })) });
    ctx.toggleExpand(3);
    flushSync();
    await press(find('[data-in]'), 'ArrowDown');
    expect(focusedKey()).toBe('4');
  });
});

describe('a field in a cell keeps its keys', () => {
  // On the middle one of three pages, so that the page keys have somewhere to go.
  const cellWith = (html: string) =>
    mountTable({
      viewDefaults: { pageSize: 3, page: 2 },
      items: rowsOf(1, 9),
      columns: [
        ...COLUMNS,
        { id: 'own', title: 'Own', cell: createRawSnippet(() => ({ render: () => html })) }
      ]
    });
  const KEYS = ['ArrowDown', 'ArrowUp', 'Home', 'End', 'PageDown', 'PageUp'];

  it.each([
    ['a text field', '<input data-own>'],
    ['a number field', '<input type="number" data-own>'],
    ['a radio button', '<input type="radio" data-own>'],
    ['a select', '<select data-own><option>a</option></select>'],
    ['a textarea', '<textarea data-own></textarea>'],
    ['editable text', '<div contenteditable="true" tabindex="0" data-own>text</div>']
  ])('%s', async (_, html) => {
    cellWith(html);
    const field = row(1).querySelector('[data-own]') as HTMLElement;
    for (const key of KEYS) {
      const event = await press(field, key);
      expect([key, event.defaultPrevented]).toEqual([key, false]);
      expect(document.activeElement).toBe(field);
      expect(ctx.view.page).toBe(2);
    }
  });

  it('a text field in the shadow DOM of a custom element', async () => {
    cellWith('<span data-host></span>');
    const field = document.createElement('input');
    row(1).querySelector('[data-host]')?.attachShadow({ mode: 'open' }).append(field);
    for (const key of KEYS) {
      const event = await press(field, key, { composed: true });
      expect([key, event.defaultPrevented]).toEqual([key, false]);
    }
    expect(ctx.view.page).toBe(2);
  });

  it.each([
    ['a checkbox', '<input type="checkbox" data-own>'],
    ['a button', '<button data-own>b</button>'],
    ['a link', '<a href="#x" data-own>l</a>']
  ])('control: %s has no use for them and leads back to the rows', async (_, html) => {
    cellWith(html);
    await press(row(1).querySelector('[data-own]') as HTMLElement, 'ArrowDown');
    expect(focused()).toBe('2');
  });
});

describe('the place in the list', () => {
  const page = (rows: Row[], extra: Record<string, unknown> = {}) => ({
    processing: 'server',
    items: rows,
    total: 18,
    ...extra
  });
  const PAGED = { pageSize: 6 };

  it('outlives a refresh that brings the same page', async () => {
    let source = $state.raw(page(rowsOf(1, 6)));
    mountTable({
      items: undefined,
      viewDefaults: PAGED,
      get source() {
        return source;
      }
    });
    await press(row(2), 'ArrowDown');
    expect(tabStops()).toEqual(['3']);

    source = page(rowsOf(1, 6).map((item) => ({ ...item, name: `${item.name}*` })));
    flushSync();
    expect(row(3).textContent).toContain('n4*');
    expect([focused(), tabStops()]).toEqual(['3', ['3']]);
  });

  it('is the last row when there are fewer', async () => {
    let source = $state.raw(page(rowsOf(1, 6)));
    mountTable({
      items: undefined,
      viewDefaults: PAGED,
      get source() {
        return source;
      }
    });
    await press(row(0), 'End');
    expect(tabStops()).toEqual(['5']);
    source = page(rowsOf(1, 3));
    flushSync();
    expect(tabStops()).toEqual(['2']);
  });

  // `loading` is what a `query` source sets while a page is on its way.
  it.each([true, false])(
    'is the first row of a server page that arrives later (loading state: %s)',
    async (loading) => {
      let source = $state.raw(page(rowsOf(1, 6)));
      mountTable({
        items: undefined,
        viewDefaults: PAGED,
        get source() {
          return source;
        }
      });
      await press(row(3), 'PageDown');
      expect(ctx.view.page).toBe(2);
      if (loading) {
        source = page(rowsOf(1, 6), { loading: true });
        flushSync();
        expect(focused()).toBeUndefined();
      } else {
        expect(focused()).toBe('0');
      }

      source = page(rowsOf(7, 6));
      flushSync();
      await tick();
      expect([focused(), focusedKey()]).toEqual(['0', '7']);
      expect(tabStops()).toEqual(['0']);
    }
  );

  it('is the first row of the next page also when the rows have no `id`', async () => {
    const nameless = (from: number) => rowsOf(from, 6).map(({ id: _, ...rest }) => rest as Row);
    let source = $state.raw(page(nameless(1)));
    mountTable({
      items: undefined,
      viewDefaults: PAGED,
      get source() {
        return source;
      }
    });
    await press(row(3), 'PageDown');
    source = page(nameless(1), { loading: true });
    flushSync();
    source = page(nameless(7));
    flushSync();
    await tick();
    expect(focused()).toBe('0');
    expect(row(0).textContent).toContain('n7');
  });

  // Neither moves the focus off `<body>`, where the lost row has left it.
  it.each([
    ['pointerdown', true],
    ['pointerdown', false],
    ['wheel', true],
    ['wheel', false]
  ])('is left alone after a %s on the page (loading state: %s)', async (type, loading) => {
    const text = document.createElement('p');
    let source = $state.raw(page(rowsOf(1, 6)));
    mountTable({
      items: undefined,
      viewDefaults: PAGED,
      get source() {
        return source;
      }
    });
    document.body.append(text);
    await press(row(0), 'PageDown');
    if (loading) {
      source = page(rowsOf(1, 6), { loading: true });
      flushSync();
    }
    text.dispatchEvent(new Event(type, { bubbles: true }));
    (document.activeElement as HTMLElement).blur();
    source = page(rowsOf(7, 6));
    flushSync();
    await tick();
    expect(row(0).textContent).toContain('n7');
    expect(document.activeElement).toBe(document.body);
  });

  it('is left alone when the reader has gone elsewhere meanwhile', async () => {
    const elsewhere = document.createElement('input');
    let source = $state.raw(page(rowsOf(1, 6)));
    mountTable({
      items: undefined,
      viewDefaults: PAGED,
      get source() {
        return source;
      }
    });
    document.body.append(elsewhere);
    await press(row(0), 'PageDown');
    elsewhere.focus();
    source = page(rowsOf(7, 6));
    flushSync();
    await tick();
    expect(document.activeElement).toBe(elsewhere);

    // And the wish is spent: a later page does not claim the focus.
    elsewhere.blur();
    source = page(rowsOf(13, 6));
    flushSync();
    await tick();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('Shift and an arrow on a column header', () => {
  const headers = () =>
    [...document.querySelectorAll('[data-table-layout="desktop"] thead th')]
      .map((th) => (th as HTMLElement).dataset.testid?.replace('column-header-', ''))
      .filter((id) => id && id !== 'selection-header');
  const COLS = ['a', 'b', 'c', 'd'].map((id) => ({ accessor: id, title: id, sortable: true }));
  const control = (id: string) => find(`[data-testid="column-header-${id}"] [role="button"]`);

  it.each([
    ['ArrowRight', ['b', 'a', 'c', 'd'], 'a'],
    ['ArrowLeft', ['a', 'c', 'b', 'd'], 'c']
  ])('%s moves the column and keeps the focus on it', async (key, order, id) => {
    mountTable({ columns: COLS, enableColumnReorder: true });
    await press(control(id), key, { shiftKey: true });
    expect(headers()).toEqual(order);
    expect(document.activeElement).toBe(control(id));
  });

  it('moves the column it is on while others are hidden', async () => {
    mountTable({
      columns: COLS,
      enableColumnReorder: true,
      prefs: { defaults: { hiddenColumns: ['b'] } }
    });
    expect(headers()).toEqual(['a', 'c', 'd']);
    await press(control('d'), 'ArrowLeft', { shiftKey: true });
    expect(headers()).toEqual(['a', 'd', 'c']);
    ctx.showAllColumns();
    flushSync();
    expect(headers()).toEqual(['a', 'b', 'd', 'c']);
    // The order exists now, and `b` is in it.
    ctx.hideColumn('b');
    flushSync();
    await press(control('c'), 'ArrowLeft', { shiftKey: true });
    expect(headers()).toEqual(['a', 'c', 'd']);
  });

  it('leaves a hidden column where it is when one moves past it and back', async () => {
    mountTable({
      columns: COLS,
      enableColumnReorder: true,
      prefs: { defaults: { hiddenColumns: ['b'] } }
    });
    await press(control('a'), 'ArrowRight', { shiftKey: true });
    expect(ctx.columnOrder).toEqual(['c', 'b', 'a', 'd']);
    await press(control('a'), 'ArrowLeft', { shiftKey: true });
    expect(ctx.columnOrder).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('Escape', () => {
  it('drops a selection whose rows are on another server page', async () => {
    mountTable({
      items: undefined,
      source: { processing: 'server', items: rowsOf(1, 6), total: 18 },
      viewDefaults: { pageSize: 6 },
      initialSelectedIds: [17]
    });
    expect([...ctx.state.selectedIds]).toEqual([17]);
    await press(row(0), 'Escape');
    expect([...ctx.state.selectedIds]).toEqual([]);
  });
});

describe('the rows in the DOM', () => {
  it('take no `id` that belongs to the page', () => {
    const items = [{ id: 'main', name: 'n', team: 'nav' }];
    mountTable({ items, viewDefaults: { groupBy: 'team' } });
    expect(document.querySelectorAll('tr[id]')).toHaveLength(0);
    expect(find('tr[data-row-key="main"]')).toBe(row(0));
    expect(find('tr[data-group-key="nav"]').textContent).toContain('nav');
  });
});
