import type { Component, Snippet } from 'svelte';
import type { TableProps } from '../core/table';

/**
 * A table data item. Table items are arbitrary records — the Table component
 * accesses values dynamically via a column's accessor. Values are typed as
 * `unknown` to force explicit narrowing in formatters, cells, and components.
 */
export type TableItem = Record<string, unknown>;

/**
 * Primitive value classes that are safe to stringify, sort, group, and
 * summarise without losing information. Used to constrain string-accessor
 * keys so that the compiler rejects column definitions that would silently
 * fall into the `String({}) === '[object Object]'` trap.
 */
export type PrimitiveValue = string | number | bigint | boolean | Date | null | undefined;

/**
 * Keys of `T` whose value is a {@link PrimitiveValue}. Use as a constraint
 * for string-accessor columns to keep search/sort/group meaningful.
 *
 * If `T` is the unrestricted `TableItem` (i.e. `Record<string, unknown>`),
 * the result collapses to `never` — see {@link DataAccessor} for the
 * pragmatic fallback to plain `string` in that case.
 */
export type PrimitiveKeys<T> = {
  [K in keyof T]: T[K] extends PrimitiveValue ? K : never;
}[keyof T] &
  string;

/**
 * Resolves the allowed string-accessor type for `T`. For typed rows this is
 * the union of primitive-valued property names; for the default
 * `Record<string, unknown>` row type (where `PrimitiveKeys<T>` is `never`)
 * we widen back to `string` to keep the unconstrained call sites usable.
 */
export type DataAccessor<T> = [PrimitiveKeys<T>] extends [never] ? string : PrimitiveKeys<T>;

/**
 * Cell rendering priority (first match wins):
 * 1. Table-level `cell` snippet (full override for all columns)
 * 2. `column.cell` snippet (per-column snippet, defined in template)
 * 3. `column.component` (dynamic Svelte component)
 * 4. `column.formatter` (text transformation)
 * 5. Raw accessor value
 *
 * Whichever path renders the cell, the value that search, sort, group and
 * summary operate on is **always** the accessor's output. Display and
 * derived operations are decoupled by design.
 *
 * `value` in `formatter`/`cell`/`component` is intentionally typed as
 * `unknown` for all column shapes — the table cannot statically prove the
 * runtime shape of a function accessor's return type to every consumer of
 * the column type, and forcing the union-narrowing path on each render
 * would block legitimate cell sharing across columns of different shapes.
 * Consumers that want a concrete value type can narrow inside the snippet
 * or cast on the call boundary.
 */
interface BaseColumn<T> {
  /**
   * Display title of the column. May be empty (`''`) for icon-only columns
   * such as action columns — the header cell then stays blank by design.
   */
  title: string;
  /**
   * Label used wherever the column is referenced *by name* in table chrome
   * (column-visibility menu, header menu, filter/grouping/summary menus).
   * Falls back to {@link title}; when that is empty too, a humanized form
   * of the column id is used (`quickActions` → "Quick Actions"). Set this
   * on icon-only columns to give them a proper (localized) menu name, e.g.
   * `{ id: 'actions', title: '', menuTitle: 'Aktionen' }`.
   */
  menuTitle?: string;
  /**
   * The column's width as a CSS length (`'20rem'`, `'min(20rem, 40vw)'`): longer text
   * ends in an ellipsis there, while numbers, the header and what your own cell draws
   * are never cut and widen the column.
   *
   * What is cut is text the table writes, and the text in `LinkCell`, `UserAvatar`
   * and a `CustomCell` with `content`. The other built-in cells, the summary and a
   * column with `dataType: 'number'` grow. If the table has room to spare, the
   * column gets wider than its `width` and the text uses it.
   *
   * Without a `width`, or with a percentage (also inside `calc()` or `min()`),
   * `auto` or `max-content`, a column grows to its longest text.
   *
   * With `virtualized` the columns are fixed and do not grow for anything.
   */
  width?: string;
  /**
   * Floor for `width` (CSS value), and only alongside it: a `minWidth` on a
   * column without a `width` does nothing. In a table narrower than its columns
   * a column shrinks towards its content, and `minWidth` is where that stops. If
   * it is larger than `width`, it is the width. Defaults to `4rem` when `width`
   * is set without it. A `virtualized` table ignores it.
   */
  minWidth?: string;
  /**
   * Lay the column's cells out as a column instead of a row: adds `flex-col`
   * to this column's header cell **and** its body cells, so a cell holding
   * several elements stacks them rather than putting them side by side.
   *
   * Only the flex direction — it does not make the column itself flexible in
   * the table's width distribution. That is `width` / `minWidth`.
   * @default false
   */
  flex?: boolean;
  /**
   * Responsive priority — controls how the column appears in the **mobile card**
   * layout. The desktop table always shows every column.
   * - `1` (or unset): primary — rendered as a prominent field.
   * - `2`: secondary — rendered as a normal detail field.
   * - `3`: desktop-only — omitted from the mobile card (kept in the desktop table).
   *
   * Of the card columns (priority 1/unset/2, in source order) the first becomes
   * the label-less card title and the second the label-less subtitle under it;
   * everything from the third on fills the detail grid, which the card hides
   * until it is opened. `Table`'s `mobileCardDetails="expanded"` turns the
   * collapse off — then only the first column is special and every other card
   * column shows as a labelled field.
   */
  priority?: 1 | 2 | 3;
  /** Text alignment within the column */
  align?: 'left' | 'center' | 'right';
  /**
   * Writes a value of this column as text: in the cell, where neither `component` nor
   * `cell` draws it, and in the summary row for sum, average, minimum and maximum,
   * whatever draws the cell. There `item` is an empty object, because the value belongs
   * to no single row. `locale` is the BCP 47 tag of the table's language. Return `null`
   * for the default text.
   */
  formatter?: (value: unknown, item: T, locale: string) => string | null;
  /**
   * Per-column snippet for custom cell rendering. Define in the template area of your
   * `.svelte` file and reference here. Receives the row item and the resolved cell value.
   *
   * For non-trivial cells, or when `eslint-plugin-svelte` chokes on snippet type
   * annotations such as `{#snippet name(item: T, _value: unknown)}`, prefer
   * `component` + `componentProps` — they keep typing intact without depending
   * on the plugin's snippet-arg parser.
   *
   * @example
   * ```svelte
   * {#snippet statusCell(item, value)}
   *   <Badge intent={value === 'active' ? 'success' : 'danger'}>{value}</Badge>
   * {/snippet}
   *
   * <Table items={data} columns={[
   *   { accessor: 'status', title: 'Status', cell: statusCell }
   * ]} />
   * ```
   */
  cell?: Snippet<[item: T, value: unknown]>;
  /** Custom Svelte component for rendering this column's cells (rendered dynamically) */
  component?: Component<{ item: T; [key: string]: unknown }>;
  /** Props factory for the custom component (item is always passed automatically) */
  componentProps?: (item: T) => Record<string, unknown>;
  /**
   * Whether the user may hide this column — via the column-visibility menu or
   * the header menu's hide action. Defaults to `true`. Set `false` to pin a
   * column as always-visible (e.g. a primary identifier or an actions column):
   * it is then omitted from the visibility menu and its header menu shows no
   * hide action. Independent of the table-level `enableColumnVisibility` prop,
   * which turns the whole feature off at once.
   */
  hideable?: boolean;
}

/**
 * Mixin for derived-operation flags (search/sort/group/sum). Only data
 * columns (string or function accessor) can be derived — synthetic columns
 * structurally exclude these flags so callers cannot, for instance, request
 * grouping by an actions column.
 */
interface DerivableMixin {
  /**
   * Whether the column sorts — on a header click, from its header menu and
   * from the toolbar's sort tool. Sorting works on any value, so this is how
   * you take it *away* from a column nobody would order by.
   * @default true
   */
  sortable?: boolean;
  /**
   * The first click on this header sorts descending — dates, ratings, counts.
   * The cycle then runs descending → ascending → unsorted instead of the
   * default ascending → descending → unsorted. Only the header click reads
   * it: the header menu and the toolbar's sort tool name their direction
   * outright. Never inferred from `dataType` — a numeric column sorts
   * ascending first until it says otherwise.
   * @default false
   */
  sortDescFirst?: boolean;
  /**
   * Whether the column takes part in the search field's matching and offers a
   * per-column filter. Both follow this one flag: a column kept out of search
   * has no filter entry either.
   * @default true
   */
  searchable?: boolean;
  /**
   * Whether the column may be grouped by. Opt-in, unlike {@link sortable} and
   * {@link searchable}: bucketing a high-cardinality column (an email, a free
   * text note) makes one group per row. Falls back to `sortable === true`,
   * which is the consumer saying the column is a dimension worth organising
   * the table by.
   * @default false (`true` when `sortable` is `true`)
   */
  groupable?: boolean;
  /**
   * Whether this column offers Sum / Avg / Min / Max / Count. Falls back to
   * `dataType === 'number'`.
   *
   * Never inferred from the column's **name**. Until 2026-07-31 an accessor
   * called `price`, `age`, `amount`, `score` (and five more English nouns) was
   * treated as numeric — so a `price` column yielding strings was offered a sum
   * that could not work, a numeric `throughput` was offered none, and the
   * feature did not exist at all for columns named in another language.
   * @default false (`true` when `dataType` is `'number'`)
   */
  summable?: boolean;
  /**
   * The column's data type. Drives the filter operators the menu offers, the
   * quick-values list and summability — so declaring it is how a numeric column
   * becomes numeric. `TableColumns.number()` sets it for you.
   *
   * It also says how text is read when the column is sorted: `'4.70'` as a number
   * under `'number'`, `'2021-03-15T09:00Z'` as an instant under `'date'`.
   *
   * It does **not** drive alignment: cells read `align` and nothing else
   * (`TableCell.svelte`). What made numeric columns look self-aligning is the
   * `TableColumns.number()` / `.currency()` factories, which set `align: 'right'`
   * themselves — a hand-written `dataType: 'number'` column stays left-aligned.
   */
  dataType?: 'text' | 'number' | 'date' | 'boolean' | 'email' | 'url';
  /**
   * The time zone the column shows its dates in: an IANA name such as `'Europe/Berlin'`,
   * or `'local'` for that of the reader. A day filter counts days in it, and a time
   * without an offset is read in it. `TableColumns.date()` sets it from its option, and to
   * `'local'` without one.
   *
   * Set it by hand where your cell shows another day than UTC does. That includes a `Date`
   * in a column without a cell of its own: it is drawn as the reader's day, and `'local'`
   * makes the filter count the same one.
   *
   * The server does not know where the reader is. For `'local'` it counts in UTC, and the
   * browser switches right after hydration. A name that is no time zone throws as soon as
   * a day filter or a sort needs it.
   * @default 'UTC'
   */
  timezone?: 'local' | (string & {});
}

/**
 * Data column with a string accessor that names a primitive-valued property
 * on `T`. The accessor doubles as the default identifier — pass `id` only to
 * override (e.g. when two columns access the same field with different
 * formatters).
 */
export interface DataColumnString<T> extends BaseColumn<T>, DerivableMixin {
  /** Stable column identifier. Defaults to {@link accessor} when omitted. */
  id?: string;
  /** Property name on `T` whose value is rendered/used. Must point to a primitive. */
  accessor: DataAccessor<T>;
}

/**
 * Data column with a function accessor that derives the cell value from the
 * row. Use this for nested object lookups (`item.expenseType?.name`) or
 * computed values (`${lastName}, ${firstName}`). `id` is required because a
 * function carries no implicit identifier.
 */
export interface DataColumnFunction<T> extends BaseColumn<T>, DerivableMixin {
  /** Stable column identifier (required — functions carry no implicit name). */
  id: string;
  /** Function that derives the value to render/use from a row. */
  accessor: (item: T) => unknown;
}

/**
 * Synthetic column without a data accessor — typical for action buttons,
 * derived visuals, or other UI that is not tied to a row property.
 * Synthetic columns are structurally excluded from search, sort, group and
 * summary because there is no value to operate on — the type omits the
 * Derivable mixin, so `sortable: true` / `searchable: true` on a synthetic
 * column would fail to compile.
 */
export interface SyntheticColumn<T> extends BaseColumn<T> {
  /** Stable column identifier (required for state targeting + persistence). */
  id: string;
  /** Synthetic columns must not declare an accessor. */
  accessor?: never;
}

/**
 * Defines a table column. One of three shapes, discriminated by the
 * presence and type of `accessor`:
 *
 * - {@link DataColumnString} — `accessor: 'propertyName'` (primitive-valued
 *   key on `T`). `id` defaults to the accessor name.
 * - {@link DataColumnFunction} — `accessor: (item) => value`. `id` is required.
 * - {@link SyntheticColumn} — no `accessor`. `id` is required. Not
 *   searchable/sortable/groupable.
 *
 * @example
 * ```ts
 * const columns: Column<Expense>[] = [
 *   // Primitive property → id is implicit
 *   { accessor: 'description', title: 'Beschreibung' },
 *   // Object property → function accessor + explicit id
 *   { id: 'expenseType',
 *     accessor: (e) => e.expenseType?.name ?? '',
 *     title: 'Typ',
 *     component: TypeCell },
 *   // Synthetic — no row data
 *   { id: 'actions', title: '', component: ActionButtons }
 * ];
 * ```
 */
export type Column<T = TableItem> =
  DataColumnString<T> | DataColumnFunction<T> | SyntheticColumn<T>;

/**
 * Filter for table rows.
 *
 * `value` is always a string — even for the comparing operators (`greaterThan`,
 * `lessThan`). This keeps filters serializable for persistence and consistent
 * with the text-input UI.
 *
 * An **empty** `value` (or one that is only whitespace) matches every row for
 * every operator, rather than none: the filter is treated as not yet filled in.
 * The filter menu cannot produce one — it guards on the same `.trim()` — so an
 * empty value can only arrive through `viewDefaults`, a URL or storage binding,
 * or a programmatic `addFilter`.
 *
 * The other way round, a row without a value (`undefined`, `null`, `NaN`, an
 * invalid `Date`, blank text) matches no operator.
 *
 * The comparing operators resolve in two steps:
 *
 * 1. **Numeric** — when both the cell value and `value` convert via `Number()`,
 *    they are compared as numbers (prices, counts, epoch timestamps).
 * 2. **Date** — otherwise both sides are read as instants: `Date` instances,
 *    numbers (epoch millis) and ISO-8601 strings (`2021-03-15`,
 *    `2021-03-15T09:00`, `2021-03-15T09:00:00Z`). Anything else — and any other
 *    string format — never matches.
 *
 * A calendar day (`YYYY-MM-DD`, what the SmartFilterBar's date input emits) counts in
 * the `timezone` of the column, and without one in UTC. The operators take it
 * whole: a cell at 09:00 of that day is on it, and neither after nor before it. A cell
 * that holds a day itself is compared day to day. A `value` *with* a time of day
 * compares instants strictly.
 */
export interface Filter {
  /** Column ID the filter applies to (must match a column's resolved id) */
  column: string;
  /** Filter operator */
  operator: FilterOperator;
  /**
   * Filter value (string — `greaterThan`/`lessThan` compare it as a number
   * first, then as a date; see the interface docs)
   */
  value: string;
}

/**
 * Supported filter operators
 */
export type FilterOperator =
  'contains' | 'equals' | 'startsWith' | 'endsWith' | 'greaterThan' | 'lessThan';

/**
 * Result a server source resolves with — the return shape of `source.query`,
 * and the same pair of fields a manual `processing: 'server'` source carries
 * as `items` and `total`.
 *
 * `total` is spelled the same here as on `ServerManualSource` (#162): both
 * mean "how many rows match this query", and until v9 the managed flow
 * called it `totalItems` purely because that name came through unchanged
 * from v7. Which flow you use no longer changes what the field is called.
 */
export interface TablePage {
  /** Items for the current page/query */
  items: TableItem[];
  /** Total number of items matching the query — drives pagination. */
  total: number;
}

/**
 * Options for grouping
 */
export interface GroupOption {
  /** Column ID for grouping */
  key: string;
  /** Display title */
  title: string;
}

/**
 * Snippet for expanded row content.
 * Receives the data item of the expanded row.
 */
export type ExpandedRowContent = Snippet<[item: TableItem]>;

export type TableAction = 'filter' | 'group' | 'summary';
export type { TableProps };
