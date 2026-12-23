// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { expect, it, vi } from 'vitest';
import type { TableItem } from '#lib/types/tableTypes.js';
import { resolveRowId } from '#lib/utils/index.js';
import { createTableView } from '#lib/view/view.svelte.js';
import { createTableState } from './TableStore.svelte';

/**
 * Who a row without an `id` is, against the rule in two sentences: a list that
 * comes in (the source, a fetch, a live insert) is numbered by position; in
 * between a row keeps its number while others go. Anything else, such as
 * following the number a copied row brings along, points a selection or a late
 * message at another record.
 *
 * Every order of three steps, because what breaks the rule is a step that meets
 * what an earlier one left behind.
 */

type Row = TableItem & { name: string };

function makeTable() {
  let named = 0;
  const fresh = (): Row => ({ name: `row ${++named}` });

  let list = $state.raw<TableItem[]>([fresh(), fresh(), fresh()]);
  const store = createTableState(createTableView(), undefined, {
    source: () => ({ processing: 'client', items: list }),
    columns: () => [{ accessor: 'name', title: 'Name' }]
  });
  const rows = () => {
    flushSync();
    return store.state.items as Row[];
  };

  const byPosition = (items: TableItem[]) =>
    new Map<string, string | null>(items.map((row, i) => [row.name as string, `__index:${i}`]));
  // The numbers by the rule, by name. `null`: some number no row had before.
  let numbers = byPosition(list);
  const everGiven = new Set<unknown>();

  /** A list from the consumer: the prop changes. */
  const comesIn = (next: TableItem[]) => {
    list = next;
    numbers = byPosition(next);
  };
  const appended = (row: Row) => {
    numbers = byPosition([...rows(), row]);
  };
  const copyOf = (row: Row): Row => ({ ...row, name: fresh().name });
  const last = () => rows()[rows().length - 1];

  const steps: Record<string, () => void> = {
    'append a copy of a shown row': () => comesIn([...list, copyOf(rows()[0])]),
    'put a copy of the last row in the first place': () =>
      comesIn([copyOf(last()), ...list.slice(1)]),
    'put a row of another table in the first place': () =>
      comesIn([{ ...fresh(), __index: '__index:1' }, ...list.slice(1)]),
    'hand the shown rows back in reverse': () => comesIn([...rows()].reverse()),
    'fetch the shown rows again': () => comesIn(rows().map(({ name }) => ({ name }))),
    'delete the first row live': () => {
      const [first] = rows();
      store.pushDelete(resolveRowId(first) as string);
      store.applyAllUpdates();
      numbers.delete(first.name);
    },
    'insert a new row live': () => {
      const row = fresh();
      appended(row);
      store.pushInsert(row);
      store.applyAllUpdates();
    },
    'insert a copy of a shown row live': () => {
      const copy = copyOf(last());
      appended(copy);
      store.pushInsert(copy);
      store.applyAllUpdates();
    },
    'update the first row with the fields of the last': () => {
      const [first] = rows();
      store.pushUpdate(resolveRowId(first) as string, { ...last(), name: first.name });
      store.applyAllUpdates();
    },
    'set the shown rows in reverse': () => {
      const next = [...rows()].reverse();
      numbers = byPosition(next);
      store.setItems(next);
    },
    'write a new row in front through the context': () => {
      const row = fresh();
      numbers.set(row.name, null);
      store.state.items = [row, ...rows()];
    }
  };

  function check(trail: string[]) {
    const got = new Map(rows().map((row) => [row.name, resolveRowId(row)]));
    const wrong = [...numbers].filter(([name, number]) =>
      number === null ? everGiven.has(got.get(name)) : got.get(name) !== number
    );
    if (wrong.length > 0 || got.size !== numbers.size) {
      throw new Error(`${trail.join(', then ')}: ${JSON.stringify([...got])}`);
    }
    for (const [name, number] of got) {
      everGiven.add(number);
      numbers.set(name, number as string);
    }
  }

  // The rows stay subscribed, as in a mounted table.
  $effect(() => void store.state.items);
  check(['nothing']);
  return { steps, check };
}

it('names a row without an id by the rule, in every order of three steps', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const names: string[] = [];
  $effect.root(() => {
    names.push(...Object.keys(makeTable().steps));
  })();

  let walked = 0;
  for (const first of names) {
    for (const second of names) {
      for (const third of names) {
        $effect.root(() => {
          const table = makeTable();
          const trail: string[] = [];
          for (const name of [first, second, third]) {
            trail.push(name);
            table.steps[name]();
            table.check(trail);
          }
          walked++;
        })();
      }
    }
  }
  expect(walked).toBe(11 ** 3);
  vi.restoreAllMocks();
});
