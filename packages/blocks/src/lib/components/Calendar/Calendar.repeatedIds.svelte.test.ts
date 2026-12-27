// @vitest-environment jsdom
/**
 * Events that share an `id`, as a merged feed or a series expanded on the server
 * hands them over: every one is shown and stands for itself.
 *
 * Each case also runs with an id per event, so that what is asked of the repeated
 * ones is what the calendar does anyway.
 */

import { fireEvent } from '@testing-library/dom';
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CalendarPopoverHarness from './__fixtures__/CalendarPopoverHarness.svelte';
import Calendar from './Calendar.svelte';
import type { CalendarEvent } from './calendar.types';

let dispose: (() => void) | undefined;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  Reflect.deleteProperty(document, 'elementsFromPoint');
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Mounts a calendar on 10 June 2026 and returns what replaces its events. */
function render({ events: initial = [], ...props }: ComponentProps<typeof Calendar>) {
  let events = $state.raw(initial);
  const instance = mount(Calendar, {
    target: document.body,
    props: {
      locale: 'en-US',
      animated: false,
      timeGridStartHour: 0,
      timeGridEndHour: 24,
      defaultDate: day(10),
      ...props,
      get events() {
        return events;
      }
    }
  });
  dispose = () => unmount(instance);
  flushSync();
  return (next: CalendarEvent[]) =>
    flushSync(() => {
      events = next;
    });
}

const day = (date: number, hour = 0) => new Date(2026, 5, date, hour);
const pointer = (target: EventTarget, type: string, x = 0, y = 0) =>
  target.dispatchEvent(
    new MouseEvent(type, { bubbles: true, cancelable: true, buttons: 1, clientX: x, clientY: y })
  );

/** The buttons that show an event, by its title, in document order. */
const shown = (title: string) =>
  [...document.querySelectorAll<HTMLElement>('button')].filter(
    (button) => !button.dataset.date && button.textContent?.includes(title)
  );
const only = (title: string) => {
  const found = shown(title);
  expect(found, `buttons that show ${title}`).toHaveLength(1);
  return found[0];
};

type Ids = readonly [string, string, string, string];
const IDS: [string, Ids][] = [
  ['an id each', ['a', 'b', 'c', 'd']],
  ['one id', ['x', 'x', 'x', 'x']]
];
const TITLES = ['Alpha', 'Beta', 'Gamma'] as const;

/** Three events on 10 June, at 9, 11 and 13 o'clock or all day. */
const three = (ids: Ids, timed: boolean): CalendarEvent[] =>
  TITLES.map((title, i) => ({
    id: ids[i],
    title,
    allDay: !timed,
    start: day(10, 9 + 2 * i),
    ...(timed && { end: day(10, 10 + 2 * i) })
  }));

/** One more of them, at 7 o'clock: it stands in front of the three. */
const fourth = (ids: Ids, timed: boolean): CalendarEvent => ({
  id: ids[3],
  title: 'Extra',
  allDay: !timed,
  start: day(10, 7),
  ...(timed && { end: day(10, 8) })
});

/** Everywhere an event is a button: how to get there, and what it lists. */
const SURFACES: [string, boolean, Partial<ComponentProps<typeof Calendar>>][] = [
  ['the list under the month', false, { view: 'month', value: day(10) }],
  ['the week, hour grid', true, { view: 'week' }],
  ['the week, all-day band', false, { view: 'week' }],
  ['the day, hour grid', true, { view: 'day' }],
  ['the day, all-day list', false, { view: 'day' }],
  ['the agenda', true, { view: 'agenda', agendaDays: 1 }]
];

describe.each(IDS)('events with %s', (_ids, ids) => {
  describe.each(SURFACES)('in %s', (_surface, timed, props) => {
    it('are all shown, and a click hands over the one clicked', () => {
      const onEventClick = vi.fn();
      const events = three(ids, timed);
      render({ ...props, events, onEventClick });
      for (const [i, title] of TITLES.entries()) {
        fireEvent.click(only(title));
        expect(onEventClick.mock.lastCall?.[0]).toBe(events[i]);
      }
    });

    // Other objects too, because a reload brings nothing but.
    describe.each([
      ['the same objects', (event: CalendarEvent) => event],
      ['new objects', (event: CalendarEvent) => ({ ...event })]
    ])('keep their element and the focus with %s', (_objects, next) => {
      it.each<[string, (events: CalendarEvent[]) => CalendarEvent[]]>([
        ['reversed', (events) => events.toReversed()],
        ['with one more in front', (events) => [fourth(ids, timed), ...events]],
        ['without the first', (events) => events.slice(1)]
      ])('%s', (_change, change) => {
        const events = three(ids, timed);
        const setEvents = render({ ...props, events, onEventClick: () => {} });
        const before = new Map(TITLES.map((title) => [title, only(title)]));
        before.get('Beta')?.focus();
        expect(document.activeElement).toBe(before.get('Beta'));

        setEvents(change(events).map(next));

        expect(only('Beta')).toBe(before.get('Beta'));
        expect(only('Gamma')).toBe(before.get('Gamma'));
        expect(document.activeElement).toBe(before.get('Beta'));
      });
    });
  });

  it('show their bars in the month, each with its own title, days and click', () => {
    const onEventClick = vi.fn();
    // The first two share a line, the third needs one of its own.
    const events: CalendarEvent[] = [
      { id: ids[0], title: 'Alpha', start: day(8), end: day(9) },
      { id: ids[1], title: 'Beta', start: day(11), end: day(12) },
      { id: ids[2], title: 'Gamma', start: day(9), end: day(13) }
    ];
    render({ view: 'month', events, onEventClick });
    expect(only('Alpha').getAttribute('aria-label')).toContain('Jun 8');
    expect(only('Beta').getAttribute('aria-label')).toContain('Jun 11');
    expect(only('Alpha').parentElement).toBe(only('Beta').parentElement);
    for (const [i, title] of TITLES.entries()) {
      fireEvent.click(only(title));
      expect(onEventClick.mock.lastCall?.[0]).toBe(events[i]);
    }
  });

  it('keep their bars when one more in front takes its place on the line', () => {
    const bar = (id: string, title: string, from: number): CalendarEvent => ({
      id,
      title,
      start: day(from),
      end: day(from + 1)
    });
    const events = [bar(ids[0], 'Alpha', 10), bar(ids[1], 'Beta', 12)];
    const setEvents = render({ view: 'month', events, onEventClick: () => {} });
    const before = [only('Alpha'), only('Beta')];
    before[1].focus();
    setEvents([bar(ids[3], 'Extra', 8), ...events]);
    expect(only('Extra').parentElement).toBe(before[0].parentElement);
    expect([only('Alpha'), only('Beta')]).toEqual(before);
    expect(document.activeElement).toBe(before[1]);
  });

  it('get a dot each, and a row each in the popover of their day', () => {
    const onEventClick = vi.fn();
    const events = three(ids, false);
    render({ view: 'month', events, onEventClick, eventPopover: true, showEventList: false });
    const cell = document.querySelector<HTMLElement>('[data-date="2026-06-10"]');
    expect(cell?.querySelectorAll('[style*="background-color"]')).toHaveLength(3);

    cell?.focus();
    flushSync();
    for (const [i, title] of TITLES.entries()) {
      fireEvent.click(only(title));
      expect(onEventClick.mock.lastCall?.[0]).toBe(events[i]);
    }
  });

  it('keep the open popover while another one arrives in front of them', () => {
    const events = three(ids, true);
    const setEvents = render({ view: 'day', events, eventPopover: true });
    only('Beta').focus();
    flushSync();
    expect(shown('Beta')).toHaveLength(2);

    setEvents([fourth(ids, true), ...events]);
    expect(shown('Extra')).toHaveLength(1);
    expect(shown('Alpha')).toHaveLength(1);
    expect(shown('Beta')).toHaveLength(2);
  });

  it.each<[string, Partial<ComponentProps<typeof Calendar>>]>([
    ['the hour grid', { view: 'week' }],
    ['the list under the month', { view: 'month', value: day(10) }]
  ])('are dragged one at a time from %s', (_from, props) => {
    const onEventMove = vi.fn();
    const events = three(ids, true);
    render({ ...props, events, draggable: true, onEventClick: () => {}, onEventMove });

    const target = document.createElement('div');
    target.dataset.dropTarget = '2026-06-12';
    document.querySelector('[data-calendar]')?.append(target);
    document.elementsFromPoint = () => [target];
    pointer(only('Beta'), 'pointerdown');
    pointer(document, 'pointermove', 50, 50);
    pointer(document, 'pointerup', 50, 50);

    expect(onEventMove).toHaveBeenCalledTimes(1);
    expect(onEventMove.mock.calls[0]).toEqual([events[1], day(12, 11), day(12, 12)]);
    expect(onEventMove.mock.calls[0][0]).toBe(events[1]);
  });

  // Between the press and the first five pixels, the calendar takes new events
  // like at any other time.
  it('are still the one pressed when another arrives in front of them', () => {
    const onEventMove = vi.fn();
    const events = three(ids, true);
    const setEvents = render({ view: 'week', events, draggable: true, onEventMove });
    const target = document.createElement('div');
    target.dataset.dropTarget = '2026-06-12';
    document.querySelector('[data-calendar]')?.append(target);
    document.elementsFromPoint = () => [target];

    pointer(only('Beta'), 'pointerdown');
    setEvents([fourth(ids, true), ...events]);
    pointer(document, 'pointermove', 50, 50);
    pointer(document, 'pointerup', 50, 50);
    expect(onEventMove.mock.calls.map(([event]) => event)).toEqual([events[1]]);
  });

  it('are resized one at a time', () => {
    const onEventResize = vi.fn();
    const events = three(ids, true);
    render({ view: 'day', events, resizable: true, onEventResize });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      // One pixel a minute; Beta is drawn from 11 to 12 o'clock.
      if (this.dataset.dayColumn !== undefined) {
        return { top: 0, bottom: 1440, height: 1440 } as DOMRect;
      }
      const height = this.style.height.endsWith('px') ? Number.parseFloat(this.style.height) : 60;
      return { top: 660, bottom: 660 + height, height } as DOMRect;
    });
    const handle = only('Beta').querySelector('.cursor-row-resize') as HTMLElement;
    handle.setPointerCapture = () => {};
    handle.releasePointerCapture = () => {};
    pointer(handle, 'pointerdown', 0, 0);
    pointer(handle, 'pointermove', 0, 60);
    pointer(handle, 'pointerup', 0, 60);

    expect(onEventResize).toHaveBeenCalledTimes(1);
    expect(onEventResize.mock.calls[0][0]).toBe(events[1]);
    expect(onEventResize.mock.calls[0][1]).toEqual(day(10, 13));
  });

  it('leave the other ones where they are when one is moved', () => {
    const events = three(ids, true);
    const setEvents = render({ view: 'week', events });
    const [alpha, beta, gamma] = TITLES.map(only);

    const moved = { ...events[1], start: day(10, 20), end: day(10, 21) };
    setEvents(events.map((event) => (event === events[1] ? moved : event)));
    expect(only('Alpha')).toBe(alpha);
    expect(only('Beta')).toBe(beta);
    expect(only('Gamma')).toBe(gamma);
    const hourOf = (block: HTMLElement) =>
      Math.round((Number.parseFloat(block.style.top) * 24) / 100);
    expect([alpha, beta, gamma].map(hourOf)).toEqual([9, 20, 13]);
  });

  it('repeat side by side, and an occurrence leads back to its series', () => {
    const onEventClick = vi.fn();
    const series = three(ids, true).map(
      (event): CalendarEvent => ({
        ...event,
        recurrence: { frequency: 'daily', count: 3 }
      })
    );
    render({ view: 'week', events: series, onEventClick });
    for (const [i, title] of TITLES.entries()) {
      const occurrences = shown(title);
      expect(occurrences).toHaveLength(3);
      fireEvent.click(occurrences[1]);
      const [occurrence] = onEventClick.mock.lastCall ?? [];
      expect(occurrence.start).toEqual(day(11, 9 + 2 * i));
      expect(occurrence.recurrence).toBe(series[i].recurrence);
    }
  });
});

describe('a reload with one more in front knows events with one id', () => {
  const event = (title: string, from: number, to: number): CalendarEvent => ({
    id: 'x',
    title,
    allDay: false,
    start: day(10, from),
    end: day(10, to)
  });

  it.each<[string, CalendarEvent, CalendarEvent[]]>([
    ['the title', event('Extra', 9, 10), [event('Alpha', 9, 10), event('Beta', 9, 10)]],
    ['the start', event('Alpha', 7, 12), [event('Alpha', 9, 12), event('Alpha', 11, 12)]],
    ['the end', event('Alpha', 9, 10), [event('Alpha', 9, 11), event('Alpha', 9, 12)]]
  ])('by %s, the rest being equal', (_trait, extra, events) => {
    const setEvents = render({ view: 'day', events });
    // What each block shows, read off its place in the hours.
    const blocks = () =>
      new Map(
        [...document.querySelectorAll<HTMLElement>('[data-day-column] > button')].map((el) => [
          `${el.textContent?.trim()} ${el.style.top} ${el.style.height}`,
          el
        ])
      );
    const before = blocks();
    expect(before.size).toBe(2);
    setEvents([extra, ...events].map((one) => ({ ...one })));
    const after = blocks();
    expect(after.size).toBe(3);
    for (const [shows, el] of before) expect(after.get(shows), shows).toBe(el);
  });
});

it.each(IDS)('series with %s keep their occurrences when one more arrives', (_ids, ids) => {
  const daily = (event: CalendarEvent): CalendarEvent => ({
    ...event,
    recurrence: { frequency: 'daily' }
  });
  const series = three(ids, true).slice(0, 2).map(daily);
  const setEvents = render({ view: 'week', events: series });
  const before = [...shown('Alpha'), ...shown('Beta')];
  const focused = shown('Beta')[1];
  focused.focus();
  setEvents([daily(fourth(ids, true)), ...series].map((one) => ({ ...one })));
  expect(shown('Extra')).toHaveLength(shown('Beta').length);
  expect([...shown('Alpha'), ...shown('Beta')]).toEqual(before);
  expect(document.activeElement).toBe(focused);
});

// The way MIGRATION.md and the JSDoc of `CalendarEvent.id` name.
describe('the event a callback passes is found by a key in `meta`', () => {
  const rule = { frequency: 'daily' as const };
  it.each<[string, Partial<CalendarEvent>]>([
    ['events', {}],
    ['series that share their rule too', { recurrence: rule }]
  ])('%s', (_kind, extra) => {
    const merged = three(['x', 'x', 'x', 'x'], true).map((event) => ({ ...event, ...extra }));
    let nextKey = 0;
    const withKey = (e: CalendarEvent) => ({ ...e, meta: { ...e.meta, key: nextKey++ } });
    let events = $state(merged.map(withKey));
    const find = (event: CalendarEvent) => events.filter((e) => e.meta?.key === event.meta?.key);
    const dropped: CalendarEvent[] = [];
    const instance = mount(Calendar, {
      target: document.body,
      props: {
        view: 'month',
        value: day(10),
        defaultDate: day(10),
        draggable: true,
        onEventClick: () => {},
        onEventMove: (event) => dropped.push(event),
        get events() {
          return events;
        }
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    const target = document.createElement('div');
    target.dataset.dropTarget = '2026-06-12';
    document.querySelector('[data-calendar]')?.append(target);
    document.elementsFromPoint = () => [target];
    pointer(only('Beta'), 'pointerdown');
    pointer(document, 'pointermove', 50, 50);
    pointer(document, 'pointerup', 50, 50);

    expect(dropped).toHaveLength(1);
    expect(find(dropped[0])).toEqual([events[1]]);
    events = events.map((event) => ({ ...event }));
    expect(find(dropped[0])).toEqual([events[1]]);
    events = [...events.slice(1), withKey(merged[0])];
    expect(find(dropped[0])).toEqual([events[0]]);
  });
});

describe('events that nothing tells apart', () => {
  const event = three(['x', 'x', 'x', 'x'], true)[0];

  it.each<[string, CalendarEvent[]]>([
    ['the same object twice', [event, event]],
    ['two equal objects', [event, { ...event }]],
    ['an id that is missing', [1, 2].map(() => ({ ...event, id: undefined as unknown as string }))]
  ])('%s: both are shown, in every view', (_case, events) => {
    for (const view of ['month', 'week', 'day', 'agenda'] as const) {
      render({ view, events, value: day(10), agendaDays: 1, onEventClick: () => {} });
      expect(shown('Alpha'), view).toHaveLength(2);
      dispose?.();
      dispose = undefined;
    }
  });

  it('the same object once more leaves the one on screen its element', () => {
    const setEvents = render({ view: 'day', events: [event], onEventClick: () => {} });
    const before = only('Alpha');
    setEvents([event, event]);
    expect(shown('Alpha')).toHaveLength(2);
    expect(shown('Alpha')).toContain(before);
  });

  it('an event whose id reads like an occurrence of a series', () => {
    const series: CalendarEvent = { ...event, recurrence: { frequency: 'daily' } };
    const single: CalendarEvent = { ...event, id: 'x-2026-06-10', title: 'Beta' };
    render({ view: 'day', events: [series, single] });
    expect([shown('Alpha').length, shown('Beta').length]).toEqual([1, 1]);
  });
});

it.each(IDS)(
  'a popover composed by hand keeps its rows when the calendar reloads, with %s',
  (_ids, ids) => {
    const listed = three(ids, true);
    let events = $state.raw(listed);
    const instance = mount(CalendarPopoverHarness, {
      target: document.body,
      props: {
        listed,
        get events() {
          return events;
        }
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    const before = TITLES.map(only);
    before[1].focus();
    flushSync(() => {
      events = listed.map((event) => ({ ...event }));
    });
    expect(TITLES.map(only)).toEqual(before);
    expect(document.activeElement).toBe(before[1]);
  }
);

describe('the warning', () => {
  const warnings = () =>
    vi.mocked(console.warn).mock.calls.filter(([text]) => String(text).includes('share an id'));

  it('names the ids once, and stays silent where each event has its own', () => {
    render({ events: three(['a', 'b', 'c', 'd'], true) });
    expect(warnings()).toHaveLength(0);
    dispose?.();

    const events = three(['x', 'x', 'c', 'd'], true);
    const setEvents = render({ events });
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0][0]).toContain('["x"]');
    setEvents([...events]);
    expect(warnings()).toHaveLength(1);
  });
});
