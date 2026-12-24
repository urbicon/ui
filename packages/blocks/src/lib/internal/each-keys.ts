import { untrack } from 'svelte';

/**
 * `{#each}` keys for a list whose identities nothing makes unique — a consumer's
 * ids or labels. Two equal keys make Svelte throw `each_key_duplicate`, and the
 * component does not render.
 *
 * An item keys by its identity and the number of items before it that share
 * it: `${count}:${identity}`. The count holds no colon, so the first colon
 * splits a key back into the pair, and no two items share the pair. An item
 * whose identity is unique keeps its key wherever it moves, so its DOM moves
 * with it. The caller keeps identities of different kinds apart (`id:` /
 * `label:`), or an id that spells another item's label shares its count.
 */
export function eachKeys<T>(
  items: readonly T[],
  identity: (item: T, index: number) => string
): string[] {
  const seen = new Map<string, number>();
  return items.map((item, index) => {
    // An id typed as a string can arrive as a number. Counted as text, because
    // the key is text: `1` and `'1'` would otherwise both come out as `0:1`.
    const id = String(identity(item, index));
    const count = seen.get(id) ?? 0;
    seen.set(id, count + 1);
    return `${count}:${id}`;
  });
}

interface Counted<T> {
  item: T;
  count: number;
}

/**
 * {@link eachKeys} with a memory, for a list whose items hold state on screen: the
 * focus, an open popover, a drag. `eachKeys` counts by position, so an item that
 * arrives in front of one with its id takes over the key, and all of that with it.
 *
 * Here an item keeps its key while the list changes around it. Those that share an
 * id are recognised by the object itself, then by `contentOf`, because a reload
 * brings nothing but new objects, and what is left by order. An item whose id
 * nobody shares has one key, whatever became of its object.
 *
 * Call the returned function from one `$derived`. The same list gives the same
 * keys, however often it is asked for.
 */
export function createEachKeys<T>(
  idOf: (item: T) => string,
  contentOf: (item: T) => string
): (items: readonly T[]) => string[] {
  let known = new Map<string, Counted<T>[]>();
  return (items) => {
    const now = new Map<string, Counted<T>[]>();
    const entries = items.map((item) => {
      const entry = { id: String(idOf(item)), item, count: 0 };
      const sharing = now.get(entry.id);
      if (sharing) sharing.push(entry);
      else now.set(entry.id, [entry]);
      return entry;
    });
    // Only the ids decide when the keys are due again, not what tells twins apart.
    untrack(() => {
      for (const [id, sharing] of now) recognise(sharing, known.get(id) ?? [], contentOf);
    });
    known = now;
    return entries.map(({ id, count }) => `${count}:${id}`);
  };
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
    const waiting = new Map<unknown, Counted<T>[]>();
    for (const entry of left) {
      const key = trait(entry.item);
      const alike = waiting.get(key);
      if (alike) alike.push(entry);
      else waiting.set(key, [entry]);
    }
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
