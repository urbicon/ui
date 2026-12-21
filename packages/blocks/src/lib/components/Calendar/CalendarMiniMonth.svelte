<!-- biome-ignore-all lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: an ARIA grid on div/span by design, laid out as a CSS grid that table elements would turn into table layout; focus moves inside the grid (APG grid pattern), so its rows, headers and cells take no tabindex of their own -->
<script lang="ts">
  import { useBlocksI18n } from '#lib';
  import {
    formatDateFull,
    formatMonthYear,
    getMonthGrid,
    getWeekdayNames,
    isSameDay
  } from '#lib/date/index.js';
  // internal core, not the public component — keeps the public-to-public import graph clean (see internal/core/)
  import CoreIconButton from '#lib/internal/core/CoreIconButton.svelte';
  import { createSlotHelper, getCalendarContext } from './calendar.context';

  const bt = useBlocksI18n();

  interface CalendarMiniMonthInternalProps {
    class?: string;
  }

  let { class: className = '' }: CalendarMiniMonthInternalProps = $props();

  const ctx = getCalendarContext();
  const slot = createSlotHelper(ctx);

  // Own navigation state — starts synced with main calendar
  let miniMonth = $state(ctx.displayedMonth);
  let miniYear = $state(ctx.displayedYear);

  // Sync with main calendar's displayed month/year when they change
  $effect(() => {
    miniMonth = ctx.displayedMonth;
    miniYear = ctx.displayedYear;
  });

  const miniGrid = $derived(getMonthGrid(miniYear, miniMonth, ctx.weekStartsOn));
  const miniTitle = $derived(formatMonthYear(miniYear, miniMonth, ctx.locale));
  const weekdayNames = $derived(getWeekdayNames(ctx.locale, ctx.weekStartsOn, 'narrow'));

  function navigateMini(delta: number) {
    let m = miniMonth + delta;
    let y = miniYear;
    if (m > 11) {
      m = 0;
      y++;
    } else if (m < 0) {
      m = 11;
      y--;
    }
    miniMonth = m;
    miniYear = y;
  }

  function handleDayClick(date: Date) {
    // The mini calendar is rendered in the week, day and agenda views only (see
    // Calendar's markup), and all three anchor on a DAY — so select the clicked
    // day and move the anchor to it. `selectDate` only updates the selection; it
    // never moves the reference date.
    //
    // The agenda used to take a month sync here instead (`goToMonth`, and only
    // when the month differed), because its list started at the 1st of the
    // displayed month. Since 2026-08-12 the window runs from the reference date,
    // which makes the clicked day the anchor here too — and the mini calendar a
    // real day picker for the agenda rather than a month switcher.
    ctx.selectDate(date);
    ctx.goToDate(date);
  }

  // Keyboard navigation for mini calendar grid
  let focusedMiniDate = $state<Date | null>(null);

  function handleMiniKeydown(e: KeyboardEvent) {
    if (!focusedMiniDate) return;
    // Keyboard-nav local computation — no $state on this Date.

    let newDate: Date | null = null;

    switch (e.key) {
      case 'ArrowRight':
        newDate = new Date(focusedMiniDate);
        newDate.setDate(focusedMiniDate.getDate() + 1);
        break;
      case 'ArrowLeft':
        newDate = new Date(focusedMiniDate);
        newDate.setDate(focusedMiniDate.getDate() - 1);
        break;
      case 'ArrowDown':
        newDate = new Date(focusedMiniDate);
        newDate.setDate(focusedMiniDate.getDate() + 7);
        break;
      case 'ArrowUp':
        newDate = new Date(focusedMiniDate);
        newDate.setDate(focusedMiniDate.getDate() - 7);
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        handleDayClick(focusedMiniDate);
        return;
      default:
        return;
    }

    if (newDate) {
      e.preventDefault();
      // Read before the frame: the browser resets `currentTarget` to null once
      // dispatch ends, so the rAF below could not find the grid through it.
      const grid = e.currentTarget as HTMLElement;
      focusedMiniDate = newDate;
      // Navigate mini calendar if month changed
      if (newDate.getMonth() !== miniMonth || newDate.getFullYear() !== miniYear) {
        miniMonth = newDate.getMonth();
        miniYear = newDate.getFullYear();
      }
      const landed = newDate;
      requestAnimationFrame(() => {
        const dateStr = `${landed.getFullYear()}-${String(landed.getMonth() + 1).padStart(2, '0')}-${String(landed.getDate()).padStart(2, '0')}`;
        const btn = grid.querySelector(`[data-mini-date="${dateStr}"]`) as HTMLElement | null;
        btn?.focus();
      });
    }
  }
</script>

<div class={slot('miniCalendar', className)}>
  <!-- Mini header. Nav buttons render on the internal CoreIconButton (was
       `<Button unstyled mint="none">`); the plumbing/slot split is documented
       on the miniCalendarNavButton slot in calendar.variants.ts. Never
       disabled, so the core's disabled plumbing is inert here. -->
  <div class={slot('miniCalendarHeader')}>
    <CoreIconButton
      class={slot('miniCalendarNavButton')}
      onclick={() => navigateMini(-1)}
      aria-label={bt('calendar.previousMonth')}
    >
      ‹
    </CoreIconButton>
    <span class={slot('miniCalendarTitle')}>{miniTitle}</span>
    <CoreIconButton
      class={slot('miniCalendarNavButton')}
      onclick={() => navigateMini(1)}
      aria-label={bt('calendar.nextMonth')}
    >
      ›
    </CoreIconButton>
  </div>

  <!-- Weekday headers — narrow names duplicate in many locales (de-DE: M, D,
       M, D, F, S, S), so the key needs the column position to stay unique. -->
  <div class="grid grid-cols-7">
    {#each weekdayNames as name, i (`${i}-${name}`)}
      <span class={slot('miniCalendarWeekday')}>{name}</span>
    {/each}
  </div>

  <!-- Day grid: one row per week, so the arrows' ±7 moves between the rows a
       screen reader reports. `tabindex="-1"` makes the grid focusable as a
       widget without adding a tab stop — that stays on the roving day button. -->
  <div role="grid" tabindex="-1" aria-label={miniTitle} onkeydown={handleMiniKeydown}>
    {#each miniGrid as week (week[0].getTime())}
      <div class="grid grid-cols-7" role="row">
        {#each week as date (date.getTime())}
          {@render miniDay(date)}
        {/each}
      </div>
    {/each}
  </div>
</div>

{#snippet miniDay(date: Date)}
  {const inMonth = $derived(date.getMonth() === miniMonth)}
  {const isToday = $derived(isSameDay(date, ctx.today))}
  {const markToday = $derived(isToday && ctx.highlightToday)}
  {const isSelected = $derived(ctx.isDateSelected(date))}
  {const hasEvents = $derived(ctx.getEventsForDate(date).length > 0)}
  {const isMiniFirstDay = $derived(isSameDay(date, miniGrid[0][0]))}
  {const isFocusedMini = $derived(focusedMiniDate ? isSameDay(date, focusedMiniDate) : false)}
  <button
    type="button"
    class="{slot('miniCalendarDay')}
      {!inMonth ? 'text-text-tertiary' : ''}
      {markToday && inMonth ? 'bg-primary text-text-on-primary' : ''}
      {isSelected && !markToday && inMonth ? 'bg-primary-subtle text-primary-text font-bold' : ''}
      {hasEvents && inMonth && !markToday && !isSelected ? 'font-bold' : ''}"
    tabindex={isFocusedMini || (!focusedMiniDate && isMiniFirstDay) ? 0 : -1}
    role="gridcell"
    aria-label={formatDateFull(date, ctx.locale)}
    aria-selected={isSelected || undefined}
    aria-current={isToday ? 'date' : undefined}
    data-mini-date={`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`}
    onclick={() => handleDayClick(date)}
    onfocus={() => {
      focusedMiniDate = date;
    }}
  >
    {date.getDate()}
    {#if hasEvents && inMonth && !markToday}
      <span class="bg-primary absolute bottom-0 left-1/2 size-1 -translate-x-1/2 rounded-full"
      ></span>
    {/if}
  </button>
{/snippet}
