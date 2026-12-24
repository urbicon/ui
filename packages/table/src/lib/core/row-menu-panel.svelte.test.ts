// @vitest-environment jsdom
import { Menu } from '@urbicon-ui/blocks';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import TableHarness from './__fixtures__/TableHarness.svelte';

/**
 * The panel of a row's Menu renders in the DOM of its cell. Its header and
 * footer are outside the `role="menu"` in it, and what happens there is still
 * the menu's: a click is no row click, and a key it leaves to a field does not
 * reach the grid. A real Menu, because the table finds the panel by an
 * attribute the Menu sets.
 */

type Row = { id: number; name: string };

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function renderGrid() {
  const onRowClick = vi.fn();
  const actions = createRawSnippet((item: () => Row) => ({
    render: () => `<div data-testid="cell-${item().id}"></div>`,
    setup: (target: Element) => {
      const menu = mount(Menu, {
        target,
        props: {
          items: ['Rename'],
          open: item().id === 2,
          customHeader: createRawSnippet(() => ({
            render: () => '<div><p>Row two</p><input aria-label="Search"></div>'
          }))
        }
      });
      return () => unmount(menu);
    }
  }));
  const props: Record<string, unknown> = {
    items: [1, 2, 3].map((id) => ({ id, name: `Person ${id}` })),
    columns: [
      { accessor: 'name', title: 'Name' },
      { accessor: 'id', title: 'Actions', cell: actions }
    ],
    selectionMode: 'multi',
    onRowClick
  };
  const instance = mount(TableHarness, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
  const find = <T extends Element>(selector: string) => {
    const el = document.querySelector<T>(selector);
    if (!el) throw new Error(`no ${selector}`);
    return el;
  };
  return { onRowClick, find };
}

describe('the header of a Menu in a cell', () => {
  it('takes a click for itself; the cell around the menu leaves it to the row', () => {
    const { onRowClick, find } = renderGrid();
    find<HTMLElement>('[data-menu-panel] p').click();
    expect(onRowClick).not.toHaveBeenCalled();

    find<HTMLElement>('[data-testid="cell-2"]').click();
    expect(onRowClick).toHaveBeenCalledTimes(1);
  });

  it('keeps a key the menu leaves to a field; the same key on the row is the grid’s', () => {
    const { find } = renderGrid();
    const press = (el: HTMLElement) => {
      el.focus();
      const event = new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true });
      el.dispatchEvent(event);
      flushSync();
      return event.defaultPrevented;
    };
    const field = find<HTMLElement>('[data-menu-panel] input');
    expect(press(field)).toBe(false);
    expect(document.activeElement).toBe(field);

    expect(press(find<HTMLElement>('tbody tr[data-row-index="1"]'))).toBe(true);
  });
});
