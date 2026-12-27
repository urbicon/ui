<!-- biome-ignore-all lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: an ARIA grid on div/span by design, laid out as a CSS grid that table elements would turn into table layout; focus moves inside the grid (APG grid pattern), so its rows, headers and cells take no tabindex of their own -->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { onDestroy } from 'svelte';
  import { formatDateFull, isSameDay, toIso } from '#lib/date/index.js';
  import { focusDayCell } from '#lib/internal/date-grid/index.js';
  import { Popover } from '#lib/primitives/Popover/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import CalendarEventPopover from './CalendarEventPopover.svelte';
  import { getCalendarContext } from './calendar.context';
  import type { CalendarEvent, DayCellContext } from './calendar.types';
  import { calendarVariants } from './calendar.variants';

  interface CalendarDayInternalProps {
    date: Date;
    dayCell?: Snippet<[DayCellContext]>;
    onEventClick?: (event: CalendarEvent) => void;
  }

  let { date, dayCell, onEventClick }: CalendarDayInternalProps = $props();

  const ctx = getCalendarContext();

  const isToday = $derived(ctx.isDateToday(date));
  const isSelected = $derived(ctx.isDateSelected(date));
  const isDisabled = $derived(ctx.isDateDisabled(date));
  const isOutsideMonth = $derived(!ctx.isDateInMonth(date));
  const isInRange = $derived(ctx.isDateInRange(date));
  const isRangeStart = $derived(ctx.isDateRangeStart(date));
  const isRangeEnd = $derived(ctx.isDateRangeEnd(date));
  const isInPreviewRange = $derived(ctx.isDateInPreviewRange(date));
  const isPreviewRangeEnd = $derived(
    ctx.hoveredDate != null && isInPreviewRange && isSameDay(date, ctx.hoveredDate)
  );
  const isFocused = $derived(isSameDay(date, ctx.focusedDate));
  const events = $derived(ctx.getEventsForDate(date));
  const hasEvents = $derived(events.length > 0);

  // `highlightToday={false}` drops out of the *visual* ladder only: a today cell
  // then styles as whatever it would be without today (selected, or default), so
  // a selected today keeps its selection ring instead of falling through to
  // nothing. `data-state` follows the ladder because it mirrors the applied
  // style. The `aria-current="date"` in the markup keeps using the raw `isToday`
  // on purpose — highlightToday is a visual preference, and a screen-reader user
  // must not lose the date pointer because the consumer only wanted the colour
  // gone. Same rule in the four other views.
  const markToday = $derived(isToday && ctx.highlightToday);

  const dayState = $derived.by(() => {
    if (isDisabled) return 'disabled' as const;
    if (isOutsideMonth) return 'outsideMonth' as const;
    if (isRangeStart) return 'rangeStart' as const;
    if (isRangeEnd) return 'rangeEnd' as const;
    if (isInRange) return 'inRange' as const;
    if (isPreviewRangeEnd) return 'previewRangeEnd' as const;
    if (isInPreviewRange) return 'previewRange' as const;
    if (markToday && isSelected) return 'todaySelected' as const;
    if (isSelected) return 'selected' as const;
    if (markToday) return 'today' as const;
    return 'default' as const;
  });

  // Compute per-cell styles via tv() with dayState and hasEvents variants
  const dayStyles = $derived(
    calendarVariants({ variant: ctx.variant, size: ctx.size, dayState, hasEvents })
  );

  const ariaLabel = $derived(formatDateFull(date, ctx.locale));
  const maxDots = 3;
  const visibleDots = $derived(events.slice(0, maxDots));
  const dotKeys = $derived(ctx.getEventKeys(visibleDots));

  // Native tooltip for days with events
  const eventTooltip = $derived.by(() => {
    if (!hasEvents || isOutsideMonth) return undefined;
    const maxShow = 3;
    const titles = events.slice(0, maxShow).map((e) => e.title);
    if (events.length > maxShow) titles.push(`+${events.length - maxShow}`);
    return titles.join('\n');
  });

  function daySlot(key: string, extra?: string) {
    const slotKey = key as keyof typeof ctx.slotClasses;
    const overrides = resolveClassChain(ctx.slotClasses?.[slotKey], extra);
    if (ctx.unstyled) return overrides;
    return (
      (dayStyles as Record<string, (opts: { class: string }) => string>)[key]?.({
        class: overrides
      }) ?? overrides
    );
  }

  // --- Event popover state ---
  const showPopoverEnabled = $derived(ctx.eventPopover && hasEvents && !isOutsideMonth);
  let buttonEl: HTMLButtonElement | undefined = $state();
  let popoverOpen = $state(false);
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  function openPopover() {
    clearTimeout(closeTimer);
    hoverTimer = setTimeout(() => {
      popoverOpen = true;
    }, 300);
  }

  let popoverBody: HTMLDivElement | undefined = $state();

  function closePopover() {
    const focusInside = popoverBody?.contains(document.activeElement) ?? false;
    popoverOpen = false;
    // The panel leaves the DOM with the focused event in it; without this the
    // focus drops to <body>.
    if (focusInside) buttonEl?.focus();
  }

  function scheduleClosePopover() {
    clearTimeout(hoverTimer);
    closeTimer = setTimeout(closePopover, 150);
  }

  // Keyboard focus may move from the day into its popover and stay there; it
  // closes once focus goes anywhere but the popover or its day.
  function handlePopoverFocusout(e: FocusEvent) {
    const to = e.relatedTarget as Node | null;
    if (popoverBody?.contains(to) || to === buttonEl) return;
    scheduleClosePopover();
  }

  function cancelClosePopover() {
    clearTimeout(closeTimer);
  }

  // Focusing a spill day turns the month, and the turn replaces this button
  // before its click: a press on one must not move the focus. The click selects
  // through the controller, which refuses a disabled day and turns to an
  // enabled one's month; the roving focus follows it into the new grid.
  function handleMouseDown(event: MouseEvent) {
    if (isOutsideMonth) event.preventDefault();
  }

  function handleClick() {
    // Read before selecting: the month turn makes the day an in-month one.
    const turnsMonth = isOutsideMonth && !isDisabled;
    const grid = buttonEl?.closest<HTMLElement>('[role="grid"]');
    ctx.selectDate(date);
    if (!turnsMonth) return;
    ctx.setFocusedDate(date);
    focusDayCell(grid, date);
  }

  function handleDblClick() {
    if (isDisabled) return;
    ctx.onDateCreate?.(date, ctx.view);
  }

  function handleMouseEnter() {
    ctx.setHoveredDate(date);
    if (showPopoverEnabled) openPopover();
  }

  function handleMouseLeave() {
    if (showPopoverEnabled) scheduleClosePopover();
  }

  function handleFocus(e: FocusEvent) {
    ctx.setFocusedDate(date);
    // Focus handed back from the popover as it closes must not reopen it.
    if (showPopoverEnabled && !popoverBody?.contains(e.relatedTarget as Node | null)) {
      clearTimeout(closeTimer);
      popoverOpen = true;
    }
  }

  function handleBlur(e: FocusEvent) {
    if (popoverBody?.contains(e.relatedTarget as Node | null)) return;
    if (showPopoverEnabled) scheduleClosePopover();
  }

  onDestroy(() => {
    clearTimeout(hoverTimer);
    clearTimeout(closeTimer);
  });
</script>

{#if dayCell}
  <!-- The library owns the gridcell and its state; the snippet renders what
       goes inside it, so a custom cell cannot leave its week row without a
       cell. No aria-label: it would replace whatever the snippet says. No
       `data-date` either: the grid's arrow keys focus the first `[data-date]`
       they find, and this wrapper is not focusable. -->
  <div
    role="gridcell"
    aria-selected={isSelected || undefined}
    aria-disabled={isDisabled || undefined}
    aria-current={isToday ? 'date' : undefined}
    data-drop-target={ctx.draggable ? toIso(date) : undefined}
  >
    {@render dayCell({
      date,
      events,
      isToday,
      isSelected,
      isDisabled,
      isOutsideMonth,
      isFocused
    })}
  </div>
{:else if isOutsideMonth && !ctx.showOutsideDays}
  <div class={daySlot('day')} role="gridcell" aria-hidden="true"></div>
{:else}
  <!-- A closed day is `aria-disabled`, not a disabled button: a browser does not
       focus a `<button disabled>`, and the arrow keys land on a day that
       `isDateDisabled` closes. Its clicks reach `selectDate` and
       `handleDblClick`, which refuse it. A disabled calendar keeps every day out
       of focus, because focusing a spill day moves the month. -->
  <button
    bind:this={buttonEl}
    type="button"
    class={daySlot('day')}
    role="gridcell"
    tabindex={isFocused ? 0 : -1}
    aria-label={ariaLabel}
    aria-selected={isSelected || undefined}
    aria-disabled={isDisabled || undefined}
    aria-current={isToday ? 'date' : undefined}
    data-state={dayState}
    data-date={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`}
    data-drop-target={ctx.draggable ? toIso(date) : undefined}
    title={showPopoverEnabled ? undefined : eventTooltip}
    disabled={ctx.disabled}
    onmousedown={handleMouseDown}
    onclick={handleClick}
    ondblclick={handleDblClick}
    onmouseenter={handleMouseEnter}
    onmouseleave={handleMouseLeave}
    onfocus={handleFocus}
    onblur={handleBlur}
  >
    <span class={daySlot('dayNumber')}>
      {date.getDate()}
    </span>
    {#if hasEvents && dayState !== 'outsideMonth'}
      <div class={daySlot('dotContainer')}>
        {#each visibleDots as event, i (dotKeys[i])}
          {const category = $derived(
            event.categoryId ? ctx.getCategoryById(event.categoryId) : undefined
          )}
          <span
            class={daySlot('dot')}
            style={category?.color
              ? `background-color: ${category.color}`
              : 'background-color: var(--color-text-tertiary)'}
          ></span>
        {/each}
      </div>
    {/if}
  </button>

  {#if showPopoverEnabled && popoverOpen && buttonEl}
    <Popover
      triggerElement={buttonEl}
      bind:open={popoverOpen}
      autoTrigger={false}
      placement="top"
      offsetDistance={8}
      size="sm"
      onmouseenter={cancelClosePopover}
      onmouseleave={scheduleClosePopover}
    >
      <div bind:this={popoverBody} onfocusout={handlePopoverFocusout}>
        <CalendarEventPopover {events} {onEventClick} />
      </div>
    </Popover>
  {/if}
{/if}
