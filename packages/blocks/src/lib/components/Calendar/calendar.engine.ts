/**
 * Event-layout, recurrence and navigation logic for the Calendar component.
 *
 * Pure date geometry (grids, week numbers, ranges, comparison, formatting)
 * lives in the Svelte-free `#lib/date/index.js` layer and is imported from there. This
 * module keeps only the Calendar-specific concerns: which days an event covers,
 * positioning timed and multi-day events, expanding recurrence rules and
 * time-slot generation. No Svelte dependencies — fully testable in isolation.
 *
 * Days are counted and clock times are read off the clock; neither is measured in
 * elapsed milliseconds. The two agree except across a clock change, where a day
 * has 23 or 25 hours.
 */

import {
  DAY_MS,
  dayFromNumber,
  dayNumber,
  daysBetween,
  isSameDay,
  lastDayBefore,
  stripTime
} from '#lib/date/compare.js';
import { packSpans } from '#lib/internal/date-grid/pack-spans.js';
import { eachKeys } from '#lib/internal/each-keys.js';
import type {
  CalendarEvent,
  MultiDayBarSegment,
  PositionedEvent,
  RecurrenceRule,
  TimeSlot
} from './calendar.types';

/** What decides when an event happens. */
type EventTimes = Pick<CalendarEvent, 'start' | 'end' | 'allDay'>;

/** Where an event goes; `end` stays `undefined` for an event without one. */
type MovedEvent = { start: Date; end: Date | undefined };

/**
 * An event's `end` when it lies after the `start`, `undefined` when it says
 * nothing: not set, no later than the `start`, or no valid date. Every reader takes
 * the end from here, so such an event looks the same in all of them: like one
 * without an `end`.
 */
export function getEventEnd({ start, end }: EventTimes): Date | undefined {
  return end && end > start ? end : undefined;
}

/**
 * The first and last calendar day an event covers. An all-day event includes the
 * day its `end` falls on; a timed one that ends at 00:00 is over with the day
 * before.
 */
export function getEventDays(event: EventTimes): { first: Date; last: Date } {
  const first = stripTime(event.start);
  const end = getEventEnd(event);
  if (!end) return { first, last: first };
  return { first, last: event.allDay === false ? lastDayBefore(end) : stripTime(end) };
}

/**
 * Get day info for a multi-day event on a specific date.
 * Returns the 0-based day index, total days, and start/end flags.
 */
export function getEventDayInfo(
  event: EventTimes,
  date: Date
): { dayIndex: number; totalDays: number; isStart: boolean; isEnd: boolean } {
  const { first, last } = getEventDays(event);
  const totalDays = daysBetween(first, last) + 1;
  const dayIndex = daysBetween(first, date);

  return {
    dayIndex,
    totalDays,
    isStart: dayIndex === 0,
    isEnd: dayIndex === totalDays - 1
  };
}

/**
 * An event's start and end moved to start on `day`, for a recurring instance and
 * for a dropped event alike. It keeps its clock times and the number of days
 * between them, not its elapsed length: a 22:00–06:00 shift ends at 06:00 in the
 * night the clocks change too.
 *
 * On the day the event already starts on, both stay the very instants they were.
 * `minutes` moves a timed event on the clock as well.
 */
export function moveEventToDay(event: EventTimes, day: Date, minutes = 0): MovedEvent {
  const { start } = event;
  const end = getEventEnd(event);
  const allDay = event.allDay !== false;
  if (isSameDay(start, day) && (allDay || !minutes)) {
    return { start: new Date(start), end: event.end && new Date(end ?? start) };
  }

  const movedStart = atClockOf(start, day, allDay, minutes);
  if (!end) return { start: movedStart, end: event.end && new Date(movedStart) };

  const endDay = dayFromNumber(dayNumber(day) + daysBetween(start, end));
  const movedEnd = atClockOf(end, endDay, allDay, minutes);
  // 02:30–03:00 on the day that skips from 02:00 to 03:00: the start is read as
  // 03:30 and passes the end. The event keeps its length there.
  if (!allDay && movedEnd <= movedStart) {
    return { start: movedStart, end: new Date(movedStart.getTime() + (+end - +start)) };
  }
  return { start: movedStart, end: movedEnd };
}

/** Where a dragged event was let go. */
export interface EventDrop {
  date: Date;
  /**
   * In an hour column: how much further down than it was held, as a share of the
   * column's height. `undefined` where a drop says nothing about the time.
   */
  share: number | undefined;
}

/** What a dragged or resized event snaps to. */
export const SNAP_MINUTES = 15;

/** The hours a grid shows, `endHour` exclusive. */
interface GridHours {
  startHour: number;
  endHour: number;
}

const minutesInto = (time: Date, { startHour }: GridHours) =>
  time.getHours() * 60 + time.getMinutes() - startHour * 60;

/**
 * How far down an hour column the event starts: below 0 or from 1 on outside the
 * hours. `undefined` for an all-day event, and on any day but its first.
 */
export function startShare(event: EventTimes, day: Date, hours: GridHours): number | undefined {
  if (event.allDay !== false || !isSameDay(event.start, day)) return undefined;
  return minutesInto(event.start, hours) / ((hours.endHour - hours.startHour) * 60);
}

/**
 * The start and end of an event whose part for `day` was picked up and dropped.
 * That part lands on the day it is dropped on, so the event moves by as many days
 * as the pointer did, and in an hour column by the time as well. An event that
 * starts in the hours shown still does. `undefined` when it stays where it is.
 */
export function moveDroppedEvent(
  event: EventTimes,
  day: Date,
  drop: EventDrop,
  hours: GridHours
): MovedEvent | undefined {
  const days = daysBetween(day, drop.date);
  let minutes = 0;
  if (drop.share !== undefined && event.allDay === false) {
    const shown = (hours.endHour - hours.startHour) * 60;
    minutes = Math.round((drop.share * shown) / SNAP_MINUTES) * SNAP_MINUTES;
    if (isSameDay(event.start, day)) {
      const start = minutesInto(event.start, hours);
      const earliest = Math.min(-start, 0);
      const last = shown - SNAP_MINUTES - start;
      // One from after the hours comes into them; it is not drawn in a column.
      const latest = start < shown ? Math.max(last, 0) : last;
      minutes = Math.min(Math.max(minutes, earliest), latest);
    }
  }
  if (!days && !minutes) return undefined;
  return moveEventToDay(event, dayFromNumber(dayNumber(event.start) + days), minutes);
}

/**
 * The clock time of `time` on `day`, `minutes` later. A time the day skips is read
 * as the time after the gap, which can be the next day where the clock moves at
 * 23:00. An all-day event is its days, so it stays on this one.
 */
function atClockOf(time: Date, day: Date, allDay: boolean, minutes: number): Date {
  const at = new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    time.getHours(),
    time.getMinutes() + (allDay ? 0 : minutes),
    time.getSeconds(),
    time.getMilliseconds()
  );
  return allDay && !isSameDay(at, day) ? stripTime(day) : at;
}

/**
 * Order the events of ONE day for a list: all-day first, then timed events by
 * start; ties go to the longer event.
 *
 * The reading order of a day is a property of the day, not of the array a
 * consumer happened to build. Events generated per resource (chairs, rooms,
 * staff) arrive grouped by resource — 12:20, 12:15, 13:20, 13:15 — and the
 * list-based views rendered exactly that (#95). The time grid hid it, because
 * it positions by the hour rather than by array index.
 *
 * All-day before timed follows the convention every calendar app uses: an
 * all-day event has no hour to sort against, so it heads the day rather than
 * landing at midnight among the timed ones. `allDay` is read the way the rest
 * of the component reads it — `!== false`, since the documented default is
 * `true` and only an explicit `false` marks an event as timed.
 *
 * The tie-break repeats the stacking rule of `getMultiDayEventLayout` and
 * `resolveOverlaps` (longer first), so a day's list order matches the order the
 * same events stack in the grid. `Array.prototype.sort` is stable, so events
 * that are equal under both keys keep the order they were passed in.
 */
export function compareDayEvents(a: EventTimes, b: EventTimes): number {
  const aAllDay = a.allDay !== false;
  const bAllDay = b.allDay !== false;
  if (aAllDay !== bAllDay) return aAllDay ? -1 : 1;

  const byStart = a.start.getTime() - b.start.getTime();
  if (byStart !== 0) return byStart;

  return +(getEventEnd(b) ?? b.start) - +(getEventEnd(a) ?? a.start);
}

/**
 * Foreground colour for a consumer-supplied background. The implementation
 * moved to `#lib/internal/contrast.js` when ResourceTimeline became its second
 * caller — a timeline bar and a calendar event chip both paint a surface from a
 * `DateCategory.color` the consumer chose, and face the same question.
 * Re-exported here so Calendar's own sub-components keep importing it from the
 * engine.
 */
export { getContrastTextColor } from '#lib/internal/contrast.js';

/**
 * Compute layout segments for multi-day events in the month grid.
 * Each multi-day event is split into per-week segments with column positions.
 *
 * @param events - All events to layout
 * @param grid - The 2D date grid from getMonthGrid()
 * @param maxRows - Maximum bar rows per week before overflow (default: 3)
 * @returns Per-week array of bar segments and overflow counts
 */
export function getMultiDayEventLayout<E extends EventTimes>(
  events: E[],
  grid: Date[][],
  maxRows: number = 3
): Array<{ segments: MultiDayBarSegment<E>[]; overflow: number }> {
  const multiDay = events
    .map((event) => ({ event, ...getEventDays(event) }))
    .filter(({ first, last }) => last > first)
    // By start day, then longer events first for stable stacking.
    .sort((a, b) => +a.first - +b.first || +b.last - +a.last);

  return grid.map((week) => {
    const weekStart = stripTime(week[0]);
    const weekEnd = stripTime(week[6]);

    // Clip each event to this week's columns; the stacking itself is the shared
    // first-fit packer in internal/date-grid (ResourceTimeline packs its lane
    // bars through the same one).
    const clipped: Array<Omit<MultiDayBarSegment<E>, 'row'> & { endCol: number }> = [];

    for (const { event, first: evStart, last: evEnd } of multiDay) {
      if (evEnd < weekStart || evStart > weekEnd) continue;

      // biome-ignore-start lint/complexity/useMathMinMax: Date operands; Math.max/min return a number timestamp, daysBetween needs the Date
      const visStart = evStart < weekStart ? weekStart : evStart;
      const visEnd = evEnd > weekEnd ? weekEnd : evEnd;
      // biome-ignore-end lint/complexity/useMathMinMax: closes the range above

      const startCol = daysBetween(weekStart, visStart);
      const endCol = daysBetween(weekStart, visEnd);

      clipped.push({
        event,
        startCol,
        endCol,
        spanCols: endCol - startCol + 1,
        isFirstSegment: evStart.getTime() >= weekStart.getTime(),
        isLastSegment: evEnd.getTime() <= weekEnd.getTime()
      });
    }

    const { packed, overflow } = packSpans(
      clipped,
      7,
      (seg) => ({ startCol: seg.startCol, endCol: seg.endCol }),
      maxRows
    );

    return {
      segments: packed.map(({ span, row }) => ({
        event: span.event,
        startCol: span.startCol,
        spanCols: span.spanCols,
        isFirstSegment: span.isFirstSegment,
        isLastSegment: span.isLastSegment,
        row
      })),
      overflow
    };
  });
}

/**
 * Generate time slots for a time grid.
 *
 * @param startHour - First visible hour (0-23)
 * @param endHour - Last visible hour, exclusive (1-24)
 * @param interval - Slot interval in minutes (30 or 60)
 * @returns Array of TimeSlot objects
 */
export function generateTimeSlots(
  startHour: number,
  endHour: number,
  interval: 30 | 60 = 60
): TimeSlot[] {
  const slots: TimeSlot[] = [];
  for (let hour = startHour; hour < endHour; hour++) {
    slots.push({
      hour,
      minute: 0,
      label: `${String(hour).padStart(2, '0')}:00`
    });
    if (interval === 30) {
      slots.push({
        hour,
        minute: 30,
        label: `${String(hour).padStart(2, '0')}:30`
      });
    }
  }
  return slots;
}

const MINUTES_PER_DAY = 24 * 60;

/** The clock time of `time` in minutes since 00:00. */
const clockMinutes = (time: Date): number =>
  time.getHours() * 60 +
  time.getMinutes() +
  time.getSeconds() / 60 +
  time.getMilliseconds() / 60_000;

/**
 * The part of a timed event that `forDate`'s hour column shows, in minutes from its
 * top; `undefined` when the event lies outside `startHour`…`endHour` on that day.
 */
function minutesShown(
  event: CalendarEvent,
  forDate: Date,
  startHour: number,
  endHour: number
): { from: number; to: number } | undefined {
  const day = stripTime(forDate);
  const { first, last } = getEventDays(event);
  if (day < first || day > last) return undefined;

  const end = getEventEnd(event);
  const startMins = first < day ? 0 : clockMinutes(event.start);
  let endMins: number;
  if (!end) {
    endMins = startMins + 60; // no end: one hour
  } else if (stripTime(end) > day) {
    endMins = MINUTES_PER_DAY; // runs on, or ends at the midnight that closes this day
  } else {
    endMins = clockMinutes(end);
    // The hour an autumn night has twice: from its first pass to its second an
    // event can end at an earlier clock time than it starts.
    if (endMins <= startMins) {
      const startsAt = Math.max(event.start.getTime(), day.getTime());
      endMins = startMins + (end.getTime() - startsAt) / 60_000;
    }
  }

  const from = Math.max(startMins - startHour * 60, 0);
  const to = Math.min(endMins, endHour * 60) - startHour * 60;
  return to > from ? { from, to } : undefined;
}

/**
 * Whether the week and day views draw the event in the strip above the hours: an
 * all-day event, and one that `date`'s hour column has no part of.
 */
export function isAboveHours(
  event: CalendarEvent,
  date: Date,
  startHour: number,
  endHour: number
): boolean {
  return event.allDay !== false || !minutesShown(event, date, startHour, endHour);
}

/**
 * Position timed events within a time grid for a single day.
 * Calculates top/height as percentages and resolves overlapping columns
 * via a sweep-line algorithm for O(n log n) performance.
 *
 * Placed by the clock, because the grid's rows are clock hours: minutes counted
 * from midnight are an hour off for the rest of a day whose clock moves.
 *
 * @param events - Timed events for a single day
 * @param forDate - The specific day being rendered
 * @param startHour - First visible hour
 * @param endHour - Last visible hour (exclusive)
 * @returns Array of positioned events with layout info
 */
export function positionEvents(
  events: CalendarEvent[],
  forDate: Date,
  startHour: number,
  endHour: number
): PositionedEvent[] {
  const totalMinutes = (endHour - startHour) * 60;
  const positioned: PositionedEvent[] = [];

  for (const event of events) {
    const shown = minutesShown(event, forDate, startHour, endHour);
    if (!shown) continue;

    positioned.push({
      event,
      top: (shown.from / totalMinutes) * 100,
      height: Math.max(((shown.to - shown.from) / totalMinutes) * 100, 2),
      column: 0,
      totalColumns: 1
    });
  }

  resolveOverlaps(positioned);
  return positioned;
}

/**
 * Resolve overlapping events by assigning column indices via sweep-line.
 * Mutates the input array in place.
 */
function resolveOverlaps(events: PositionedEvent[]): void {
  if (events.length <= 1) return;

  // Sort by top, then longer events first for stable stacking
  events.sort((a, b) => a.top - b.top || b.height - a.height);

  // Find connected overlap groups
  const groups: PositionedEvent[][] = [];
  let group: PositionedEvent[] = [events[0]];
  let groupBottom = events[0].top + events[0].height;

  for (let i = 1; i < events.length; i++) {
    const ev = events[i];
    if (ev.top < groupBottom - 0.01) {
      group.push(ev);
      groupBottom = Math.max(groupBottom, ev.top + ev.height);
    } else {
      groups.push(group);
      group = [ev];
      groupBottom = ev.top + ev.height;
    }
  }
  groups.push(group);

  // Assign columns within each group
  for (const g of groups) {
    if (g.length === 1) continue;

    const columns: PositionedEvent[][] = [];
    for (const ev of g) {
      let placed = false;
      for (let c = 0; c < columns.length; c++) {
        const last = columns[c][columns[c].length - 1];
        if (last.top + last.height <= ev.top + 0.01) {
          columns[c].push(ev);
          ev.column = c;
          placed = true;
          break;
        }
      }
      if (!placed) {
        ev.column = columns.length;
        columns.push([ev]);
      }
    }

    const total = columns.length;
    for (const ev of g) {
      ev.totalColumns = total;
    }
  }
}

// ─── Events by day ────────────────────────────────────────────

/** An event with the days it covers, as day numbers (`dayNumber`). */
interface PlacedEvent {
  event: CalendarEvent;
  first: number;
  last: number;
}

/** What one entry of `events` contributes to the days `from`…`to`, both inclusive. */
type EventSource = (from: number, to: number) => PlacedEvent[];

/** The events of a calendar, recurring ones expanded, by day. */
export interface EventIndex {
  /** The events of one day, in reading order ({@link compareDayEvents}). */
  on(day: Date): CalendarEvent[];
  /** The events that touch any day from `from` to `to`, in the order of `events`. */
  between(from: Date, to: Date): CalendarEvent[];
  /**
   * What an event `on` or `between` returned is told apart by, its `id` being
   * whatever the consumer has. `undefined` for an event from anywhere else.
   */
  keyOf(event: CalendarEvent): string | undefined;
}

/**
 * Index `events` by calendar day.
 *
 * Days are filled in a month at a time, when they are asked for. No reader has to
 * announce a window, so none can be shown a day the window left out: the mini
 * calendar, the event list and a view composed next to another one all ask for
 * days the active view does not cover. It also bounds an event that ends in the
 * year 9999 to the days somebody looks at.
 *
 * What the index is made of is read here and not while a month is filled in: which
 * days an event covers, its rule, and its clock times. The `$derived` this runs in
 * depends on all of it, whoever asks first.
 *
 * @param keys - One per event and no two alike. An occurrence of a series derives
 *   its own from them, and it is the same one in every index with that key.
 */
export function createEventIndex(
  events: readonly CalendarEvent[],
  keys: readonly string[] = eachKeys(events, (event) => event.id)
): EventIndex {
  warnUnusableEnds(events);
  const keyed = new Map<CalendarEvent, string>();
  const sources = events.map((event, i) => {
    // The same object again keeps the first key, which is the one it had alone.
    if (!keyed.has(event)) keyed.set(event, keys[i]);
    // `@`, because the keys passed in hold a colon behind their digits.
    const keyOccurrence = (occurrence: CalendarEvent, day: number) =>
      keyed.set(occurrence, `${day}@${keys[i]}`);
    return createSeries(event, keyOccurrence) ?? createSingle(event);
  });
  const collect = (from: number, to: number) => sources.flatMap((source) => source(from, to));

  const months = new Map<string, CalendarEvent[][]>();
  const fillMonth = (year: number, month: number): CalendarEvent[][] => {
    const from = dayNumber(new Date(year, month, 1));
    const to = dayNumber(new Date(year, month + 1, 0));
    const days: CalendarEvent[][] = Array.from({ length: to - from + 1 }, () => []);
    for (const { event, first, last } of collect(from, to)) {
      for (let day = Math.max(first, from); day <= Math.min(last, to); day++) {
        days[day - from].push(event);
      }
    }
    for (const dayEvents of days) dayEvents.sort(compareDayEvents);
    return days;
  };

  return {
    on(day) {
      const key = `${day.getFullYear()}-${day.getMonth()}`;
      let month = months.get(key);
      if (!month) {
        month = fillMonth(day.getFullYear(), day.getMonth());
        months.set(key, month);
      }
      return month[day.getDate() - 1] ?? [];
    },
    between: (from, to) => collect(dayNumber(from), dayNumber(to)).map(({ event }) => event),
    keyOf: (event) => keyed.get(event)
  };
}

function place(event: CalendarEvent): PlacedEvent {
  const { first, last } = getEventDays(event);
  return { event, first: dayNumber(first), last: dayNumber(last) };
}

function createSingle(event: CalendarEvent): EventSource {
  // For a `SvelteDate`, the read that notices a new clock time: the days alone
  // do not, and the order within a day depends on it.
  event.start.getTime();
  const placed = [place(event)];
  return (from, to) => placed.filter(({ first, last }) => last >= from && first <= to);
}

/**
 * Warn about an `end` that {@link getEventEnd} ignores. Two are fine as they are:
 * one equal to `start`, which is how a point in time is commonly stored, and one on
 * the day an all-day event starts, whose clock times mean nothing.
 */
function warnUnusableEnds(events: readonly CalendarEvent[]): void {
  if (!import.meta.env?.DEV) return;
  const unusable = events.filter((event) => {
    const { start, end, allDay } = event;
    if (!end || getEventEnd(event)) return false;
    return allDay === false ? +end !== +start : !isSameDay(end, start);
  });
  if (unusable.length === 0) return;
  console.warn(
    `[Calendar] ${unusable.length} event(s) have an \`end\` before their \`start\`, or one that is ` +
      `no valid date (first: ${JSON.stringify(unusable[0].id)}) — it is ignored, and the event is ` +
      `shown on its start day like one without an \`end\`.`
  );
}

// ─── Recurrence ───────────────────────────────────────────────

/**
 * Expand a recurring event into its instances between two days, both inclusive.
 * An instance that starts earlier and reaches into the range is part of it. An
 * event without a recurrence rule comes back as it is.
 *
 * Each instance gets a unique ID (`${originalId}-${YYYY-MM-DD}`) and
 * preserves all other event properties with adjusted dates.
 *
 * The range only cuts: a small one returns exactly what a large one returns for
 * those days.
 */
export function expandRecurrence(
  event: CalendarEvent,
  rangeStart: Date,
  rangeEnd: Date
): CalendarEvent[] {
  const series = createSeries(event);
  if (!series) return [event];
  return series(dayNumber(rangeStart), dayNumber(rangeEnd)).map((placed) => placed.event);
}

/**
 * The repeating period of a rule. Every day comes from the start of the series
 * plus `n` periods, never from the occurrence before it: a step from 31 January
 * lands on 3 March, and each further step would carry that on.
 */
interface Cadence {
  /** The last period that begins on or before `day`. */
  periodAt(day: number): number;
  /** The first day of period `n`. Grows with `n`, which is what ends every loop over it. */
  startOf(n: number): number;
  /** The days the rule names in period `n`, ascending and each once; none, if it names none. */
  daysIn(n: number): number[];
}

/**
 * The cadence of a rule for a series that starts on `start`, or `undefined` for a
 * frequency that does not exist.
 */
function cadenceOf(rule: RecurrenceRule, start: Date): Cadence | undefined {
  // Read as 1 when it is no number of periods to step by: a form field hands out
  // `Number('') === 0`, and a period of no length would never reach the range.
  const every = Math.trunc(rule.interval ?? 1);
  const interval = every >= 1 && every < Infinity ? every : 1;
  const startDay = dayNumber(start);
  // An empty list is no restriction. One that names no weekday is: to nothing.
  const weekdays = rule.byDay?.length
    ? rule.byDay.map((day) => (day === 7 ? 0 : day)).filter(isWeekday)
    : undefined;

  switch (rule.frequency) {
    case 'daily': {
      // RFC 5545 reads BYDAY under FREQ=DAILY as a FILTER on the days the interval
      // produces, and under FREQ=WEEKLY, below, as the list of days to GENERATE.
      // With `interval: 2`, `daily` means "every other day, but only on weekdays"
      // and `weekly` "the weekdays of every other week"; neither can express the
      // other.
      const startOf = (n: number) => startDay + n * interval;
      return {
        periodAt: (day) => Math.floor((day - startDay) / interval),
        startOf,
        daysIn: (n) => (!weekdays || weekdays.includes(weekdayOf(startOf(n))) ? [startOf(n)] : [])
      };
    }

    case 'weekly': {
      // The rule's week starts on Monday, the RFC 5545 default for WKST, whatever
      // the calendar's `weekStartsOn` is: how a week is displayed must not decide
      // which weeks a series takes place in.
      const sinceMonday = (weekday: number) => (weekday + 6) % 7;
      const firstMonday = startDay - sinceMonday(start.getDay());
      const offsets = ascending((weekdays ?? [start.getDay()]).map(sinceMonday));
      const startOf = (n: number) => firstMonday + n * 7 * interval;
      return {
        periodAt: (day) => Math.floor((day - firstMonday) / (7 * interval)),
        startOf,
        daysIn: (n) => offsets.map((offset) => startOf(n) + offset)
      };
    }

    case 'monthly':
      return monthCadence(
        start,
        interval,
        rule.byMonthDay?.length
          ? ascending(rule.byMonthDay.filter(Number.isInteger))
          : [start.getDate()]
      );

    case 'yearly':
      return monthCadence(start, 12 * interval, [start.getDate()]);
  }
}

/**
 * Every `interval` months, on `daysOfMonth`. A day the month does not have (the
 * 31st of April, 29 February outside a leap year) is no occurrence there: RFC 5545
 * skips it rather than moving it to another day.
 */
function monthCadence(start: Date, interval: number, daysOfMonth: number[]): Cadence {
  // Months counted on from 1970: `Date.UTC` reads the years 0 to 99 as 1900 to 1999.
  const firstDayOf = (month: number) => Date.UTC(1970, month - 1970 * 12, 1) / DAY_MS;
  const startMonth = start.getFullYear() * 12 + start.getMonth();
  return {
    periodAt(day) {
      const utc = new Date(day * DAY_MS);
      const month = utc.getUTCFullYear() * 12 + utc.getUTCMonth();
      return Math.floor((month - startMonth) / interval);
    },
    startOf: (n) => firstDayOf(startMonth + n * interval),
    daysIn(n) {
      const month = startMonth + n * interval;
      const first = firstDayOf(month);
      const length = firstDayOf(month + 1) - first;
      return daysOfMonth.filter((day) => day >= 1 && day <= length).map((day) => first + day - 1);
    }
  };
}

const ascending = (days: number[]): number[] => [...new Set(days)].sort((a, b) => a - b);
const isWeekday = (day: number): boolean => Number.isInteger(day) && day >= 0 && day <= 6;
/** Day 0 is 1 January 1970, a Thursday. */
const weekdayOf = (day: number): number => (((day + 4) % 7) + 7) % 7;

/**
 * Read a recurring event once and answer for any range of days. `undefined` for an
 * event that does not recur, which includes a `frequency` that does not exist.
 * `onOccurrence` hears of every occurrence once, when it is made.
 */
function createSeries(
  event: CalendarEvent,
  onOccurrence?: (occurrence: CalendarEvent, day: number) => void
): EventSource | undefined {
  const rule = event.recurrence;
  const cadence = rule && cadenceOf(rule, event.start);
  if (!cadence) return undefined;
  warnUnusableByDay(rule, event.id);

  // A copy, times included, so that no range asked for later reads the consumer's
  // object again. The fields read by name are those the engine needs: a spread
  // leaves out what a class instance keeps behind getters. `getTime()`, because
  // `new Date(svelteDate)` takes the value without a tracked read.
  const source: CalendarEvent = {
    ...event,
    id: event.id,
    start: new Date(event.start.getTime()),
    end: event.end && new Date(event.end.getTime()),
    allDay: event.allDay
  };
  const startDay = dayNumber(source.start);
  const end = getEventEnd(source);
  const spanDays = end ? dayNumber(end) - startDay : 0;
  const exceptions = new Set((rule.exceptions ?? []).map(dayNumber));
  const isOccurrence = (day: number) => day >= startDay && !exceptions.has(day);

  // The last day an occurrence can start on: `until`, or the day `count` runs out,
  // once that is known.
  const until = rule.until ? dayNumber(rule.until) : Number.NaN;
  let lastDay = Number.isNaN(until) ? Infinity : until;

  // `count` is spent from the start of the series, by occurrences only: a day the
  // rule does not name and an exception cost nothing. The walk is made once,
  // however many ranges are asked for, and only as far as the latest of them, so a
  // rule that never names a day ends there too.
  let remaining = rule.count ?? Infinity;
  if (!(remaining > 0)) lastDay = -Infinity;
  let counted = 0;
  const spendCount = (to: number) => {
    while (remaining > 0 && remaining < Infinity && cadence.startOf(counted) <= to) {
      for (const day of cadence.daysIn(counted++)) {
        if (!isOccurrence(day) || --remaining > 0) continue;
        lastDay = Math.min(lastDay, day);
        break;
      }
    }
  };

  // Kept, so that two ranges hand out the same object for the same occurrence.
  const instances = new Map<number, PlacedEvent>();
  const instanceOn = (day: number): PlacedEvent => {
    let instance = instances.get(day);
    if (!instance) {
      const id = `${source.id}-${new Date(day * DAY_MS).toISOString().slice(0, 10)}`;
      instance = place({ ...source, id, ...moveEventToDay(source, dayFromNumber(day)) });
      instances.set(day, instance);
      onOccurrence?.(instance.event, day);
    }
    return instance;
  };

  return (from, to) => {
    spendCount(to);
    // From the earliest start that can still reach `from`; one day more, because a
    // start time the day skips can move the instance to the next day.
    const earliest = Math.max(startDay, from - spanDays - 1);
    const latest = Math.min(to, lastDay);
    const found: PlacedEvent[] = [];
    for (let n = Math.max(0, cadence.periodAt(earliest)); cadence.startOf(n) <= latest; n++) {
      for (const day of cadence.daysIn(n)) {
        if (day < earliest || day > latest || !isOccurrence(day)) continue;
        const instance = instanceOn(day);
        if (instance.last >= from && instance.first <= to) found.push(instance);
      }
    }
    return found;
  };
}

/**
 * Warn about `byDay` entries outside 0–6, the numbers `getDay()` uses.
 *
 * `7` is ISO 8601's Sunday and is read as that. Anything else, a `-1` say, names
 * no day: the occurrences it was meant to name are missing, and nothing on screen
 * says so.
 *
 * A warning rather than a rejection: reading tolerantly and reporting loudly is
 * the house rule, and a thrown error in a `$derived` would take the calendar
 * down over one typo.
 */
function warnUnusableByDay(rule: RecurrenceRule, eventId: string): void {
  if (!import.meta.env?.DEV || !rule.byDay?.length) return;
  const outside = rule.byDay.filter((day) => !isWeekday(day));
  const unusable = outside.filter((day) => day !== 7);
  if (unusable.length < outside.length) {
    console.warn(
      `[Calendar] Event "${eventId}": recurrence.byDay contains 7, which is read as Sunday. ` +
        `Write 0: byDay is 0=Sunday through 6=Saturday.`
    );
  }
  if (unusable.length === 0) return;
  console.warn(
    `[Calendar] Event "${eventId}": recurrence.byDay contains ${JSON.stringify(unusable)}, ` +
      `which no weekday can equal — byDay is 0=Sunday through 6=Saturday. ` +
      `These entries name no day, so their occurrences are missing.`
  );
}
