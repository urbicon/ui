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
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inTimeZone } from '#lib/date/__fixtures__/time-zones.js';
import Calendar from './Calendar.svelte';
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

const pointer = (target: EventTarget, type: string, x = 0, y = 0) =>
  target.dispatchEvent(
    new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, clientX: x, clientY: y })
  );

/** Drags `el` onto the day `iso`, wherever that day may be on the page. */
function dropOn(el: Element, iso: string) {
  const day = document.querySelector(`[data-date="${iso}"]`) ?? document.createElement('div');
  (day as HTMLElement).dataset.date = iso;
  document.elementsFromPoint = () => [day];
  pointer(el, 'pointerdown');
  pointer(document, 'pointermove', 50, 50);
  pointer(document, 'pointerup', 50, 50);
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
        // The block, which takes a height in pixels while it is dragged.
        const dragged = this.style.height.endsWith('px');
        const height = dragged ? Number.parseFloat(this.style.height) : bottom - top;
        return { top, bottom: top + height, height } as DOMRect;
      });
      const handle = blocksPerColumn()[column][0].querySelector(
        '.cursor-row-resize'
      ) as HTMLElement;
      handle.setPointerCapture = () => {};
      handle.releasePointerCapture = () => {};
      pointer(handle, 'pointerdown', 0, 0);
      pointer(handle, 'pointermove', 0, 60);
      pointer(handle, 'pointerup', 0, 60);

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
      dropOn(row as Element, iso);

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
      dropOn(blocksPerColumn()[1][0], iso);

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
      dropOn(source as Element, '2026-03-12');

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
      '2026-03-12'
    );
    const moved = new Date(2026, 2, 12, 12);
    expect(onEventMove.mock.calls[0].slice(1)).toEqual([moved, moved]);
  });
});
