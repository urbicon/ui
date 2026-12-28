import { describe, expect, it } from 'vitest';
import type { TableState } from './types';
import { useFocusManagement } from './useFocusManagement.svelte';

describe('useFocusManagement', () => {
  it('contract: an index past the last row reads as the last row', () => {
    let count = $state(5);
    const focus = useFocusManagement({} as TableState, () => count);

    focus.setFocusedRow(4);
    count = 2;
    expect(focus.focusedRowIndex).toBe(1);
    count = 0;
    expect(focus.focusedRowIndex).toBe(0);
    count = 5;
    expect(focus.focusedRowIndex).toBe(4);
  });
});
