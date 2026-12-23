import type { Filter, FilterOperator, TableItem } from '#lib/types/tableTypes.js';
import { isColumnSearchable } from '#lib/utils/column-capabilities.js';
import {
  findColumnById,
  resolveColumnId,
  resolveColumnValue,
  resolveValueById,
  toText
} from '#lib/utils/index.js';
import { isEmptyValue, parseCalendarDay, toInstant, toNumber } from '#lib/utils/values.js';
import type { TableView } from '#lib/view/view.svelte.js';
import type { TableState } from './types';

/**
 * The first instant a filter value covers and the first one after it. A calendar
 * day (`2021-03-15`, what an `<input type="date">` emits) covers the whole day where
 * the reader is, which is not always 24 hours; a value with a time of day covers
 * that one instant. `null` when the text is no date.
 */
function dateSpan(filterValue: string): [start: number, end: number] | null {
  const day = parseCalendarDay(filterValue);
  if (day) {
    // From the parts: adding a day's length misses where the clock changes.
    const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
    return [day.getTime(), next.getTime()];
  }
  const instant = toInstant(filterValue);
  return Number.isNaN(instant) ? null : [instant, instant + 1];
}

/** Whether a value lies in the span ("on"), behind it ("after") or ahead of it ("before"). */
function matchesDate(
  value: unknown,
  span: [start: number, end: number] | null,
  operator: 'equals' | 'greaterThan' | 'lessThan'
): boolean {
  const instant = toInstant(value);
  // Neither side matches when one is no date, so a malformed filter value never lets
  // every row through.
  if (Number.isNaN(instant) || !span) return false;

  const [start, end] = span;
  if (operator === 'greaterThan') return instant >= end;
  if (operator === 'lessThan') return instant < start;
  return instant >= start && instant < end;
}

/**
 * A filter as a question to one row. What the filter itself says is read here, once,
 * and not again for every row.
 */
function toPredicate(filter: Filter, columns: TableState['allColumns']) {
  // A filter carrying no value is not an assertion — it matches every row rather than
  // silently meaning something. The filter menu guards on `.trim()`, so this is only
  // reachable through the view's filter axis (defaults, URL, storage) or a
  // programmatic addFilter.
  if (filter.value.trim() === '') return () => true;

  const { operator } = filter;
  const wantedText = filter.value.toLowerCase();
  const wantedNumber = toNumber(filter.value);
  const wantedSpan = dateSpan(filter.value);

  // Synthetic columns carry no `dataType`, so narrow before reading it — the same
  // discrimination the filter menu does when it builds the operator list.
  const column = findColumnById(columns, filter.column);
  const isDateColumn = !!column && 'dataType' in column && column.dataType === 'date';

  return (item: TableItem): boolean => {
    // The other way round, every operator asserts something about a value, so a row
    // that has none matches none of them.
    const raw = resolveValueById(columns, item, filter.column);
    if (isEmptyValue(raw)) return false;
    const text = toText(raw);

    switch (operator) {
      case 'contains':
        return text.toLowerCase().includes(wantedText);
      case 'equals':
        return isDateColumn
          ? matchesDate(raw, wantedSpan, operator)
          : text.toLowerCase() === wantedText;
      case 'startsWith':
        return text.toLowerCase().startsWith(wantedText);
      case 'endsWith':
        return text.toLowerCase().endsWith(wantedText);
      case 'greaterThan':
      case 'lessThan': {
        // As numbers where both sides are (prices, counts, epoch timestamps), else as
        // dates, which is what the "after"/"before" operators of a `dataType: 'date'`
        // column need.
        //
        // Read from the text, because a `Date` converts to its milliseconds, which are
        // more than any year typed as `2021`.
        const number = toNumber(text);
        if (!Number.isNaN(number) && !Number.isNaN(wantedNumber)) {
          return operator === 'greaterThan' ? number > wantedNumber : number < wantedNumber;
        }
        return matchesDate(raw, wantedSpan, operator);
      }
      default:
        if (import.meta.env?.DEV)
          console.warn(`[Table] Unknown filter operator "${operator}" — row excluded.`);
        return false;
    }
  };
}

/**
 * Filtering concern: manages active filters and computes filtered items.
 * Combines search-term matching and advanced filter matching.
 *
 * Values for both search and filter matching come from the column's
 * accessor (string property or function), not a raw `getNestedValue` —
 * which keeps object-typed properties and computed columns honest.
 *
 * The two matchers read *different* column lists, and the split is the point
 * (#253). Search sweeps `state.columns`: it is a question about what is on
 * screen, so hiding a column takes it out of the sweep. A filter names one
 * column by id and keeps running whether or not that column is shown, so it
 * resolves over `state.allColumns` — over the visible subset, a hidden
 * function-accessor column fell through to the raw string-path lookup,
 * yielded `undefined` for every row and emptied the table.
 */
export function useFiltering(state: TableState, view: TableView) {
  const filteredItems = $derived.by((): TableItem[] => {
    if (!state.items.length) return [];

    // In server mode, items are already filtered by the server
    if (state.mode !== 'client') return state.items;

    const predicates = view.filters.map((filter) => toPredicate(filter, state.allColumns));

    return state.items.filter((item) => {
      const matchesSearchTerm =
        view.search === '' ||
        state.columns
          // Same question the filter menu asks, so a column cannot be matched
          // by the search field while being absent from its own filter entry.
          .filter(isColumnSearchable)
          .some((column) => {
            const raw = resolveColumnValue(column, item);
            // Object/array values stringify to "[object Object]" and produce
            // misleading matches. Treat them as no-match unless the column
            // explicitly opts in via a string-returning accessor/formatter.
            if (raw !== null && typeof raw === 'object' && !(raw instanceof Date)) {
              return false;
            }
            const value = raw === null || raw === undefined ? '' : String(raw);
            return value.toLowerCase().includes(view.search.toLowerCase());
          });

      return matchesSearchTerm && predicates.every((matches) => matches(item));
    });
  });

  function addFilter(filter: Filter) {
    view.filters = [...view.filters, filter];
    view.page = 1;
  }

  function removeFilter(index: number) {
    view.filters = view.filters.filter((_, i) => i !== index);
    view.page = 1;
  }

  function removeFiltersByColumn(column: string, operator?: FilterOperator, value?: string) {
    view.filters = view.filters.filter((filter) => {
      if (filter.column !== column) return true;
      if (operator && filter.operator !== operator) return true;
      if (value && filter.value !== value) return true;
      return false;
    });
    view.page = 1;
  }

  function clearAllFilters() {
    view.filters = [];
    view.page = 1;
  }

  function hasFilterForColumn(column: string, operator?: FilterOperator, value?: string): boolean {
    return view.filters.some((filter) => {
      if (filter.column !== column) return false;
      if (operator && filter.operator !== operator) return false;
      if (value && filter.value !== value) return false;
      return true;
    });
  }

  return {
    get filteredItems() {
      return filteredItems;
    },
    addFilter,
    removeFilter,
    removeFiltersByColumn,
    clearAllFilters,
    hasFilterForColumn
  };
}

// Re-exported so concerns that compose useFiltering can keep their column-id
// resolution consistent without re-importing the util path.
export { resolveColumnId };
