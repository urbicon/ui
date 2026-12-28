import type { useTableI18n } from '#lib/i18n/index.js';
import type { Column, TableItem } from '#lib/types/tableTypes.js';
import { type CellFormat, resolveValueById } from '#lib/utils/index.js';

/**
 * What a group header calls its group, on the desktop and in the card list. The
 * name itself stays the key that `groupOrder` and the collapsed groups hold, so
 * a group of `true`, or of rows without a value, gets its word here.
 */
export function groupLabel(
  name: string,
  items: TableItem[],
  table: { allColumns: Column[]; effectiveGroupBy: string | null },
  format: CellFormat,
  tt: ReturnType<typeof useTableI18n>
): string {
  if (name === '') return tt('group.noGroup');
  const [first] = items;
  const value =
    first && table.effectiveGroupBy
      ? resolveValueById(table.allColumns, first, table.effectiveGroupBy)
      : undefined;
  if (typeof value === 'boolean') return value ? format.yes : format.no;
  return value === undefined || value === null ? tt('group.unassigned') : name;
}
