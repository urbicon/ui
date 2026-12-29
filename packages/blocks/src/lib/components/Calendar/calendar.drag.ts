/**
 * Dragging an event to another day or hour, and resizing it by its bottom edge.
 * Native Pointer Events, so mouse, pen and touch alike.
 *
 * Both attachments take what changes through functions and read it when they
 * need it. An attachment whose expression reads the event is torn down, and the
 * gesture with it, as soon as `events` changes under the pointer.
 *
 * A finger scrolls the page from an event as from anywhere else. It picks the
 * event up by resting on it. Only the resize handle keeps the finger to itself, by
 * `touch-action: none`.
 */

import type { Attachment } from 'svelte/attachments';
import { formatTimeRange, isoToDate } from '#lib/date/index.js';
import type { CalendarContext } from './calendar.context';
import { type EventDrop, moveDroppedEvent, SNAP_MINUTES, startShare } from './calendar.engine';
import type { CalendarEvent } from './calendar.types';

/** How far, in px, a press travels before it is a drag and no longer a click. */
const DRAG_THRESHOLD = 5;

/** How long, in ms, a finger or a pen rests on an event to pick it up. */
export const LONG_PRESS = 400;

/** How far, in px, it may stray meanwhile. */
const REST_TOLERANCE = 10;

const CALENDAR = '[data-calendar]';

/** The box that spans exactly `timeGridStartHour`…`timeGridEndHour`. */
const HOUR_COLUMN = '[data-day-column]';

/** Ctrl and a click is the context menu on a Mac, which keeps the end of the press. */
const begins = (e: PointerEvent) => e.button === 0 && !e.ctrlKey && e.isPrimary !== false;

/**
 * Whether the pointer moves on without the press: its end went to a menu, a
 * dialog of the browser or another window. The next click would drop the event.
 * A finger that moves is down.
 */
const isLost = (e: PointerEvent) => e.buttons === 0 && e.pointerType !== 'touch';

/** Scrolls the page when it moves, which a mouse does not. */
const scrolls = (e: PointerEvent) => e.pointerType === 'touch' || e.pointerType === 'pen';

const travelled = (
  e: PointerEvent,
  from: { x: number; y: number },
  distance: number = DRAG_THRESHOLD
) => Math.abs(e.clientX - from.x) + Math.abs(e.clientY - from.y) >= distance;

/** How far down its hour column the pointer is: 0 at the top edge, 1 at the bottom. */
function shareOf(column: Element, e: PointerEvent): number {
  const { top, height } = column.getBoundingClientRect();
  return (e.clientY - top) / height;
}

/**
 * The browser ends a gesture with a click: on the element it began on when it
 * ends there too, which would open the event that has just been moved, else on
 * what holds both ends. After a mouse it comes in the task of the `pointerup`, or
 * not at all; after a finger later, unless its `touchend` is refused.
 */
function swallowClick(node: Node) {
  const swallow = (e: Event) => {
    const target = e.target as Node;
    if (!node.contains(target) && !target.contains(node)) return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('click', swallow, { capture: true });
  setTimeout(() => window.removeEventListener('click', swallow, { capture: true }));
}

// ─── Drag ───────────────────────────────────────────────────

export interface DraggableEventOptions {
  event: () => CalendarEvent;
  /** The day this element stands for, which is one of several for a longer event. */
  day: () => Date;
  calendar: Pick<
    CalendarContext,
    'locale' | 'timeGridStartHour' | 'timeGridEndHour' | 'onEventMove'
  >;
}

/**
 * Makes the element an event is drawn in draggable. It is dropped on whatever
 * names its day as `data-drop-target="2026-03-09"`, in the same calendar: on
 * another one, the move would be reported for the event of this one.
 */
export function draggableEvent(opts: DraggableEventOptions): Attachment<HTMLElement> {
  return (node) => {
    // `share` is where in an hour column the pointer holds the event.
    let press: { id: number; x: number; y: number; share: number | undefined } | undefined;
    // Kept, since an unmount takes `node` out of the document before it ends the drag.
    let calendar: Element | null = null;
    let ghost: HTMLElement | undefined;
    let hovered: HTMLElement | undefined;
    let rest: ReturnType<typeof setTimeout> | undefined;
    // Where the finger is while it rests.
    let resting: PointerEvent | undefined;
    // By a finger, whose `touchend` follows its `pointerup`.
    let pickedUp = false;

    const hours = () => ({
      startHour: opts.calendar.timeGridStartHour,
      endHour: opts.calendar.timeGridEndHour
    });

    // An event above the hours is held by its start.
    function heldAt(e: PointerEvent): number | undefined {
      const column = node.closest(HOUR_COLUMN);
      return column ? shareOf(column, e) : startShare(opts.event(), opts.day(), hours());
    }

    function handlePointerDown(e: PointerEvent) {
      if (!begins(e)) return;
      end();
      pickedUp = false;
      calendar = node.closest(CALENDAR);
      press = { id: e.pointerId, x: e.clientX, y: e.clientY, share: heldAt(e) };
      // On the document, so they arrive wherever the pointer goes, and in the
      // capture phase, so the end of a drag can be kept from the swipe that
      // turns the page.
      document.addEventListener('pointermove', handlePointerMove, true);
      document.addEventListener('pointerup', handlePointerUp, true);
      document.addEventListener('pointercancel', handlePointerCancel, true);
      if (scrolls(e)) {
        resting = e;
        rest = setTimeout(pickUpAtRest, LONG_PRESS);
      }
    }

    function handlePointerMove(e: PointerEvent) {
      if (!press || e.pointerId !== press.id) return;
      if (isLost(e)) {
        end();
        return;
      }
      if (ghost) {
        follow(e, ghost);
      } else if (scrolls(e)) {
        if (travelled(e, press, REST_TOLERANCE)) end();
        else resting = e;
      } else if (travelled(e, press)) {
        pickUp(e);
      }
    }

    // From where the finger is by now: what it strayed is no move of the event.
    function pickUpAtRest() {
      if (!press || !resting) return;
      press.share = heldAt(resting);
      pickUp(resting);
    }

    function pickUp(e: PointerEvent) {
      pickedUp = scrolls(e);
      ghost = createGhost();
      node.style.opacity = '0.4';
      document.body.style.cursor = 'grabbing';
      for (const el of targets()) el.dataset.dropActive = 'true';
      follow(e, ghost);
    }

    function follow(e: PointerEvent, label: HTMLElement) {
      const target = targetUnder(e);
      highlight(target);
      label.textContent = labelFor(target && dropOn(target, e));
      label.style.left = `${e.clientX - 60}px`;
      // Above a finger, which would cover it.
      label.style.top = `${e.clientY - (scrolls(e) ? 56 : 12)}px`;
    }

    // Once the event is picked up, the finger moves it and not the page. The
    // browser asks at the first move, and only a listener that was there when the
    // finger came down, and is not passive, can refuse.
    function handleTouchMove(e: TouchEvent) {
      if (ghost) e.preventDefault();
    }

    // The click that opens the event comes after this one, and only if it is let through.
    function handleTouchEnd(e: TouchEvent) {
      if (pickedUp) e.preventDefault();
      // Once: the resize handle keeps the next press to itself, and a tap there is one.
      pickedUp = false;
    }

    // Android asks for the context menu in a long press, which would cancel it.
    function handleContextMenu(e: Event) {
      if (rest !== undefined) e.preventDefault();
    }

    function handlePointerUp(e: PointerEvent) {
      if (!press || e.pointerId !== press.id) return;
      if (!ghost) {
        end();
        return;
      }
      e.stopPropagation();
      swallowClick(node);
      const event = opts.event();
      const target = targetUnder(e);
      const moved = target && moveTo(dropOn(target, e));
      end();
      if (moved) {
        opts.calendar.onEventMove?.(event, moved.start, moved.end ?? new Date(moved.start));
      }
    }

    function handlePointerCancel(e: PointerEvent) {
      if (e.pointerId === press?.id) end();
    }

    const targets = () => calendar?.querySelectorAll<HTMLElement>('[data-drop-target]') ?? [];

    // Every layer under the pointer: the hover card of a day may lie on top.
    function targetUnder(e: PointerEvent): HTMLElement | undefined {
      const under = document.elementsFromPoint(e.clientX, e.clientY);
      return [...targets()].find((target) => under.includes(target));
    }

    function dropOn(target: HTMLElement, e: PointerEvent): EventDrop {
      const from = press?.share;
      return {
        date: isoToDate(target.dataset.dropTarget ?? ''),
        share:
          from !== undefined && target.matches(HOUR_COLUMN) ? shareOf(target, e) - from : undefined
      };
    }

    const moveTo = (drop: EventDrop) => moveDroppedEvent(opts.event(), opts.day(), drop, hours());

    /** The title, and over an hour column the time it would start at. */
    function labelFor(drop: EventDrop | undefined): string {
      const { title, start } = opts.event();
      if (drop?.share === undefined) return title;
      const at = moveTo(drop)?.start ?? start;
      return `${formatTimeRange(at, undefined, opts.calendar.locale)} ${title}`;
    }

    function highlight(target: HTMLElement | undefined) {
      if (target === hovered) return;
      hovered?.style.removeProperty('box-shadow');
      delete hovered?.dataset.dropHover;
      hovered = target;
      if (!target) return;
      target.dataset.dropHover = 'true';
      target.style.boxShadow = 'inset 0 0 0 2px var(--color-primary, oklch(0.55 0.15 250))';
    }

    function createGhost(): HTMLElement {
      const el = document.createElement('div');
      // A popover, so it is above a dialog the calendar is in. The first lines
      // undo what the browser gives one.
      el.popover = 'manual';
      el.style.cssText = `
        inset: auto;
        margin: 0;
        border: 0;
        position: fixed;
        padding: 4px 12px;
        border-radius: 6px;
        background: var(--color-primary, oklch(0.65 0.15 250));
        color: white;
        font-size: 0.75rem;
        font-weight: 500;
        pointer-events: none;
        white-space: nowrap;
        max-width: 200px;
        overflow: hidden;
        text-overflow: ellipsis;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      `;
      document.body.appendChild(el);
      el.showPopover?.();
      return el;
    }

    function end() {
      press = undefined;
      clearTimeout(rest);
      rest = undefined;
      resting = undefined;
      document.removeEventListener('pointermove', handlePointerMove, true);
      document.removeEventListener('pointerup', handlePointerUp, true);
      document.removeEventListener('pointercancel', handlePointerCancel, true);
      if (!ghost) return;
      ghost.remove();
      ghost = undefined;
      node.style.opacity = '';
      document.body.style.cursor = '';
      highlight(undefined);
      for (const el of targets()) delete el.dataset.dropActive;
    }

    node.addEventListener('pointerdown', handlePointerDown);
    node.addEventListener('touchmove', handleTouchMove, { passive: false });
    node.addEventListener('touchend', handleTouchEnd, { passive: false });
    node.addEventListener('contextmenu', handleContextMenu);

    return () => {
      node.removeEventListener('pointerdown', handlePointerDown);
      node.removeEventListener('touchmove', handleTouchMove);
      node.removeEventListener('touchend', handleTouchEnd);
      node.removeEventListener('contextmenu', handleContextMenu);
      end();
    };
  };
}

// ─── Resize ─────────────────────────────────────────────────

export interface ResizableEventOptions {
  /** The event being resized. */
  event: CalendarEvent;
  /**
   * The day of the column the handle is in. The new end is a time on this day,
   * which is not the day the event starts on when the handle belongs to its
   * second day.
   */
  date: Date;
  /** Start hour of the time grid. */
  startHour: number;
  /** End hour of the time grid (exclusive). */
  endHour: number;
  /** Snap interval in minutes. @default 15 */
  snapMinutes?: number;
  /** Minimum event duration in minutes. @default 15 */
  minDuration?: number;
  /** The height, in px, to draw the event at while it is resized; `undefined` once that is over. */
  onResize?: (height: number | undefined) => void;
  /** Callback when resize completes. */
  onResizeEnd?: (event: CalendarEvent, newEnd: Date) => void;
}

/**
 * Makes the element the handle at the bottom of a time-grid event, which is its
 * parent. Dragging it changes when the event ends, in steps of `snapMinutes`.
 *
 * Pixels are mapped to minutes against the hour column. The scroll port cannot
 * stand in for it: it also holds the pinned strip above the hours (#96).
 */
export function resizableEvent(options: () => ResizableEventOptions): Attachment<HTMLElement> {
  return (handle) => {
    let press: { id: number; x: number; y: number; below: number } | undefined;
    let resizing = false;

    const block = () => (handle.parentElement ?? handle).getBoundingClientRect();

    function handlePointerDown(e: PointerEvent) {
      if (!begins(e)) return;
      e.stopPropagation(); // Not the start of a drag, nor of a swipe.
      end();
      press = {
        id: e.pointerId,
        x: e.clientX,
        y: e.clientY,
        below: block().bottom - e.clientY
      };
      handle.setPointerCapture(e.pointerId);
      handle.addEventListener('pointermove', handlePointerMove);
      handle.addEventListener('pointerup', handlePointerUp);
      handle.addEventListener('pointercancel', end);
    }

    function handlePointerMove(e: PointerEvent) {
      if (!press) return;
      if (isLost(e)) {
        end();
        return;
      }
      if (!resizing) {
        if (!travelled(e, press)) return;
        resizing = true;
        document.body.style.cursor = 'row-resize';
      }
      options().onResize?.(Math.max(e.clientY + press.below - block().top, 10));
    }

    function handlePointerUp(e: PointerEvent) {
      const column = handle.closest(HOUR_COLUMN);
      if (!press || !resizing || !column) {
        end();
        return;
      }
      swallowClick(handle);
      const {
        event,
        date,
        startHour,
        endHour,
        snapMinutes = SNAP_MINUTES,
        minDuration = 15,
        onResizeEnd
      } = options();
      const { top, height } = column.getBoundingClientRect();
      const bottom = (e.clientY + press.below - top) / height;
      const minutes = startHour * 60 + bottom * (endHour - startHour) * 60;
      const snapped = Math.round(minutes / snapMinutes) * snapMinutes;

      // The dropped clock time on the column's day, at least the minimum duration
      // after the start and at most the end of the grid.
      const timeAt = (minute: number) =>
        new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, minute).getTime();
      const shortest = event.start.getTime() + minDuration * 60_000;
      const newEnd = Math.min(Math.max(timeAt(snapped), shortest), timeAt(endHour * 60));

      end();
      onResizeEnd?.(event, new Date(newEnd));
    }

    function end() {
      if (!press) return;
      if (handle.hasPointerCapture?.(press.id)) handle.releasePointerCapture(press.id);
      press = undefined;
      handle.removeEventListener('pointermove', handlePointerMove);
      handle.removeEventListener('pointerup', handlePointerUp);
      handle.removeEventListener('pointercancel', end);
      if (!resizing) return;
      resizing = false;
      document.body.style.cursor = '';
      options().onResize?.(undefined);
    }

    handle.addEventListener('pointerdown', handlePointerDown);

    return () => {
      handle.removeEventListener('pointerdown', handlePointerDown);
      end();
    };
  };
}
