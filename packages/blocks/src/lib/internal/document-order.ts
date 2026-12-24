/**
 * The items in the order their elements have in the document. A parent whose
 * parts register themselves has them in the order they were mounted, and a part
 * that an `{#if}` or a keyed `{#each}` puts between two others is mounted last.
 *
 * A keyed `{#each}` also moves parts without mounting any, and nothing tells
 * the parent. So ask when the order is needed, not when the parts change.
 */
export function inDocumentOrder<T>(items: Iterable<T>, elementOf: (item: T) => Node): T[] {
  return Array.from(items).sort((a, b) =>
    elementOf(a).compareDocumentPosition(elementOf(b)) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
}
