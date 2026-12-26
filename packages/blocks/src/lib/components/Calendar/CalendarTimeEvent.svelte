<script lang="ts">
  import { onDestroy } from 'svelte';
  import { Popover } from '#lib/primitives/Popover/index.js';
  import CalendarEventPopover from './CalendarEventPopover.svelte';
  import { createSlotHelper, getCalendarContext } from './calendar.context';
  import { draggableEvent, resizableEvent } from './calendar.drag';
  import { getContrastTextColor } from './calendar.engine';
  import type { CalendarEvent, DateCategory } from './calendar.types';

  interface CalendarTimeEventInternalProps {
    event: CalendarEvent;
    /** The day of the column this block is drawn in, which an overnight event has two of. */
    date: Date;
    category?: DateCategory;
    top: number;
    height: number;
    column: number;
    totalColumns: number;
    onEventClick?: (event: CalendarEvent) => void;
  }

  let {
    event,
    date,
    category,
    top,
    height,
    column,
    totalColumns,
    onEventClick
  }: CalendarTimeEventInternalProps = $props();

  const ctx = getCalendarContext();
  const slot = createSlotHelper(ctx);

  const bgColor = $derived(category?.color ?? 'oklch(0.65 0.15 250)');
  const textColor = $derived(getContrastTextColor(bgColor));
  const widthPercent = $derived(100 / totalColumns);
  const leftPercent = $derived(column * widthPercent);
  // Overlap order, capped below the current-time line (z-10) and the pinned
  // head strip (z-30…50) — the day column opens no stacking context, so an
  // uncapped column index would eventually paint an event over the weekday
  // buttons. Past the cap the ties resolve by DOM order, which is the same
  // later-column-on-top the index expressed.
  const stackIndex = $derived(Math.min(column + 1, 9));
  const isDraggable = $derived(ctx.draggable);
  const isResizable = $derived(ctx.resizable);

  let eventEl: HTMLButtonElement | undefined = $state();
  /** While the event is resized; the height for its times comes back with the end of that. */
  let resizedHeight = $state<number>();

  // --- Event popover state ---
  const showPopoverEnabled = $derived(ctx.eventPopover);
  let popoverOpen = $state(false);
  let hoverTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;

  function openPopover() {
    clearTimeout(closeTimer);
    hoverTimer = setTimeout(() => {
      popoverOpen = true;
    }, 300);
  }

  function scheduleClosePopover() {
    clearTimeout(hoverTimer);
    closeTimer = setTimeout(() => {
      popoverOpen = false;
    }, 150);
  }

  function cancelClosePopover() {
    clearTimeout(closeTimer);
  }

  function handleMouseEnter() {
    if (showPopoverEnabled) openPopover();
  }

  function handleMouseLeave() {
    if (showPopoverEnabled) scheduleClosePopover();
  }

  function handleFocus() {
    if (showPopoverEnabled) {
      clearTimeout(closeTimer);
      popoverOpen = true;
    }
  }

  function handleBlur() {
    if (showPopoverEnabled) scheduleClosePopover();
  }

  onDestroy(() => {
    clearTimeout(hoverTimer);
    clearTimeout(closeTimer);
  });

  const drag = draggableEvent({ event: () => event, day: () => date, calendar: ctx });
  const resize = resizableEvent(() => ({
    event,
    date,
    startHour: ctx.timeGridStartHour,
    endHour: ctx.timeGridEndHour,
    onResize: (px) => (resizedHeight = px),
    onResizeEnd: (resized, newEnd) => ctx.onEventResize?.(resized, newEnd)
  }));
</script>

<button
  bind:this={eventEl}
  type="button"
  class="{slot('timeEvent')} {isDraggable ? 'touch-none' : onEventClick ? 'cursor-pointer' : ''}"
  style="
    top: {top}%;
    height: {resizedHeight === undefined ? `${height}%` : `${resizedHeight}px`};
    left: {leftPercent}%;
    width: calc({widthPercent}% - 2px);
    background-color: {bgColor};
    color: {textColor};
    z-index: {stackIndex};
  "
  title={showPopoverEnabled ? undefined : event.title}
  onclick={() => onEventClick?.(event)}
  onmouseenter={handleMouseEnter}
  onmouseleave={handleMouseLeave}
  onfocus={handleFocus}
  onblur={handleBlur}
  {@attach isDraggable && drag}
>
  <span class="block truncate font-medium">{event.title}</span>
  {#if event.description && height > 5}
    <span class="block truncate opacity-80">{event.description}</span>
  {/if}

  {#if isResizable}
    <div
      class="absolute right-0 bottom-0 left-0 h-1.5 cursor-row-resize touch-none rounded-b-md hover:bg-white/30"
      {@attach resize}
    ></div>
  {/if}
</button>

{#if showPopoverEnabled && popoverOpen && eventEl}
  <Popover
    triggerElement={eventEl}
    bind:open={popoverOpen}
    autoTrigger={false}
    placement="top"
    offsetDistance={8}
    size="sm"
    onmouseenter={cancelClosePopover}
    onmouseleave={scheduleClosePopover}
  >
    <CalendarEventPopover events={[event]} {onEventClick} />
  </Popover>
{/if}
