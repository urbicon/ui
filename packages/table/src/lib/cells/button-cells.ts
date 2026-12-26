/**
 * The built-in cells that are `<button>`s. A card's headline is a `<button>` as
 * well, and the HTML parser closes that one where the next begins, so a
 * server-rendered card would fall apart.
 *
 * A cell enters itself, like in `held-cells.ts` and for the same reason.
 */
const buttonCells: (() => unknown)[] = [];

/** `cell` is a function: the binding is empty until the component's module has run. */
export function markAsButtons(cell: () => unknown): void {
  buttonCells.push(cell);
}

/** Whether `component` draws buttons of its own. */
export function drawsButtons(component: unknown): boolean {
  return component !== undefined && buttonCells.some((cell) => cell() === component);
}
