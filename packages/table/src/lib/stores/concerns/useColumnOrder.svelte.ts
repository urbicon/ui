import { SvelteMap } from 'svelte/reactivity';
import type { Column } from '#lib/types/tableTypes.js';
import { resolveColumnId } from '#lib/utils/index.js';
import type { TableState } from './types';

/**
 * Column order concern: manages column reordering.
 * Maintains an ordered list of column ids and provides reorder operations.
 * @param state - Shared table state (reads `columns`, the visible ones).
 * @param getAllColumns - Every declared column, hidden ones included. The order
 *   covers them too, so a column that is shown again comes back to its place.
 */
export function useColumnOrder(
  state: TableState,
  getAllColumns: () => Column[] = () => state.columns
) {
  let columnOrder = $state.raw<string[]>([]);

  /** Columns sorted by the current order. Falls back to original order for unknown ids. */
  const orderedColumns = $derived.by((): Column[] => {
    if (columnOrder.length === 0) return state.columns;

    const columnMap = new SvelteMap(state.columns.map((col) => [resolveColumnId(col), col]));
    const ordered: Column[] = [];

    // Add columns in the specified order
    for (const id of columnOrder) {
      const col = columnMap.get(id);
      if (col) {
        ordered.push(col);
        columnMap.delete(id);
      }
    }

    // Append any remaining columns not in the order (newly added columns)
    for (const col of columnMap.values()) {
      ordered.push(col);
    }

    return ordered;
  });

  /** Initialize order from current columns (called when columns change). */
  function initOrder(columns: Column[]) {
    columnOrder = columns.map((col) => resolveColumnId(col));
  }

  /**
   * Move a visible column to the place of another; those between them close up.
   *
   * By id, because a position on screen is not one in the order: hidden columns
   * and ids of columns that are no longer declared are in it too. They keep their
   * index, whatever moves past them, so a move and the move back change nothing.
   */
  function reorderColumn(id: string, targetId: string) {
    const all = [...new Set([...columnOrder, ...getAllColumns().map(resolveColumnId)])];
    const visible = new Set(state.columns.map(resolveColumnId));
    const shown = all.filter((each) => visible.has(each));
    const from = shown.indexOf(id);
    const to = shown.indexOf(targetId);
    if (from === to || from === -1 || to === -1) return;
    shown.splice(from, 1);
    shown.splice(to, 0, id);
    let next = 0;
    columnOrder = all.map((each) => (visible.has(each) ? shown[next++] : each));
  }

  /** Reset column order to the original (as defined by `columns` prop). */
  function resetColumnOrder() {
    columnOrder = [];
  }

  /**
   * Replace the order wholesale with a persisted snapshot. Unknown ids
   * are kept as-is — the derived `orderedColumns` will gracefully drop
   * any id that no longer matches a known column, and newly added
   * columns (not in the snapshot) are appended at the end.
   */
  function applyOrder(order: string[]) {
    columnOrder = [...order];
  }

  /** Get the current order index for a column id. Returns -1 if not found. */
  function getColumnIndex(id: string): number {
    if (columnOrder.length === 0) {
      return state.columns.findIndex((col) => resolveColumnId(col) === id);
    }
    return columnOrder.indexOf(id);
  }

  return {
    get orderedColumns() {
      return orderedColumns;
    },
    get columnOrder() {
      return columnOrder;
    },
    initOrder,
    reorderColumn,
    resetColumnOrder,
    applyOrder,
    getColumnIndex
  };
}
