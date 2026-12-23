/** The records without those whose `id` an earlier one already has. */
export function uniqueById<T extends { id: string }>(records: readonly T[]): T[] {
  const seen = new Set<string>();
  return records.filter(({ id }) => seen.size !== seen.add(id).size);
}
