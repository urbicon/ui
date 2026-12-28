<script lang="ts">
  import {
    Checkbox,
    ChevronDownIcon as ChevronDownIconDefault,
    ChevronsDownUpIcon as ChevronsDownUpIconDefault,
    ChevronsUpDownIcon as ChevronsUpDownIconDefault,
    ChevronUpIcon as ChevronUpIconDefault,
    createDraggable,
    findDropTarget,
    resolveIcon
  } from '@urbicon-ui/blocks';
  import { tick } from 'svelte';
  import { getInternalTableContext } from '#lib/stores/TableStore.svelte.js';
  import { isColumnSortable } from '#lib/utils/column-capabilities.js';
  import { resolveColumnId } from '#lib/utils/index.js';
  import { SUMMARY_TYPE_GLYPH } from '#lib/utils/summary-types.js';
  import { headerSelection } from './header-selection';
  import { structuralColumns } from './structural-columns';

  const ChevronDownIcon = resolveIcon('chevronDown', ChevronDownIconDefault);
  const ChevronUpIcon = resolveIcon('chevronUp', ChevronUpIconDefault);
  const ChevronsDownUpIcon = resolveIcon('chevronsDownUp', ChevronsDownUpIconDefault);
  const ChevronsUpDownIcon = resolveIcon('chevronsUpDown', ChevronsUpDownIconDefault);

  import { measureToCssVar } from '#lib/utils/sticky-measure.js';
  import { headerIndicatorVariants, tableHeaderVariants } from '#lib/variants/index.js';
  import { TABLE_INDICATORS } from '#lib/variants/table.system.js';
  import HeaderMenu from '../features/HeaderMenu.svelte';
  import { useTableI18n } from '../i18n';
  import { getStickyContext } from './sticky-context.svelte';
  import { getTableStyleConfig, resolveSlotClass } from './table-style-context';

  const tt = useTableI18n();

  let {
    expandable = false,
    enableColumnReorder = false,
    size = 'md' as const,
    // Where the thead pins. Unset, it follows the sticky context (page-relative
    // or not at all); `'box'` pins it to the top edge of the scroll box it
    // renders in, which is what the virtualized layout passes — its
    // `virtualHeight` box is the pinning ancestor there, and the page-level
    // offsets the context's formula adds up do not apply inside it.
    pinTo = undefined as 'box' | undefined
  } = $props();

  const tableContext = getInternalTableContext();
  const { state: tableState, view: tableView, handleSort, toggleAllGroups } = tableContext;
  const styleConfig = getTableStyleConfig();
  const stickyContext = getStickyContext();

  let selectable = $derived(tableState.selectionMode !== 'none');

  // The one list the body, the summary row and the column tracks also read —
  // see core/structural-columns.ts. Which cells this header renders, in which
  // order, how wide and at which aria-colindex all come off it.
  const structuralCols = $derived(
    structuralColumns({
      grouped: !!tableState.effectiveGroupBy,
      selectable,
      expandable
    })
  );
  const colOffset = $derived(structuralCols.length);
  let multiSelect = $derived(tableState.selectionMode === 'multi');

  // Column reorder state
  let dragFromIndex = $state<number | null>(null);
  let dropIndicatorIndex = $state<number | null>(null);

  // `orderedColumns` unconditionally. It used to be gated on
  // `enableColumnReorder`, but `TableRow` and `SummaryRow` never were, and a
  // stored column order is restored whether or not reordering is currently
  // enabled — so with the flag off the header rendered the declaration order
  // over a body in the persisted one. `orderedColumns` falls back to
  // `state.columns` when no order is set, so this is the same list in every
  // case the flag used to cover.
  const displayColumns = $derived(tableContext.orderedColumns);

  /** Move a column to where another one stands; both are positions on screen. */
  function moveColumn(from: number, to: number) {
    const column = displayColumns[from];
    const target = displayColumns[to];
    if (column && target) {
      tableContext.reorderColumn(resolveColumnId(column), resolveColumnId(target));
    }
  }

  function makeDraggable(colIndex: number) {
    if (!enableColumnReorder) {
      // No-op attachment when reorder is disabled.
      return () => {};
    }

    return createDraggable({
      axis: 'horizontal',
      threshold: 8,
      cursor: 'grabbing',
      disabled: !enableColumnReorder,
      onDragStart: ({ element }) => {
        dragFromIndex = colIndex;
        element.style.opacity = '0.5';
      },
      onDragMove: ({ clientX, clientY }) => {
        const target = findDropTarget(clientX, clientY, 'reorderCol');
        if (target) {
          dropIndicatorIndex = Number(target.dataset.reorderCol);
        }
      },
      onDragEnd: ({ element, didDrag }) => {
        element.style.opacity = '';
        if (
          didDrag &&
          dragFromIndex !== null &&
          dropIndicatorIndex !== null &&
          dragFromIndex !== dropIndicatorIndex
        ) {
          moveColumn(dragFromIndex, dropIndicatorIndex);
        }
        dragFromIndex = null;
        dropIndicatorIndex = null;
      }
    });
  }

  async function handleHeaderKeyDown(e: KeyboardEvent, colIndex: number) {
    if (!enableColumnReorder) return;
    if (!e.shiftKey) return;

    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const target = colIndex + step;
    if (step === 0 || target < 0 || target >= displayColumns.length) return;
    e.preventDefault();
    const held = document.activeElement as HTMLElement | null;
    moveColumn(colIndex, target);
    // To the right it is this cell that moves in the document, and an element
    // that is moved loses the focus.
    await tick();
    if (document.activeElement !== held) held?.focus();
  }

  function hasActiveFilter(columnKey: string): boolean {
    return tableView.filters.some((filter) => filter.column === columnKey);
  }

  function isGroupedColumn(columnKey: string): boolean {
    return tableState.effectiveGroupBy === columnKey;
  }

  // The dot and its tooltip say the column IS being aggregated, so both read
  // the aggregations in force rather than the configured list: with
  // `toggleSummary()` hiding the row, the dots used to keep marking columns
  // whose totals existed nowhere (#252; the derivation lives on useSummary).
  function hasSummary(columnKey: string): boolean {
    return tableState.effectiveSummaryConfigs.some((config) => config.column === columnKey);
  }

  function getSummaryTypes(columnKey: string): string[] {
    return tableState.effectiveSummaryConfigs
      .filter((config) => config.column === columnKey)
      .map((config) => SUMMARY_TYPE_GLYPH[config.type]);
  }

  function getActionIndicators(columnKey: string) {
    const indicators: Array<{ type: 'filter' | 'group' | 'summary' }> = [];
    if (hasActiveFilter(columnKey)) indicators.push({ type: 'filter' });
    if (isGroupedColumn(columnKey)) indicators.push({ type: 'group' });
    if (hasSummary(columnKey)) indicators.push({ type: 'summary' });
    return indicators;
  }

  const INDICATOR_BG: Record<string, string> = {
    filter: TABLE_INDICATORS.dot.intent.filter,
    group: TABLE_INDICATORS.dot.intent.group,
    summary: TABLE_INDICATORS.dot.intent.summary
  };

  const pinned = $derived(pinTo === 'box' || stickyContext.mode.header);
  const headerStyles = $derived(
    tableHeaderVariants({ size, sticky: pinTo === 'box' ? 'box' : stickyContext.mode.header })
  );
</script>

<thead
  class={resolveSlotClass(headerStyles.header, styleConfig.slotClasses.thead, styleConfig.unstyled)}
  {@attach pinned ? measureToCssVar('--blocks-table-thead-h') : () => {}}
>
  <tr
    class={resolveSlotClass(
      headerStyles.row,
      styleConfig.slotClasses.headerRow,
      styleConfig.unstyled
    )}
  >
    <!-- Structural header cells (group toggle, select-all, expand spacer) are
         chrome, not columns: they carry the header cell chrome but not
         `slotClasses.headerCell` — see TableSlotClasses.headerCell. -->
    {#each structuralCols as structural (structural.key)}
      {#if structural.key === 'group'}
        <th
          scope="col"
          aria-colindex={structural.colIndex}
          class="{headerStyles.cell()} {structural.widthClass} text-center"
        >
          <button
            type="button"
            onclick={() => toggleAllGroups()}
            class="text-text-secondary hover:text-text-primary hover:bg-surface-hover rounded-modify flex h-6 w-6 items-center justify-center transition-colors"
            aria-label={tableState.allGroupsExpanded
              ? tt('header.collapseAllGroups')
              : tt('header.expandAllGroups')}
            data-testid="toggle-all-groups"
          >
            {#if tableState.allGroupsExpanded}
              <ChevronsDownUpIcon class="h-4 w-4" />
            {:else}
              <ChevronsUpDownIcon class="h-4 w-4" />
            {/if}
          </button>
        </th>
      {:else if structural.key === 'selection'}
        <th
          scope="col"
          aria-colindex={structural.colIndex}
          class="{headerStyles.cell()} {structural.widthClass}"
          data-testid="selection-header"
        >
          {#if multiSelect}
            <!-- What the checkbox may claim is decided in headerSelection: in
                 server mode it acts on one page of a larger result, so a full
                 check stays unreachable and the label names the page. -->
            {const headerSel = $derived(
              headerSelection({
                pageScoped:
                  tableContext.pageInfo.serverProcessed &&
                  tableContext.pageInfo.totalItems > tableContext.filteredItems.length,
                pageComplete: tableContext.allSelected,
                someSelected: tableContext.someSelected,
                visibleCount: tableContext.filteredItems.length
              })
            )}
            <div class="flex h-full w-full items-center justify-center">
              <Checkbox
                checked={headerSel.checked}
                indeterminate={headerSel.indeterminate}
                disabled={headerSel.disabled}
                onCheckedChange={() => tableContext.toggleAll()}
                aria-label={tt(headerSel.labelKey, {
                  count: String(headerSel.labelParams?.count ?? 0)
                })}
                size="sm"
              />
            </div>
          {/if}
        </th>
      {:else if structural.key === 'expand'}
        <!-- aria-hidden, so no aria-colindex: the header cell leaves the tree,
             but the COLUMN still counts — it holds its slot in the list, so the
             data cells skip its index rather than closing the gap. -->
        <th
          scope="col"
          class="{headerStyles.cell()} {structural.widthClass} text-center"
          aria-hidden="true"
        ></th>
      {/if}
    {/each}

    {#each displayColumns as column, colIdx (resolveColumnId(column))}
      {const columnId = $derived(resolveColumnId(column))}
      {const hasFilter = $derived(hasActiveFilter(columnId))}
      {const isGrouped = $derived(isGroupedColumn(columnId))}
      {const columnHasSummary = $derived(hasSummary(columnId))}
      {const summaryTypes = $derived(getSummaryTypes(columnId))}
      {const actionIndicators = $derived(getActionIndicators(columnId))}
      {const isActiveSorted = $derived(tableView.sort?.column === columnId)}
      {const sortedState = $derived(
        isActiveSorted ? (tableView.sort?.direction ?? 'none') : 'none'
      )}
      {const isSortable = $derived(isColumnSortable(column))}
      <!-- No `align` here, deliberately: a header does NOT yet follow its
           column's alignment, and `tableHeaderVariants` has no `align` axis. Two
           things stand in the way, and only one of them is still a hunt: the
           header's inset is `TABLE_DIMENSIONS.padding.headerCell` while the
           body's is `padding.cellX` (one number apart per size since #256,
           neighbours in the same file), and the header carries chrome the cell
           does not — menu button, sort chevron, indicator dots — each of which
           shifts the title. The second is why this is a layout change and not
           a variant value. See the note on `tableHeaderVariants`. -->
      {const columnStyles = $derived(
        tableHeaderVariants({
          size,
          sortable: isSortable,
          sorted: sortedState
        })
      )}
      {const isDragOver = $derived(
        dropIndicatorIndex === colIdx && dragFromIndex !== null && dragFromIndex !== colIdx
      )}

      <th
        scope="col"
        aria-colindex={colOffset + colIdx + 1}
        {@attach makeDraggable(colIdx)}
        style={column.width
          ? `width: ${column.width}; min-width: ${column.minWidth || '4rem'};`
          : ''}
        class={resolveSlotClass(
          columnStyles.cell,
          styleConfig.slotClasses.headerCell,
          styleConfig.unstyled,
          [
            'whitespace-nowrap',
            column.flex ? 'flex-col' : '',
            enableColumnReorder ? 'cursor-grab' : '',
            isDragOver ? 'outline-primary outline outline-2 outline-offset-[-2px]' : ''
          ]
            .filter(Boolean)
            .join(' ')
        )}
        aria-sort={isActiveSorted
          ? tableView.sort?.direction === 'asc'
            ? 'ascending'
            : 'descending'
          : 'none'}
        onkeydown={(e) => handleHeaderKeyDown(e, colIdx)}
        data-reorder-col={colIdx}
        data-testid={`column-header-${columnId}`}
      >
        <div class={columnStyles.cellContent()}>
          <!-- The tab stop follows what the header can do, which is sorting OR
               reordering. Keyed on `isSortable` alone, keyboard reordering was
               unreachable for exactly the columns most likely to be moved —
               status, actions, anything unsorted: `handleHeaderKeyDown` sits on
               the `<th>` and only ever sees a key event that bubbles up from
               this element.

               Reaching the stop is half of it; knowing what it does is the
               other. The column title inside supplies the accessible name, and
               `aria-keyshortcuts` supplies the part no screen reader could
               infer — that Shift+Arrow moves this column. Without it a reader
               tabbing through a reorderable header lands on an element that
               announces a name and no capability, which is a stop that costs
               keystrokes and gives nothing back.

               `role` stays unset when the column cannot be sorted: `button`
               would promise that Enter does something, and here it does not. -->
          <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
          <!-- biome-ignore lint/a11y/noStaticElementInteractions: the role is an expression, which the rule reads as no role; it is set whenever the element needs it -->
          <div
            class="{columnStyles.titleContainer()} {isSortable ? 'cursor-pointer' : ''}"
            onclick={() => isSortable && handleSort(columnId)}
            role={isSortable ? 'button' : undefined}
            tabindex={isSortable || enableColumnReorder ? 0 : undefined}
            aria-keyshortcuts={enableColumnReorder ? 'Shift+ArrowLeft Shift+ArrowRight' : undefined}
            onkeydown={(e) => {
              if (isSortable && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                handleSort(columnId);
              }
            }}
          >
            <div class={columnStyles.titleContent()}>
              <span class={columnStyles.title()}>{column.title}</span>

              <!-- Only when there is something to show, and gated on the same
                   `actionIndicators` the bar below reads — two copies of one
                   condition would let the dots and the bar disagree. Rendered
                   unconditionally the box was still a sibling, so
                   `titleContent`'s `space-x-2` gave the title an 8px trailing
                   margin in every column: invisible on its own, and
                   load-bearing by accident during the alignment attempt. -->
              {#if actionIndicators.length > 0}
                <div class={columnStyles.indicators()}>
                  {#if hasFilter}
                    <div
                      class={headerIndicatorVariants({ type: 'filter', state: 'default' })}
                      title={tt('header.activeFilter')}
                      data-testid={`filter-indicator-${columnId}`}
                    ></div>
                  {/if}

                  {#if isGrouped}
                    <div
                      class={headerIndicatorVariants({ type: 'group', state: 'default' })}
                      title={tt('header.groupedColumn')}
                      data-testid={`group-indicator-${columnId}`}
                    ></div>
                  {/if}

                  {#if columnHasSummary}
                    <div
                      class={headerIndicatorVariants({ type: 'summary', state: 'default' })}
                      title={`${tt('header.summarizedColumn')}: ${summaryTypes.join(', ')}`}
                      data-testid={`summary-indicator-${columnId}`}
                    ></div>
                  {/if}
                </div>
              {/if}
            </div>

            {#if isActiveSorted}
              <span class={columnStyles.sortIcon()} aria-hidden="true">
                {#if tableView.sort?.direction === 'asc'}
                  <ChevronUpIcon class="h-4 w-4" />
                {:else}
                  <ChevronDownIcon class="h-4 w-4" />
                {/if}
              </span>
            {/if}
          </div>

          <HeaderMenu {column} isActive={isActiveSorted || isGrouped || columnHasSummary} />
        </div>

        {#if actionIndicators.length > 0}
          <div
            class={columnStyles.actionIndicators()}
            data-testid={`action-indicators-${columnId}`}
          >
            {#each actionIndicators as indicator (indicator.type)}
              <div
                class="{columnStyles.actionIndicatorBar()} {INDICATOR_BG[indicator.type]}"
                title={tt('header.activeIndicator', { type: indicator.type })}
                data-action={indicator.type}
              ></div>
            {/each}
          </div>
        {/if}
      </th>
    {/each}
  </tr>
</thead>
