<script lang="ts">
  import {
    Button,
    CheckIcon as CheckIconDefault,
    CloseIcon as CloseIconDefault,
    Input,
    resolveIcon,
    Select,
    useBlocksI18n
  } from '@urbicon-ui/blocks';
  import { tick } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { useTableI18n } from '#lib';
  import { getTableContext } from '#lib/stores/TableStore.svelte.js';
  import type { FilterOperator } from '#lib/types/tableTypes.js';
  import { findColumnById, resolveValueById, toText } from '#lib/utils/index.js';
  import { filterPanelVariants } from '#lib/variants/index.js';
  import ToolEmptyNote from './ToolEmptyNote.svelte';
  import { buildFilterEntries, toolColumnScope, toolEmptyKey } from './tool-columns';

  /**
   * The filter form: one section per filterable column, plus the actions that
   * belong to the form itself (apply everything typed, clear everything active).
   *
   * Hull-free on purpose. It is the body of the filter popover on a wide bar and
   * a section of the tools sheet on a narrow one, and neither geometry is
   * described here — see `filterPanelVariants` for how it sizes itself.
   */
  let {
    surface = 'popover',
    onApplied = undefined
  }: {
    /**
     * Which hull this instance sits in. It decides one thing: whether the
     * operator `Select` may claim the browser top layer.
     *
     * - `popover` — the hull is the filter popover, itself a non-modal top-layer
     *   panel. A second top-layer panel nested inside it is the focus/z-index
     *   case Popover's own contract steers around, so the Select renders in
     *   place (`usePortal={false}`).
     * - `sheet` — the hull is a modal `<dialog>` (Drawer). `useFloatingPanel`
     *   detects that on its own and renders the Select `position: fixed` inside
     *   the dialog's subtree — which is what lets it escape the sheet body's
     *   `overflow-y: auto` instead of being confined to it. Forcing
     *   `usePortal={false}` here would put it back inside the scroll box, where
     *   it flips and shrinks to fit what the body shows.
     *
     * Explicit rather than sniffed from the DOM: the hull knows what it is.
     */
    surface?: 'popover' | 'sheet';
    /**
     * Called after "Apply" has committed every non-empty input. The popover uses
     * it to close itself; the sheet passes nothing, because the reader may well
     * want to sort next and closing the whole sheet would take that away.
     */
    onApplied?: () => void;
  } = $props();

  const tt = useTableI18n();
  const bt = useBlocksI18n();

  const CheckIcon = resolveIcon('check', CheckIconDefault);
  const CloseIcon = resolveIcon('close', CloseIconDefault);

  const tableContext = getTableContext();
  const {
    state: tableState,
    view: tableView,
    addFilter,
    removeFiltersByColumn,
    clearAllFilters,
    hasFilterForColumn
  } = tableContext;

  const OPERATORS_BY_TYPE = {
    number: [
      { value: 'equals' as const, label: () => tt('filter.operators.equals') },
      { value: 'greaterThan' as const, label: () => tt('filter.operators.greaterThan') },
      { value: 'lessThan' as const, label: () => tt('filter.operators.lessThan') }
    ],
    date: [
      { value: 'equals' as const, label: () => tt('filter.operators.onDate') },
      { value: 'greaterThan' as const, label: () => tt('filter.operators.after') },
      { value: 'lessThan' as const, label: () => tt('filter.operators.before') }
    ],
    text: [
      { value: 'contains' as const, label: () => tt('filter.operators.contains') },
      { value: 'equals' as const, label: () => tt('filter.operators.equals') },
      { value: 'startsWith' as const, label: () => tt('filter.operators.startsWith') },
      { value: 'endsWith' as const, label: () => tt('filter.operators.endsWith') }
    ]
  } as const;

  const getOperatorsForType = (dataType: string) => {
    const operators =
      OPERATORS_BY_TYPE[dataType as keyof typeof OPERATORS_BY_TYPE] || OPERATORS_BY_TYPE.text;
    return operators.map((op) => ({ value: op.value, label: op.label() }));
  };

  const activeFilters = $derived(tableView.filters);
  // The section list carries every column that is filterable AND on screen,
  // plus every column a filter is *running* on — see buildFilterEntries. A
  // hidden column used to lose its section while its filter kept acting, so
  // the trigger's badge counted a filter that could only be removed via its
  // chip.
  //
  // `editable` decides how much of a section each one gets: the add form is
  // for declared, filterable columns only (hidden or not), while a key that
  // names no column — or one that opted out of filtering — shows what is
  // running and the × beside it, and nothing else.
  const entries = $derived(
    buildFilterEntries(
      toolColumnScope(tableState),
      activeFilters.map((filter) => filter.column)
    )
  );

  const filterOptions = $derived.by(() =>
    entries.map((entry) => {
      // Over the declared set, like the entry's own label: a fallback section
      // for a hidden `dataType: 'date'` column must still offer on/after/before
      // rather than the text operators.
      const col = findColumnById(tableState.allColumns, entry.id);
      const dataType = col && 'dataType' in col ? col.dataType || 'text' : 'text';
      return {
        key: entry.id,
        label: entry.label,
        editable: entry.editable,
        dataType,
        operators: getOperatorsForType(dataType)
      };
    })
  );

  // No sections at all: the axis's one empty-state answer, shared with
  // FilterMenu's trigger so the two hulls agree (#254).
  const emptyKey = $derived(toolEmptyKey('filter', entries));

  /**
   * Whether anything here can *take* a new filter.
   *
   * A separate question from {@link emptyKey}, and it has to be: a table whose
   * every column declared `searchable: false` still gets a section for a filter
   * that is running, so the panel is not empty — but every one of those
   * sections is read-only, and Apply would commit nothing from a form that does
   * not exist. `emptyKey` alone left that button standing (#254 review, F6).
   */
  const canAdd = $derived(entries.some((entry) => entry.editable));

  /**
   * One section's add form. The template writes its fields one at a time —
   * `bind:value`, the Enter handler, the quick-value toggle — so each is a
   * signal of its own rather than a key in a `$state` object, which only a deep
   * proxy would track.
   */
  class FilterForm {
    selectedOperator = $state<FilterOperator>('contains');
    inputValue = $state('');
    showQuickValues = $state(false);

    constructor(operator: FilterOperator) {
      this.selectedOperator = operator;
    }
  }

  const filterStates = new SvelteMap<string, FilterForm>();

  $effect.pre(() => {
    filterOptions.forEach((option) => {
      // No form, no form state — a read-only section has nothing to seed.
      if (!option.editable) return;
      if (!filterStates.has(option.key)) {
        // Seed with the column's own first operator, not a hardcoded
        // `contains`: number and date columns do not offer `contains` at all
        // (see OPERATORS_BY_TYPE), so the bound value sat outside its own
        // option list — pick a date, press Enter without touching the select,
        // and the filter ran as a substring match.
        filterStates.set(option.key, new FilterForm(option.operators[0]?.value ?? 'contains'));
      }
    });
  });

  function getUniqueValues(columnKey: string): string[] {
    // Local dedup accumulator — not reactive state.
    const values = new Set<string>();
    for (const item of tableState.items) {
      // `allColumns`, like every other by-id lookup (#253): the quick-value
      // list of a hidden function-accessor column would otherwise come back
      // empty and silently drop the affordance from its fallback section.
      const value = resolveValueById(tableState.allColumns, item, columnKey);
      if (value !== undefined && value !== null && value !== '') {
        values.add(toText(value));
      }
    }
    return Array.from(values).sort();
  }

  function getActiveFiltersForColumn(columnKey: string) {
    return activeFilters.filter((filter) => filter.column === columnKey);
  }

  function handleApplyFilter(optionKey: string, value?: string) {
    const state = filterStates.get(optionKey);
    if (!state) return;

    const filterValue = value || state.inputValue;

    if (filterValue.trim()) {
      addFilter({
        column: optionKey,
        operator: state.selectedOperator,
        value: filterValue.trim()
      });

      state.inputValue = '';
    }
  }

  function handleApplyAllFilters() {
    filterOptions.forEach((option) => {
      // Mirror the seeding gate above: a section that lost its form mid-edit
      // (columns prop swapped) must not commit the value its vanished input
      // still holds.
      if (!option.editable) return;
      const state = filterStates.get(option.key);
      if (state?.inputValue.trim()) {
        handleApplyFilter(option.key);
      }
    });
    onApplied?.();
  }

  function toggleQuickFilter(optionKey: string, value: string) {
    const operator = filterStates.get(optionKey)?.selectedOperator ?? 'contains';
    if (hasFilterForColumn(optionKey, operator, value)) {
      removeFiltersByColumn(optionKey, operator, value);
    } else {
      handleApplyFilter(optionKey, value);
    }
  }

  /**
   * The panel body, as a focus target — the same construction SummaryPanel
   * needed for its fallback rows (#253), for the same reason and one step
   * further.
   *
   * A section that exists only because a filter is running disappears when that
   * filter is removed, taking the × that removed it — and the focus on it —
   * with it. When it was the *last* such section the whole form goes with it
   * too, replaced by the empty note. In the sheet that is a modal `<dialog>`,
   * where focus on `<body>` restarts every subsequent Tab at the top; in the
   * popover it strands the reader outside a panel that is still open.
   */
  let panelElement = $state<HTMLDivElement>();

  const handleRemoveSpecificFilter = (column: string, operator: FilterOperator, value: string) => {
    removeFiltersByColumn(column, operator, value);
    // Asked of the freshly recomputed list rather than of a flag: a section
    // survives its filter being removed exactly when the column is part of the
    // offer, which is the same question `buildFilterEntries` just answered.
    // After `tick`, not before it — the button is still in the DOM here.
    if (!entries.some((entry) => entry.id === column)) {
      void tick().then(() => panelElement?.focus());
    }
  };

  /**
   * Clear all, and catch the focus it drops.
   *
   * Unconditional, because this button removes *itself*: the branch it lives in
   * is gated on `activeFilters.length > 0`, which clearing empties. So focus is
   * always on an element that is about to be gone — a defect that predates the
   * empty state and is one line from the same fix.
   */
  function handleClearAll() {
    clearAllFilters();
    void tick().then(() => panelElement?.focus());
  }

  const styles = $derived(filterPanelVariants({ surface }));
</script>

<!-- `tabindex="-1"`: not a tab stop, but a place focus can be PUT when the row
     that had it is gone — see panelElement. Outside the empty/filled branch,
     because the worst case is the last section disappearing, where the branch
     flips too and a wrapper inside it would unmount along with the form. -->
<div bind:this={panelElement} tabindex="-1" class={styles.root()}>
  {#if emptyKey}
    <ToolEmptyNote reason={emptyKey} />
  {:else}
    {#each filterOptions as option (option.key)}
      {const columnFilters = $derived(getActiveFiltersForColumn(option.key))}

      <div class={styles.section()}>
        <div class="flex items-center justify-between">
          <h3 class={styles.sectionTitle()}>
            {option.label}
          </h3>
        </div>

        <div class="space-y-2">
          <!--
            Filters already running on this column, each with the × that ends it.
            Outside the `editable` gate below on purpose: a section that exists
            only because a filter is running must always offer the way out of it,
            and this is the only surface besides the chip that does.
          -->
          {#if columnFilters.length > 0}
            <div class="space-y-1">
              {#each columnFilters as filter, i (`${filter.operator}:${filter.value}:${i}`)}
                <div class={styles.activeFilter()}>
                  <span class="text-text-primary flex-1 truncate text-sm">
                    {tt(`filter.operators.${filter.operator}`)}: {filter.value}
                  </span>
                  <Button
                    variant="ghost"
                    size="xs"
                    intent="danger"
                    onclick={() =>
                      handleRemoveSpecificFilter(filter.column, filter.operator, filter.value)}
                    class="ml-2 shrink-0"
                    aria-label={tt('filter.button.remove')}
                  >
                    <CloseIcon class="h-3 w-3" />
                  </Button>
                </div>
              {/each}
            </div>
          {/if}

          <!--
            The add form. Only for a key that names a column this table declared
            and that `searchable` accepts — see FilterToolEntry.editable for the
            two cases this keeps it away from, and why an operator list and a
            quick-value scan are the wrong things to offer there.
          -->
          {#if option.editable}
            {const state = $derived(filterStates.get(option.key))}
            {#if state}
              <div class={styles.filterRow()}>
                <div class={styles.operatorSelect()}>
                  <Select
                    options={option.operators}
                    bind:value={state.selectedOperator}
                    usePortal={surface === 'sheet'}
                    size="sm"
                    variant="outlined"
                    class="w-full"
                    aria-label={tt('filter.aria.operatorFor', { column: option.label })}
                  />
                </div>

                <div class={styles.valueInput()}>
                  <Input
                    type={option.dataType === 'date' ? 'date' : 'text'}
                    placeholder={tt('filter.input.enterValue')}
                    bind:value={state.inputValue}
                    size="sm"
                    variant="outlined"
                    class="w-full"
                    onkeydown={(e) => {
                      if (e.key === 'Enter') {
                        handleApplyFilter(option.key);
                      }
                    }}
                    clearable={true}
                    onClear={() => (state.inputValue = '')}
                    aria-label={tt('filter.aria.valueFor', { column: option.label })}
                  />
                </div>
              </div>

              <!-- The scan walks every row, so it stays inside both gates:
                   outside them it would run once per section on every render,
                   undeclared keys included. -->
              {#if option.dataType === 'text'}
                {const uniqueValues = $derived(getUniqueValues(option.key))}
                {#if uniqueValues.length > 0}
                  <div class="space-y-2">
                    <Button
                      variant="ghost"
                      size="xs"
                      onclick={() => (state.showQuickValues = !state.showQuickValues)}
                      aria-expanded={state.showQuickValues}
                    >
                      {tt('filter.quickValues.title')} ({uniqueValues.length})
                    </Button>

                    {#if state.showQuickValues}
                      <div class={styles.quickValues()}>
                        {#each uniqueValues.slice(0, 20) as value (value)}
                          {const isActive = $derived(
                            hasFilterForColumn(option.key, state.selectedOperator, value)
                          )}
                          <Button
                            variant={isActive ? 'filled' : 'outlined'}
                            size="xs"
                            intent={isActive ? 'primary' : 'neutral'}
                            onclick={() => toggleQuickFilter(option.key, value)}
                            class="min-w-0 justify-start truncate text-left"
                            title={value}
                          >
                            {#if isActive}
                              <CheckIcon class="mr-1 h-3 w-3 flex-shrink-0" />
                            {/if}
                            <span class="truncate">{value}</span>
                          </Button>
                        {/each}
                      </div>
                    {/if}
                  </div>
                {/if}
              {/if}
            {/if}
          {/if}
        </div>
      </div>
    {/each}

    <!--
      The form's own actions. They live with the form and not with the hull
      because both hulls need them and neither can reach `filterStates` — the
      popover used to own an Apply button in its footer while the state it applied
      sat in the same component; splitting that would have meant handing an
      imperative apply() out through a binding.

      Two gates, not one, because the two buttons answer different questions:
      Apply needs a section that can *take* a value (`canAdd`), Clear all needs
      something to clear. A panel of read-only sections — every column
      `searchable: false`, one filter still running — has the second and not the
      first, and tying both to the section count left Apply standing over
      nothing while the only way out of that filter was its ×.
    -->
    <div class={styles.footer()}>
      {#if activeFilters.length > 0}
        <Button variant="ghost" size="sm" intent="danger" onclick={handleClearAll}>
          {tt('filter.button.clearAll')}
        </Button>
      {/if}
      {#if canAdd}
        <Button variant="filled" size="sm" intent="primary" onclick={handleApplyAllFilters}>
          {bt('button.apply')}
        </Button>
      {/if}
    </div>
  {/if}
</div>
