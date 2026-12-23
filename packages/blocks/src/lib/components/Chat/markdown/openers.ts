export type EmphasisMarker = '*' | '_' | '~';

/**
 * The delimiter runs still waiting for a closer, oldest first, shared by the
 * inline parser and the tail repair.
 *
 * Each marker keeps its own positions, so asking for the youngest opener of one
 * marker does not walk past the openers of the others: a text full of `*` that
 * never close would otherwise be walked again for every `_` behind it.
 */
export class OpenerStack<T extends { marker: EmphasisMarker }> {
  readonly items: T[] = [];
  readonly #positions: Record<EmphasisMarker, number[]> = { '*': [], _: [], '~': [] };

  push(opener: T): void {
    this.#positions[opener.marker].push(this.items.length);
    this.items.push(opener);
  }

  /** Position of the youngest opener of `marker`, or -1. */
  find(marker: EmphasisMarker): number {
    return this.#positions[marker].at(-1) ?? -1;
  }

  /** Drop every opener from `position` on. */
  cut(position: number): void {
    for (const dropped of this.items.splice(position)) this.#positions[dropped.marker].pop();
  }
}
