<script lang="ts">
  import { fly } from 'svelte/transition';
  import { useBlocksI18n } from '#lib';
  import { formatDateFull, toIso } from '#lib/date/index.js';
  import { Badge } from '#lib/primitives/Badge/index.js';
  import { swipeable } from '#lib/utils/swipeable.js';
  import CalendarEventRenderer from './CalendarEventRenderer.svelte';
  import CalendarTimeGrid from './CalendarTimeGrid.svelte';
  import { createSlotHelper, getCalendarContext } from './calendar.context';
  import { isAboveHours } from './calendar.engine';
  import type { CalendarEvent } from './calendar.types';

  const bt = useBlocksI18n();

  interface CalendarDayViewInternalProps {
    onEventClick?: (event: CalendarEvent) => void;
    class?: string;
  }

  let { onEventClick, class: className = '' }: CalendarDayViewInternalProps = $props();

  const ctx = getCalendarContext();
  const slot = createSlotHelper(ctx);

  const displayedDate = $derived(ctx.displayedDate);
  const eventsWithInfo = $derived(ctx.getEventsWithDayInfo(displayedDate));
  const dateLabel = $derived(formatDateFull(displayedDate, ctx.locale));
  const dayKey = $derived(toIso(displayedDate));

  // No custom `eventItem` reaches the hour grid: the renderer is called without
  // it and falls through to CalendarEventItem. The all-day band is this view's
  // own element, unlike the week view where the grid renders it.
  // It also takes what happens outside the hours shown; the row says when.
  const allDayEvents = $derived(
    eventsWithInfo.filter((info) =>
      isAboveHours(info.event, displayedDate, ctx.timeGridStartHour, ctx.timeGridEndHour)
    )
  );
  const allDayKeys = $derived(ctx.getEventKeys(allDayEvents.map((info) => info.event)));
  const totalEventCount = $derived(eventsWithInfo.length);

  function handleKeydown(e: KeyboardEvent) {
    // Direction-gated like the swipes and header arrows (the DateGridScaffold
    // pattern): an arrow key at the bound is inert — no navDirection flip, no
    // clamped no-op onDayChange emit. Disabled calendars ignore keys entirely.
    if (ctx.disabled) return;
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        if (ctx.canGoBack) ctx.navigate(-1);
        break;
      case 'ArrowRight':
        e.preventDefault();
        if (ctx.canGoForward) ctx.navigate(1);
        break;
    }
  }
</script>

<!-- A landmark that doubles as a keyboard widget: it takes focus so the arrow keys move
     the view, but it has no widget role, so screen-reader browse mode does not pass the
     arrows through. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<!-- biome-ignore lint/a11y/useSemanticElements: tests and consumers select `[role="region"]`; a section would drop that attribute or repeat it as a redundant role -->
<div
  class={slot('dayView', className)}
  style="overflow: hidden;"
  role="region"
  tabindex={0}
  aria-label={dateLabel}
  onkeydown={handleKeydown}
  {@attach swipeable({
    // Direction-gated like the header arrows (the DateGridScaffold pattern): a
    // swipe at the bound is inert — no navDirection flip, no clamped no-op emit.
    onSwipeLeft: () => {
      if (ctx.canGoForward) ctx.navigate(1);
    },
    onSwipeRight: () => {
      if (ctx.canGoBack) ctx.navigate(-1);
    },
    enabled: ctx.swipeable && !ctx.disabled
  })}
>
  <div class="grid [&>*]:col-start-1 [&>*]:row-start-1">
    {#key dayKey}
      <!-- `min-w-0` for the same reason as the week's wrapper: a grid item with
           visible overflow is at least as wide as the hour grid's min-content,
           and a card narrower than the gutter plus one day-column minimum would
           otherwise clip instead of scroll. One column, so it takes a much
           narrower card than the week's seven to reach it. -->
      <div
        class="min-w-0"
        in:fly={ctx.shouldAnimate && ctx.navDirection
          ? { x: ctx.navDirection === 'forward' ? 40 : -40, duration: 200 }
          : { duration: 0 }}
        out:fly={ctx.shouldAnimate && ctx.navDirection
          ? { x: ctx.navDirection === 'forward' ? -40 : 40, duration: 150 }
          : { duration: 0 }}
      >
        <div class="{slot('dayViewHeader')} flex items-center gap-2">
          {dateLabel}
          {#if totalEventCount > 0}
            <Badge variant="soft" intent="primary" size="xs" counter>
              {totalEventCount}
            </Badge>
          {/if}
        </div>

        <!-- All-day events, and those outside the hours -->
        {#if allDayEvents.length > 0}
          <div class={slot('allDayArea')}>
            <div class="flex flex-col gap-1">
              {#each allDayEvents as info, i (allDayKeys[i])}
                <CalendarEventRenderer {info} {onEventClick} />
              {/each}
            </div>
          </div>
        {/if}

        <!-- Time grid -->
        <CalendarTimeGrid dates={[displayedDate]} {onEventClick} />

        {#if totalEventCount === 0}
          <div class={slot('empty')}>{bt('calendar.noEvents')}</div>
        {/if}
      </div>
    {/key}
  </div>
</div>
