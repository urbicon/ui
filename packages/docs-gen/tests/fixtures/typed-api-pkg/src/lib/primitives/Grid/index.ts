import type { HTMLAttributes } from 'svelte/elements';

/**
 * @summary A grid.
 * @description A grid over columns.
 * @tag data
 */
export interface GridProps extends HTMLAttributes<HTMLDivElement> {
  /** The columns, in order. */
  columns?: GridColumn[];
}

export interface GridColumnBase {
  /** The heading. Falls back to the id. */
  title?: string;
}

export interface GridColumn extends GridColumnBase {
  /** Names the column. Must be unique. */
  id: string;
  /**
   * Reads the cell's value, so that a sort and a filter see
   * what the cell shows.
   */
  accessor?: (row: Record<string, unknown>) => unknown;
  /** Lower number wins, e.g. `1` beats `2`. Ties keep their order. */
  priority?: number;
  /** Filler 1.
   * Second line. */
  filler1?: string;
  /** Filler 2.
   * Second line. */
  filler2?: string;
  /** Filler 3.
   * Second line. */
  filler3?: string;
  /** Filler 4.
   * Second line. */
  filler4?: string;
  /** Filler 5.
   * Second line. */
  filler5?: string;
  /** Filler 6.
   * Second line. */
  filler6?: string;
  /** Filler 7.
   * Second line. */
  filler7?: string;
  /** Filler 8.
   * Second line. */
  filler8?: string;
  /** Filler 9.
   * Second line. */
  filler9?: string;
  /** Filler 10.
   * Second line. */
  filler10?: string;
  /** Filler 11.
   * Second line. */
  filler11?: string;
  /** Filler 12.
   * Second line. */
  filler12?: string;
  /** Filler 13.
   * Second line. */
  filler13?: string;
  /** Filler 14.
   * Second line. */
  filler14?: string;
}

export type { GridCellProps } from './cell.types';
export { default as Grid } from './Grid.svelte';
export { default as GridCell } from './GridCell.svelte';
