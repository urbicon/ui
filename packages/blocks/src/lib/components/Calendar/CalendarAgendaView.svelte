<script lang="ts">
  import type { Snippet } from 'svelte';
  import { fly } from 'svelte/transition';
  import { useBlocksI18n } from '#lib';
  import { formatDate, toIso } from '#lib/date/index.js';
  import { swipeable } from '#lib/utils/swipeable.js';
  import CalendarEventRenderer from './CalendarEventRenderer.svelte';
  import { createSlotHelper, getCalendarContext } from './calendar.context';
  import type { CalendarEvent, EventDayInfo, EventItemContext } from './calendar.types';

  const bt = useBlocksI18n();

  interface CalendarAgendaViewInternalProps {
    eventItem?: Snippet<[EventItemContext]>;
    onEventClick?: (event: CalendarEvent) => void;
    class?: string;
  }

  let {
    eventItem,
    onEventClick,
    class: className = ''
  }: CalendarAgendaViewInternalProps = $props();

  const ctx = getCalendarContext();
  const slot = createSlotHelper(ctx);

  // The days with events inside the agenda's window. The window itself comes
  // from the context (`agendaDays` days from the reference date) rather than
  // being recomputed here — the header names the same window in its title.
  const agendaEntries = $derived.by(() => {
    const { start, days } = ctx.agendaWindow;
    const entries: Array<{
      date: Date;
      dateLabel: string;
      isToday: boolean;
      events: EventDayInfo[];
    }> = [];

    for (let i = 0; i < days; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      const dayEvents = ctx.getEventsWithDayInfo(d);
      if (dayEvents.length === 0) continue;

      entries.push({
        date: d,
        dateLabel: formatDate(d, ctx.locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric'
        }),
        // Styling-only flag (the agenda has no aria-current — the day label is a
        // div, and the group is named by `aria-label`), so it folds in
        // highlightToday directly.
        isToday: ctx.highlightToday && ctx.isDateToday(d),
        events: dayEvents
      });
    }

    return entries;
  });

  // Keyed on the window's first day: one enter/exit transition per navigation
  // step, whether or not the step crossed a month boundary.
  const agendaKey = $derived(toIso(ctx.agendaWindow.start));

  function handleKeydown(e: KeyboardEvent) {
    // Direction-gated like the swipes and header arrows (the DateGridScaffold
    // pattern): an arrow key at the window's bound is inert — no navDirection
    // flip, no clamped no-op `onNavigate` emit. Disabled calendars ignore keys.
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
  class={slot('agendaView', className)}
  role="region"
  tabindex={0}
  aria-label={bt('calendar.agendaView')}
  onkeydown={handleKeydown}
  {@attach swipeable({
    // Direction-gated like the header arrows (the DateGridScaffold pattern): a
    // swipe at the window's bound is inert — no navDirection flip, no no-op emit.
    onSwipeLeft: () => {
      if (ctx.canGoForward) ctx.navigate(1);
    },
    onSwipeRight: () => {
      if (ctx.canGoBack) ctx.navigate(-1);
    },
    enabled: ctx.swipeable && !ctx.disabled
  })}
  style="overflow: hidden;"
>
  <div class="grid [&>*]:col-start-1 [&>*]:row-start-1">
    {#key agendaKey}
      <div
        in:fly={ctx.shouldAnimate && ctx.navDirection
          ? { x: ctx.navDirection === 'forward' ? 40 : -40, duration: 200 }
          : { duration: 0 }}
        out:fly={ctx.shouldAnimate && ctx.navDirection
          ? { x: ctx.navDirection === 'forward' ? -40 : 40, duration: 150 }
          : { duration: 0 }}
      >
        {#if agendaEntries.length === 0}
          <div class={slot('empty')}>{bt('calendar.noEvents')}</div>
        {:else}
          {#each agendaEntries as entry (toIso(entry.date))}
            {const eventKeys = $derived(ctx.getEventKeys(entry.events.map((info) => info.event)))}
            <!-- The day label is a styled div, not a heading, so the region has
                 nothing to point `aria-labelledby` at — labelled directly, or a
                 screen reader announces one unnamed region per day. -->
            <section
              class={slot('agendaDayGroup')}
              aria-label={entry.dateLabel}
              data-drop-target={ctx.draggable ? toIso(entry.date) : undefined}
            >
              <div
                class="{slot('agendaDayHeader')} {entry.isToday
                  ? 'text-primary-text font-bold'
                  : ''}"
              >
                {entry.dateLabel}
              </div>
              <div class={slot('agendaEventList')}>
                {#each entry.events as info, i (eventKeys[i])}
                  <CalendarEventRenderer {info} {eventItem} {onEventClick} />
                {/each}
              </div>
            </section>
          {/each}
        {/if}
      </div>
    {/key}
  </div>
</div>
