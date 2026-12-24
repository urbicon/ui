import { untrack } from 'svelte';

interface Counted<T> {
  item: T;
  count: number;
}

/** The items with one id, and the count for the next one that is new among them. */
interface Sharing<T> {
  entries: Counted<T>[];
  next: number;
  /** None of them is in the list at the moment. */
  gone?: boolean;
}

/**
 * `eachKeys` with a memory, for a list whose items hold state on screen: the
 * focus, an open popover, a drag. `eachKeys` counts by position, so an item that
 * arrives in front of one with its id takes over the key, and all of that with it.
 *
 * Here an item keeps its key while the list changes around it. Those that share an
 * id are recognised by the object itself, then by `contentOf`, because a reload
 * brings nothing but new objects, and what is left by order. An item whose id
 * nobody shares has one key, whatever became of its object. The key of an item that
 * is gone goes to no new one: the caller may still hold it as the one that is open.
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
  let onScreen = new Map<string, Sharing<T>>();

  const current = $derived.by(() => {
    const byId = new Map<string, Sharing<T>>();
    const entries = items().map((item) => {
      const entry = { id: String(idOf(item)), item, count: 0 };
      const sharing = byId.get(entry.id);
      if (sharing) sharing.entries.push(entry);
      else byId.set(entry.id, { entries: [entry], next: 0 });
      return entry;
    });
    // Only the ids decide when the keys are due again, not what tells twins apart.
    untrack(() => {
      for (const [id, sharing] of byId) {
        recognise(sharing, onScreen.get(id) ?? { entries: [], next: 0 }, contentOf);
      }
    });
    // A list is often empty while it loads. What an id alone does not tell apart is
    // kept until it is back.
    for (const [id, sharing] of onScreen) {
      if (sharing.next > 1 && !byId.has(id)) byId.set(id, { ...sharing, gone: true });
    }
    return { byId, keys: entries.map(({ id, count }) => `${count}:${id}`) };
  });

  $effect.pre(() => {
    onScreen = current.byId;
  });

  return () => current.keys;
}

/** Gives each of `sharing` the count of its counterpart in `known`, or one nobody had yet. */
function recognise<T>(
  sharing: Sharing<T>,
  known: Sharing<T>,
  contentOf: (item: T) => string
): void {
  let open = sharing.entries;
  let left = known.entries;
  const itself = (item: T) => item;
  const anyone = () => undefined;
  // One before and one now is one item, without a look at it. After a gap the order
  // says nothing: there is no element left that a changed item could go on with.
  const single = open.length === 1 && left.length === 1;
  const traits = known.gone ? [itself, contentOf] : single ? [anyone] : [itself, contentOf, anyone];
  for (const trait of traits) {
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
  sharing.next = known.next;
  for (const entry of open) entry.count = sharing.next++;
}
