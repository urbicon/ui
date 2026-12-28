// @vitest-environment jsdom
/**
 * Events that the hour grid has no row for. The grid shows 7 to 20 unless told
 * otherwise, and a dinner at nine used to be nowhere in the week and the day.
 */
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { formatTimeRange, toIso } from '#lib/date/index.js';
import Calendar from './Calendar.svelte';
import type { CalendarEvent } from './calendar.types';

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);
const time = (date: Date) => formatTimeRange(date, undefined, 'en-US');

function render(event: Partial<CalendarEvent>, props: Partial<ComponentProps<typeof Calendar>>) {
  const events = [{ id: 'e', title: 'Shift', allDay: false, start: at(10, 9), ...event }];
  const instance = mount(Calendar, {
    target: document.body,
    props: { defaultDate: at(10, 0), locale: 'en-US', animated: false, events, ...props }
  });
  dispose = () => unmount(instance);
  flushSync();
}

const DAYS = [9, 10, 11, 12, 13, 14, 15];
const shifts = (el: Element | undefined) =>
  [...(el?.querySelectorAll('button') ?? [])]
    .map((button) => button.textContent?.trim() ?? '')
    .filter((text) => text.includes('Shift'));

/** What the week draws per day of March: in the strip, and in the hours. */
function week() {
  const columns = [...document.querySelectorAll('[data-day-column]')];
  // The strip's cells come right before the hours, one per day behind the corner.
  const grid = columns[0].parentElement as Element;
  const heads = [...grid.children].slice(1, 8);
  return Object.fromEntries(
    DAYS.flatMap((day, i): [string, string[]][] => [
      [`strip ${day}`, shifts(heads[i])],
      [`hours ${day}`, shifts(columns[i])]
    ]).filter(([, found]) => found.length > 0)
  );
}

describe('the week', () => {
  it.each<[string, Partial<CalendarEvent>, Record<string, string[]>]>([
    [
      'before the hours',
      { start: at(10, 5), end: at(10, 6) },
      { 'strip 10': [`${time(at(10, 5))} Shift`] }
    ],
    [
      'up to their first minute',
      { start: at(10, 6), end: at(10, 7) },
      { 'strip 10': [`${time(at(10, 6))} Shift`] }
    ],
    [
      'after them, without an end',
      { start: at(10, 21) },
      { 'strip 10': [`${time(at(10, 21))} Shift`] }
    ],
    [
      'from their last minute',
      { start: at(10, 20), end: at(10, 21) },
      { 'strip 10': [`${time(at(10, 20))} Shift`] }
    ],
    [
      'overnight, on each of its days',
      { start: at(10, 22), end: at(11, 2) },
      { 'strip 10': [`${time(at(10, 22))} Shift`], 'strip 11': [`until ${time(at(11, 2))} Shift`] }
    ],
    [
      'overnight into the hours, on the first day only',
      { start: at(10, 22), end: at(11, 9) },
      { 'strip 10': [`${time(at(10, 22))} Shift`], 'hours 11': ['Shift'] }
    ],
    [
      'partly within, in the hours alone',
      { start: at(10, 6), end: at(10, 8) },
      { 'hours 10': ['Shift'] }
    ],
    ['all day, without a time', { allDay: true, start: at(10, 0) }, { 'strip 10': ['Shift'] }]
  ])('draws an event %s', (_, event, expected) => {
    render(event, { view: 'week' });
    expect(week()).toEqual(expected);
  });

  it('puts it in the hours when they include it', () => {
    render({ start: at(10, 21) }, { view: 'week', timeGridEndHour: 24 });
    expect(week()).toEqual({ 'hours 10': ['Shift'] });
  });
});

describe('the day', () => {
  it('draws it once, above the hours and with its time', () => {
    render({ start: at(10, 21), end: at(10, 22) }, { view: 'day' });
    expect(document.querySelector('[data-day-column]')?.textContent).not.toContain('Shift');
    const range = formatTimeRange(at(10, 21), at(10, 22), 'en-US');
    const day = document.querySelector('[role="region"]');
    expect(day?.textContent?.split('Shift')).toHaveLength(2);
    expect(day?.textContent).toContain(range);
    expect(toIso(at(10, 21))).toBe('2026-03-10');
  });
});
