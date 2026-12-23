import { SvelteSet } from 'svelte/reactivity';
import type { TableItem } from '#lib/types/tableTypes.js';
import { findColumnById, resolveValueById, toText } from '#lib/utils/index.js';
import type { TableView } from '#lib/view/view.svelte.js';
import type { TableState } from './types';

/**
 * Grouping concern: manages group-by key, group order, collapse state,
 * and computes grouped items.
 * @param state - Shared table state.
 * @param view - The view object the grouping axis lives on.
 * @param getSortedItems - Getter for upstream sorted items.
 */
export function useGrouping(state: TableState, view: TableView, getSortedItems: () => TableItem[]) {
  // A `Map`, because a group name is a cell value: an object would list `2024`
  // before `2026` whatever the sort says, and already has a `constructor`.
  const grouped = $derived.by((): Map<string, TableItem[]> => {
    const items = getSortedItems();
    if (!state.effectiveGroupBy) return new Map([['ungrouped', items]]);

    // Synthetic columns have no accessor — grouping by them would bucket
    // every row under 'Unassigned'. Fall back to ungrouped instead.
    //
    // Resolved over `allColumns` like every other axis (#253): grouping by a
    // column the reader cannot see is the *normal* case here — the key belongs
    // in the group header, not in every row — so the definition must not
    // depend on the column being displayed.
    const groupColumn = findColumnById(state.allColumns, state.effectiveGroupBy);
    if (groupColumn && groupColumn.accessor === undefined) return new Map([['ungrouped', items]]);

    const result = new Map<string, TableItem[]>();

    for (const item of items) {
      const groupValue: unknown = resolveValueById(state.allColumns, item, state.effectiveGroupBy);
      const groupKey =
        groupValue !== undefined && groupValue !== null ? toText(groupValue) : 'Unassigned';

      const members = result.get(groupKey);
      if (members) members.push(item);
      else result.set(groupKey, [item]);
    }

    if (state.groupOrder && state.groupOrder.length > 0) {
      const ordered = new Map<string, TableItem[]>();

      for (const groupKey of state.groupOrder) {
        const members = result.get(groupKey);
        if (members) ordered.set(groupKey, members);
      }
      // A name already placed keeps its place: `set` on a known key moves nothing.
      for (const [groupKey, members] of result) ordered.set(groupKey, members);

      return ordered;
    }

    return result;
  });

  function setGroupBy(key: string | null) {
    // The write-side gate, for the paths that come through this setter: the
    // header menu and the toolbar menus. Grouped virtualization is not
    // implemented, and letting a key through used to deactivate virtualization
    // and render the *full* item set — the failure mode `virtualized` exists
    // to prevent. Clearing stays allowed, so a key restored before the mode
    // was known can still be undone.
    //
    // It is NOT every path, and the JSDoc used to claim it was (#166).
    // A consumer writing `view.groupBy` directly, and every binding (view
    // defaults, URL, storage), bypass this setter entirely. The read gate
    // behind `state.effectiveGroupBy` covers them all — it is what actually
    // decides what renders, and the value it ignores stays on the view
    // (DEV reports the mismatch in `TableProvider`).
    if (key && state.virtualized) {
      if (import.meta.env?.DEV) {
        console.warn(
          `[Table] Grouping is not available on a virtualized table — ignoring groupBy "${key}". Drop \`virtualized\` to group, or group server-side.`
        );
      }
      return;
    }
    view.groupBy = key;
    state.collapsedGroups = new SvelteSet();
    state.allGroupsExpanded = true;
    view.page = 1;
  }

  function toggleGroup(groupName: string) {
    const newGroups = new SvelteSet(state.collapsedGroups);

    if (newGroups.has(groupName)) {
      newGroups.delete(groupName);
    } else {
      newGroups.add(groupName);
    }

    state.collapsedGroups = newGroups;

    if (grouped.size > 0) {
      state.allGroupsExpanded = state.collapsedGroups.size === 0;
    }
  }

  function toggleAllGroups() {
    const isExpanded = state.allGroupsExpanded;
    if (isExpanded) {
      state.collapsedGroups = new SvelteSet(grouped.keys());
    } else {
      state.collapsedGroups = new SvelteSet();
    }
    state.allGroupsExpanded = !state.allGroupsExpanded;
  }

  return {
    get grouped() {
      return grouped;
    },
    setGroupBy,
    toggleGroup,
    toggleAllGroups
  };
}
