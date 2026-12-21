import { getStorage, type StorageInterface } from '#lib/internal/storage.js';

/**
 * Configuration for persistent state
 */
export interface PersistentStateConfig<T> {
  key: string;
  defaultValue: T;
  storage?: 'localStorage' | 'sessionStorage';
  serialize?: (value: T) => string;
  deserialize?: (value: string) => T;
  debounceMs?: number;
  /**
   * Schema version, part of the storage key (`urbicon_<key>_v<version>`). On
   * init, the entries this key holds under the whole versions from 1 up to
   * below it are deleted; nothing is read across or migrated, so raising it
   * discards the stored value.
   * @default 1
   */
  version?: number;
}

/**
 * Delays `func` until `wait` ms pass without a new call. `flush()` runs the
 * call still waiting at once, `cancel()` drops it; after either, nothing is
 * left to run.
 */
function debounce<A>(func: (arg: A) => void, wait: number) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let pending: { arg: A } | null = null;

  function cancel() {
    clearTimeout(timeout);
    pending = null;
  }

  function flush() {
    const waiting = pending;
    cancel();
    if (waiting !== null) func(waiting.arg);
  }

  return {
    schedule(arg: A) {
      pending = { arg };
      clearTimeout(timeout);
      timeout = setTimeout(flush, wait);
    },
    flush,
    cancel
  };
}

/** Outcome of one storage read — the value plus whether it came from storage. */
interface LoadResult<T> {
  value: T;
  /** `true` only when a parseable entry existed under the key. */
  stored: boolean;
  /** The exact string storage held, used as the write-dedup baseline. */
  raw: string | null;
}

/**
 * Create a persistent state that automatically syncs with storage.
 *
 * Change it by assigning `value` (`p.value = [...p.value, item]`). The value is
 * held as it was assigned, not wrapped in a proxy, so an in-place edit
 * (`p.value.push(item)`) re-renders nothing and schedules no save.
 *
 * Besides `value`, the returned object exposes `hasStoredValue` — whether an
 * entry for this key exists in storage. That is what lets a consumer tell a
 * *stored empty* value (`[]`, `''`, `null` — the user cleared it) from *nothing
 * stored at all*, so a cleared state can win over a default/seed instead of
 * being re-applied on every load. Two rules keep that signal meaningful: a save
 * that would not change the stored bytes is skipped, and an instance nobody
 * wrote to never creates an entry for its own default (so `reset()` is not
 * undone by the auto-save, and untouched state stays out of storage). Writing
 * the default *back* — clearing — is a real write and does create the entry.
 *
 * Values must round-trip through the configured `serialize`/`deserialize`, and
 * so must `defaultValue`: where nothing is stored, and after `reset()`, `value`
 * is a copy of it made through them, so an edit of `value` never reaches the
 * default. `Set`/`Map` do not round-trip under the `JSON.stringify` default
 * (they serialize to `{}`), so pass converting functions or store plain
 * arrays/objects.
 *
 * The entry lives under `urbicon_<key>_v<version>`. On init, the entries the
 * same key holds under a lower version (`_v1` up to `_v<version − 1>`) are
 * deleted from the configured storage — not read, not migrated: a consumer who
 * raises `version` loses the old value by design. Higher versions and every
 * other key are left alone; at `version: 1` nothing is deleted.
 *
 * The auto-save belongs to whatever the state is created under — a component,
 * an `$effect.root`, or a `$derived` created inside one of those (in a
 * `$derived` that is not, Svelte throws `effect_in_unowned_derived`) — and ends
 * with it: a save still waiting out the debounce is written when that owner is
 * destroyed (a `$derived`: when it re-evaluates), and nothing is written after.
 * A `$derived` owner that loses its last reader is the exception: the save
 * still waiting is written as the last reader goes, and a value set on the
 * instance after that is saved by its own debounce timer, under that
 * instance's key — also when the owner is destroyed before the timer ends.
 * `reset()` and `reload()` drop a save still waiting instead.
 */
export function createPersistentState<T>(config: PersistentStateConfig<T>) {
  const {
    key,
    defaultValue,
    storage: storageType = 'localStorage',
    serialize = JSON.stringify,
    deserialize = JSON.parse,
    debounceMs = 300,
    version = 1
  } = config;

  const entryKey = (v: number) => `urbicon_${key}_v${v}`;
  const storageKey = entryKey(version);
  const storage = getStorage(storageType);

  if (storage && version > 1) removeOlderVersions(storage);

  const defaultSerialized = trySerialize(defaultValue);
  // Initialize state with stored value or default
  const initial = loadFromStorage();
  let current = $state.raw(initial.value);
  let hasStored = $state(initial.stored);
  // A faithful mirror of what storage holds: the exact stored string, or `null`
  // when the key is absent (or unparseable). It must never claim the default is
  // stored when it is not — that would make the absent → stored-empty
  // transition unwritable, which is exactly the state this module exists to
  // preserve (the user cleared the axis).
  let lastWritten: string | null = initial.raw;
  // Whether the consumer ever wrote through this instance. Only used to keep an
  // *untouched* instance from creating an entry for its own default.
  let touched = false;
  // A storage that refuses one write refuses them all, and the auto-save runs
  // on every change — so warning per save is one console line per change for
  // the lifetime of the page, in an environment the user cannot change and the
  // developer cannot fix. One line still reaches the author whose value
  // outgrew the quota, who is the only reader who can act on it.
  let warnedRefusal = false;

  function trySerialize(value: T): string | null {
    try {
      return serialize(value);
    } catch {
      return null;
    }
  }

  // `current` keeps what it is given as it is, so handing out `defaultValue`
  // itself would let an in-place edit of `value` change the consumer's default
  // and survive `reset()`. A default the serializer cannot carry (it throws, or
  // `JSON.stringify` returns `undefined`) is handed out as it is.
  function freshDefault(): T {
    if (typeof defaultSerialized !== 'string') return defaultValue;
    try {
      return deserialize(defaultSerialized);
    } catch {
      return defaultValue;
    }
  }

  // Listed, not counted up to `version`: the number is the consumer's, and a
  // date stamp (`20261018`) would make a loop over v1 … v(n − 1) twenty million
  // removals on every init. An entry is deleted only when `entryKey` writes
  // exactly its name for a whole version from 1 up to below `version`: `Number`
  // also reads `_v01`, `_v1.0` and `_v 1` as 1, but no version is written that
  // way. A refused removal leaves the entry where it was, unread.
  function removeOlderVersions(target: StorageInterface): void {
    const prefix = `urbicon_${key}_v`;
    for (const candidate of target.keys()) {
      if (!candidate.startsWith(prefix)) continue;
      const older = Number(candidate.slice(prefix.length));
      if (
        Number.isInteger(older) &&
        older >= 1 &&
        older < version &&
        entryKey(older) === candidate
      ) {
        target.removeItem(candidate);
      }
    }
  }

  function loadFromStorage(): LoadResult<T> {
    if (!storage) return { value: freshDefault(), stored: false, raw: null };

    try {
      const stored = storage.getItem(storageKey);
      if (stored === null) return { value: freshDefault(), stored: false, raw: null };

      return { value: deserialize(stored), stored: true, raw: stored };
    } catch (error) {
      console.warn(`Failed to load persistent state for key "${key}":`, error);
      // A corrupt entry counts as *absent*, never as "stored": consumers use
      // `hasStoredValue` to let a stored value win over their own default or
      // seed, and unparseable junk must not win — it would block that default
      // forever. The junk itself is left in place until something is actually
      // written (the first real write overwrites it); an untouched instance
      // does not clean it up, and does not need to — it reads as absent.
      return { value: freshDefault(), stored: false, raw: null };
    }
  }

  function saveToStorage(value: T): void {
    if (!storage) return;

    try {
      const next = serialize(value);
      // Storage already holds exactly this — nothing to do.
      if (next === lastWritten) return;

      // Never *create* an entry for a value nobody touched. Without this the
      // auto-save effect below would write every key with its own default on
      // mount, making `hasStoredValue` useless (an untouched default would be
      // indistinguishable from a deliberately cleared one) and re-creating the
      // entry `reset()` just removed. Once the consumer has written — including
      // writing the default back, i.e. clearing — the write goes through, even
      // if the key does not exist yet. `forceSave()` obeys the same rule on
      // purpose: a blanket flush (the table exposes one) must not create an
      // entry for every untouched axis, which would retire all their seeds.
      if (!touched && lastWritten === null && next === defaultSerialized) return;

      // The helper swallows a refused write (a quota, a hardened profile)
      // rather than throwing, and reports it instead: `lastWritten` and
      // `hasStored` are a mirror of what storage actually holds, so neither may
      // advance on a write that never landed.
      if (!storage.setItem(storageKey, next)) {
        if (!warnedRefusal) {
          warnedRefusal = true;
          console.warn(
            `Failed to save persistent state for key "${key}": storage refused the write`
          );
        }
        return;
      }
      lastWritten = next;
      hasStored = true;
    } catch (error) {
      console.warn(`Failed to save persistent state for key "${key}":`, error);
    }
  }

  const debouncedSave = debounce(saveToStorage, debounceMs);

  // Auto-save when state changes. No teardown, on purpose: while a `$derived`
  // owner has no reader, Svelte pauses the effects it owns that have one, and a
  // value set then would not be saved until an effect read the derived again
  // (never, if the owner went first). Without one this keeps scheduling, and
  // the timer writes the value even after the owner is destroyed.
  $effect(() => {
    debouncedSave.schedule(current);
  });

  // No dependencies, so this never re-runs on a change. Its cleanup runs when
  // the owner is destroyed — and, for a `$derived` owner, also when the derived
  // loses its last reader: Svelte then runs the cleanups of the effects it owns
  // early. Flushed rather than cancelled: the last change before an unmount is
  // the user's too, and a timer left running would write after it.
  $effect(() => debouncedSave.flush);

  return {
    get value() {
      return current;
    },
    set value(newValue: T) {
      // Mark the instance as written-to *before* the state change, so the
      // auto-save effect it triggers knows this is a deliberate value — that is
      // what lets clearing back to the default create an entry.
      touched = true;
      current = newValue;
    },
    /**
     * Whether storage currently holds an entry for this key: `true` when
     * construction (or `reload()`) found a parseable entry, and after a write
     * actually reached storage; `false` when the key was absent or corrupt,
     * after a `reset()` whose removal landed, and always without a working
     * storage (SSR, private mode). Use it to distinguish a stored empty value
     * from an absent one.
     */
    get hasStoredValue() {
      return hasStored;
    },
    /**
     * Reset to the default value and clear storage. Where storage refuses the
     * removal the value still resets, but the entry stays and
     * `hasStoredValue` keeps saying so. The auto-save the reset triggers then
     * overwrites that entry with the default — but only where writes are still
     * allowed. A storage that refuses those as well (private mode refuses
     * both) keeps the old entry, and a later `reload()` reads it back: the
     * clear is lost, visibly to this instance and to nobody else.
     */
    reset() {
      // A save of the pre-reset value still waiting out the debounce would
      // otherwise land after the reset — at the latest when the owner's
      // teardown flushes it — and restore what was just cleared.
      debouncedSave.cancel();
      current = freshDefault();
      // Retire the mirror only once the entry is actually gone. A refused
      // removal leaves the old value in storage, and claiming "nothing stored"
      // over it would make the very next `reload()` contradict this instance —
      // the same rule the write path follows, in the other direction.
      if (storage && !storage.removeItem(storageKey)) return;
      hasStored = false;
      // Back to "nothing stored", and untouched again — so the auto-save
      // triggered by the assignment above does not immediately re-create the
      // key we just removed. A later write (including clearing) still lands.
      lastWritten = null;
      touched = false;
    },
    /**
     * Force immediate save (bypasses debounce). A no-op when storage already
     * holds exactly this value, and — like the auto-save — when the instance
     * was never written to and still holds its default.
     */
    forceSave() {
      // The waiting save holds a value no newer than this one.
      debouncedSave.cancel();
      saveToStorage(current);
    },
    /**
     * Reload from storage. A save still waiting out the debounce is dropped,
     * not written over what was just read.
     */
    reload() {
      debouncedSave.cancel();
      const next = loadFromStorage();
      current = next.value;
      hasStored = next.stored;
      lastWritten = next.raw;
      // The value now mirrors storage again; nothing here came from the
      // consumer, so an absent key stays absent until the next real write.
      touched = false;
    }
  };
}

/**
 * Storage addressing for a persistent preference channel: the id that scopes
 * the storage key, which web storage backs it, and how long writes debounce.
 * The shape the table's prefs factories (summaries, hidden columns, column
 * order, selection) take — nothing filter-specific about it.
 */
export interface PersistenceKeyConfig {
  tableId: string;
  storage?: 'localStorage' | 'sessionStorage';
  debounceMs?: number;
}
