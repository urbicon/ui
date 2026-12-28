import { createPersistentState, type PersistenceKeyConfig } from '@urbicon-ui/blocks';
import type { SummaryConfig } from '#lib/stores/TableStore.svelte.js';
import type { Column, TableItem } from '#lib/types/tableTypes.js';
import { isSummaryType } from './summary-types.js';
import {
  isEmptyValue,
  measureDecimals,
  sumDecimals,
  toIntlTimeZone,
  toNumber,
  toText
} from './values.js';

/**
 * Retrieves a nested value from an object using dot notation
 * e.g. getNestedValue(user, 'address.city')
 */
export function getNestedValue(item: unknown, key: string): unknown {
  if (!item || !key) return undefined;

  const keys = key.split('.');
  let value: unknown = item;

  for (const k of keys) {
    if (value === undefined || value === null) return undefined;
    value = (value as Record<string, unknown>)[k];
  }

  return value;
}

/**
 * Resolves the stable identifier of a column. Mirrors the discriminated
 * union shape from `tableTypes.ts`:
 *
 * - string accessor → defaults to `accessor` if `id` is omitted
 * - function accessor → `id` is required
 * - synthetic column → `id` is required
 *
 * Throws when neither `id` nor a string `accessor` is present — this
 * combination can only occur when a caller bypasses the type system, and
 * returning a sentinel (e.g. empty string) would silently corrupt the
 * filter/sort/group/visibility state that targets columns by id.
 */
export function resolveColumnId<T>(column: Column<T>): string {
  if (column.id !== undefined && column.id !== '') return column.id;
  // DataColumnString fallback: id defaults to the accessor string.
  if (typeof column.accessor === 'string' && column.accessor !== '') return column.accessor;
  throw new Error(
    'Column has no resolvable id. Provide `id` for function-accessor or synthetic columns, or a non-empty string `accessor`.'
  );
}

/**
 * Resolves the human-readable label of a column for use in table chrome
 * (column-visibility menu, header menu, filter/grouping/summary menus).
 *
 * Resolution order: `menuTitle` → `title` → humanized column id. The last
 * step guarantees a non-empty label even for icon-only columns
 * (`{ id: 'actions', title: '' }` → "Actions") so menu entries never render
 * blank. Header cells render `title` verbatim on purpose — an empty header
 * is a deliberate design choice, an empty menu entry is not.
 */
export function resolveColumnLabel<T>(column: Column<T>): string {
  return column.menuTitle || column.title || humanizeColumnId(resolveColumnId(column));
}

/**
 * Turns a column id into a readable Title-Case label: splits camelCase,
 * kebab-case, snake_case and dot-paths into words and capitalizes each
 * (`quickActions` / `quick-actions` / `quick_actions` → "Quick Actions").
 */
export function humanizeColumnId(id: string): string {
  return id
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .split(/[-_.\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Resolves the canonical value of a cell — the single source of truth that
 * search, sort, group, summary and the default cell renderer all read from.
 * Display via `cell`/`component`/`formatter` is decoupled and may transform
 * this value further for rendering, but the derived operations always
 * operate on the accessor's output.
 *
 * - string accessor → property lookup (dot-paths supported via `getNestedValue`)
 * - function accessor → invoke with the item
 * - synthetic column (no accessor) → `undefined`
 */
export function resolveColumnValue<T>(column: Column<T>, item: T): unknown {
  if (typeof column.accessor === 'function') {
    return column.accessor(item);
  }
  if (typeof column.accessor === 'string') {
    return getNestedValue(item, column.accessor);
  }
  return undefined;
}

/**
 * Looks up a column from the table's column list by its resolved id.
 * Returns `undefined` when no column matches — used by concerns that
 * keep only the id in their state (filters, sort, group, summary).
 */
export function findColumnById<T>(
  columns: ReadonlyArray<Column<T>>,
  id: string
): Column<T> | undefined {
  return columns.find((col) => resolveColumnId(col) === id);
}

/**
 * The human name of a column *id* — what every tool surface needs, since
 * filters, sort, grouping and summaries keep only the id.
 *
 * Falls back to humanising the id (`humanizeColumnId`, which stays internal)
 * when no column matches, and that is a
 * real state rather than an error: grouping accepts any item field, and
 * persisted state can name a column the definition has since dropped. Passing
 * the raw id through was the older answer, and it made one key read "day" on a
 * chip and "Day" in the menu row one line above it.
 *
 * Hand it the *declared* column list (`state.allColumns`), never the visible
 * subset — otherwise hiding a column degrades every label that names it (#253).
 */
export function resolveColumnLabelById<T>(columns: ReadonlyArray<Column<T>>, id: string): string {
  const column = findColumnById(columns, id);
  return column ? resolveColumnLabel(column) : humanizeColumnId(id);
}

/**
 * Resolves a column's value by its id, falling back to a raw nested-key
 * lookup when no matching column is registered. The fallback preserves the
 * pre-2.0 behaviour for transient state (e.g. persisted filters that
 * reference a column which has since been removed from the definition).
 */
export function resolveValueById<T extends TableItem>(
  columns: ReadonlyArray<Column<T>>,
  item: T,
  id: string
): unknown {
  const column = findColumnById(columns, id);
  if (column) return resolveColumnValue(column, item);
  return getNestedValue(item, id);
}

/**
 * Formats a cell value based on the column definition. The displayed value
 * starts from the accessor's output — `formatter` then has a chance to
 * transform it into a presentation string.
 *
 * `locale` is a BCP 47 tag the caller has already resolved (see
 * `resolveDateLocale` in `@urbicon-ui/i18n`). It is required for the `Date`
 * branch and has no other use: `undefined` there hands `Intl` the **runtime**
 * locale, so an app that declares `en` renders `12.3.2026` for a German
 * user's browser and `3/12/2026` for an American one — the date follows the
 * reader's machine instead of the app's language.
 *
 * The server renders rows as well, so the same goes for a zone: a `Date` shows in the
 * one `column.timezone` names. With `'local'`, or without any, it is that of the
 * runtime, and hydration corrects the text the server wrote.
 */
export function formatCellValue<T extends TableItem>(
  item: T,
  column: Column<T>,
  format: CellFormat
): string {
  const value = resolveColumnValue(column, item);

  // Use custom formatter when available
  if (column.formatter) {
    // The discriminated union narrows `formatter`'s value parameter to
    // either `unknown` (string accessor / synthetic) or the function's
    // return type V. Cast through `never` to bridge that to a callable
    // signature without losing the runtime narrowing above.
    const formatted = (column.formatter as (v: unknown, item: T, locale: string) => string | null)(
      value,
      item,
      format.locale
    );
    if (formatted !== null) return formatted;
  }

  return formatValue(value, column, format);
}

/** What the table needs to write a value: a resolved tag and its words for a boolean. */
export interface CellFormat {
  locale: string;
  yes: string;
  no: string;
}

/** What the table writes for a value when no `formatter` does. */
export function formatValue<T extends TableItem>(
  value: unknown,
  column: Column<T>,
  format: CellFormat
): string {
  if (value === undefined || value === null) return '';

  if (typeof value === 'boolean') {
    return value ? format.yes : format.no;
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return 'Invalid Date';
    const zone = 'timezone' in column ? column.timezone : undefined;
    return value.toLocaleDateString(format.locale, { timeZone: toIntlTimeZone(zone) });
  }

  return toText(value);
}

/**
 * What a stamp starts with. A string, so that no numeric `id` of a neighbouring
 * row can equal it, whatever the position is.
 */
const STAMP_PREFIX = '__index:';

const isStamp = (value: unknown): value is string =>
  typeof value === 'string' && value.startsWith(STAMP_PREFIX);

/**
 * The stamp a row carries. Asked as an own property: reading a missing one off
 * a `$state` row makes Svelte's proxy create a signal for it, and a list of
 * 100,000 rows pays for each.
 */
const stampOf = (item: TableItem): string | undefined =>
  Object.hasOwn(Object(item), '__index') && isStamp(item.__index) ? item.__index : undefined;

/**
 * The `id` a row brings, where it can identify one: a string, or a number that
 * equals itself (`NaN` does not, and Svelte refuses it as a key).
 */
export function resolveOwnRowId(item: TableItem | null | undefined): string | number | undefined {
  const id = item?.id;
  return typeof id === 'string' || (typeof id === 'number' && !Number.isNaN(id)) ? id : undefined;
}

/**
 * Gives every row of a list a key of its own: its `id`, or a stamp (`__index`,
 * `__index:` + position) where the `id` cannot serve — it identifies nothing
 * ({@link resolveOwnRowId}) or an earlier row has taken it. Rows the store holds
 * always went through here, which is what lets {@link resolveRowKey} promise a
 * unique answer. A row that needs a stamp is a copy; the consumer's object stays
 * as it was.
 *
 * The number is the position and nothing else. A row out of a callback or
 * another table still carries a stamp, but that one says where the original
 * stood: following it would hand the identity of the row that stands there now
 * to another record.
 *
 * Rows the table already holds are the exception, and `write` says so: the count
 * of writes into them. There a stamp is the row's own and outlives the rows
 * around it, and a row without one gets `__index:<write>.<position>`, which no
 * row of the table was called before.
 */
export function normalizeItems<T extends TableItem>(items: readonly T[], write?: number): T[] {
  // Each row is read once: `items` may be a `$state` proxy, where a read costs.
  const rows = Array.from(items);
  const ids = rows.map(resolveOwnRowId);
  const stamps = rows.map(stampOf);
  const held = write !== undefined;
  const prefix = held ? `${STAMP_PREFIX}${write}.` : STAMP_PREFIX;
  // On a row without an `id` a held stamp is its identity; on a repeated `id` it
  // is a mere key, and yields.
  const reserved = new Set(held ? stamps.filter((_, i) => ids[i] === undefined) : []);

  // Compared as text: `1` and `'1'` are two ids, but one `data-row-key`.
  const taken = new Set<string>();
  let spare = rows.length;

  return rows.map((item, i) => {
    const id = ids[i];
    const own = id === undefined ? (held ? stamps[i] : undefined) : String(id);
    let key = own;
    if (key === undefined || taken.has(key)) {
      key = (held && stamps[i]) || prefix + i;
      while (taken.has(key) || reserved.has(key)) key = prefix + spare++;
    }
    taken.add(key);

    const stamp = id !== undefined && key === own ? undefined : key;
    if (stamp === stamps[i]) return item;
    const row: TableItem = { ...item, __index: stamp };
    if (stamp === undefined) delete row.__index;
    // By name: a spread leaves out an `id` that is a getter on the row's class.
    if (id !== undefined) row.id = id;
    return row as T;
  });
}

/**
 * The identity a row is selected, expanded, activated and live-updated by: its
 * `id`, else the stamp from {@link normalizeItems}. Rows that share an `id`
 * share the answer — for a unique one ask {@link resolveRowKey}. `undefined`
 * only for a row that has neither, which no row in the store is.
 */
export function resolveRowId(item: TableItem): string | number | undefined {
  return resolveOwnRowId(item) ?? stampOf(item);
}

/** {@link resolveRowId} for a renderer that may be handed a row the store never saw. */
export function resolveRowItemId(item: TableItem): string | number {
  return resolveRowId(item) ?? -1;
}

/**
 * The row's key in a list and its `data-row-key`. Unique among the rows of one
 * table, also where an `id` is not.
 */
export function resolveRowKey(item: TableItem): string {
  return stampOf(item) ?? String(resolveRowItemId(item));
}

/** The ids that more than one row carries, in the order they repeat. */
export function findSharedIds(items: readonly TableItem[]): Array<string | number> {
  const seen = new Set<string | number>();
  const shared = new Set<string | number>();
  for (const item of items) {
    const id = resolveRowId(item);
    if (id === undefined) continue;
    if (seen.has(id)) shared.add(id);
    else seen.add(id);
  }
  return [...shared];
}

/**
 * Computes aggregate summary values for a set of items given summary configs.
 * Extracted from the store for testability.
 *
 * The optional `getValue` resolver lets callers supply a column-aware lookup
 * (typically `(item, id) => resolveValueById(state.columns, item, id)`) so
 * that summary aggregations honour function accessors and computed values.
 * When omitted, the legacy `getNestedValue` fallback is used — sufficient
 * for primitive property keys and required by the standalone unit tests.
 *
 * Into `decimals` goes how many the values of each column have, `Infinity` where they
 * come from a division and have no last one. Here, because here they are read.
 */
export function calculateSummary(
  items: TableItem[],
  configs: Array<{ column: string; type: 'sum' | 'avg' | 'count' | 'min' | 'max' }>,
  getValue: (item: TableItem, columnId: string) => unknown = (item, columnId) =>
    getNestedValue(item, columnId),
  decimals: Record<string, number> = {}
): Record<string, number> {
  const result: Record<string, number> = {};

  for (const { column, type } of configs) {
    const values = items
      .map((item) => getValue(item, column))
      .filter((value) => !isEmptyValue(value));
    if (type === 'count') {
      result[column] = values.length;
      continue;
    }

    const numbers = values.map(toNumber).filter((number) => !Number.isNaN(number));
    if (numbers.length === 0) {
      // A dash in the summary row means two very different things: "no rows"
      // and "not one row held a number". The second one is a data-shape bug —
      // usually a display string in the data (`'$95'`) where the accessor is
      // contracted to yield the value that sort, group and summary operate on.
      // Silently showing the same dash for both hides it; say so once.
      if (import.meta.env?.DEV && items.length > 0) {
        const first = getValue(items[0], column);
        const sample = typeof first === 'string' ? JSON.stringify(first) : toText(first);
        console.warn(
          `[Table] Summary "${type}" on column "${column}": no numeric values ` +
            `among ${items.length} row(s) (first value: ${sample}). The accessor must yield ` +
            `numbers — keep units in \`column.formatter\`, which formats the total too.`
        );
      }
      result[column] = Number.NaN;
      continue;
    }

    const { most, isQuotient } = measureDecimals(numbers);
    decimals[column] = isQuotient ? Number.POSITIVE_INFINITY : most;

    switch (type) {
      case 'sum':
        result[column] = sumDecimals(numbers, most);
        break;
      case 'avg':
        result[column] = sumDecimals(numbers, most) / numbers.length;
        break;
      // Not `Math.min(...numbers)`: every argument takes stack, and a list of rows
      // can be longer than it.
      case 'min':
        result[column] = numbers.reduce((least, number) => Math.min(least, number));
        break;
      case 'max':
        result[column] = numbers.reduce((greatest, number) => Math.max(greatest, number));
        break;
      default:
        result[column] = Number.NaN;
    }
  }

  return result;
}

/**
 * Collapses summary configs to the store invariant: at most one aggregation
 * per column (#92). Later entries win — the same rule `addSummaryConfig` has
 * always applied when a column is re-aggregated — while a column keeps the
 * position of its first occurrence, so a replace never reshuffles the row.
 * Every writer of `state.summaryConfigs` funnels through this: the summary
 * concern's setters, the `prefs.defaults.summaries` seed, and hydration from
 * storage (where an older version may have persisted duplicates). Readers
 * (`find` by column, `calculateSummary`'s per-column result keys) assume the
 * deduped shape.
 */
export function normalizeSummaryConfigs(configs: SummaryConfig[]): SummaryConfig[] {
  const byColumn = new Map<string, SummaryConfig>();
  for (const config of dropInvalidSummaryConfigs(configs)) byColumn.set(config.column, config);
  return [...byColumn.values()];
}

/**
 * Element guard for one summary config that arrived from OUTSIDE the type
 * system — storage JSON, a parsed compound string, an untyped consumer.
 * Membership in the aggregation vocabulary is checked, not just
 * `typeof type === 'string'`: a stored `'median'` used to pass the old
 * string check, hydrate, and crash the whole table at mount when the chip
 * looked its translation key up (#251).
 */
export function isSummaryConfigShape(value: unknown): value is SummaryConfig {
  if (!value || typeof value !== 'object') return false;
  const config = value as Partial<SummaryConfig>;
  return (
    typeof config.column === 'string' &&
    isSummaryType(config.type) &&
    // Storage JSON cannot hold a function, so a present `formatter` from
    // outside is always foreign — calling it would crash the render (#251).
    (config.formatter === undefined || typeof config.formatter === 'function')
  );
}

/**
 * The one read-tolerant entrance for summary configs: elements that fail
 * {@link isSummaryConfigShape} are dropped — with a DEV warning, never
 * silently in dev — and the valid rest keeps the table usable. Used directly
 * by prefs hydration (the unknown[] → SummaryConfig[] bridge) and by
 * {@link normalizeSummaryConfigs}, which every funnel path goes through —
 * hydration, the setter/adder, the defaults seed. Assigning
 * `state.summaryConfigs` directly still bypasses it, as it bypasses every
 * store invariant.
 */
export function dropInvalidSummaryConfigs(values: readonly unknown[]): SummaryConfig[] {
  const valid: SummaryConfig[] = [];
  for (const value of values) {
    if (isSummaryConfigShape(value)) {
      valid.push(value);
    } else if (import.meta.env?.DEV) {
      console.warn('[Table] Dropped summary config with unknown shape or aggregation type:', value);
    }
  }
  return valid;
}

/**
 * Segment of text with a flag indicating whether it matched the search term.
 */
export interface TextSegment {
  text: string;
  highlighted: boolean;
}

/**
 * Splits text into segments based on a search term, marking matching parts as highlighted.
 * Used by SearchHighlight to render matches without {@html} (XSS-safe).
 */
export function splitSearchSegments(text: string, searchTerm: string): TextSegment[] {
  if (!searchTerm || !text) return [{ text, highlighted: false }];

  const escaped = searchTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  return parts
    .filter((part) => part !== '')
    .map((part) => ({
      text: part,
      highlighted: part.toLowerCase() === searchTerm.toLowerCase()
    }));
}

// The four view axes that used to be persisted per key here — filters, search,
// group-by and sort — moved to `bindViewToStorage`, which writes one entry for
// the whole view (`urbicon_table_view_<key>_v1`) instead of one per axis. Their
// v7 factories are gone with the v8 cut; the keys they wrote are orphaned and
// listed as such in docs/MIGRATION-V8.md. What stays here is the prefs channel:
// summaries, hidden columns, column order, selection — same keys as v7, so a
// reader's preferences survive the upgrade.
export function createPersistentSummaryConfigs(config: PersistenceKeyConfig) {
  return createPersistentState({
    key: `table_summary_configs_${config.tableId}`,
    defaultValue: [] as SummaryConfig[],
    storage: config.storage || 'localStorage',
    debounceMs: config.debounceMs || 500
  });
}

export function createPersistentHiddenColumns(config: PersistenceKeyConfig) {
  return createPersistentState({
    key: `table_hidden_columns_${config.tableId}`,
    defaultValue: [] as string[],
    storage: config.storage || 'localStorage',
    debounceMs: config.debounceMs || 500
  });
}

export function createPersistentColumnOrder(config: PersistenceKeyConfig) {
  return createPersistentState({
    key: `table_column_order_${config.tableId}`,
    defaultValue: [] as string[],
    storage: config.storage || 'localStorage',
    debounceMs: config.debounceMs || 500
  });
}

export function createPersistentSelection(config: PersistenceKeyConfig) {
  return createPersistentState({
    // Row ids may be strings or numbers; JSON round-trips both faithfully.
    key: `table_selection_${config.tableId}`,
    defaultValue: [] as Array<string | number>,
    storage: config.storage || 'localStorage',
    debounceMs: config.debounceMs || 500
  });
}

// Sticky-pinning measurement helpers
export { measureContainedBox, measureToCssVar, observeStuck } from './sticky-measure';
export { toLineTitle, toText } from './values.js';
