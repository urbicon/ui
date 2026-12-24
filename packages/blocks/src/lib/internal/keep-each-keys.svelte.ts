import { untrack } from 'svelte';

interface Counted<T> {
  item: T;
  count: number;
}

/**
 * `eachKeys` with a memory, for a list whose items hold state on screen: the
 * focus, an open popover, a drag. `eachKeys` counts by position, so an item that
 * arrives in front of one with its id takes over the key, and all of that with it.
 *
 * Here an item keeps its key while the list changes around it. Those that share an
 * id are recognised by the object itself, then by `contentOf`, because a reload
 * brings nothing but new objects, and what is left by order. An item whose id
 * nobody shares has one key, whatever became of its object.
 *
 * Call it while the component initialises, and read the keys through the function
 * it returns.
 */
export function keepEachKeys<T>(
  items: () => readonly T[],
  idOf: (item: T) => string,
  contentOf: (item: T) => string
): () => string[] {
  // Written by an effect and not by the `$derived`: that one also runs for a list
  // that is replaced before it is shown, and for a `fork` that is discarded.
  let onScreen = new Map<string, Counted<T>[]>();

  const current = $derived.by(() => {
    const byId = new Map<string, Counted<T>[]>();
    const entries = items().map((item) => {
      const entry = { id: String(idOf(item)), item, count: 0 };
      const sharing = byId.get(entry.id);
      if (sharing) sharing.push(entry);
      else byId.set(entry.id, [entry]);
      return entry;
    });
    // Only the ids decide when the keys are due again, not what tells twins apart.
    untrack(() => {
      for (const [id, sharing] of byId) recognise(sharing, onScreen.get(id) ?? [], contentOf);
    });
    return { byId, keys: entries.map(({ id, count }) => `${count}:${id}`) };
  });

  $effect.pre(() => {
    onScreen = current.byId;
  });

  return () => current.keys;
}

/** Gives each of `sharing` the count of its counterpart in `known`, or one that is not in use. */
function recognise<T>(
  sharing: Counted<T>[],
  known: Counted<T>[],
  contentOf: (item: T) => string
): void {
  let open = sharing;
  let left = known;
  // One before and one now is one item, without a look at it.
  const traits = sharing.length === 1 && known.length === 1 ? [] : [(item: T) => item, contentOf];
  for (const trait of [...traits, () => undefined]) {
    if (open.length === 0 || left.length === 0) break;
    const waiting = Map.groupBy(left, ({ item }) => trait(item));
    const found = new Set<Counted<T>>();
    open = open.filter((entry) => {
      const counterpart = waiting.get(trait(entry.item))?.shift();
      if (!counterpart) return true;
      entry.count = counterpart.count;
      found.add(counterpart);
      return false;
    });
    left = left.filter((entry) => !found.has(entry));
  }
  let next = known.reduce((highest, { count }) => Math.max(highest, count), -1);
  for (const entry of open) entry.count = ++next;
}
