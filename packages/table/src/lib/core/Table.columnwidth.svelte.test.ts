// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import CustomCellFile from '#lib/cells/CustomCell.svelte';
import { CopyButton, CustomCell, LinkCell, UserAvatar } from '#lib/cells/index.js';
import LinkCellFile from '#lib/cells/LinkCell.svelte';
import UserAvatarFile from '#lib/cells/UserAvatar.svelte';
import { TableColumns } from '#lib/factories/TableColumns.js';
import type { Column } from '#lib/types/tableTypes.js';
import { installMemoryStorage, restoreStorage } from '../../../../../scripts/vitest-storage';
import OwnCellsHarness from './__fixtures__/OwnCellsHarness.svelte';
import TableHarness from './__fixtures__/TableHarness.svelte';

/**
 * Which cells are held at `column.width`: those with a `max-width` on the
 * `<td>`. Whether an engine then holds them is geometry and lives in
 * `e2e/table-column-width.spec.ts`.
 */

const row = {
  id: 1,
  name: 'Ada',
  note: 'A note',
  amount: 12,
  email: 'ada@example.com',
  url: 'https://example.com',
  at: '2026-03-14',
  status: 'active',
  nothing: undefined
};

let comp: Record<string, unknown> | undefined;

function mountColumns(columns: Column<typeof row>[], props: Record<string, unknown> = {}) {
  comp = mount(TableHarness as never, {
    target: document.body,
    props: { items: [row], columns, ...props } as never
  }) as Record<string, unknown>;
  flushSync();
}

const desktop = () => document.querySelector('[data-table-layout="desktop"]') as HTMLElement;
const bodyCell = (id: string) =>
  desktop().querySelector(`tbody tr[data-row-index] td[data-testid$="-1-${id}"]`) as HTMLElement;
const style = (el: Element | null) => el?.getAttribute('style') ?? '';
const isHeld = (id: string) => bodyCell(id).style.maxWidth !== '';

beforeEach(() => installMemoryStorage());
afterEach(() => {
  if (comp) unmount(comp);
  comp = undefined;
  document.body.replaceChildren();
  restoreStorage();
});

describe('column.width on the cells', () => {
  it('bounds the body cell, and neither the header nor the summary', () => {
    mountColumns(
      [
        { accessor: 'note', title: 'Note', width: '20rem', minWidth: '10rem' },
        { accessor: 'amount', title: 'Amount', width: '4rem', dataType: 'number' }
      ],
      { prefs: { defaults: { summaries: [{ column: 'amount', type: 'sum' }] } } }
    );
    expect(style(bodyCell('note'))).toBe('width: 20rem; min-width: 10rem; max-width: 20rem;');

    const header = desktop().querySelector('[data-testid="column-header-note"]');
    const summary = desktop().querySelector('[data-testid="summary-cell-amount"]');
    expect(style(header)).toContain('width: 20rem');
    expect(style(header)).not.toContain('max-width');
    expect(style(summary)).toContain('width: 4rem');
    expect(style(summary)).not.toContain('max-width');
  });

  it('leaves a column without a width alone', () => {
    mountColumns([{ accessor: 'note', title: 'Note' }]);
    expect(style(bodyCell('note'))).toBe('');
  });

  it.each(['20rem', '12.5px', '30ch'])('%s bounds the cell as it is', (width) => {
    mountColumns([{ accessor: 'note', title: 'Note', width }]);
    expect(bodyCell('note').style.width).toBe(width);
    expect(bodyCell('note').style.maxWidth).toBe(width);
  });

  // In Firefox `max-width: max-content` on a cell is short of the cell's
  // padding, so a keyword must not arrive there: inside `calc()` it is invalid.
  it.each(['auto', 'max-content', 'min-content', 'fit-content'])('%s sets no bound', (width) => {
    mountColumns([{ accessor: 'note', title: 'Note', width }]);
    expect(bodyCell('note').style.width).toBe(width);
    expect(bodyCell('note').style.maxWidth).toBe('');
  });

  it('defaults `min-width` to 4rem, so that a tiny width leaves something to read', () => {
    mountColumns([{ accessor: 'note', title: 'Note', width: '1px' }]);
    expect(style(bodyCell('note'))).toBe('width: 1px; min-width: 4rem; max-width: 1px;');
  });

  it('holds text that ends in an ellipsis, and nothing else', () => {
    const width = '10rem';
    const content = (item: typeof row) => item.note;
    mountColumns([
      { accessor: 'note', title: 'Text', width },
      { id: 'formatted', accessor: 'amount', title: 'Formatted', width, formatter: () => 'twelve' },
      { id: 'user', title: 'User', width, component: UserAvatar },
      {
        id: 'link',
        title: 'Link',
        width,
        component: LinkCell,
        componentProps: () => ({ href: row.url, text: 'x' })
      },
      {
        id: 'deadlink',
        title: 'Link',
        width,
        component: LinkCell,
        componentProps: () => ({ href: '', text: 'x' })
      },
      {
        id: 'custom',
        title: 'Custom',
        width,
        component: CustomCell,
        componentProps: () => ({ content })
      },
      { accessor: 'nothing', title: 'Empty', width },
      // Below: grows with its content.
      { accessor: 'amount', title: 'Number', width, dataType: 'number' },
      {
        id: 'wrapped',
        title: 'Wrapped',
        width,
        component: CustomCell,
        componentProps: () => ({ content, wrap: true })
      },
      {
        id: 'whole',
        title: 'Whole',
        width,
        component: CustomCell,
        componentProps: () => ({ content, truncate: false })
      },
      {
        id: 'custom-component',
        title: 'Component',
        width,
        component: CustomCell,
        componentProps: () => ({ content, component: CopyButton })
      },
      { id: 'row-as-json', title: 'JSON', width, component: CustomCell },
      { ...TableColumns.number<typeof row>('amount', 'Number', { width }), id: 'number' },
      { ...TableColumns.date<typeof row>('at', 'Date', { width }), id: 'date' },
      { ...TableColumns.status<typeof row>('status', 'Status', { width }), id: 'badge' },
      { ...TableColumns.copy<typeof row>('name', 'Copy', { width }), id: 'copy' },
      { ...TableColumns.actions<typeof row>('Actions', { width, onEdit: () => {} }), id: 'actions' }
    ] as Column<typeof row>[]);

    const ids = [...desktop().querySelectorAll('thead th')].map((th) =>
      (th.getAttribute('data-testid') ?? '').replace('column-header-', '')
    );
    expect(ids).toHaveLength(17);
    expect(ids.filter(isHeld)).toEqual([
      'note',
      'formatted',
      'user',
      'link',
      'deadlink',
      'custom',
      'nothing'
    ]);
  });

  it('knows a built-in cell by whichever path it was imported', () => {
    const width = '10rem';
    const content = (item: typeof row) => item.note;
    mountColumns([
      { id: 'link', title: 'Link', width, component: LinkCellFile },
      { id: 'user', title: 'User', width, component: UserAvatarFile },
      {
        id: 'custom',
        title: 'Custom',
        width,
        component: CustomCellFile,
        componentProps: () => ({ content })
      },
      { ...TableColumns.link<typeof row>('url', 'Link', { width }), id: 'link-factory' },
      { ...TableColumns.userAvatar<typeof row>('name', 'User', { width }), id: 'user-factory' },
      {
        ...TableColumns.custom<typeof row>('note', 'Note', { width, content }),
        id: 'custom-factory'
      }
    ] as Column<typeof row>[]);
    for (const id of ['link', 'user', 'custom']) {
      expect(isHeld(id), id).toBe(true);
      expect(isHeld(`${id}-factory`), `${id}-factory`).toBe(true);
    }
  });

  it('leaves what the consumer draws its room, also around a built-in cell', () => {
    const props = $state({ late: false });
    comp = mount(OwnCellsHarness, { target: document.body, props }) as Record<string, unknown>;
    flushSync();
    const ids = [...desktop().querySelectorAll('tbody tr[data-row-index] td')].map((td) =>
      (td.getAttribute('data-testid') ?? '').replace(/^.*-1-/, '')
    );
    expect(ids).toHaveLength(10);
    expect(ids.filter(isHeld)).toEqual(['held']);

    props.late = true;
    flushSync();
    expect(bodyCell('lateSibling').textContent).toContain('Undo');
    expect(isHeld('lateSibling')).toBe(false);
  });

  it('leaves the cells of a table-level snippet their room', () => {
    const own = createRawSnippet(() => ({ render: () => '<span>drawn by the consumer</span>' }));
    mountColumns([{ accessor: 'note', title: 'Note', width: '10rem' }], { cell: own });
    expect(bodyCell('note').textContent).toContain('drawn by the consumer');
    expect(isHeld('note')).toBe(false);
  });
});
