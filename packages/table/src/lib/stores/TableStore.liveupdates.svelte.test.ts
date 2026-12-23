// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TableItem } from '#lib/types/tableTypes.js';
import { createTableView } from '#lib/view/view.svelte.js';
import { createTableState } from './TableStore.svelte';

/**
 * The live-update buffer against its one yardstick: whatever a feed pushes,
 * applying the buffer leaves the rows that applying each message on arrival
 * would have left, and no row is waiting for more than one thing.
 *
 * The order is where this breaks, so the first suite walks every order instead
 * of the ones somebody thought of.
 */

type Row = { id: number; v: number; w: number };
type Message =
  | { kind: 'insert'; id: number; at: number }
  | { kind: 'update'; id: number; at: number }
  | { kind: 'delete'; id: number };

const LOADED: Row[] = [
  { id: 1, v: 0, w: 0 },
  { id: 2, v: 0, w: 0 }
];
const SERVER_TOTAL = 40;

function makeStore(processing: 'client' | 'server' = 'client', items: TableItem[] = LOADED) {
  return createTableState(createTableView(), undefined, {
    source: () =>
      processing === 'client'
        ? { processing, items }
        : { processing, items, total: SERVER_TOTAL, loading: false, error: null },
    columns: () => [{ accessor: 'v', title: 'V' }],
    selectionMode: () => 'multi'
  });
}
type Store = ReturnType<typeof makeStore>;

function push(store: Store, message: Message) {
  // An insert carries the whole row, an update one field of it — so a result
  // that kept a field of an older version cannot pass for the new one.
  if (message.kind === 'insert') store.pushInsert({ id: message.id, v: message.at, w: message.at });
  else if (message.kind === 'update') store.pushUpdate(message.id, { v: message.at });
  else store.pushDelete(message.id);
}

/**
 * The rows after applying each message on arrival. An update for a row that is
 * not there waits for the insert of that row — a feed may deliver the two in
 * either order — and is dropped if none comes.
 */
function applyOneByOne(messages: Message[]): Row[] {
  const rows = new Map(LOADED.map((row) => [row.id, { ...row }]));
  const early = new Map<number, Partial<Row>>();
  for (const message of messages) {
    const row = rows.get(message.id);
    if (message.kind === 'delete') {
      rows.delete(message.id);
      early.delete(message.id);
    } else if (message.kind === 'update') {
      if (row) row.v = message.at;
      else early.set(message.id, { v: message.at });
    } else {
      rows.set(message.id, {
        id: message.id,
        v: message.at,
        w: message.at,
        ...(row ? undefined : early.get(message.id))
      });
      early.delete(message.id);
    }
  }
  return [...rows.values()];
}

const spell = (rows: Iterable<TableItem>) =>
  [...rows]
    .map((row) => `${row.id}:${row.v}/${row.w}`)
    .sort()
    .join(' ');

/** Every order of messages up to `length` over a loaded row (1) and a new one (3). */
function* everyOrder(length: number, before: Message[] = []): Generator<Message[]> {
  if (before.length > 0) yield before;
  if (before.length === length) return;
  const at = before.length + 1;
  for (const id of [1, 3]) {
    yield* everyOrder(length, [...before, { kind: 'insert', id, at }]);
    yield* everyOrder(length, [...before, { kind: 'update', id, at }]);
    yield* everyOrder(length, [...before, { kind: 'delete', id }]);
  }
}

const spellOut = (messages: Message[]) =>
  messages.map((message) => `${message.kind}(${message.id})`).join(' ');

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('every order of four messages over a loaded and a new row', () => {
  const orders = [...everyOrder(4)];

  it('covers what it claims to', () => {
    // 6 + 6² + 6³ + 6⁴ — an empty generator would leave every case below green.
    expect(orders).toHaveLength(1554);
    expect(spell(applyOneByOne([]))).toBe(spell(LOADED));
  });

  it('leaves the rows that applying one by one leaves', () => {
    const wrong: string[] = [];
    for (const messages of orders) {
      const store = makeStore();
      for (const message of messages) push(store, message);
      store.applyAllUpdates();

      const got = spell(store.state.items);
      const want = spell(applyOneByOne(messages));
      if (got !== want) wrong.push(`${spellOut(messages)}: got ${got}, want ${want}`);
    }
    expect(wrong).toEqual([]);
  });

  it('never has more than one thing waiting per row, in the counters too', () => {
    const wrong: string[] = [];
    for (const messages of orders) {
      const store = makeStore();
      for (const message of messages) push(store, message);

      const { inserts, updates, deletes, total } = store.liveUpdateCounts;
      const touched = new Set(messages.map((message) => message.id)).size;
      if (total > touched || total !== inserts + updates + deletes) {
        wrong.push(`${spellOut(messages)}: ${total} waiting for ${touched} row(s)`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('moves the server total by the rows that came and went, and by nothing else', () => {
    const wrong: string[] = [];
    for (const messages of orders) {
      const store = makeStore('server');
      for (const message of messages) push(store, message);
      store.applyAllUpdates();

      const want = SERVER_TOTAL + applyOneByOne(messages).length - LOADED.length;
      const got = store.pageInfo.totalItems;
      if (got !== want) wrong.push(`${spellOut(messages)}: got ${got}, want ${want}`);
    }
    expect(wrong).toEqual([]);
  });

  it('gives the same rows when the three kinds are applied one at a time, in any order', () => {
    const wrong: string[] = [];
    for (const messages of orders) {
      for (const order of [
        ['applyInserts', 'applyUpdates', 'applyDeletes'],
        ['applyUpdates', 'applyDeletes', 'applyInserts']
      ] as const) {
        const store = makeStore();
        for (const message of messages) push(store, message);
        for (const step of order) store[step]();

        const got = spell(store.state.items);
        const want = spell(applyOneByOne(messages));
        if (got !== want) wrong.push(`${spellOut(messages)} via ${order.join()}: got ${got}`);
        if (store.hasPendingUpdates) wrong.push(`${spellOut(messages)}: left something waiting`);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe('an insert for a row the table holds', () => {
  const ids = (store: Store) => store.state.items.map((item) => item.id);

  it('replaces the row where it stands, and a new row goes to the end', () => {
    const store = makeStore();
    store.pushInsert({ id: 3, v: 1, w: 1 });
    store.pushInsert({ id: 1, v: 1, w: 1 });
    store.applyAllUpdates();

    expect(ids(store)).toEqual([1, 2, 3]);
    expect(store.state.items[0]).toMatchObject({ id: 1, v: 1, w: 1 });
  });

  it('goes behind the rows that arrived before it, also when an update of it came first', () => {
    const store = makeStore();
    store.pushUpdate(4, { w: 9 });
    store.pushInsert({ id: 3, v: 1, w: 1 });
    store.pushInsert({ id: 4, v: 1, w: 1 });
    store.applyAllUpdates();

    expect(ids(store)).toEqual([1, 2, 3, 4]);
    expect(store.state.items[3]).toMatchObject({ v: 1, w: 9 });
  });

  it('counts as one the table holds as soon as the table has taken it in', () => {
    const store = makeStore();
    store.pushInsert({ id: 3, v: 1, w: 1 });
    store.pushDelete(3);
    expect(store.hasPendingUpdates).toBe(false);
    store.pushInsert({ id: 3, v: 1, w: 1 });
    store.applyAllUpdates();

    store.pushInsert({ id: 3, v: 2, w: 2 });
    store.pushDelete(3);
    store.applyAllUpdates();
    expect(ids(store)).toEqual([1, 2]);
  });

  it('is measured when it is applied: the row may have been fetched in between', () => {
    let items = $state.raw<TableItem[]>(LOADED);
    const store = createTableState(createTableView(), undefined, {
      source: () => ({ processing: 'server', items, total: items.length }),
      columns: () => [{ accessor: 'v', title: 'V' }]
    });
    store.pushInsert({ id: 3, v: 1, w: 1 });
    items = [...LOADED, { id: 3, v: 1, w: 1 }];
    store.applyAllUpdates();

    expect(ids(store)).toEqual([1, 2, 3]);
    expect(store.pageInfo.totalItems).toBe(3);
  });

  it('keeps the row selected, also when a delete of it came first', () => {
    const store = makeStore();
    store.selectItem(1);
    store.pushInsert({ id: 1, v: 1, w: 1 });
    store.applyAllUpdates();
    expect([...store.state.selectedIds]).toEqual([1]);

    store.pushDelete(1);
    store.pushInsert({ id: 1, v: 2, w: 2 });
    store.applyAllUpdates();
    expect(ids(store)).toEqual([1, 2]);
    expect([...store.state.selectedIds]).toEqual([1]);
  });

  it('marks the replaced row as changed, like an update', () => {
    const store = makeStore();
    store.pushInsert({ id: 1, v: 1, w: 1 });
    store.pushInsert({ id: 3, v: 1, w: 1 });
    store.applyAllUpdates();
    expect(store.isRecentlyUpdated(1)).toBe(true);
    expect(store.isRecentlyUpdated(3)).toBe(false);
  });
});

describe('rows that share an id', () => {
  const twice: TableItem[] = [
    { id: 1, v: 0 },
    { id: 2, v: 0 },
    { id: 1, v: 0 }
  ];
  const values = (store: Store) => store.state.items.map((item) => `${item.id}:${item.v}`);

  it('are updated, replaced and deleted together', () => {
    const updated = makeStore('client', twice);
    updated.pushUpdate(1, { v: 5 });
    updated.applyAllUpdates();
    expect(values(updated)).toEqual(['1:5', '2:0', '1:5']);

    const replaced = makeStore('client', twice);
    replaced.pushInsert({ id: 1, v: 6 });
    replaced.applyAllUpdates();
    expect(values(replaced)).toEqual(['1:6', '2:0', '1:6']);

    const deleted = makeStore('server', twice);
    deleted.pushDelete(1);
    deleted.applyAllUpdates();
    expect(values(deleted)).toEqual(['2:0']);
    expect(deleted.pageInfo.totalItems).toBe(SERVER_TOTAL - 2);
  });
});

describe('what a push may carry', () => {
  it('an update that gives a waiting insert its real id', () => {
    const store = makeStore();
    store.pushInsert({ id: 'temp', v: 1 });
    store.pushUpdate('temp', { id: 7 });
    store.pushUpdate(7, { v: 2 });
    expect(store.liveUpdateCounts.total).toBe(1);

    store.applyAllUpdates();
    expect(store.state.items.at(-1)).toMatchObject({ id: 7, v: 2 });
    expect(store.state.items).toHaveLength(3);
  });

  it('rows without an id, each one a row of its own', () => {
    const store = makeStore();
    store.pushInsert({ v: 1 });
    store.pushInsert({ v: 2 });
    store.pushInsert({ id: null, v: 3 });
    expect(store.liveUpdateCounts.inserts).toBe(3);

    store.applyAllUpdates();
    expect(store.state.items.slice(2).map((item) => item.v)).toEqual([1, 2, 3]);
  });

  it('nothing at all: a message without a row or an id leaves the table standing', () => {
    const store = makeStore();
    store.pushInsert(undefined as unknown as TableItem);
    store.pushUpdate(undefined as unknown as number, { v: 1 });
    store.pushUpdate(1, undefined as unknown as Partial<TableItem>);
    store.pushDelete(undefined as unknown as number);
    store.applyAllUpdates();

    expect(store.state.items.slice(0, 2)).toMatchObject(LOADED);
    expect(store.hasPendingUpdates).toBe(false);
  });
});

it('an effect may push without subscribing to the buffer it fills', () => {
  const store = makeStore();
  let runs = 0;
  const stop = $effect.root(() => {
    $effect(() => {
      runs++;
      store.pushInsert({ id: 1, v: runs, w: runs });
      store.pushUpdate(2, { v: runs });
      store.pushDelete(3);
    });
  });
  flushSync();
  store.applyAllUpdates();
  flushSync();
  stop();

  expect(runs).toBe(1);
  expect(store.hasPendingUpdates).toBe(false);
});
