<!-- biome-ignore-all lint/a11y/useSemanticElements lint/a11y/useFocusableInteractive: an ARIA grid on div/span by design, laid out as a CSS grid that table elements would turn into table layout; focus moves inside the grid (APG grid pattern), so its rows, headers and cells take no tabindex of their own -->
<script lang="ts">
  import { fly } from 'svelte/transition';
  import { useBlocksI18n } from '#lib';
  import { formatMonthShort, getMonthGrid, isSameDay } from '#lib/date/index.js';
  import { swipeable } from '#lib/utils/swipeable.js';
  import { createSlotHelper, getCalendarContext } from './calendar.context';

  const bt = useBlocksI18n();

  interface CalendarYearGridInternalProps {
    class?: string;
  }

  let { class: className = '' }: CalendarYearGridInternalProps = $props();

  const ctx = getCalendarContext();
  const slot = createSlotHelper(ctx);

  // The months in rows of three: ArrowUp/ArrowDown below step by three, so the
  // grid's rows are the rows the keys move between.
  const MONTHS_PER_ROW = 3;

  const miniMonths = $derived(
    ctx.yearMonths.map(({ month, year }) => ({
      month,
      year,
      label: formatMonthShort(month, ctx.locale),
      grid: getMonthGrid(year, month, ctx.weekStartsOn),
      // The current-month ring is the year view's today marker, so it follows
      // `highlightToday` like the day pills below — otherwise switching the
      // marker off in month/week view still leaves the year view shouting.
      isCurrent:
        ctx.highlightToday && month === ctx.today.getMonth() && year === ctx.today.getFullYear(),
      isDisplayed: month === ctx.displayedMonth && year === ctx.displayedYear
    }))
  );

  const monthRows = $derived(
    Array.from({ length: Math.ceil(miniMonths.length / MONTHS_PER_ROW) }, (_, r) =>
      miniMonths.slice(r * MONTHS_PER_ROW, (r + 1) * MONTHS_PER_ROW)
    )
  );

  function handleMonthClick(month: number) {
    ctx.goToMonth(month, ctx.displayedYear);
    ctx.setView('month');
  }

  function handleKeydown(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    const buttons = Array.from(
      (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[data-month]')
    );
    const currentIdx = buttons.indexOf(target);
    if (currentIdx < 0) return;

    let nextIdx: number;

    switch (e.key) {
      case 'ArrowRight':
        nextIdx = Math.min(currentIdx + 1, buttons.length - 1);
        break;
      case 'ArrowLeft':
        nextIdx = Math.max(currentIdx - 1, 0);
        break;
      case 'ArrowDown':
        nextIdx = Math.min(currentIdx + MONTHS_PER_ROW, buttons.length - 1);
        break;
      case 'ArrowUp':
        nextIdx = Math.max(currentIdx - MONTHS_PER_ROW, 0);
        break;
      case 'Home':
        nextIdx = 0;
        break;
      case 'End':
        nextIdx = buttons.length - 1;
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        handleMonthClick(currentIdx);
        return;
      default:
        return;
    }

    if (nextIdx !== currentIdx) {
      e.preventDefault();
      buttons[nextIdx]?.focus();
    }
  }
</script>

<div
  class={slot('yearGrid', className)}
  role="grid"
  tabindex={0}
  aria-label={bt('calendar.yearView')}
  onkeydown={handleKeydown}
  style="overflow: hidden;"
  {@attach swipeable({
    // Direction-gated like the header arrows (the DateGridScaffold pattern): a
    // swipe at the bound is inert — no navDirection flip, no clamped no-op
    // emit. In year view the gate is month-granular (the controller maps year
    // onto month bounds): whenever it blocks, the year step would have clamped
    // back onto the displayed month/year anyway — never a real change.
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
    {#key ctx.displayedYear}
      <div
        in:fly={ctx.shouldAnimate && ctx.navDirection
          ? { x: ctx.navDirection === 'forward' ? 40 : -40, duration: 200 }
          : { duration: 0 }}
        out:fly={ctx.shouldAnimate && ctx.navDirection
          ? { x: ctx.navDirection === 'forward' ? -40 : 40, duration: 150 }
          : { duration: 0 }}
      >
        {#each monthRows as row (row[0].month)}
          <div class="grid grid-cols-3" role="row">
            {#each row as mini (mini.month)}
              {@render monthCell(mini)}
            {/each}
          </div>
        {/each}
      </div>
    {/key}
  </div>
</div>

{#snippet monthCell(mini: (typeof miniMonths)[number])}
  <!-- Only the month name is the button: an accessible name has to contain all of
       its control's visible text (WCAG 2.5.3), and the day numbers are not "Jan 2026".
       The button's ::after spans the tile, so the whole tile still takes the click;
       `relative` and `after:` sit outside the slots so an unstyled tile keeps it. -->
  <div
    role="gridcell"
    class="relative {slot('yearMonth')} {mini.isCurrent
      ? 'bg-primary-subtle ring-primary ring-1'
      : ''}"
  >
    <button
      type="button"
      class="after:absolute after:inset-0 {slot('yearMonthTitle')} {mini.isCurrent
        ? 'text-primary-text font-bold'
        : ''}"
      data-month={mini.month}
      onclick={() => handleMonthClick(mini.month)}
      aria-label="{mini.label} {ctx.displayedYear}">{mini.label}</button
    >
    <div class="grid w-full grid-cols-7 gap-px" aria-hidden="true">
      {#each mini.grid.flat() as date (date.toISOString())}
        {const inMonth = $derived(date.getMonth() === mini.month)}
        {const events = $derived(ctx.getEventsForDate(date))}
        {const hasEvents = $derived(events.length > 0)}
        {const markToday = $derived(isSameDay(date, ctx.today) && ctx.highlightToday)}
        <span
          class="{slot('yearMiniDay')}
          {!inMonth ? 'invisible' : ''}
          {hasEvents && inMonth ? 'text-text-primary bg-primary-subtle/30 font-bold' : ''}
          {markToday && inMonth ? 'bg-primary text-text-on-primary rounded-full' : ''}"
        >
          {#if inMonth}
            {date.getDate()}
            {#if hasEvents && !markToday}
              <span
                class="{slot('yearMiniDot')} block"
                style="background-color: var(--color-primary)"
              ></span>
            {/if}
          {/if}
        </span>
      {/each}
    </div>
  </div>
{/snippet}
