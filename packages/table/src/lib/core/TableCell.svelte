<script lang="ts">
  import type { Snippet } from 'svelte';
  import { isHeldAtWidth } from '#lib/cells/held-cells.js';
  import SearchHighlight from '#lib/features/SearchHighlight.svelte';
  import { getCellFormat, getTableContext } from '#lib/stores/TableStore.svelte.js';
  import type { Column, TableItem } from '#lib/types/tableTypes.js';
  import { customCellVariants } from '#lib/variants/index.js';
  import {
    formatCellValue,
    formatValue,
    resolveColumnId,
    resolveColumnValue,
    resolveRowItemId,
    toLineTitle
  } from '../utils';
  import { revealHit } from './reveal-hit';

  const { view: tableView } = getTableContext();

  // The default `Date` branch of `formatCellValue` needs a resolved tag —
  // `undefined` there follows the runtime and diverges across the SSR
  // boundary. Resolved once per table by `<TableProvider>`, not per cell.
  const cellFormat = $derived(getCellFormat());

  export type TableCellProps = {
    item: TableItem;
    column: Column;
    size?: 'sm' | 'md' | 'lg';
    cellClass?: string;
    testIdPrefix?: string;
    colIndex?: number;
    /**
     * The ARIA role this cell declares. The row decides: `gridcell` only when
     * the table is interactive (a grid), nothing otherwise — a cell that claims
     * grid membership without a grid ancestor is what this replaces.
     */
    cellRole?: 'gridcell';
    cell?: Snippet<[item: TableItem, value: unknown, column: Column]>;
  };

  let {
    item,
    column,
    size = 'md',
    cellClass = '',
    testIdPrefix = 'cell',
    colIndex = undefined,
    cellRole = undefined,
    cell = undefined
  }: TableCellProps = $props();

  function getComponentProps(col: Column, row: TableItem) {
    const baseProps = col.componentProps ? col.componentProps(row) : {};
    const componentSize = size === 'lg' ? 'md' : size;
    return {
      ...baseProps,
      item: row,
      size: componentSize,
      align: col.align
    };
  }

  const value = $derived(resolveColumnValue(column, item));
  const columnId = $derived(resolveColumnId(column));

  const defaultCellStyles = $derived(
    customCellVariants({
      size,
      align: column.align ?? 'left',
      interactive: false
    })
  );

  const itemId = $derived(resolveRowItemId(item));

  // Three can fill the cell, in this order: a snippet, a component, the table.
  const hasSnippet = $derived(Boolean(cell || column.cell));
  const CellComponent = $derived(hasSnippet ? undefined : column.component);
  const componentProps = $derived(getComponentProps(column, item));

  // What the table writes for the value, and the cell's `title` either way: Chromium
  // finds no other name for a cell that holds nothing but a `Badge`. A `formatter`
  // is not asked about a cell that a snippet or component draws; its contract says so.
  const text = $derived.by(() => {
    if (value === undefined) return '';
    return hasSnippet || CellComponent
      ? formatValue(value, column, cellFormat)
      : formatCellValue(item, column, cellFormat);
  });

  // Whether the content ends in an ellipsis at the column's width. Anything else
  // would not be cut there but drawn over the next column, so it keeps its room.
  // A number that lost its end reads as another number, so a column that says it
  // holds numbers grows, as `NumberCell` and the summary row do.
  const isHeld = $derived(
    CellComponent
      ? isHeldAtWidth(CellComponent, componentProps)
      : !hasSnippet && !('dataType' in column && column.dataType === 'number')
  );

  // In the auto table layout `width` alone does not hold a column: its content
  // outvotes it, and text on one line is as long as the line. `max-width` is
  // what bounds that content.
  //
  // `calc(… + 0px)` lets nothing but a length through. Firefox takes
  // `max-width: max-content` without the cell's padding and would cut a column
  // that asked for its content; inside `calc()` a keyword makes the declaration
  // invalid, which leaves `none`. A percentage stays valid, and all three
  // engines ignore it here. A plain length skips the detour, because parsing a
  // `calc()` per cell is measurable over thousands of them.
  const columnStyle = $derived.by(() => {
    const { width, minWidth } = column;
    if (!width) return '';
    const floor = `width: ${width}; min-width: ${minWidth || '4rem'};`;
    if (!isHeld) return floor;
    const cap = /^[\d.]+[a-z]+$/i.test(width) ? width : `calc(${width} + 0px)`;
    return `${floor} max-width: ${cap};`;
  });
</script>

<td
  class="{cellClass} {column.flex ? 'flex-col' : ''}"
  style={columnStyle}
  role={cellRole}
  aria-colindex={colIndex !== undefined ? colIndex + 1 : undefined}
  title={toLineTitle(text)}
  data-testid={`${testIdPrefix}-${itemId}-${columnId}`}
>
  <!-- Four ways to fill a cell, one inset. It is on the `<td>` above
       (`cellClass` → `tableRowVariants.cell` → `TABLE_DIMENSIONS.padding.cellX`)
       because a snippet renders straight into the cell with no wrapper to put
       one on — which is why the wrapper-side copies drifted to 12px / 8px / 4px
       at `md` before #256. Nothing below adds horizontal padding. -->
  {#if cell}
    {@render cell(item, value, column)}
  {:else if column.cell}
    {@render column.cell(item, value)}
  {:else if CellComponent}
    <CellComponent {...componentProps} />
  {:else if value !== undefined}
    <div class={defaultCellStyles.container()}>
      <div class={defaultCellStyles.content()}>
        <span
          class="text-text-primary block max-w-full overflow-hidden text-ellipsis whitespace-nowrap"
          {@attach revealHit(text, tableView.search)}
        >
          {#if tableView.search}
            <SearchHighlight {text} searchTerm={tableView.search} />
          {:else}
            {text}
          {/if}
        </span>
      </div>
    </div>
  {:else}
    <div class={defaultCellStyles.container()}>
      <div class={defaultCellStyles.content()}>
        <span class="text-text-tertiary">—</span>
      </div>
    </div>
  {/if}
</td>
