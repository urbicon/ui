import { untrack } from 'svelte';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import type { TableItem } from '#lib/types/tableTypes.js';
import { resolveOwnRowId, resolveRowId } from '#lib/utils/index.js';
import type { TableState } from './types';

/**
 * Summary of pending live changes.
 */
export interface LiveUpdateCounts {
  inserts: number;
  updates: number;
  deletes: number;
  total: number;
}

/**
 * A pending update: the item ID and the changed fields.
 */
export interface PendingUpdate {
  id: string | number;
  changes: Partial<TableItem>;
}

/**
 * What waits for one row. A row has one outcome or none — that the buffer is a
 * map from id to outcome is what keeps a delete and an update of the same row
 * from both waiting, and the counters from counting it twice.
 *
 * `early` holds changes that arrived for a row that is not there (yet): they
 * belong to the insert a feed may still deliver, and to nothing else.
 *
 * `afterDelete` marks an insert that a delete of the same id came before: the
 * row is a new one then and goes to the end, where a plain insert replaces the
 * row the table holds.
 *
 * `arrival` counts the inserts: new rows land in that order. The map's own order
 * would not do, because a row that gets another id moves to its end.
 */
type Insert = { kind: 'insert'; item: TableItem; arrival: number; afterDelete: boolean };
type Outcome =
  | Insert
  | { kind: 'update'; changes: Partial<TableItem> }
  | { kind: 'delete'; early?: Partial<TableItem> };

export interface LiveUpdateHooks {
  /**
   * Remove the given ids from the selection. Wired by the store to the
   * selection concern's commit gate, so the prune persists (and no-ops)
   * exactly like any other selection write — this concern never touches
   * `state.selectedIds` itself.
   */
  pruneSelection: (ids: Iterable<string | number>) => void;
  /** Replaces the rows with a list that is numbered like one from the source. */
  receiveItems: (items: TableItem[]) => void;
}

/**
 * Live updates concern: manages a pending buffer of inserts, updates, and deletes
 * that are NOT immediately applied to the visible table.
 *
 * Instead, the UI shows a notification (e.g. "3 new, 2 updated") and the user
 * decides when to merge them. This avoids disorienting UX issues like rows
 * jumping, disappearing, or conflicting with active selection/editing.
 *
 * In server mode, applying changes adjusts `serverTotal` optimistically by
 * the applied delta: the backend owns that number, but a local insert makes
 * the client's copy stale, and leaving it produced a visible row count
 * contradicting the footer. The next fetch restores the server's truth
 * (`setServerResult` overwrites the slot).
 *
 * @param state - Shared table state (items are modified on apply).
 * @param hooks - Cross-concern wiring (see {@link LiveUpdateHooks}).
 */
export function useLiveUpdates(state: TableState, hooks: LiveUpdateHooks) {
  // By row id; an insert without one waits under a symbol of its own.
  const pending = new SvelteMap<string | number | symbol, Outcome>();

  /** IDs of rows that were recently updated (for visual highlight). Auto-cleared after timeout. */
  const recentlyUpdatedIds = new SvelteSet<string | number>();
  let highlightTimer: ReturnType<typeof setTimeout> | null = null;

  const counts = $derived.by((): LiveUpdateCounts => {
    const result = { inserts: 0, updates: 0, deletes: 0, total: pending.size };
    for (const { kind } of pending.values()) result[`${kind}s`]++;
    return result;
  });

  const hasPending = $derived(pending.size > 0);

  // ── Push methods (called by the developer from WebSocket/SSE/Polling) ──
  //
  // Untracked: a push is a command. An `$effect` that calls one would otherwise
  // depend on the buffer it fills, and run again for every message it pushed.

  let idsOf: TableItem[] | undefined;
  let loadedIds = new Set<string | number | symbol | undefined>();

  /** Whether `items` holds the row. The set is built once per list, not per push. */
  function isLoaded(id: string | number | symbol): boolean {
    if (idsOf !== state.items) {
      idsOf = state.items;
      loadedIds = new Set(idsOf.map(resolveRowId));
    }
    return loadedIds.has(id);
  }

  let arrivals = 0;

  function insert(item: TableItem, arrival = ++arrivals) {
    // The row's own id, not the stamp a row from a callback still carries: a
    // copy of a row without an id is a new row.
    const id = resolveOwnRowId(item) ?? Symbol();
    const waiting = pending.get(id);
    // Changes that were waiting for this row go into it. On a loaded row they
    // are older than the row that now arrives whole, which replaces them.
    let early: Partial<TableItem> | undefined;
    if (waiting?.kind === 'delete') early = waiting.early;
    else if (waiting?.kind === 'update' && !isLoaded(id)) early = waiting.changes;

    pending.set(id, {
      kind: 'insert',
      item: early ? { ...item, ...early } : item,
      arrival: waiting?.kind === 'insert' ? waiting.arrival : arrival,
      afterDelete: waiting?.kind === 'delete' || (waiting?.kind === 'insert' && waiting.afterDelete)
    });
  }

  function pushInsert(item: TableItem) {
    untrack(() => insert(item));
  }

  function pushUpdate(id: string | number, pushed: Partial<TableItem>) {
    untrack(() => {
      // A row out of a callback may be pushed whole. Its stamp is no change: the
      // list may have been numbered anew since.
      const { __index: _, ...changes } = pushed ?? {};
      const waiting = pending.get(id);
      if (waiting?.kind === 'insert') {
        const item = { ...waiting.item, ...changes };
        // The changes may bring the id the server gave the row. A row the table
        // holds is found by the old one until the insert has replaced it.
        if (item.id === id || isLoaded(id)) {
          pending.set(id, { ...waiting, item });
        } else {
          pending.delete(id);
          insert(item, waiting.arrival);
        }
      } else if (waiting?.kind === 'delete') {
        pending.set(id, { kind: 'delete', early: { ...waiting.early, ...changes } });
      } else {
        pending.set(id, { kind: 'update', changes: { ...waiting?.changes, ...changes } });
      }
    });
  }

  function pushDelete(id: string | number) {
    untrack(() => {
      // A row that only the buffer knows is gone once the buffer forgets it.
      if (pending.get(id)?.kind === 'insert' && !isLoaded(id)) pending.delete(id);
      else pending.set(id, { kind: 'delete' });
    });
  }

  // ── Apply methods (merge pending changes into state.items) ──

  /**
   * Merges the outcomes of the given kinds in one pass over the rows. Every row
   * has one outcome at most, so the kinds do not depend on each other's order.
   */
  function apply(...kinds: Array<Outcome['kind']>) {
    const due = new Map([...pending].filter(([, outcome]) => kinds.includes(outcome.kind)));
    if (due.size === 0) return;

    const met = new Set<string | number | symbol>();
    const changed = new Set<string | number>();
    const rows: TableItem[] = [];
    const added: Insert[] = [];
    let came = false;
    let removed = 0;

    // Rows that share an id share its outcome.
    for (const row of state.items) {
      const id = resolveRowId(row);
      const outcome = id === undefined ? undefined : due.get(id);
      if (id === undefined || outcome === undefined) {
        rows.push(row);
        continue;
      }
      if (outcome.kind === 'insert' && outcome.afterDelete) {
        removed++;
        continue;
      }
      met.add(id);
      if (outcome.kind === 'delete') {
        removed++;
        continue;
      }
      changed.add(id);
      rows.push(outcome.kind === 'insert' ? outcome.item : { ...row, ...outcome.changes });
    }

    const deleted: Array<string | number> = [];
    const orphans = { update: [] as unknown[], delete: [] as unknown[] };
    for (const [id, outcome] of due) {
      const gone = outcome.kind === 'delete' || (outcome.kind === 'insert' && outcome.afterDelete);
      if (gone) deleted.push(id as string | number);

      if (outcome.kind === 'insert') {
        came = true;
        if (!met.has(id)) added.push(outcome);
      } else if (!met.has(id)) {
        orphans[outcome.kind].push(id);
      }
    }

    added.sort((a, b) => a.arrival - b.arrival);
    for (const { item } of added) rows.push(item);

    // Rows that came in are numbered with the rest, by position: the same list
    // out of the next fetch then answers to the same ids.
    if (came) hooks.receiveItems(rows);
    else state.items = rows;
    for (const id of due.keys()) pending.delete(id);

    if (state.mode !== 'client') {
      // Optimistic: the rows are visible now, so the total moves with them.
      // The footer's range text stays approximate until the next fetch —
      // rangeEnd is computed from page × size against this total, not from
      // the loaded rows — which trades a small imprecision for ending the
      // measured contradiction (23 rows rendered against "of 400"). Never
      // below zero, in case the client's copy of the total was stale-low.
      state.serverTotal = Math.max(0, state.serverTotal - removed) + added.length;
    }

    if (changed.size > 0) startHighlight(changed);

    // Deleted rows leave the selection through the selection gate, not by
    // instance swap — the swap detached every derived tracking the old set.
    if (deleted.length > 0) hooks.pruneSelection(deleted);

    if (import.meta.env?.DEV) {
      for (const [kind, ids] of Object.entries(orphans)) {
        if (ids.length === 0) continue;
        console.warn(`[Table] Live ${kind}: ${ids.length} orphaned ID(s) not found in items:`, ids);
      }
    }
  }

  const applyAll = () => apply('delete', 'update', 'insert');
  const applyInserts = () => apply('insert');
  const applyUpdates = () => apply('update');
  const applyDeletes = () => apply('delete');

  function dismissAll() {
    pending.clear();
  }

  // ── Highlight management ──

  function startHighlight(ids: Iterable<string | number>) {
    for (const id of ids) {
      recentlyUpdatedIds.add(id);
    }

    if (highlightTimer) clearTimeout(highlightTimer);
    highlightTimer = setTimeout(() => {
      recentlyUpdatedIds.clear();
      highlightTimer = null;
    }, 3000);
  }

  function isRecentlyUpdated(id: string | number): boolean {
    return recentlyUpdatedIds.has(id);
  }

  /** Check if an item is pending deletion (for strikethrough/fade indicator). */
  function isPendingDelete(id: string | number): boolean {
    return pending.get(id)?.kind === 'delete';
  }

  return {
    get counts() {
      return counts;
    },
    get hasPending() {
      return hasPending;
    },
    get pendingInserts(): TableItem[] {
      return [...pending.values()].flatMap((o) => (o.kind === 'insert' ? [o.item] : []));
    },
    get pendingUpdates(): PendingUpdate[] {
      return [...pending].flatMap(([id, o]) =>
        o.kind === 'update' ? [{ id: id as string | number, changes: o.changes }] : []
      );
    },
    pushInsert,
    pushUpdate,
    pushDelete,
    applyAll,
    applyInserts,
    applyUpdates,
    applyDeletes,
    dismissAll,
    isRecentlyUpdated,
    isPendingDelete
  };
}
