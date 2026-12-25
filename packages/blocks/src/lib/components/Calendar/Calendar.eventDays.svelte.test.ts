// @vitest-environment jsdom
/**
 * Which days an event shows up on, rendered: every view and side panel has to
 * tell the same story about the same event.
 *
 * The rules themselves are tested on the engine (`calendar.engine.test.ts`,
 * `calendar.recurrence.test.ts`). What is tested here is that no reader goes
 * around them. The locale is explicit on every render, because vitest runs under
 * the machine's own.
 */

import { fireEvent } from '@testing-library/dom';
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { SvelteDate } from 'svelte/reactivity';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inTimeZone } from '#lib/date/__fixtures__/time-zones.js';
import Calendar from './Calendar.svelte';
import { expandRecurrence } from './calendar.engine';
import type { CalendarEvent, CalendarViewMode } from './calendar.types';

let dispose: (() => void) | undefined;

function cleanup() {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type Props = ComponentProps<typeof Calendar>;

/** Mounts one calendar at a time; `props` is handed on as it is, so it may be a `$state` proxy. */
function render(props: Props) {
  cleanup();
  const instance = mount(Calendar, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

const show = (
  view: CalendarViewMode,
  defaultDate: Date,
  events: CalendarEvent[],
  more: Props = {}
) => render({ view, defaultDate, events, locale: 'en-US', animated: false, ...more });

const text = (el: Element | null | undefined) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
/** Events drawn in the hour grid, per day column. */
const inHourGrid = (title: string) =>
  [...document.querySelectorAll('[data-day-column]')].map(
    (column) => [...column.querySelectorAll('button')].filter((b) => text(b).includes(title)).length
  );
const agendaDays = () =>
  [...document.querySelectorAll('[role="region"] section')].map((day) => text(day));
const bars = (title: string) =>
  [...document.querySelectorAll(`[role="gridcell"][aria-label^="${title},"]`)].map(
    (bar) =>
      `${bar.getAttribute('aria-label')?.replace(/\s/g, ' ')} (${bar.getAttribute('aria-colspan')})`
  );
/** The days of the mini calendar that carry its event dot. */
const miniDots = () =>
  [...document.querySelectorAll<HTMLElement>('[data-mini-date]')]
    .filter((day) => day.querySelector('.bg-primary'))
    .map((day) => day.dataset.miniDate);

const at = (day: number, hour = 0, minute = 0) => new Date(2026, 2, day, hour, minute);
const timed = (start: Date, end?: Date): CalendarEvent => ({
  id: 'e',
  title: 'Deadline',
  allDay: false,
  start,
  end
});

describe('a recurring event', () => {
  const weekend: CalendarEvent = {
    id: 'w',
    title: 'Weekend',
    allDay: false,
    start: new Date(2026, 0, 3, 9),
    end: new Date(2026, 0, 3, 10),
    recurrence: { frequency: 'weekly', byDay: [6, 0] }
  };

  it('shows the same days in the week view and in seven day views', () => {
    show('week', new Date(2026, 0, 14), [weekend]);
    const week = inHourGrid('Weekend');
    expect(week).toEqual([0, 0, 0, 0, 0, 1, 1]); // Mon 12 – Sun 18 January
    const days = week.map((_, i) => {
      show('day', new Date(2026, 0, 12 + i), [weekend]);
      return inHourGrid('Weekend')[0];
    });
    expect(days).toEqual(week);
  });

  it('stays in the event list of a selected day after the month has been left', () => {
    const standup: CalendarEvent = {
      id: 's',
      title: 'Standup',
      start: at(2),
      recurrence: { frequency: 'weekly' }
    };
    const once: CalendarEvent = { id: 'o', title: 'Once', start: at(9) };
    show('month', at(9), [standup, once], { value: at(9) });
    const list = () => text(document.querySelector('[role="group"][aria-live="polite"]'));
    expect(list()).toMatch(/Standup.*Once|Once.*Standup/);

    fireEvent.click(document.querySelector('[aria-label="Next month"]') as HTMLElement);
    fireEvent.click(document.querySelector('[aria-label="Next month"]') as HTMLElement);
    flushSync();
    expect(document.querySelector('[data-date="2026-05-15"]')).not.toBeNull(); // the month moved
    expect(list()).toContain('Mon, March 9'); // the selection did not
    expect(list()).toContain('Once');
    expect(list()).toContain('Standup');
  });

  it('marks its days in the mini calendar beyond the week on screen', () => {
    show(
      'week',
      at(11),
      [
        { id: 's', title: 'Standup', start: at(3), recurrence: { frequency: 'weekly' } },
        { id: 'o', title: 'Once', start: at(26) }
      ],
      { showMiniCalendar: true }
    );
    expect(miniDots()).toEqual([
      '2026-03-03',
      '2026-03-10',
      '2026-03-17',
      '2026-03-24',
      '2026-03-26',
      '2026-03-31'
    ]);
  });
});

describe('an event that ends at 00:00', () => {
  const evening = timed(at(10, 20), at(11));

  it('is one row in the agenda, with its end', () => {
    show('agenda', at(10), [evening]);
    expect(agendaDays()).toEqual(['Tuesday, March 10, 2026 8:00 PM – 12:00 AM Deadline']);
  });

  it('draws no bar in the month and marks one day', () => {
    show('month', at(10), [evening]);
    expect(bars('Deadline')).toEqual([]);
    const marked = [...document.querySelectorAll<HTMLElement>('[data-date][title]')];
    expect(marked.map((day) => day.dataset.date)).toEqual(['2026-03-10']);
  });

  it('fills the hour grid to the bottom of its day', () => {
    show('week', at(10), [evening], { timeGridStartHour: 0, timeGridEndHour: 24 });
    expect(inHourGrid('Deadline')).toEqual([0, 1, 0, 0, 0, 0, 0]);
  });

  it('names the last day it covers on a longer bar (control: an all-day end counts)', () => {
    show('month', at(10), [timed(at(10, 20), at(12))]);
    expect(bars('Deadline')).toEqual(['Deadline, Mar 10 – 11, 2026 (2)']);
    show('month', at(10), [{ id: 'e', title: 'Deadline', start: at(10), end: at(12) }]);
    expect(bars('Deadline')).toEqual(['Deadline, Mar 10 – 12, 2026 (3)']);
  });
});

describe('an event whose end says nothing', () => {
  it.each([
    ['no end (control)', undefined],
    ['the end at the start', at(10, 14)],
    ['the end before the start', at(10, 13)],
    ['the end days before the start', at(2, 13)],
    ['an invalid end', new Date(Number.NaN)]
  ])('%s: is drawn in every view, once', (_label, end) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const event = timed(at(10, 14), end);
    show('week', at(10), [event]);
    expect(inHourGrid('Deadline')).toEqual([0, 1, 0, 0, 0, 0, 0]);
    show('day', at(10), [event]);
    expect(inHourGrid('Deadline')).toEqual([1]);
    show('agenda', at(1), [event]);
    expect(agendaDays()).toEqual(['Tuesday, March 10, 2026 2:00 PM Deadline']);
    show('month', at(10), [event]);
    expect(document.querySelectorAll('[data-date][title="Deadline"]')).toHaveLength(1);
  });

  it('warns once for all events whose end is before their start, naming the first', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    show('week', at(10), [timed(at(10, 14), at(10, 14)), { ...timed(at(11, 9)), id: 'open' }]);
    expect(warn).not.toHaveBeenCalled();
    show('week', at(10), [
      { ...timed(at(10, 14), at(10, 13)), id: 'first' },
      { ...timed(at(10, 14), at(9, 13)), id: 'second' }
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('2 event(s)');
    expect(warn.mock.calls[0][0]).toContain('"first"');
  });

  it('warns about an all-day event only when its end is on an earlier day', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const allDay = (id: string, end: Date) => ({ id, title: id, start: at(10, 12), end });
    show('month', at(10), [allDay('a', at(10)), allDay('b', at(10, 12)), allDay('c', at(11))]);
    expect(warn).not.toHaveBeenCalled();
    show('month', at(10), [allDay('a', at(9))]);
    expect(warn).toHaveBeenCalledTimes(1);
  });
});

describe('an event longer than the window on screen', () => {
  it('with an open end costs the days on screen, not the days it lasts', () => {
    const started = performance.now();
    show('month', at(10), [
      { id: 'e', title: 'Contract', start: at(10), end: new Date(9999, 11, 31) }
    ]);
    expect(performance.now() - started).toBeLessThan(1000);
    expect(bars('Contract').map((bar) => bar.slice(-3))).toEqual(['(6)', '(7)', '(7)', '(7)']);
  });

  it('keeps counting its days from its own start', () => {
    show('agenda', at(10), [{ id: 'e', title: 'Fair', start: at(8), end: at(12) }], {
      agendaDays: 2
    });
    expect(agendaDays()).toEqual([
      'Tuesday, March 10, 2026 Fair Day 3 of 5',
      'Wednesday, March 11, 2026 Fair Day 4 of 5'
    ]);
  });

  it('lists every day of a zone that has no midnight on one of them', () => {
    inTimeZone('America/Santiago', () => {
      show('agenda', new Date(2026, 8, 1), [
        { id: 'e', title: 'Fair', start: new Date(2026, 8, 4), end: new Date(2026, 8, 8) }
      ]);
      expect(agendaDays().map((day) => day.replace(/^\w+, (\w+ \d+).* Day/, '$1: Day'))).toEqual([
        'September 4: Day 1 of 5',
        'September 5: Day 2 of 5',
        'September 6: Day 3 of 5',
        'September 7: Day 4 of 5',
        'September 8: Day 5 of 5'
      ]);
    });
  });

  // `themes/ink.css` keeps the secondary ramp for a colour that means something.
  it('counts the days in a neutral badge', () => {
    show('agenda', at(9), [{ id: 'e', title: 'Fair', start: at(9), end: at(10) }]);
    const badges = [
      ...document.querySelectorAll('[role="region"] section [class*="blocks-intent-"]')
    ]
      .filter((el) => /^Day \d of \d$/.test(text(el)))
      .map((el) => el.className.match(/blocks-intent-\w+/)?.[0]);
    expect(badges).toEqual(['blocks-intent-neutral', 'blocks-intent-neutral']);
  });
});

describe('the index follows the events it was built from', () => {
  // The days are filled in when a view asks for them. If a filled day did not
  // depend on everything it was made of, only the first reader would update.
  function setup() {
    const props = $state<Props>({
      view: 'week',
      defaultDate: at(11),
      locale: 'en-US',
      animated: false,
      showMiniCalendar: true,
      events: [
        {
          id: 's',
          title: 'Standup',
          allDay: false,
          start: at(2, 9),
          recurrence: { frequency: 'weekly', byDay: [1] }
        }
      ]
    });
    render(props);
    return props.events as CalendarEvent[];
  }

  it('when a rule, a time or a title inside one event is edited in place', () => {
    const [event] = setup();
    expect(inHourGrid('Standup')).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(miniDots()).toEqual([
      '2026-03-02',
      '2026-03-09',
      '2026-03-16',
      '2026-03-23',
      '2026-03-30'
    ]);

    event.recurrence?.byDay?.push(3);
    flushSync();
    expect(inHourGrid('Standup')).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(miniDots()).toContain('2026-03-25');

    event.start = at(10, 9);
    flushSync();
    expect(inHourGrid('Standup')).toEqual([0, 0, 1, 0, 0, 0, 0]);
    expect(miniDots()[0]).toBe('2026-03-11');

    event.title = 'Review';
    flushSync();
    expect(inHourGrid('Review')).toEqual([0, 0, 1, 0, 0, 0, 0]);
  });

  it.each(['agenda', 'month'] as const)(
    'when only the clock time of a `SvelteDate` changes: %s view',
    (view) => {
      const series = new SvelteDate(2026, 2, 10, 9);
      const once = new SvelteDate(2026, 2, 10, 10);
      show(
        view,
        at(10),
        [
          { ...timed(series), title: 'Series', recurrence: { frequency: 'monthly' } },
          { ...timed(once), id: 'o', title: 'Once' },
          { ...timed(at(10, 12)), id: 'n', title: 'Noon' }
        ],
        { value: at(10) }
      );
      const rows = () =>
        view === 'agenda'
          ? agendaDays()[0]
          : text(document.querySelector('[role="group"][aria-live="polite"]'));
      expect(rows()).toMatch(/9:00 AM ↻ Series.*10:00 AM Once.*12:00 PM Noon/);

      series.setHours(14);
      flushSync();
      expect(rows()).toMatch(/10:00 AM Once.*12:00 PM Noon.*2:00 PM ↻ Series/);

      once.setHours(13);
      flushSync();
      expect(rows()).toMatch(/12:00 PM Noon.*1:00 PM Once.*2:00 PM ↻ Series/);
    }
  );

  it('when a recurring event is a class instance with reactive fields', () => {
    class Shift implements CalendarEvent {
      id = $state('s');
      title = $state('Shift');
      allDay = $state(false);
      start = $state(at(2, 9));
      recurrence = $state<CalendarEvent['recurrence']>({ frequency: 'weekly' });
    }
    const shift = new Shift();
    show('week', at(11), [shift]);
    const perColumn = () =>
      [...document.querySelectorAll('[data-day-column]')].map(
        (column) => column.querySelectorAll('button').length
      );
    expect(perColumn()).toEqual([1, 0, 0, 0, 0, 0, 0]);
    expect(expandRecurrence(shift, at(1), at(10)).map((e) => e.id)).toEqual([
      's-2026-03-02',
      's-2026-03-09'
    ]);

    shift.start = at(4, 9);
    flushSync();
    expect(perColumn()).toEqual([0, 0, 1, 0, 0, 0, 0]);
  });

  it('when an event is added to the array', () => {
    setup().push({ id: 'o', title: 'Once', allDay: false, start: at(12, 9) });
    flushSync();
    expect(inHourGrid('Once')).toEqual([0, 0, 0, 1, 0, 0, 0]);
    expect(miniDots()).toContain('2026-03-12');
  });
});
