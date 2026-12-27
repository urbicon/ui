// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inTimeZone } from '#lib/date/__fixtures__/time-zones.js';
import { type ResizableEventOptions, resizableEvent } from './calendar.drag';
import type { CalendarEvent } from './calendar.types';

// The resizableEvent attachment over plain DOM nodes: the handle in its event block
// in an hour column, as CalendarTimeEvent draws them. jsdom lays nothing out, so the
// boxes are stubbed, and it has no pointer events or capture: MouseEvents with the
// pointer type names reach the same listeners.

afterEach(() => {
  document.body.replaceChildren();
  document.body.style.cursor = '';
});

const box = (el: Element, top: number, height: number) => {
  el.getBoundingClientRect = () => ({ top, height, bottom: top + height }) as DOMRect;
};

const pointer = (type: string, clientY: number, buttons = 1) =>
  new MouseEvent(type, { buttons, clientY });

const MORNING: CalendarEvent = {
  id: 'e1',
  title: 'Resize me',
  start: new Date(2026, 5, 15, 9, 0),
  end: new Date(2026, 5, 15, 10, 0),
  allDay: false
};

/** An hour column from y = 100 on, and in it a block from `top` that is `height` tall. */
function setup(
  options: Partial<ResizableEventOptions> = {},
  { columnHeight = 624, top = 196, height = 48 } = {}
) {
  const [column, block, handle] = Array.from({ length: 3 }, () => document.createElement('div'));
  column.dataset.dayColumn = '';
  block.append(handle);
  column.append(block);
  document.body.append(column);
  box(column, 100, columnHeight);
  box(block, top, height);
  handle.setPointerCapture = () => {};

  const onResize = vi.fn();
  const onResizeEnd = vi.fn();
  const current: ResizableEventOptions = {
    event: MORNING,
    date: new Date(2026, 5, 15),
    startHour: 7,
    endHour: 20,
    onResize,
    onResizeEnd,
    ...options
  };
  const teardown = resizableEvent(() => current)(handle) as () => void;
  const drag = (from: number, to: number, end = 'pointerup') => {
    handle.dispatchEvent(pointer('pointerdown', from));
    handle.dispatchEvent(pointer('pointermove', to));
    handle.dispatchEvent(pointer(end, to));
  };
  return { handle, column, current, onResize, onResizeEnd, teardown, drag };
}

describe('resizableEvent', () => {
  it('draws the height while it is dragged, then reports the end once', () => {
    const { handle, onResize, onResizeEnd } = setup();

    handle.dispatchEvent(pointer('pointerdown', 243));
    handle.dispatchEvent(pointer('pointermove', 283));
    expect(document.body.style.cursor).toBe('row-resize');
    expect(onResize.mock.calls).toEqual([[88]]);

    handle.dispatchEvent(pointer('pointerup', 283));
    expect(document.body.style.cursor).toBe('');
    expect(onResize.mock.calls).toEqual([[88], [undefined]]);
    expect(onResizeEnd).toHaveBeenCalledTimes(1);
  });

  it('is over with an unmount, and reports nothing', () => {
    const { handle, onResize, onResizeEnd, teardown } = setup();

    handle.dispatchEvent(pointer('pointerdown', 243));
    handle.dispatchEvent(pointer('pointermove', 283));
    teardown();
    expect(document.body.style.cursor).toBe('');
    expect(onResize).toHaveBeenLastCalledWith(undefined);

    handle.dispatchEvent(pointer('pointermove', 343));
    handle.dispatchEvent(pointer('pointerup', 343));
    expect(onResize).toHaveBeenCalledTimes(2);
    expect(onResizeEnd).not.toHaveBeenCalled();
  });

  it('reports nothing when the press has ended unseen', () => {
    const { handle, onResize, onResizeEnd } = setup();
    handle.dispatchEvent(pointer('pointerdown', 243));
    handle.dispatchEvent(pointer('pointermove', 283));
    handle.dispatchEvent(pointer('pointermove', 303, 0));
    expect(onResize).toHaveBeenLastCalledWith(undefined);
    handle.dispatchEvent(pointer('pointerup', 303));
    expect(onResizeEnd).not.toHaveBeenCalled();
  });

  it('reports nothing when the browser takes the pointer away', () => {
    const { onResize, onResizeEnd, drag } = setup();
    drag(243, 283, 'pointercancel');
    expect(onResize).toHaveBeenLastCalledWith(undefined);
    expect(onResizeEnd).not.toHaveBeenCalled();
  });

  it('is a click when the pointer does not travel, also at the end of the grid', () => {
    // 19:00 to 23:00: the block is cut off at 20:00, where the grid ends.
    const event = { ...MORNING, start: new Date(2026, 5, 15, 19), end: new Date(2026, 5, 15, 23) };
    const { onResize, onResizeEnd, drag } = setup({ event }, { top: 676, height: 48 });
    drag(722, 724);
    expect(onResize).not.toHaveBeenCalled();
    expect(onResizeEnd).not.toHaveBeenCalled();
  });

  it('reports the event as it is when the handle is let go', () => {
    const { handle, current, onResizeEnd } = setup();
    handle.dispatchEvent(pointer('pointerdown', 244));
    current.event = { ...MORNING, title: 'Renamed' };
    handle.dispatchEvent(pointer('pointermove', 292));
    handle.dispatchEvent(pointer('pointerup', 292));
    expect(onResizeEnd).toHaveBeenCalledWith(current.event, new Date(2026, 5, 15, 11));
  });

  it('measures against the hour column, not the scroll port with the strip above it (#96)', () => {
    // Against a port that starts 78 px higher, 12:00 would be read as 13:00.
    const { column, onResizeEnd, drag } = setup();
    const port = document.createElement('div');
    port.append(column);
    document.body.append(port);
    box(port, 22, 702);
    drag(244, 340);
    expect(onResizeEnd.mock.calls[0][1]).toEqual(new Date(2026, 5, 15, 12));
  });
});

describe('resizableEvent commits a time on the day of the column', () => {
  /** The end a handle reports when it is let go at `minutes` on `date`, in a 0–24 grid of 1 px a minute. */
  function dropAt(
    minutes: number,
    event: Pick<CalendarEvent, 'start' | 'end'>,
    date: Date,
    options: Partial<ResizableEventOptions> = {}
  ): Date {
    const { startHour = 0, endHour = 24 } = options;
    const bottom = 100 + minutes - startHour * 60;
    const { onResizeEnd, drag } = setup(
      {
        event: { id: 'e', title: 'e', allDay: false, ...event },
        date,
        startHour,
        endHour,
        ...options
      },
      // Taken up 20 px above, so that the way to `bottom` is a drag.
      { columnHeight: (endHour - startHour) * 60, top: 100, height: bottom - 120 }
    );
    drag(bottom - 20, bottom);
    return onResizeEnd.mock.calls[0][1];
  }

  const night = { start: new Date(2026, 2, 10, 22), end: new Date(2026, 2, 11, 6) };

  it('on the second day of an overnight event', () => {
    expect(dropAt(7 * 60, night, new Date(2026, 2, 11))).toEqual(new Date(2026, 2, 11, 7));
    expect(dropAt(4 * 60, night, new Date(2026, 2, 11))).toEqual(new Date(2026, 2, 11, 4));
  });

  it('on the first day of one', () => {
    expect(dropAt(23 * 60, night, new Date(2026, 2, 10))).toEqual(new Date(2026, 2, 10, 23));
  });

  it('on any day of a longer event', () => {
    const fair = { start: new Date(2026, 2, 10, 9), end: new Date(2026, 2, 13, 17) };
    expect(dropAt(12 * 60, fair, new Date(2026, 2, 12))).toEqual(new Date(2026, 2, 12, 12));
  });

  it('measures the minimum duration from the real start', () => {
    // The day before, 23:50 is ten minutes away from midnight and 25 from 00:15.
    const late = { start: new Date(2026, 2, 10, 23, 50), end: new Date(2026, 2, 11, 2) };
    const nextDay = new Date(2026, 2, 11);
    expect(dropAt(15, late, nextDay)).toEqual(new Date(2026, 2, 11, 0, 15));
    expect(dropAt(15, late, nextDay, { minDuration: 60 })).toEqual(new Date(2026, 2, 11, 0, 50));
    const morning = { start: new Date(2026, 2, 10, 9), end: new Date(2026, 2, 10, 11) };
    expect(dropAt(9 * 60, morning, new Date(2026, 2, 10))).toEqual(new Date(2026, 2, 10, 9, 15));
  });

  it('stays inside the grid', () => {
    const evening = { start: new Date(2026, 2, 10, 19), end: new Date(2026, 2, 10, 20) };
    const day = new Date(2026, 2, 10);
    expect(dropAt(22 * 60, evening, day, { startHour: 7, endHour: 20 })).toEqual(
      new Date(2026, 2, 10, 20)
    );
    // The bottom of a whole-day grid is the midnight that closes the day.
    expect(dropAt(25 * 60, evening, day)).toEqual(new Date(2026, 2, 11));
  });

  it('reads the clock on the days it changes', () => {
    inTimeZone('Europe/Berlin', () => {
      for (const day of [new Date(2026, 2, 29), new Date(2026, 9, 25)]) {
        const start = new Date(day.getFullYear(), day.getMonth(), day.getDate() - 1, 22);
        const end = dropAt(7 * 60, { start }, day);
        expect(end).toEqual(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 7));
      }
    });
  });
});
