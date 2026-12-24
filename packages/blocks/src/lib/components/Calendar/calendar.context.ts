import { keepEachKeys } from '#lib/internal/keep-each-keys.svelte.js';
import { createOptionalContext } from '#lib/utils/optional-context.js';
import { resolveClassChain } from '#lib/utils/variants.js';
import type {
  CalendarEvent,
  CalendarViewMode,
  DateCategory,
  DateRange,
  EventDayInfo
} from './calendar.types';
import type { CalendarSlotName } from './index';

export interface CalendarContext {
  // Navigation
  readonly displayedMonth: number;
  readonly displayedYear: number;
  readonly displayedDate: Date;
  /**
   * The agenda view's window: `agendaDays` days starting at the reference date,
   * both ends inclusive, plus the resolved day count — `agendaDays` when it is a
   * whole number in 1–366, the default (30) otherwise. Derived once by `Calendar`
   * and read by the list *and* the header, so the days the agenda lists and the
   * days its title names cannot drift apart. Present in every view — only the
   * agenda reads it.
   */
  readonly agendaWindow: { start: Date; end: Date; days: number };
  readonly today: Date;

  // View
  readonly view: CalendarViewMode;
  readonly views: CalendarViewMode[];

  // Selection
  readonly selectionMode: 'single' | 'range' | 'multiple';
  readonly selectedDate: Date | null;
  readonly selectedDates: Date[];
  readonly selectedRange: DateRange | null;

  // Events
  readonly categories: DateCategory[];
  /** The events of one day, recurring ones included. Any day, on screen or not. */
  getEventsForDate: (date: Date) => CalendarEvent[];
  getEventsWithDayInfo: (date: Date) => EventDayInfo[];
  /** The events that touch any day from `start` to `end`, both inclusive. */
  getEventsBetween: (start: Date, end: Date) => CalendarEvent[];
  /**
   * The `{#each}` keys of a list of events, no two alike: an `id` can stand on
   * several events. An event keeps its key when the list or `events` changes.
   */
  getEventKeys: (events: readonly CalendarEvent[]) => string[];
  getCategoryById: (id: string) => DateCategory | undefined;

  // Styling
  readonly size: 'sm' | 'md' | 'lg';
  readonly variant: 'default' | 'bordered' | 'ghost';
  readonly locale: string;
  readonly weekStartsOn: number;
  readonly showWeekNumbers: boolean;
  readonly showOutsideDays: boolean;
  readonly fixedWeeks: boolean;
  /**
   * Whether today gets its visual marker. Every view draws today itself — the
   * month cell through the `dayState` variant, the week/year/agenda/mini
   * headers through inline classes — so the flag lives here rather than being
   * threaded prop-by-prop; that is what keeps the five paths in step. Read it
   * for *styling only*: `aria-current="date"` stays unconditional.
   */
  readonly highlightToday: boolean;
  readonly disabled: boolean;

  // Navigation constraints
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  readonly canGoToToday: boolean;

  // Computed
  readonly grid: Date[][];
  readonly weekdays: string[];
  readonly headerTitle: string;
  readonly weekDates: Date[];
  readonly yearMonths: { month: number; year: number }[];

  // Focused date (for keyboard nav)
  readonly focusedDate: Date;

  // Hovered date (for range preview)
  readonly hoveredDate: Date | null;

  // Actions – view-specific navigation
  navigate: (delta: number) => void;
  navigateMonth: (delta: number) => void;
  navigateWeek: (delta: number) => void;
  navigateDay: (delta: number) => void;
  navigateYear: (delta: number) => void;
  goToToday: () => void;
  selectDate: (date: Date) => void;
  setFocusedDate: (date: Date) => void;
  /** Move the roving focus by whole days (keyboard arrows / page keys). */
  moveFocus: (deltaDays: number) => void;
  setHoveredDate: (date: Date | null) => void;
  setView: (view: CalendarViewMode) => void;
  /** Navigate to a specific month (used by year grid drill-down). */
  goToMonth: (month: number, year: number) => void;
  /** Jump the reference date to a specific day, clamped to [minDate, maxDate]
   * (mini-calendar drill-down into week/day view). */
  goToDate: (date: Date) => void;

  // Date queries
  isDateDisabled: (date: Date) => boolean;
  isDateSelected: (date: Date) => boolean;
  isDateToday: (date: Date) => boolean;
  isDateInRange: (date: Date) => boolean;
  isDateRangeStart: (date: Date) => boolean;
  isDateRangeEnd: (date: Date) => boolean;
  isDateInPreviewRange: (date: Date) => boolean;
  isDateInMonth: (date: Date) => boolean;

  // Animation
  readonly navDirection: 'forward' | 'backward' | null;
  readonly shouldAnimate: boolean;
  readonly swipeable: boolean;

  // Time grid
  readonly timeGridStartHour: number;
  readonly timeGridEndHour: number;
  readonly timeGridInterval: 30 | 60;
  /** Resolved pixel height of one hour row — the `timeGridHourHeight` prop, or
   * the `size`-derived default when it is unset. Always a number, so the grid
   * never re-derives the fallback. */
  readonly timeGridHourHeight: number;

  // Event popover
  readonly eventPopover: boolean;

  // Event creation
  onDateCreate?: (date: Date, view: CalendarViewMode) => void;
  onTimeSlotCreate?: (start: Date, end: Date) => void;

  // Mini calendar
  readonly showMiniCalendar: boolean;
  readonly miniCalendarPosition: 'left' | 'right';

  // Drag & drop
  readonly draggable: boolean;
  onEventMove?: (event: CalendarEvent, newStart: Date, newEnd: Date) => void;

  // Resize
  readonly resizable: boolean;
  onEventResize?: (event: CalendarEvent, newEnd: Date) => void;

  // Styling helpers
  readonly unstyled: boolean;
  readonly slotClasses: Partial<Record<CalendarSlotName, string>>;
  readonly styles: ReturnType<typeof import('./calendar.variants').calendarVariants>;
}

// Use the optional helper so the wrapper below can throw its own
// descriptive error instead of Svelte's generic missing_context.
const [getCalendarContextRaw, setCalendarContext] = createOptionalContext<CalendarContext>();

export { setCalendarContext };

export function getCalendarContext(): CalendarContext {
  const ctx = getCalendarContextRaw();
  if (!ctx) {
    throw new Error('Calendar sub-components must be used inside a <Calendar> parent.');
  }
  return ctx;
}

/** The keys of a list of events, and what recognises one after a reload. */
export function keepEventKeys(events: () => readonly CalendarEvent[]): () => string[] {
  return keepEachKeys(
    events,
    (event) => event.id,
    (event) => `${+event.start} ${event.end && +event.end} ${event.title}`
  );
}

/**
 * Create a slot-class helper bound to a CalendarContext.
 * Replaces the 15x-duplicated `slot()` pattern in sub-components.
 */
export function createSlotHelper(ctx: CalendarContext) {
  // `extra` carries consumer classes only. It is the last rung of the chain,
  // so a library class put here would beat the consumer's own `slotClasses`
  // entry in a shared bucket — it belongs in a variants axis instead.
  return (key: CalendarSlotName, extra?: string) => {
    const overrides = resolveClassChain(ctx.slotClasses?.[key], extra);
    if (ctx.unstyled) return overrides;
    const styleFn = (ctx.styles as Record<string, (opts?: { class?: string }) => string>)[key];
    return styleFn?.({ class: overrides }) ?? overrides;
  };
}
