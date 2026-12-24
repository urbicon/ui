export interface CellBadge {
  text: string;
}

/** A cell with a badge. */
export type GridCellProps = {
  badge?: CellBadge;
};
