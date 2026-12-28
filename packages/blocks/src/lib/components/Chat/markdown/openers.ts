export type EmphasisMarker = '*' | '_' | '~';

export function isWordChar(ch: string | undefined): boolean {
  return ch !== undefined && /[\p{L}\p{N}_]/u.test(ch);
}

function isSpaceLike(ch: string | undefined): boolean {
  return ch === undefined || /\s/.test(ch);
}

/**
 * Whether the run of `marker` between two characters may open or close emphasis.
 * Looser than CommonMark, which leaves `**서울(Seoul)**은` as it stands.
 */
export function flanking(
  marker: EmphasisMarker,
  before: string | undefined,
  after: string | undefined
): { canOpen: boolean; canClose: boolean } {
  // No intraword emphasis for underscores (snake_case stays intact).
  const inWord = marker === '_' && isWordChar(before) && isWordChar(after);
  return { canOpen: !inWord && !isSpaceLike(after), canClose: !inWord && !isSpaceLike(before) };
}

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
