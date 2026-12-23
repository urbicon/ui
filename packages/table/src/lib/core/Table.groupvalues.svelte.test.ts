// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InternalTableContext } from '../stores/TableStore.svelte';
import TableHarness from './__fixtures__/TableHarness.svelte';

/**
 * Group names are cell values, so they can spell anything: a year, a word every
 * JavaScript object already answers to, nothing at all. None of it may change
 * the order the sort gives the groups or drop one.
 */

const COLUMNS = [
  { accessor: 'name', title: 'Name' },
  { accessor: 'team', title: 'Team', groupable: true },
  { accessor: 'amount', title: 'Amount', dataType: 'number' }
];

let target: HTMLElement | undefined;
let comp: Record<string, unknown> | undefined;
let ctx: InternalTableContext;

/** One row per value, in the order given: n0, n1, … worth 1, 2, 4, … */
function mountGrouped(values: unknown[], props: Record<string, unknown> = {}) {
  target = document.createElement('div');
  document.body.appendChild(target);
  comp = mount(TableHarness, {
    target,
    props: {
      items: values.map((team, i) => ({ id: i + 1, name: `n${i}`, team, amount: 2 ** i })),
      columns: COLUMNS,
      viewDefaults: { groupBy: 'team' },
      onReady: (c: InternalTableContext) => (ctx = c),
      ...props
    } as never
  }) as Record<string, unknown>;
  flushSync();
}

const all = (selector: string) => [
  ...(target as HTMLElement).querySelectorAll<HTMLElement>(selector)
];
const PREFIX = 'grouped-item-';
/** Group names on the desktop, top to bottom. */
const groups = () =>
  all(`[data-table-layout="desktop"] tbody tr[id^="${PREFIX}"]:not([data-row-index])`).map((row) =>
    row.id.slice(PREFIX.length)
  );
/** Row names on the desktop, top to bottom, across the groups. */
const rows = () =>
  all('[data-table-layout="desktop"] tbody tr[data-row-index]').map((row) =>
    row.querySelector('[data-testid$="-name"]')?.textContent?.trim()
  );
const mobileText = () =>
  (target as HTMLElement).querySelector('[data-table-layout="mobile"]')?.textContent ?? '';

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
  document.body.replaceChildren();
  comp = undefined;
  target = undefined;
  vi.restoreAllMocks();
});

const byTeam = (direction: 'asc' | 'desc') => ({
  viewDefaults: { groupBy: 'team', sort: { column: 'team', direction } }
});

describe('the groups stand in the order their rows arrive', () => {
  it('positive control: words follow the sort', () => {
    mountGrouped(['Y2024', 'Y2026', 'Y2025'], byTeam('desc'));
    expect(groups()).toEqual(['Y2026', 'Y2025', 'Y2024']);
  });

  it.each([
    ['numbers', [2024, 2026, 2025]],
    ['strings of digits', ['2024', '2026', '2025']]
  ])('%s follow the sort', (_, years) => {
    mountGrouped(years, byTeam('desc'));
    expect(groups()).toEqual(['2026', '2025', '2024']);
    // The layouts, the keyboard and the rows on screen count one sequence.
    expect(rows()).toEqual(['n1', 'n2', 'n0']);
    expect(ctx.navigableItems.map((item) => item.name)).toEqual(['n1', 'n2', 'n0']);
    expect(mobileText()).toMatch(/2026.*2025.*2024/s);
  });

  it('unsorted, they stand in the order of `items`', () => {
    mountGrouped([10, 2, 7]);
    expect(groups()).toEqual(['10', '2', '7']);
  });

  it('`groupOrder` names the first ones, a name without rows is skipped, the rest follow', () => {
    mountGrouped([2024, 2026, 2025, 2023], {
      ...byTeam('desc'),
      groupOrder: ['2025', '1999', '2023']
    });
    expect(groups()).toEqual(['2025', '2023', '2026', '2024']);
  });

  it('a name listed twice in `groupOrder` is one group', () => {
    mountGrouped(['a', 'b'], { groupOrder: ['b', 'b', 'a'] });
    expect(groups()).toEqual(['b', 'a']);
  });
});

describe('a group may be called anything', () => {
  // Every name `Object.prototype` answers to, plus the two that are not
  // functions on it.
  const inherited = [...Object.getOwnPropertyNames(Object.prototype), 'prototype'];

  it('positive control: ordinary names', () => {
    mountGrouped(['driver', 'mechanic']);
    expect(groups()).toEqual(['driver', 'mechanic']);
  });

  it('including every name an object inherits', () => {
    expect(inherited).toContain('constructor');
    expect(inherited).toContain('__proto__');
    mountGrouped([...inherited, 'driver']);
    expect(groups()).toEqual([...inherited, 'driver']);
    expect(rows()).toHaveLength(inherited.length + 1);
  });

  it('and collapses, expands and totals like any other', () => {
    mountGrouped(['constructor', '__proto__', 'constructor', 'driver'], {
      groupOrder: ['__proto__', 'driver'],
      prefs: { defaults: { summaries: [{ column: 'amount', type: 'sum' }] } }
    });
    expect(groups()).toEqual(['__proto__', 'driver', 'constructor']);

    const summaries = () =>
      all('[data-table-layout="desktop"] tbody [data-testid^="summary-row-"]').map((row) =>
        row.textContent?.replace(/\D/g, '')
      );
    expect(summaries()).toEqual(['2', '8', '5']);
    expect(mobileText()).toMatch(/__proto__.*2.*driver.*8.*constructor.*5/s);

    ctx.toggleGroup('__proto__');
    flushSync();
    expect(rows()).toEqual(['n3', 'n0', 'n2']);

    ctx.toggleGroup('__proto__');
    ctx.toggleAllGroups();
    flushSync();
    expect(rows()).toEqual([]);
    ctx.toggleAllGroups();
    flushSync();
    expect(rows()).toEqual(['n1', 'n3', 'n0', 'n2']);
  });

  it('rows without a value share one group, an empty string is its own', () => {
    mountGrouped([null, 'a', undefined, '', 0, false]);
    expect(groups()).toEqual(['Unassigned', 'a', '', '0', 'false']);
    expect(rows()).toEqual(['n0', 'n2', 'n1', 'n3', 'n4', 'n5']);
  });

  it('a value that cannot be turned into text does not take the table down', () => {
    // Both arrive from JSON or a query-string parser without anybody meaning
    // harm: `String()` throws on each of them.
    mountGrouped([{ toString: 'n/a' }, 'a', Object.assign(Object.create(null), { x: 1 })]);
    expect(rows()).toHaveLength(3);
    expect(groups()).toHaveLength(2);
  });

  it('objects group by what they print', () => {
    mountGrouped([{ a: 1 }, { a: 2 }, ['x', 'y'], new Date(Number.NaN)]);
    expect(groups()).toEqual(['[object Object]', 'x,y', 'Invalid Date']);
  });
});
