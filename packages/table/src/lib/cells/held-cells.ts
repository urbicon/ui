/**
 * The built-in cells whose text ends in an ellipsis at `column.width`.
 *
 * A cell enters itself in its own module script, so whoever holds the component
 * has run the entry, whichever path it was imported by. The table does not
 * import the cells to ask: a bundle with `Table` alone would carry all of them.
 */
type Holds = (props: Record<string, unknown>) => boolean;

const heldCells: { cell: () => unknown; holds: Holds }[] = [];

/**
 * `cell` is a function because a component imports itself for this, and that
 * binding is empty until its module has run.
 */
export function holdAtWidth(cell: () => unknown, holds: Holds = () => true): void {
  heldCells.push({ cell, holds });
}

/** Whether `component` ends its text in an ellipsis when it gets these props. */
export function isHeldAtWidth(component: unknown, props: Record<string, unknown>): boolean {
  return heldCells.some(({ cell, holds }) => cell() === component && holds(props));
}
