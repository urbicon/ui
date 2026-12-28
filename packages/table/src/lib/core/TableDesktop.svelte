<script lang="ts">
  import type { Snippet } from 'svelte';
  import { tick, untrack } from 'svelte';
  import { useTableI18n } from '#lib/i18n/index.js';
  import { getInternalTableContext } from '#lib/stores/TableStore.svelte.js';
  import type { Column, TableItem } from '#lib/types/tableTypes.js';
  import { resolveColumnId, resolveRowId, resolveRowKey } from '#lib/utils/index.js';
  import { computeVirtualItems, ROW_HEIGHTS } from '#lib/utils/virtualizer.js';
  import SummaryRow from '../features/SummaryRow.svelte';
  import EmptyState from './EmptyState.svelte';
  import ErrorState from './ErrorState.svelte';
  import GroupedRow from './GroupedRow.svelte';
  import LoadingState from './LoadingState.svelte';
  import { getStickyContext } from './sticky-context.svelte';
  import { structuralColumns } from './structural-columns';
  import TableHead from './TableHead.svelte';
  import TableRow from './TableRow.svelte';
  import { getTableStyleConfig, resolveSlotClass } from './table-style-context';

  const tt = useTableI18n();

  const styleConfig = getTableStyleConfig();
  const stickyContext = getStickyContext();
  // When header pinning is enabled (thead + group header), the visible frame
  // must NOT create its own scroll-ancestor (overflow:auto/hidden hijacks
  // `position: sticky`). We trade the in-table horizontal scroll for page-level
  // overflow in that case.
  const scrollAreaOverflow = $derived(stickyContext.mode.header ? '' : 'overflow-x-auto');

  let {
    tableStyles,
    tableDomWidth = '100%',
    size = 'md' as 'sm' | 'md' | 'lg',
    expandable = false,
    expandedRowContent = undefined as Snippet<[item: TableItem]> | undefined,
    cell = undefined as Snippet<[item: TableItem, value: unknown, column: Column]> | undefined,
    header = undefined as Snippet | undefined,
    body = undefined as Snippet | undefined,
    emptyState = undefined as Snippet | undefined,
    loadingState = undefined as Snippet | undefined,
    errorState = undefined as Snippet | undefined,
    loadingText = '',
    errorText = '',
    noDataText = '',
    headingLevel = 3 as 1 | 2 | 3 | 4 | 5 | 6,
    onRowClick = undefined as ((item: TableItem) => void) | undefined,
    virtualized = false,
    // The resolved `fit="viewport"` mode, as `Table.svelte` derived it for
    // `tableContainerVariants` — not the `fit` prop, which says nothing about
    // whether the box was granted (`virtualized` refuses it).
    contained = false,
    groupHeaderContent = undefined as
      Snippet<[groupName: string, items: TableItem[], isExpanded: boolean]> | undefined,
    ariaLabel = undefined as string | undefined,
    virtualHeight = '600px',
    enableColumnReorder = false
  } = $props();

  const tableContext = getInternalTableContext();
  const { state: tableState, view: tableView } = tableContext;
  const filteredItems = $derived(tableContext.filteredItems);
  const paginatedItems = $derived(tableContext.paginatedItems);
  /** Rendered rows in visual order — what the keyboard navigates. Equals
   *  `paginatedItems` ungrouped; grouped it spans all groups minus collapsed ones. */
  const navigableItems = $derived(tableContext.navigableItems);
  const grouped = $derived(tableContext.grouped);
  const groupedSummaryData = $derived(tableContext.groupedSummaryData);
  /** Whether a summary row draws anything — the store's one answer, shared with
   *  `SummaryRow`'s own gate, so a row that declines to render cannot leave an
   *  empty `<tfoot>` behind it. */
  const summaryRenders = $derived(tableContext.summaryRowRenders);

  /**
   * Where each rendered group's item rows start within `navigableItems`. A
   * collapsed group renders no item rows, so it contributes 0 and the next group
   * continues at the same offset — which keeps `data-row-index` contiguous over
   * exactly the rows that exist in the DOM.
   */
  const groupRowOffsets = $derived.by(() => {
    const offsets: number[] = [];
    let running = 0;
    for (const [groupName, groupItems] of grouped) {
      offsets.push(running);
      if (!tableState.collapsedGroups.has(groupName)) running += groupItems.length;
    }
    return offsets;
  });

  let selectable = $derived(tableState.selectionMode !== 'none');
  let interactive = $derived(selectable || expandable || !!onRowClick);

  // The one list the header, the body and the summary row also read — see
  // core/structural-columns.ts.
  const structuralCols = $derived(
    structuralColumns({
      grouped: !!tableState.effectiveGroupBy,
      selectable,
      expandable
    })
  );

  /** Total columns including expand + group + selection columns */
  const totalColSpan = $derived(tableState.columns.length + structuralCols.length);

  let tableElement = $state<HTMLTableElement | null>(null);
  let scrollContainerEl = $state<HTMLDivElement | null>(null);
  let scrollTop = $state(0);
  let viewportHeight = $state(0);

  // Virtualized = true bypasses pagination, uses all sorted items.
  // Loading/error fall back to the standard branch: those states render a
  // single row instead of a body, which the virtual list has no place for —
  // without this the virtualized table would answer "loading" with the empty
  // state ("No data found.") while mobile says "Loading…".
  const virtualizedActive = $derived(
    virtualized && !tableState.effectiveGroupBy && !tableState.loading && !tableState.error
  );

  /**
   * Whether this table scrolls in a bounded box of its own — the virtualized
   * box of `virtualHeight`, or the contained box of `fit="viewport"`. The one
   * term that decides whether the summary `<tfoot>` pins to a bottom edge,
   * because a page-relative table has no bottom edge to pin against: its frame
   * ends where the last row ends.
   *
   * `virtualizedActive`, not `virtualized`: the box exists only where the
   * virtual branch renders. A grouped or loading virtualized table falls back
   * to the standard branch, which scrolls with the page like any other.
   */
  const ownsScrollBox = $derived(virtualizedActive || contained);

  /**
   * What the `<tbody>` holds. Named because the total summary has to agree with
   * it: it is the totals OF the data rows, so it renders exactly where they do
   * and over none of the other four bodies. Read off one value, the two cannot
   * disagree.
   */
  const bodyMode = $derived.by(() => {
    if (tableState.loading) return { kind: 'loading' } as const;
    // The message travels with the mode instead of being re-read in the arm:
    // `state.error` is `string | null`, and only the test that picked this mode
    // knows it is not null.
    if (tableState.error) return { kind: 'error', message: tableState.error } as const;
    if (filteredItems.length === 0) return { kind: 'empty' } as const;
    if (tableState.effectiveGroupBy) return { kind: 'grouped' } as const;
    return { kind: 'rows' } as const;
  });

  /** Whether the total summary renders — the group summaries are the grouped
   *  body's own and are not this. */
  const showsTotals = $derived(summaryRenders && bodyMode.kind === 'rows');

  // The SAME derivation the keyboard counts and targets (`navigableItems` is
  // virtualization-aware in the store). Reading `sortedItems` here while the
  // keydown handler counted `navigableItems` let the two index spaces drift —
  // the render window held every row while the keyboard capped at `pageSize`.
  const virtualItems = $derived(navigableItems);

  // What a row is worth in pixels, measured rather than assumed. The
  // virtualizer strides in this number twice over — it sizes the scroll spacer
  // (`count * rowHeight`) and it offsets the rendered window — so any gap
  // between it and the height a row actually renders at accumulates over the
  // whole list. `ROW_HEIGHTS` is only the first frame's guess: it is derived
  // from the row's Tailwind class, which is a `rem` value, and it knows nothing
  // about a consumer's own `slotClasses.row`. See `measureRowHeight` below.
  let measuredRowHeight = $state<number | null>(null);
  const rowHeight = $derived(measuredRowHeight ?? ROW_HEIGHTS[size] ?? ROW_HEIGHTS.md);

  const virtualResult = $derived(
    virtualizedActive
      ? computeVirtualItems(scrollTop, viewportHeight, {
          count: virtualItems.length,
          rowHeight,
          overscan: 5
        })
      : null
  );

  async function handleVirtualScroll() {
    if (!scrollContainerEl) return;
    scrollTop = scrollContainerEl.scrollTop;
    // Roving tabindex over a window: exactly one RENDERED row must carry
    // `tabindex="0"` at all times. When the focused row scrolls out of the
    // render window it unmounts, and with it the table's only Tab stop — so
    // the focus index follows the window to the first fully visible row.
    //
    // The check runs AFTER the flush, not at event time: when this very
    // scroll unmounts the focused row, the row still holds the real focus at
    // event time — a pre-flush guard read "focus is live", skipped, and the
    // table ended with focus on body and zero rendered tab stops. After the
    // tick the unmounted row has surrendered the focus, so the guard sees
    // the truth; and `focusVirtualRow`'s own trailing scroll event finds its
    // target row rendered and focused by then, which keeps it a no-op.
    if (!virtualizedActive) return;
    const { theadH, tfootH } = pinnedHeights();
    const first = Math.ceil(scrollTop / rowHeight);
    const last = Math.floor((scrollTop + viewportHeight - theadH - tfootH) / rowHeight) - 1;
    // Whether a row held the real focus when this scroll began — read before
    // the flush, because the flush is what unmounts it.
    const rowHadFocus =
      !!document.activeElement?.closest('tr[data-row-index]') &&
      scrollContainerEl.contains(document.activeElement);
    await tick();
    if (!scrollContainerEl) return;
    const focusedIndex = tableContext.focusedRowIndex;
    const focusIsLive =
      document.activeElement && scrollContainerEl.contains(document.activeElement);
    if ((focusedIndex < first || focusedIndex > last) && !focusIsLive) {
      tableContext.setFocusedRow(Math.max(0, Math.min(first, navigableItems.length - 1)));
      // A native scroll — wheel, scrollbar — that unmounts the focused row
      // drops the focus on `<body>`: the tab stop above has moved, but nothing
      // holds the focus, so the next arrow key scrolls the page instead of the
      // grid and Tab leaves it. Only for a focus that was lost this way; a live
      // focus is never moved.
      if (rowHadFocus) focusRow(tableContext.focusedRowIndex);
    }
  }

  // Observe container height for virtualizer
  $effect(() => {
    if (scrollContainerEl && virtualizedActive) {
      viewportHeight = scrollContainerEl.clientHeight;
      const observer = new ResizeObserver((entries) => {
        for (const entry of entries) {
          viewportHeight = entry.contentRect.height;
        }
      });
      observer.observe(scrollContainerEl);
      return () => observer.disconnect();
    }
  });

  // Take the row height from a data row.
  //
  // `tr[data-row-index]`, not `tbody tr`: the empty state is a `<tr>` too, and
  // several times as tall. A plain `tbody tr` latched onto it whenever a
  // virtualized table started empty — remote data, or a filter that matched
  // nothing and was then cleared — and nothing here would have looked again,
  // because the container's height is pinned by `virtualHeight` so the observer
  // never fires. The list then strode five rows for every row it drew.
  //
  // What the stride has to cover, and why none of the three obvious readings
  // does it alone.
  //
  // The spacer is `count × stride`, so a stride below the distance from one row
  // to the next puts the end of the list below the bottom of the scroller,
  // where no scroll position can reach it. That distance is not the first row's
  // height. Under `border-collapse: collapse` neighbours share their 1px
  // `border-b`, so an interior row's border box is 0.5px taller than the first
  // one: the interactive fixture measures `[52.5, 53 × 11, 52.5]` — identical
  // at device pixel ratio 1, 2 and 3, so this is the collapsed border and not
  // any kind of pixel snapping. `rows[0]` is structurally the one row that
  // never shows the interior pitch, which is why the probe takes `rows[1]`.
  //
  // On top of that the value is rounded **up**, because `offsetHeight` rounds to
  // nearest and half of a fractional pitch therefore rounds down into exactly
  // the shortfall above. Measured over root font sizes 13–18px (2026-08-25),
  // the previous `rows[0].offsetHeight` left the last row unreachable at five
  // of six — worst case 14.75px below the scroller — while it happened to be
  // correct at the default 16px. With the interior row and the ceiling every
  // one of them is non-negative.
  //
  // Both readings, and the larger one. The rect supplies the fraction that
  // `offsetHeight` rounds away; `offsetHeight` supplies the layout box for the
  // two cases where the rect measures something else — a transform on the row,
  // which a consumer can put there through `slotClasses.row`, and an
  // environment that lays nothing out, where the rect is 0 and the assumed
  // height has to survive.
  //
  // Not, as this comment claimed before it was measured, to survive a row
  // pressed under `active:scale-[0.995]`. That class cannot reach a row:
  // `tableRowVariants` is called with `state` and `size` only
  // (`TableRow.svelte:126`), so the `interactive` variant carrying it never
  // resolves and a pressed row measures `scale: none`. Under a transform the
  // floor is not sufficient anyway — at a 17px root the sm pitch is 37.125
  // against an `offsetHeight` of 37 — and a transformed row is outside what
  // this virtualizer claims to handle.
  //
  // `rows[1]` is the *interior* row, not the correct row in general. Index 1 is
  // as arbitrary as index 0 the moment rows differ in height: a second row that
  // wraps to two lines inflates the stride for all of them (measured: one 69px
  // row among 40px ones over 500 rows leaves a 290px band at the end). That
  // direction is the survivable one — slack, not an unreachable end — and
  // `computeVirtualItems` documents fixed-height rows as its premise. What
  // index 1 buys is the collapsed-border half-pixel, which is structural and
  // affects every table; a row that is genuinely taller than its neighbours is
  // outside what this virtualizer claims to handle.
  //
  // The geometry spec in `e2e/table-core.spec.ts` runs over a fractional fixture
  // as well as the integer one; before it did, none of this was visible.
  $effect(() => {
    // The inputs the observer below cannot see. `size` and a consumer's own row
    // class change the height without changing the container's.
    void size;
    void styleConfig.slotClasses.row;
    // Whether there are rows at all — NOT how many. What this effect needs to
    // hear is the empty → non-empty transition, when the rows it measures come
    // into existence. Depending on the count itself would rebuild the observer
    // on every keystroke of a search and every live-update push, which is the
    // churn the `untrack` below exists to avoid.
    void (virtualItems.length === 0);

    if (!scrollContainerEl || !virtualizedActive) {
      measuredRowHeight = null;
      return;
    }

    const measure = () => {
      const rows = scrollContainerEl?.querySelectorAll<HTMLElement>('tbody tr[data-row-index]');
      // The second rendered row, per the note above; the first is the fallback
      // for a window that holds only one.
      const row = rows?.[1] ?? rows?.[0];
      // A row with no height is a row that has not been laid out yet (or a test
      // environment that lays nothing out) — keeping the previous value leaves
      // the derived starting height in place rather than dividing by zero.
      if (!row || row.offsetHeight === 0) return;
      const stride = Math.max(row.offsetHeight, Math.ceil(row.getBoundingClientRect().height));
      // `untrack`: this reads the state it writes, purely to avoid a redundant
      // assignment. Tracked, it would make the effect its own dependency, so
      // every height change would tear the observer down and build a new one.
      if (stride !== untrack(() => measuredRowHeight)) {
        measuredRowHeight = stride;
      }
    };

    measure();

    // Observing the container rather than the row: the rendered rows are
    // replaced on every scroll tick, so an observer bound to one of them would
    // outlive its target within a frame.
    const observer = new ResizeObserver(measure);
    observer.observe(scrollContainerEl);
    return () => observer.disconnect();
  });

  // What the bottom spacer adds beyond `(count − endIndex) × rowHeight`, so
  // that the table's height stays one integer whatever window is rendered.
  //
  // The rows in the window carry their natural height, and that is not the
  // stride: the stride is the pitch rounded up, and under `border-collapse`
  // the two rows at the window's edges are half a pixel short of the pitch
  // besides. Left alone, the table's height moved with the window — measured
  // at a 17px root, the far end shifted 4.75px between two windows, so a scroll
  // clamped to the previous end stopped that far above the last row. The
  // second term below absorbs the window; the first rounds the total up to an
  // integer, because the scroller snaps its scrollable extent to whole pixels
  // and a fraction below .5 rounded DOWN leaves the last quarter pixel of the
  // list unreachable (measured: −0.25px at a 13px root).
  //
  // Read after every window, from the two spacer rows. The rects are DOM
  // readings, not tracked state, so the write below does not re-run this
  // effect by itself. It can reach it through the scroller: at the far end a
  // window change shrinks the bottom spacer, the scroller clamps `scrollTop`
  // to the new extent, the scroll event derives a new window and this runs
  // once more — measured as exactly one further write, after which the
  // readings repeat and nothing is written.
  let bottomSlack = $state(0);
  $effect(() => {
    void virtualResult;
    if (!virtualResult || !tableElement) return;
    const count = virtualItems.length;
    const top = tableElement.querySelector<HTMLElement>('tr[data-virtual-spacer="top"]');
    const bottom = tableElement.querySelector<HTMLElement>('tr[data-virtual-spacer="bottom"]');
    if (!top || !bottom) return;
    const renderedHeight = bottom.getBoundingClientRect().top - top.getBoundingClientRect().bottom;
    // Nothing laid out (a test environment) — the arithmetic spacer stands.
    if (renderedHeight <= 0) return;
    const { theadH, tfootH } = pinnedHeights();
    const chrome = theadH + tfootH;
    const roundUp = Math.ceil(chrome + count * rowHeight) - (chrome + count * rowHeight);
    const windowShortfall =
      (virtualResult.endIndex - virtualResult.startIndex) * rowHeight - renderedHeight;
    const slack = roundUp + windowShortfall;
    if (Math.abs(slack - untrack(() => bottomSlack)) > 0.001) {
      bottomSlack = slack;
    }
  });

  // By value: the store answers from an object it derives anew with the rows,
  // and a refresh that brings the same page is no reason to lose the place.
  const effectivePage = $derived(tableContext.effectivePage);

  // Reset focus when page/sort/filter changes
  $effect(() => {
    // Track dependencies so we reset on any data change.
    // `effectivePage`, not `view.page` — what matters is whether the
    // rendered rows changed, and the raw value misses that in both directions:
    // 5 → 6 against three pages renders the same rows (reset was firing for
    // nothing), while a new page size re-slices them without moving it at all.
    void effectivePage;
    void tableView.sort;
    void tableView.search;
    void tableView.filters;
    // Grouping reshapes the index space just as much as paging does: switching
    // the group key reorders every row, and collapsing a group removes a run of
    // them, so a held index would land on a different item.
    void tableState.effectiveGroupBy;
    void tableState.collapsedGroups.size;
    tableContext.resetFocus();
  });

  /**
   * What the pinned `<thead>` and `<tfoot>` cover of the scroll box, read from
   * the DOM rather than from a row-height constant: the header is a `rem`
   * height plus whatever a consumer's `slotClasses.thead` adds, and the foot
   * exists only while a summary is in force.
   *
   * Row `i` occupies `[theadH + i·rh, theadH + (i+1)·rh]` in scroll
   * coordinates; the head covers `[scrollTop, scrollTop + theadH]` and the foot
   * `[scrollTop + clientH − tfootH, scrollTop + clientH]`. So the row is fully
   * visible iff `i·rh ≥ scrollTop` — the head's offset cancels on the top
   * edge, which is also why `computeVirtualItems` keeps `floor(scrollTop /
   * rowHeight)` unchanged — and `(i+1)·rh ≤ scrollTop + clientH − theadH −
   * tfootH`.
   */
  function pinnedHeights() {
    return {
      theadH: tableElement?.tHead?.getBoundingClientRect().height ?? 0,
      tfootH: tableElement?.tFoot?.getBoundingClientRect().height ?? 0
    };
  }

  function focusRow(index: number) {
    if (virtualizedActive) {
      void focusVirtualRow(index);
      return;
    }
    if (!tableElement) return;
    // Address the row by its index attribute rather than by position in the
    // NodeList: grouped rendering interleaves group headers and summary rows, so
    // "the Nth matching element" and "the row at index N" are not the same thing.
    const targetRow = tableElement.querySelector<HTMLElement>(
      `tbody tr[data-row-index="${index}"]`
    );
    if (targetRow) {
      targetRow.focus({ preventScroll: false });
    }
  }

  // Focusing a virtualized row means moving the window first: the target may
  // not be rendered at all. The sequence is deterministic because the window
  // position hangs on the `scrollTop` state alone — set the container's scroll
  // position, mirror it into the state synchronously (the scroll event arrives
  // a task later, far too late for the focus call), wait one tick for the
  // window to re-derive, then focus the now-rendered row.
  //
  // Two passes. The first is arithmetic in the stride, and the stride is
  // `ceil(pitch)`, so within a window a row can sit up to `overscan × (stride −
  // pitch)` px above where the arithmetic puts it — on an upward jump that is
  // under the pinned header. The second pass reads the rendered row against
  // the band the head and the foot leave free and shifts by the residual.
  async function focusVirtualRow(index: number) {
    if (!scrollContainerEl) return;
    const { theadH, tfootH } = pinnedHeights();
    const top = index * rowHeight;
    const viewTop = scrollContainerEl.scrollTop;
    const viewH = scrollContainerEl.clientHeight - theadH - tfootH;
    if (top < viewTop) scrollContainerEl.scrollTop = top;
    else if (top + rowHeight > viewTop + viewH) {
      scrollContainerEl.scrollTop = top + rowHeight - viewH;
    }
    scrollTop = scrollContainerEl.scrollTop;
    await tick();
    const row = tableElement?.querySelector<HTMLElement>(`tbody tr[data-row-index="${index}"]`);
    if (!row) return;
    const rowRect = row.getBoundingClientRect();
    const boxRect = scrollContainerEl.getBoundingClientRect();
    const underHead = boxRect.top + theadH - rowRect.top;
    const underFoot = rowRect.bottom - (boxRect.bottom - tfootH);
    if (underHead > 0) scrollContainerEl.scrollTop -= underHead;
    else if (underFoot > 0) scrollContainerEl.scrollTop += underFoot;
    scrollTop = scrollContainerEl.scrollTop;
    // `preventScroll`: the position was just set, and the browser's own
    // scroll-into-view knows nothing of the pinned layers — it would leave the
    // row under the header.
    row.focus({ preventScroll: true });
  }

  // A page turn remounts the rows, and a focus that sat on one of them falls
  // to `<body>` — the reset effect above moves the index, never the DOM focus,
  // so the next page key went nowhere. A KEYBOARD turn therefore lands the
  // focus on the new page's first row, and only when a row held it before: a
  // turn from the pagination buttons is the mouse's and steals no focus.
  //
  // A server page is not there yet after the tick: the rows of the old one stand
  // until it arrives, or a loading state replaces them, and either way the focus
  // is lost once more. So the wish waits for the arrival.
  let turnedFrom: { firstId: string | number | undefined; loading: boolean } | null = null;

  async function turnPage(page: number) {
    if (!focusIsInRow()) {
      tableContext.goToPage(page);
      return;
    }
    if (tableContext.pageInfo.serverProcessed) awaitPage();
    tableContext.goToPage(page);
    await tick();
    focusRow(0);
  }

  function awaitPage() {
    turnedFrom = { firstId: getItemIdAtIndex(0), loading: false };
    // A reader who clicks or scrolls meanwhile has gone elsewhere, and the focus
    // does not tell: a click on text leaves it on `<body>`, where the lost row
    // has left it too. Keys do not count, the next one may be another page key.
    window.addEventListener('pointerdown', stopAwaiting, { capture: true });
    window.addEventListener('wheel', stopAwaiting, { capture: true, passive: true });
  }

  function stopAwaiting() {
    turnedFrom = null;
    window.removeEventListener('pointerdown', stopAwaiting, { capture: true });
    window.removeEventListener('wheel', stopAwaiting, { capture: true });
  }

  $effect(() => stopAwaiting);

  $effect(() => {
    const firstId = getItemIdAtIndex(0);
    const loading = bodyMode.kind === 'loading';
    if (!turnedFrom) return;
    if (loading) {
      turnedFrom.loading = true;
      return;
    }
    if (firstId === turnedFrom.firstId && !turnedFrom.loading) return;
    stopAwaiting();
    // Tab or a script may have moved the focus while the page was on its way.
    if (document.activeElement !== document.body && !focusIsInRow()) return;
    void tick().then(() => moveToRow(0));
  });

  function focusIsInRow() {
    const active = document.activeElement;
    return !!active?.closest('tr[data-row-index]') && !!tableElement?.contains(active);
  }

  /**
   * The controls that use the arrow keys themselves. A checkbox or a button is an
   * `<input>` too and does not.
   */
  const FIELD =
    'input:not([type="checkbox"], [type="button"], [type="submit"], [type="reset"], [type="file"], [type="image"]), select, textarea, [contenteditable]:not([contenteditable="false"])';

  function getItemIdAtIndex(index: number): string | number | undefined {
    const item = navigableItems[index];
    return item ? resolveRowId(item) : undefined;
  }

  /**
   * The navigable index of `el` when it is a body row of this grid, else
   * `undefined`. Read off the row rather than from `focusedRowIndex`: neither
   * `focus()` nor a click that does not select moves the index, so the row
   * with the focus and the row the index names can differ.
   */
  function rowIndexOf(el: Element): number | undefined {
    if (!el.matches('tbody tr[data-row-index]') || el.closest('table') !== tableElement) {
      return undefined;
    }
    return Number((el as HTMLElement).dataset.rowIndex);
  }

  /**
   * What the arrow keys step from: the body row `el` is in, or the one above it
   * where `el` is in a row without an index, a group header or a detail. Outside
   * the body, the row that holds the tab stop.
   */
  function stepsFrom(el: Element): { index: number; within: boolean } {
    let row = el.closest('tbody > tr');
    while (row && row.closest('table') !== tableElement) {
      row = row.parentElement?.closest('tbody > tr') ?? null;
    }
    if (!row) return { index: tableContext.focusedRowIndex, within: true };
    const own = rowIndexOf(row);
    if (own !== undefined) return { index: own, within: true };
    for (let above = row.previousElementSibling; above; above = above.previousElementSibling) {
      const index = rowIndexOf(above);
      if (index !== undefined) return { index, within: false };
    }
    return { index: -1, within: false };
  }

  function moveToRow(index: number) {
    tableContext.setFocusedRow(index);
    focusRow(tableContext.focusedRowIndex);
  }

  function handleTableKeyDown(e: KeyboardEvent) {
    if (!interactive) return;
    // A control inside the grid that handled the key owns it: the grid acts on
    // no key that was already used — a clickable cell's Enter, the header
    // sort's Space, a consumer widget's arrow.
    if (e.defaultPrevented) return;

    // Only handle keys when focus is on or inside a row
    const target = e.target as HTMLElement;

    // An open in-cell overlay owns its keys: the header ⋮ menu (and any
    // future in-cell overlay) renders inside the `<th>`/`<td>` DOM —
    // `usePortal` promotes to the top layer without reparenting — so its
    // keydowns bubble through here, including keys a menu leaves unhandled
    // on purpose. Both keydown hosts route through this one handler. The
    // header and footer of a Menu are in its panel, outside its `role="menu"`.
    if (target.closest('[role="menu"], [data-menu-panel]')) return;
    const isInsideInteractive = target.closest(
      'button, input, select, textarea, a[href], [contenteditable]'
    );

    // A field needs the arrow keys, Home and End for its own text or value. One
    // in the shadow DOM of a custom element shows up as that element out here.
    const origin = e.composedPath()[0];
    if (target.closest(FIELD) || (origin instanceof Element && origin.closest(FIELD))) return;

    // Any other control in a cell keeps its keys except those: they mean nothing
    // to a button or a link, and lead back out to the rows.
    if (
      isInsideInteractive &&
      !['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].includes(e.key)
    ) {
      return;
    }

    const itemCount = navigableItems.length;
    if (itemCount === 0) return;

    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault();
        moveToRow(stepsFrom(target).index + 1);
        break;
      }
      case 'ArrowUp': {
        const from = stepsFrom(target);
        // The header of the first group: no row above it.
        if (from.index < 0) break;
        e.preventDefault();
        moveToRow(from.within ? from.index - 1 : from.index);
        break;
      }
      case 'Home': {
        e.preventDefault();
        moveToRow(0);
        break;
      }
      case 'End': {
        e.preventDefault();
        moveToRow(itemCount - 1);
        break;
      }
      // Enter and Space activate a row only while the row itself has the
      // focus, and then that row. Every other tab stop in the grid — a header
      // title, a consumer's `tabindex` element, the group band's content — owns
      // both keys whether it handles them or not, inside a row as much as
      // outside one. The roving index moves to the row acted on, so the arrow
      // keys step on from there.
      case ' ': {
        // Space = toggle selection
        const index = rowIndexOf(target);
        if (selectable && index !== undefined) {
          e.preventDefault();
          const id = getItemIdAtIndex(index);
          if (id !== undefined) {
            tableContext.setFocusedRow(index);
            tableContext.toggleItem(id);
          }
        }
        break;
      }
      case 'Enter': {
        // Enter = expand row or trigger onRowClick
        const index = rowIndexOf(target);
        if (index === undefined) break;
        const id = getItemIdAtIndex(index);
        if (id !== undefined && (expandable || onRowClick)) {
          e.preventDefault();
          tableContext.setFocusedRow(index);
          if (expandable) {
            tableContext.toggleExpand(id);
          } else {
            const item = navigableItems[index];
            if (item) onRowClick?.(item);
          }
        }
        break;
      }
      case 'Escape': {
        // Escape = deselect all or collapse expanded rows
        // The ids, not the rows: those of another server page are not loaded.
        if (selectable && tableState.selectedIds.size > 0) {
          e.preventDefault();
          tableContext.deselectAll();
        }
        break;
      }
      // With a pager rendered (the standard branch, server-virtualized) the
      // keys page. They step from `effectivePage`, not `view.page`: the raw
      // value can sit past the last page after the page size or the row count
      // changed, and stepping from there lands outside the range `goToPage`
      // accepts — which killed paging in BOTH directions rather than one.
      //
      // Client-virtualized renders no pager, and the keys are a window jump
      // instead: one band of fully visible rows, focused like any other move.
      // Left to the browser, the box scrolled natively, the focused row
      // unmounted past the overscan and the focus fell to `<body>` — after
      // which the arrow keys scrolled the page and Tab left the grid.
      case 'PageDown':
      case 'PageUp': {
        const direction = e.key === 'PageDown' ? 1 : -1;
        if (tableContext.pageInfo.showPager) {
          const targetPage = tableContext.effectivePage + direction;
          if (
            tableContext.totalPages > 1 &&
            targetPage >= 1 &&
            targetPage <= tableContext.totalPages
          ) {
            e.preventDefault();
            void turnPage(targetPage);
          }
        } else if (virtualizedActive) {
          e.preventDefault();
          const { theadH, tfootH } = pinnedHeights();
          const band = Math.max(1, Math.floor((viewportHeight - theadH - tfootH) / rowHeight));
          moveToRow(stepsFrom(target).index + direction * band);
        }
        break;
      }
    }
  }

  /**
   * The column tracks, as data — one entry per rendered `<col>`, in render order.
   *
   * `<colgroup>` sizes the tracks independently of any row. Under
   * `table-fixed` a table otherwise takes them from its **first row**, and the
   * virtualized table's first row is the `<th>` row while every window of
   * `<td>` rows below it comes and goes — so a column with an explicit `width`
   * has to reach the track, not a cell. The structural half is the same list
   * the header, the body and the summary read: the tracks take `widthCss` where
   * the cells take `widthClass`, so the two units are one value.
   */
  const columnTracks = $derived.by(() => {
    const tracks: Array<{ key: string; width?: string }> = structuralCols.map((structural) => ({
      key: `__${structural.key}`,
      width: structural.widthCss
    }));
    // `orderedColumns` unconditionally, NOT `enableColumnReorder ? … :
    // state.columns`. `TableRow` and `SummaryRow` iterate `orderedColumns`
    // whatever that flag says, and `applyPersistedState` restores a stored
    // order whether or not reordering is currently enabled — so the conditional
    // would have sized the header's declaration order onto the body's persisted
    // one, which is the defect this snippet exists to remove. It falls back to
    // `state.columns` when no order is set, so it is never the narrower choice.
    for (const column of tableContext.orderedColumns) {
      tracks.push({ key: resolveColumnId(column), width: column.width });
    }
    return tracks;
  });
</script>

{#snippet columnTrackGroup()}
  <!-- `width` only: per CSS Tables a column box honours `border`, `background`,
       `width` and `visibility` and nothing else, so a `min-width` here would be
       inert — and one that reads as if it applied is worse than none. A column
       with only a `minWidth` gets no track, exactly as before. -->
  <colgroup>
    {#each columnTracks as track (track.key)}
      <col style={track.width ? `width: ${track.width}` : ''} />
    {/each}
  </colgroup>
{/snippet}

{#snippet emptyBody()}
  {#if emptyState}
    {@render emptyState()}
  {:else}
    <EmptyState message={noDataText} {headingLevel} {size} colSpan={totalColSpan} />
  {/if}
{/snippet}

<!-- The total summary, in both branches. A `<tfoot>` because that is what a
     totals row of a table is, whether or not it pins; and one definition
     because the pin is one rule — the class that pins the foot and the axis
     that moves the row's top rule onto a shadow read the same term, so no
     branch can pin one without the other. -->
{#snippet summaryFoot()}
  {#if showsTotals}
    <tfoot
      class={resolveSlotClass(
        (opts) => tableStyles.foot({ ...opts, pinnedSummary: ownsScrollBox }),
        undefined,
        styleConfig.unstyled
      )}
    >
      <SummaryRow {expandable} {size} pinned={ownsScrollBox} />
    </tfoot>
  {/if}
{/snippet}

{#if virtualizedActive}
  <!-- Virtualized mode: one table in one scroll box of `virtualHeight`, the
       header pinned to the top of the box and the summary to its bottom, the
       offset of the rendered window carried by two spacer rows. -->
  <!-- biome-ignore lint/a11y/useSemanticElements: tests and consumers select `[role="region"]`; a section would drop that attribute or repeat it as a redundant role -->
  <div
    class={resolveSlotClass(
      tableStyles.scrollArea,
      styleConfig.slotClasses.scrollArea,
      styleConfig.unstyled,
      `relative ${tableStyles.desktopOnly()}`
    )}
    data-table-layout="desktop"
    role="region"
    aria-label={tt('aria.tableData')}
    style="width: {tableDomWidth};"
  >
    <div
      bind:this={scrollContainerEl}
      onscroll={handleVirtualScroll}
      class="overflow-x-hidden overflow-y-auto"
      style="height: {virtualHeight};"
      data-testid="virtual-scroll-container"
    >
      <table
        bind:this={tableElement}
        class={resolveSlotClass(
          tableStyles.table,
          styleConfig.slotClasses.table,
          styleConfig.unstyled,
          'table-fixed'
        )}
        role={interactive ? 'grid' : undefined}
        aria-label={ariaLabel}
        aria-rowcount={tableContext.pageInfo.totalItems}
        aria-colcount={totalColSpan}
        onkeydown={handleTableKeyDown}
        data-testid="table-element"
      >
        {@render columnTrackGroup()}
        {#if header}
          {@render header()}
        {:else}
          <TableHead {expandable} {enableColumnReorder} {size} pinTo="box" />
        {/if}

        <tbody
          class={resolveSlotClass(
            tableStyles.body,
            styleConfig.slotClasses.tbody,
            styleConfig.unstyled
          )}
        >
          {#if bodyMode.kind === 'empty'}
            {@render emptyBody()}
          {:else if virtualResult}
            <!-- The spacer rows are what puts the window where its first row
                 belongs and gives the scroll box the height of the whole list.
                 An empty `<tr>` holds a `height` in Chromium, Firefox and WebKit
                 alike (measured), and it is invisible to everything that reads
                 rows: no `data-row-index`, so the row-height probe, the
                 keyboard and `aria-rowindex` never meet it, and `aria-hidden`
                 keeps it out of the grid's row sequence. -->
            <tr
              aria-hidden="true"
              data-virtual-spacer="top"
              style="height: {virtualResult.startIndex * rowHeight}px;"
            ></tr>
            {#each virtualResult.virtualItems as vItem (vItem.index)}
              {const item = $derived(virtualItems[vItem.index])}
              {#if item}
                <TableRow
                  {item}
                  {expandable}
                  {expandedRowContent}
                  {cell}
                  {size}
                  {onRowClick}
                  rowIndex={vItem.index}
                  ariaRowStart={tableContext.pageInfo.rangeStart}
                />
              {/if}
            {/each}
            <tr
              aria-hidden="true"
              data-virtual-spacer="bottom"
              style="height: {(virtualItems.length - virtualResult.endIndex) * rowHeight +
                bottomSlack}px;"
            ></tr>
          {/if}
        </tbody>

        {@render summaryFoot()}
      </table>
    </div>
  </div>
{:else}
  <!-- Standard mode: normal table rendering -->
  <!-- biome-ignore lint/a11y/useSemanticElements: tests and consumers select `[role="region"]`; a section would drop that attribute or repeat it as a redundant role -->
  <div
    class={resolveSlotClass(
      tableStyles.scrollArea,
      styleConfig.slotClasses.scrollArea,
      styleConfig.unstyled,
      // The layout switch itself is declared once, next to its mobile half, in
      // `tableContainerVariants` — see the note there for why both literals live
      // in one place.
      [`relative ${tableStyles.desktopOnly()}`, scrollAreaOverflow].filter(Boolean).join(' ')
    )}
    data-table-layout="desktop"
    role="region"
    aria-label={tt('aria.tableData')}
    style="width: {tableDomWidth};"
  >
    <table
      bind:this={tableElement}
      class={resolveSlotClass(
        tableStyles.table,
        styleConfig.slotClasses.table,
        styleConfig.unstyled
      )}
      role={interactive ? 'grid' : undefined}
      aria-label={ariaLabel}
      aria-rowcount={tableContext.pageInfo.totalItems}
      onkeydown={handleTableKeyDown}
      data-testid="table-element"
    >
      {#if header}
        {@render header()}
      {:else}
        <TableHead {expandable} {enableColumnReorder} {size} />
      {/if}

      <tbody
        class={resolveSlotClass(
          tableStyles.body,
          styleConfig.slotClasses.tbody,
          styleConfig.unstyled
        )}
      >
        {#if bodyMode.kind === 'loading'}
          {#if loadingState}
            {@render loadingState()}
          {:else}
            <LoadingState text={loadingText} {headingLevel} {size} colSpan={totalColSpan} />
          {/if}
        {:else if bodyMode.kind === 'error'}
          {#if errorState}
            {@render errorState()}
          {:else}
            <ErrorState
              title={errorText}
              message={bodyMode.message}
              {headingLevel}
              {size}
              colSpan={totalColSpan}
            />
          {/if}
        {:else if bodyMode.kind === 'empty'}
          {@render emptyBody()}
        {:else if bodyMode.kind === 'grouped'}
          {#each grouped as [groupName, groupItems], groupIndex (groupName)}
            <GroupedRow
              {groupName}
              items={groupItems}
              {expandable}
              {expandedRowContent}
              {cell}
              {size}
              {groupHeaderContent}
              {onRowClick}
              rowIndexOffset={groupRowOffsets[groupIndex]}
            />

            <!-- A group's summary belongs to its group, not to the table: it
                 stays in the flow between the groups, wherever the table
                 scrolls. Only the total is a `<tfoot>`. -->
            {#if summaryRenders}
              <SummaryRow
                {expandable}
                {size}
                {groupName}
                groupSummaryData={groupedSummaryData[groupName]}
              />
            {/if}
          {/each}
        {:else if body}
          {@render body()}
        {:else}
          {#each paginatedItems as item, i (resolveRowKey(item))}
            <TableRow
              {item}
              {expandable}
              {expandedRowContent}
              {cell}
              {size}
              {onRowClick}
              rowIndex={i}
              ariaRowStart={tableContext.pageInfo.rangeStart}
            />
          {/each}
        {/if}
      </tbody>

      {@render summaryFoot()}
    </table>
  </div>
{/if}
