/** The ids that stand more than once in the list, each named once. */
export function repeatedIds(ids: readonly string[]): string[] {
  const seen = new Set<string>();
  return ids.filter((id) => seen.size === seen.add(id).size);
}

/**
 * Says in development that items share an id, for a list where the id is more
 * than an `{#each}` key: something refers to it, and both items answer. Once per
 * set of ids and instance, not once per render.
 */
export function warnSharedIds(shared: () => readonly unknown[], message: string): void {
  if (!import.meta.env?.DEV) return;
  // As text, so that a new array with the same ids is no new answer. Each id too:
  // JSON takes no `bigint`, and it writes `NaN` as `null`.
  const ids = $derived(JSON.stringify([...new Set(shared())].map(String)));
  $effect(() => {
    if (ids !== '[]') console.warn(`${message}: ${ids}`);
  });
}
