// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkCell } from '#lib/cells/index.js';
import type { Column } from '#lib/types/tableTypes.js';
import { installMemoryStorage, restoreStorage } from '../../../../../scripts/vitest-storage';
import TableHarness from './__fixtures__/TableHarness.svelte';

/**
 * The `title` of a body cell. It is how a cut text is read whole, and a browser
 * hands it to assistive technology as the description of the cell: whatever in
 * it differs from the content is read out after it.
 */

const row = {
  id: 1,
  note: 'First line\n  second line',
  blank: '  ',
  none: null,
  amount: 1234.5,
  day: new Date(2026, 2, 14, 11),
  status: 'active',
  parts: { a: 1 },
  list: [{ a: 1 }, { a: 2 }]
};
type Row = typeof row;

let comp: Record<string, unknown> | undefined;

function mountColumns(columns: Column<Row>[], props: Record<string, unknown> = {}) {
  comp = mount(TableHarness as never, {
    target: document.body,
    props: { items: [row], columns, ...props } as never
  }) as Record<string, unknown>;
  flushSync();
}

const cell = (id: string) =>
  document.querySelector(
    `[data-table-layout="desktop"] tbody td[data-testid$="-1-${id}"]`
  ) as HTMLElement;
const shown = (id: string) => cell(id).textContent?.replace(/\s+/g, ' ').trim();
const title = (id: string) => cell(id).getAttribute('title');
const drawn = createRawSnippet(() => ({ render: () => '<span>drawn</span>' }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  if (comp) unmount(comp);
  comp = undefined;
  document.body.replaceChildren();
  restoreStorage();
});

describe('the title of a cell the table writes', () => {
  it.each([false, true])('is the text in it (search running: %s)', (searching) => {
    mountColumns(
      [
        { accessor: 'note', title: 'Note' },
        { accessor: 'amount', title: 'Amount', formatter: (v) => `EUR ${v}` },
        { accessor: 'day', title: 'Day', dataType: 'date' }
      ],
      { viewDefaults: searching ? { search: 'line' } : undefined, items: [row] }
    );
    expect(title('note')).toBe('First line second line');
    expect(title('amount')).toBe('EUR 1234.5');
    expect(title('day')).toMatch(/^\d+\D\d+\D2026$/);
    for (const id of ['note', 'amount', 'day']) expect(title(id), id).toBe(shown(id));
  });

  it('is missing where there is no text', () => {
    mountColumns([
      { accessor: 'blank', title: 'Blank' },
      { accessor: 'none', title: 'None' },
      { id: 'nothing', title: 'Nothing' },
      { id: 'emptied', accessor: 'amount', title: 'Emptied', formatter: () => '' }
    ] as Column<Row>[]);
    for (const id of ['blank', 'none', 'nothing', 'emptied']) expect(title(id), id).toBeNull();
  });

  it('asks the formatter once, and takes what its type rules out', () => {
    const formatter = vi.fn((value: unknown) => value as never);
    const nothing = () => undefined as never;
    mountColumns([
      // `priority: 3` keeps the column off the card, which formats for itself.
      { accessor: 'amount', title: 'Amount', formatter, priority: 3 },
      { id: 'undefined', accessor: 'status', title: 'Undefined', formatter: nothing }
    ]);
    expect(formatter).toHaveBeenCalledTimes(1);
    expect(title('amount')).toBe('1234.5');
    expect(title('undefined')).toBeNull();
  });
});

describe('the title of a cell drawn by a snippet or a component', () => {
  it('is the value in the words of the table, without the formatter', () => {
    const formatter = vi.fn(() => 'formatted');
    mountColumns([
      { accessor: 'status', title: 'Status', cell: drawn, formatter },
      { accessor: 'day', title: 'Day', cell: drawn },
      { accessor: 'amount', title: 'Amount', component: LinkCell, formatter },
      // Control: the table writes this one.
      { id: 'written', accessor: 'day', title: 'Written' }
    ]);
    expect(title('status')).toBe('active');
    expect(title('amount')).toBe('1234.5');
    expect(title('day')).toBe(shown('written'));
    expect(formatter).not.toHaveBeenCalled();
  });

  it('is missing for an object that has no words', () => {
    mountColumns([
      { accessor: (item: Row) => item.parts, id: 'parts', title: 'Parts', cell: drawn },
      { accessor: (item: Row) => item.list, id: 'list', title: 'List', cell: drawn }
    ] as Column<Row>[]);
    expect(shown('parts')).toBe('drawn');
    expect(title('parts')).toBeNull();
    expect(title('list')).toBeNull();
  });
});
