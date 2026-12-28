import type { TableState } from './types';

/**
 * Focus management concern: tracks which row is focused for keyboard navigation.
 * Uses the roving tabindex pattern (WAI-ARIA Grid).
 * @param _state - Shared table state (unused here; kept for concern-signature parity).
 * @param getVisibleItemCount - Getter for the number of currently visible rows.
 */
export function useFocusManagement(_state: TableState, getVisibleItemCount: () => number) {
  let held = $state(0);

  const clamp = (index: number) => Math.max(0, Math.min(index, getVisibleItemCount() - 1));

  // Clamped on the way out as well: rows can leave without a page, sort or
  // filter change, and an index past the last row would leave the table without
  // a tab stop.
  const focusedRowIndex = $derived(clamp(held));

  /** Reset focus to first row when data changes */
  function resetFocus() {
    held = 0;
  }

  function setFocusedRow(index: number) {
    held = clamp(index);
  }

  return {
    get focusedRowIndex() {
      return focusedRowIndex;
    },
    resetFocus,
    setFocusedRow
  };
}
