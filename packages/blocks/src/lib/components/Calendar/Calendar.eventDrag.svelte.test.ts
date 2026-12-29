// @vitest-environment jsdom
/**
 * What `onEventMove` and `onEventResize` report, through the rendered calendar.
 *
 * The arithmetic is tested on `moveEventToDay` and `resizableEvent`. What is
 * tested here is that each view calls them, and with the day it drew.
 *
 * jsdom lays nothing out, so the boxes and the element under the pointer are
 * stubbed: every day column is 1440 px tall, one pixel a minute of a 0–24 grid.
 */

import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTimeZone } from '#lib/date/__fixtures__/time-zones.js';
import { formatTimeRange } from '#lib/date/index.js';
import Calendar from './Calendar.svelte';
import { LONG_PRESS } from './calendar.drag';
import type { CalendarEvent } from './calendar.types';

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  Reflect.deleteProperty(document, 'elementsFromPoint');
  vi.restoreAllMocks();
});

function render(props: ComponentProps<typeof Calendar>) {
  const instance = mount(Calendar, {
    target: document.body,
    props: {
      locale: 'en-US',
      animated: false,
      timeGridStartHour: 0,
      timeGridEndHour: 24,
      ...props
    }
  });
  dispose = () => unmount(instance);
  flushSync();
}

const pointer = (target: EventTarget, type: string, x = 0, y = 0, more: MouseEventInit = {}) => {
  const buttons = type === 'pointerup' ? 0 : 1;
  const at = { clientX: x, clientY: y };
  const init = { bubbles: true, cancelable: true, button: 0, buttons, ...at, ...more };
  // The swipe that turns the page listens to the primary pointer only.
  target.dispatchEvent(Object.assign(new MouseEvent(type, init), { isPrimary: true }));
};

/** What the view offers as the day `iso`. */
function dayTarget(iso: string, within = ''): Element {
  const target = document.querySelector(`${within}[data-drop-target="${iso}"]`);
  if (!target) throw new Error(`No drop target for ${iso}`);
  return target;
}

/** A day outside the view, so that one test can cover months. */
function strayTarget(iso: string): Element {
  const target = document.createElement('div');
  target.dataset.dropTarget = iso;
  document.querySelector('[data-calendar]')?.append(target);
  return target;
}

/** Drags `el` onto `target`, `down` px further down than it was picked up. */
function dropOn(el: Element, target: Element, down = 0) {
  document.elementsFromPoint = () => [target];
  pointer(el, 'pointerdown', 0, 200);
  pointer(document, 'pointermove', 50, 200 + down);
  pointer(document, 'pointerup', 50, 200 + down);
}

/** One pixel is a minute, in every hour column. */
function layOut() {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement
  ) {
    const height = this.dataset.dayColumn === undefined ? 0 : 24 * 60;
    return { top: 0, bottom: height, height } as DOMRect;
  });
}

const timed = (start: Date, end?: Date): CalendarEvent => ({
  id: 'e',
  title: 'Shift',
  allDay: false,
  start,
  end
});
const blocksPerColumn = () =>
  [...document.querySelectorAll('[data-day-column]')].map((column) =>
    [...column.querySelectorAll('button')].filter((b) => b.textContent?.includes('Shift'))
  );

describe('onEventResize', () => {
  // Monday 9 to Sunday 15 March; the handle is dragged down by an hour.
  it.each([
    // The grid ends at midnight, so an hour further down is still midnight.
    ['its first day, the third column', 2, [22 * 60, 24 * 60], new Date(2026, 2, 12)],
    ['its second day, the fourth column', 3, [0, 6 * 60], new Date(2026, 2, 12, 7)]
  ])(
    'reports a time on the day of the column: on %s',
    (_label, column, [top, bottom], expected) => {
      const onEventResize = vi.fn();
      const shift = timed(new Date(2026, 2, 11, 22), new Date(2026, 2, 12, 6));
      render({
        view: 'week',
        defaultDate: new Date(2026, 2, 11),
        events: [shift],
        resizable: true,
        onEventResize
      });
      expect(blocksPerColumn().map((blocks) => blocks.length)).toEqual([0, 0, 1, 1, 0, 0, 0]);

      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement
      ) {
        if (this.dataset.dayColumn !== undefined) {
          return { top: 0, bottom: 24 * 60, height: 24 * 60 } as DOMRect;
        }
        return { top, bottom, height: bottom - top } as DOMRect;
      });
      const handle = blocksPerColumn()[column][0].querySelector(
        '.cursor-row-resize'
      ) as HTMLElement;
      handle.setPointerCapture = () => {};
      pointer(handle, 'pointerdown', 0, bottom);
      pointer(handle, 'pointermove', 0, bottom + 60);
      pointer(handle, 'pointerup', 0, bottom + 60);

      expect(onEventResize).toHaveBeenCalledTimes(1);
      expect(onEventResize.mock.calls[0][1]).toEqual(expected);
    }
  );
});

describe('onEventMove', () => {
  const onto = { spring: '2026-03-28', autumn: '2026-10-24', control: '2026-03-20' };

  it.each(Object.entries(onto))('from the event list keeps the clock times: %s', (_label, iso) => {
    inTimeZone('Europe/Berlin', () => {
      const onEventMove = vi.fn();
      render({
        view: 'month',
        value: new Date(2026, 2, 10),
        events: [timed(new Date(2026, 2, 10, 22), new Date(2026, 2, 11, 6))],
        draggable: true,
        onEventClick: () => {},
        onEventMove
      });
      const row = document.querySelector('[role="group"][aria-live="polite"] button');
      dropOn(row as Element, strayTarget(iso));

      const [year, month, day] = iso.split('-').map(Number);
      expect(onEventMove).toHaveBeenCalledTimes(1);
      expect(onEventMove.mock.calls[0].slice(1)).toEqual([
        new Date(year, month - 1, day, 22),
        new Date(year, month - 1, day + 1, 6)
      ]);
    });
  });

  it.each(Object.entries(onto))('from the hour grid keeps the clock times: %s', (_label, iso) => {
    inTimeZone('Europe/Berlin', () => {
      const onEventMove = vi.fn();
      render({
        view: 'week',
        defaultDate: new Date(2026, 2, 10),
        events: [timed(new Date(2026, 2, 10, 22), new Date(2026, 2, 11, 6))],
        draggable: true,
        onEventMove
      });
      dropOn(blocksPerColumn()[1][0], strayTarget(iso));

      const [year, month, day] = iso.split('-').map(Number);
      expect(onEventMove.mock.calls[0].slice(1)).toEqual([
        new Date(year, month - 1, day, 22),
        new Date(year, month - 1, day + 1, 6)
      ]);
    });
  });

  it.each(['week', 'month'] as const)(
    'gives an event without an end none: in the %s view newEnd is newStart',
    (view) => {
      const onEventMove = vi.fn();
      render({
        view,
        value: new Date(2026, 2, 10),
        defaultDate: new Date(2026, 2, 10),
        events: [timed(new Date(2026, 2, 10, 14))],
        draggable: true,
        onEventClick: () => {},
        onEventMove
      });
      const source =
        view === 'week'
          ? blocksPerColumn()[1][0]
          : document.querySelector('[role="group"][aria-live="polite"] button');
      dropOn(source as Element, dayTarget('2026-03-12'));

      const moved = new Date(2026, 2, 12, 14);
      expect(onEventMove.mock.calls[0].slice(1)).toEqual([moved, moved]);
    }
  );

  it('never reports an end before the start of an all-day event', () => {
    const onEventMove = vi.fn();
    render({
      view: 'month',
      value: new Date(2026, 2, 10),
      // An `end` on the same day, stored without the clock time `start` has.
      events: [
        { id: 'e', title: 'Shift', start: new Date(2026, 2, 10, 12), end: new Date(2026, 2, 10) }
      ],
      draggable: true,
      onEventClick: () => {},
      onEventMove
    });
    dropOn(
      document.querySelector('[role="group"][aria-live="polite"] button') as Element,
      dayTarget('2026-03-12')
    );
    const moved = new Date(2026, 2, 12, 12);
    expect(onEventMove.mock.calls[0].slice(1)).toEqual([moved, moved]);
  });
});

describe('onEventMove in the week, day and agenda views', () => {
  const HOUR = '[data-day-column]';
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);
  const meeting = timed(at(10, 14), at(10, 15));
  const holiday: CalendarEvent = { id: 'h', title: 'Holiday', start: at(10, 0), end: at(12, 0) };

  function show(view: 'week' | 'day' | 'agenda', props: ComponentProps<typeof Calendar> = {}) {
    const onEventMove = vi.fn();
    render({
      view,
      defaultDate: at(10, 0),
      agendaDays: 7,
      events: [meeting],
      draggable: true,
      onEventMove,
      ...props
    });
    layOut();
    return onEventMove;
  }
  const drawn = (title: string) => {
    const label = [...document.querySelectorAll('button, [class*="cursor-grab"]')];
    return label.filter((el) => el.textContent?.includes(title));
  };
  const times = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.map((call) => call.slice(1));

  it.each([
    ['day', at(10, 20, 30), at(10, 13)],
    ['week', at(10, 5), at(10, 13)],
    // Its part for the 10th is only the end of it.
    ['week', at(9, 20), undefined]
  ] as const)(
    'gives an event from above the hours the time it is dropped on: %s',
    (view, start, moved) => {
      const night = timed(start, at(10, 6));
      if (moved) night.end = new Date(+start + 3_600_000);
      const hours = { timeGridStartHour: 8, timeGridEndHour: 18 };
      const onEventMove = show(view, { events: [night], ...hours });
      const tile = drawn('Shift').at(-1) as Element;
      expect(tile.closest(HOUR)).toBeNull();
      dropOn(tile, dayTarget('2026-03-10', HOUR), 520);
      expect(onEventMove.mock.calls[0]?.[1]).toEqual(moved);
    }
  );

  it('takes the day of another hour column, and the time when it is dropped lower', () => {
    const onEventMove = show('week');
    dropOn(drawn('Shift')[0], dayTarget('2026-03-12', HOUR));
    dropOn(drawn('Shift')[0], dayTarget('2026-03-12', HOUR), 97);
    dropOn(drawn('Shift')[0], dayTarget('2026-03-10', HOUR), -30);
    expect(times(onEventMove)).toEqual([
      [at(12, 14), at(12, 15)],
      [at(12, 15, 30), at(12, 16, 30)],
      [at(10, 13, 30), at(10, 14, 30)]
    ]);
  });

  it('takes a time in the day view, and a day from the mini calendar', () => {
    const onEventMove = show('day', { showMiniCalendar: true });
    dropOn(drawn('Shift')[0], dayTarget('2026-03-10', HOUR), 60);
    dropOn(drawn('Shift')[0], dayTarget('2026-03-31'), 60);
    expect(times(onEventMove)).toEqual([
      [at(10, 15), at(10, 16)],
      [at(31, 14), at(31, 15)]
    ]);
  });

  it('takes the day of another group in the agenda, without `onEventClick` too', () => {
    const onEventMove = show('agenda', { events: [meeting, { ...holiday, start: at(12, 0) }] });
    dropOn(drawn('Shift')[0], dayTarget('2026-03-12'));
    expect(times(onEventMove)).toEqual([[at(12, 14), at(12, 15)]]);
  });

  it.each(['week', 'agenda'] as const)(
    'moves a longer event by the days between the two: %s',
    (view) => {
      const onEventMove = show(view, { events: [holiday, { ...meeting, start: at(14, 9) }] });
      // Tuesday to Thursday: picked up on Wednesday, dropped on Saturday.
      dropOn(drawn('Holiday')[1], dayTarget('2026-03-14'));
      expect(times(onEventMove)).toEqual([[at(13, 0), at(15, 0)]]);
    }
  );

  it('says nothing when the event is let go where it was', () => {
    const onEventMove = show('week', { events: [meeting, holiday] });
    dropOn(drawn('Shift')[0], dayTarget('2026-03-10', HOUR), 7);
    dropOn(drawn('Holiday')[1], dayTarget('2026-03-11'));
    expect(onEventMove).not.toHaveBeenCalled();
  });

  it('goes on when `events` changes under the pointer', () => {
    const onEventMove = vi.fn();
    const props = $state<ComponentProps<typeof Calendar>>({
      view: 'week',
      defaultDate: at(10, 0),
      locale: 'en-US',
      animated: false,
      timeGridStartHour: 0,
      timeGridEndHour: 24,
      events: [meeting],
      draggable: true,
      onEventMove
    });
    const instance = mount(Calendar, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
    layOut();

    const target = dayTarget('2026-03-12', HOUR);
    document.elementsFromPoint = () => [target];
    pointer(drawn('Shift')[0], 'pointerdown', 0, 200);
    pointer(document, 'pointermove', 50, 200);
    props.events = [{ ...meeting, title: 'Shift, renamed' }];
    flushSync();
    pointer(document, 'pointermove', 60, 200);
    // Through the formatter, which keeps the time zone that a test before this one set.
    const time = formatTimeRange(meeting.start, undefined, 'en-US');
    expect(document.body.lastElementChild?.textContent).toBe(`${time} Shift, renamed`);
    pointer(document, 'pointerup', 60, 200);

    expect(onEventMove.mock.calls[0][0].title).toBe('Shift, renamed');
    expect(document.body.style.cursor).toBe('');
  });

  it('goes on when all props change with `events`, as in a spread', () => {
    let options = $state.raw({ draggable: true, events: [holiday] });
    const onEventMove = vi.fn();
    const instance = mount(Calendar, {
      target: document.body,
      props: {
        view: 'week',
        defaultDate: at(10, 0),
        animated: false,
        onEventMove,
        get draggable() {
          return options.draggable;
        },
        get events() {
          return options.events;
        }
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    const target = dayTarget('2026-03-13');
    document.elementsFromPoint = () => [target];
    pointer(drawn('Holiday')[0], 'pointerdown', 0, 200);
    pointer(document, 'pointermove', 50, 200);
    options = { draggable: true, events: [{ ...holiday }] };
    flushSync();
    pointer(document, 'pointerup', 60, 200);
    expect(times(onEventMove)).toEqual([[at(13, 0), at(15, 0)]]);
  });

  it('leaves nothing behind when the event goes away under the pointer', () => {
    let events = $state.raw([meeting]);
    const onEventMove = vi.fn();
    const instance = mount(Calendar, {
      target: document.body,
      props: {
        view: 'week',
        defaultDate: at(10, 0),
        animated: false,
        draggable: true,
        onEventMove,
        get events() {
          return events;
        }
      }
    });
    dispose = () => unmount(instance);
    flushSync();
    layOut();
    const target = dayTarget('2026-03-12', HOUR);
    document.elementsFromPoint = () => [target];
    const children = document.body.childElementCount;
    pointer(drawn('Shift')[0], 'pointerdown', 0, 200);
    pointer(document, 'pointermove', 50, 200);
    expect(document.body.childElementCount).toBe(children + 1);
    expect(document.querySelector('[data-drop-hover]')).toBe(target);

    events = [];
    flushSync();
    pointer(document, 'pointerup', 50, 200);
    expect(document.body.childElementCount).toBe(children);
    expect(document.querySelector('[data-drop-active], [data-drop-hover]')).toBeNull();
    expect(document.body.style.cursor).toBe('');
    expect(onEventMove).not.toHaveBeenCalled();
  });

  it('is not dropped on another calendar', () => {
    const other = document.createElement('div');
    other.dataset.calendar = '';
    other.innerHTML = '<div data-drop-target="2026-03-12"></div>';
    document.body.append(other);
    const onEventMove = show('week');
    dropOn(drawn('Shift')[0], other.firstElementChild as Element);
    expect(onEventMove).not.toHaveBeenCalled();
  });

  it('is neither a click on the event nor a swipe to the next week', async () => {
    const onEventClick = vi.fn();
    const onNavigate = vi.fn();
    const onEventMove = show('week', { onEventClick, onNavigate });
    const block = drawn('Shift')[0];
    const target = dayTarget('2026-03-12', HOUR);
    document.elementsFromPoint = () => [target];
    // The browser's own order: `pointerup` on what lies there, then the click.
    pointer(block, 'pointerdown', 200, 200);
    pointer(block, 'pointermove', 0, 200);
    pointer(block, 'pointerup', 0, 200);
    pointer(block, 'click', 0, 200);
    expect(onEventMove).toHaveBeenCalledTimes(1);
    expect(onEventClick).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();

    // Only that click.
    await new Promise((resolve) => setTimeout(resolve));
    pointer(block, 'click', 0, 200);
    expect(onEventClick).toHaveBeenCalledTimes(1);
  });

  it('is not the beginning of a swipe that the next resize ends', () => {
    const onNavigate = vi.fn();
    const onEventResize = vi.fn();
    const onEventMove = show('week', { onNavigate, onEventResize, resizable: true });
    const block = drawn('Shift')[0];
    const target = dayTarget('2026-03-12', HOUR);
    document.elementsFromPoint = () => [target];
    pointer(block, 'pointerdown', 200, 200);
    pointer(block, 'pointermove', 400, 200);
    pointer(block, 'pointerup', 400, 200);

    const handle = block.querySelector('.cursor-row-resize') as HTMLElement;
    handle.setPointerCapture = () => {};
    pointer(handle, 'pointerdown', 400, 200);
    pointer(handle, 'pointermove', 400, 230);
    pointer(handle, 'pointerup', 400, 230);
    expect(onEventMove).toHaveBeenCalledTimes(1);
    expect(onEventResize).toHaveBeenCalledTimes(1);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('ends without a drop when the press has ended unseen', () => {
    const onEventMove = show('week');
    const children = document.body.childElementCount;
    const target = dayTarget('2026-03-12', HOUR);
    document.elementsFromPoint = () => [target];
    pointer(drawn('Shift')[0], 'pointerdown', 0, 200);
    pointer(document, 'pointermove', 50, 200);
    expect(document.body.childElementCount).toBe(children + 1);
    pointer(document, 'pointermove', 60, 200, { buttons: 0 });
    expect(document.body.childElementCount).toBe(children);
    pointer(document, 'pointerup', 60, 200);
    expect(onEventMove).not.toHaveBeenCalled();
  });

  it('does not begin with the click that opens the context menu on a Mac', () => {
    const onEventMove = show('week');
    const target = dayTarget('2026-03-12', HOUR);
    document.elementsFromPoint = () => [target];
    pointer(drawn('Shift')[0], 'pointerdown', 0, 200, { ctrlKey: true });
    pointer(document, 'pointermove', 50, 200);
    pointer(document, 'pointerup', 50, 200);
    expect(onEventMove).not.toHaveBeenCalled();
  });

  it('neither moves nor resizes an event of a disabled calendar', () => {
    const onEventMove = show('week', { disabled: true, resizable: true });
    const signs = '[data-drop-target], .cursor-row-resize, [class*="cursor-grab"]';
    expect(document.querySelector(signs)).toBeNull();
    dropOn(drawn('Shift')[0], strayTarget('2026-03-12'));
    expect(onEventMove).not.toHaveBeenCalled();
  });

  it('takes no drop unless events are draggable', () => {
    show('week', { draggable: false, onEventClick: () => {}, events: [meeting, holiday] });
    expect(drawn('Shift').length + drawn('Holiday').length).toBeGreaterThan(1);
    expect(document.querySelector('[data-drop-target]')).toBeNull();
  });

  describe('by finger', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    /** As `pointer`, by `pointerType`. */
    function touch(target: EventTarget, type: string, x: number, y: number, pointerType = 'touch') {
      const init = { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y };
      const event = new MouseEvent(type, { ...init, buttons: type === 'pointerup' ? 0 : 1 });
      target.dispatchEvent(Object.assign(event, { isPrimary: true, pointerType }));
    }
    /** Whether the browser may pan the page, send a click, or open its menu. */
    const allows = (el: Element, type: 'touchmove' | 'touchend' | 'contextmenu') =>
      el.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));

    it.each(['touch', 'pen'])('picks it up by resting on it, by %s', (pointerType) => {
      const onEventClick = vi.fn();
      const onNavigate = vi.fn();
      const onEventMove = show('week', { onEventClick, onNavigate });
      const block = drawn('Shift')[0] as HTMLElement;
      const target = dayTarget('2026-03-12', HOUR);
      document.elementsFromPoint = () => [target];
      const children = document.body.childElementCount;

      touch(block, 'pointerdown', 200, 200, pointerType);
      // The tremor of a finger at rest.
      touch(block, 'pointermove', 203, 204, pointerType);
      vi.advanceTimersByTime(LONG_PRESS - 1);
      expect(document.body.childElementCount).toBe(children);
      expect(allows(block, 'contextmenu')).toBe(false);
      vi.advanceTimersByTime(1);
      // It shows at once that it has been picked up, and holds the page from then on.
      expect(document.body.childElementCount).toBe(children + 1);
      expect(block.style.opacity).toBe('0.4');
      expect(allows(block, 'touchmove')).toBe(false);

      touch(block, 'pointermove', 0, 260, pointerType);
      touch(block, 'pointerup', 0, 260, pointerType);
      expect(allows(block, 'touchend')).toBe(false);
      // A tap on the resize handle, which shows this attachment no press.
      expect(allows(block, 'touchend')).toBe(true);
      pointer(block, 'click', 0, 260);
      expect(times(onEventMove)).toEqual([[at(12, 15), at(12, 16)]]);
      expect(onEventClick).not.toHaveBeenCalled();
      expect(onNavigate).not.toHaveBeenCalled();
      expect(allows(block, 'touchmove')).toBe(true);
      expect(allows(block, 'contextmenu')).toBe(true);
    });

    it.each([
      ['moves on at once', (block: Element) => touch(block, 'pointermove', 200, 240)],
      ['has begun to scroll', (block: Element) => touch(block, 'pointercancel', 200, 200)],
      ['is gone again', (block: Element) => touch(block, 'pointerup', 200, 200)]
    ])('leaves it when it %s', (_, act) => {
      const onEventMove = show('week');
      const block = drawn('Shift')[0];
      const target = dayTarget('2026-03-12', HOUR);
      document.elementsFromPoint = () => [target];
      const children = document.body.childElementCount;
      touch(block, 'pointerdown', 200, 200);
      act(block);
      expect(allows(block, 'touchmove')).toBe(true);
      expect(allows(block, 'touchend')).toBe(true);
      vi.advanceTimersByTime(2 * LONG_PRESS);
      touch(block, 'pointermove', 200, 300);
      touch(block, 'pointerup', 200, 300);
      expect(document.body.childElementCount).toBe(children);
      expect(onEventMove).not.toHaveBeenCalled();
    });

    it('can still turn the page from one', () => {
      const onNavigate = vi.fn();
      const onEventMove = show('week', { onNavigate });
      const block = drawn('Shift')[0];
      touch(block, 'pointerdown', 200, 200);
      touch(block, 'pointermove', 100, 200);
      touch(block, 'pointerup', 100, 200);
      expect(onNavigate).toHaveBeenCalledTimes(1);
      expect(onEventMove).not.toHaveBeenCalled();
    });

    it('lets the tap after a drag by mouse through', () => {
      show('week');
      const block = drawn('Shift')[0];
      dropOn(block, dayTarget('2026-03-12', HOUR));
      expect(allows(block, 'touchend')).toBe(true);
    });

    it('reports nothing when it lets go where it picked the event up', () => {
      const onEventMove = show('week');
      const block = drawn('Shift')[0] as HTMLElement;
      const target = dayTarget('2026-03-10', HOUR);
      document.elementsFromPoint = () => [target];
      touch(block, 'pointerdown', 200, 200);
      // It strayed by more than half a step of 15 minutes before that.
      touch(block, 'pointermove', 200, 209);
      vi.advanceTimersByTime(LONG_PRESS);
      expect(document.body.lastElementChild?.textContent).toBe(
        `${formatTimeRange(at(10, 14), undefined, 'en-US')} Shift`
      );
      touch(block, 'pointerup', 200, 209);
      expect(onEventMove).not.toHaveBeenCalled();
      expect(block.style.opacity).toBe('');
      // The next tap is a click again.
      touch(block, 'pointerdown', 200, 200);
      touch(block, 'pointerup', 200, 200);
      expect(allows(block, 'touchend')).toBe(true);
    });
  });
});

describe('a resize that is not taken over', () => {
  it('gives the event its height back', () => {
    render({
      view: 'day',
      defaultDate: new Date(2026, 2, 10),
      events: [timed(new Date(2026, 2, 10, 12), new Date(2026, 2, 10, 18))],
      resizable: true
    });
    const block = blocksPerColumn()[0][0] as HTMLElement;
    const handle = block.querySelector('.cursor-row-resize') as HTMLElement;
    handle.setPointerCapture = () => {};
    expect(block.style.height).toBe('25%');

    pointer(handle, 'pointerdown', 0, 0);
    pointer(handle, 'pointermove', 0, 60);
    flushSync();
    expect(block.style.height).toBe('60px');
    pointer(handle, 'pointerup', 0, 60);
    flushSync();
    expect(block.style.height).toBe('25%');
  });
});
