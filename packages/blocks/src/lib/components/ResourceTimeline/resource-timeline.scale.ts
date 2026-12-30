/**
 * Layout of the scale views (`month`, `quarter`, `year`): each lane is one stretch of time, and an
 * item sits on it in percent instead of in day columns.
 *
 * Whether a label fits, and which labels would run into each other, depends on pixels. The caller
 * measures them; everything a browser has to paint before that is in percent, so only the rows and
 * the side of a label can change once it has.
 */
import { nextDay } from '#lib/date/compare.js';
import { clampDate, daysBetween, endOfWeek, formatDate } from '#lib/date/index.js';
import { packSpans } from '#lib/internal/date-grid/pack-spans.js';
import { parseTimelineDate, type TimelineWindow } from './resource-timeline.engine';
import type {
  TimelineReferenceLine,
  TimelineScaleView,
  TimelineSpanContext
} from './resource-timeline.types';

/** Smallest mark for an item, in px. A day in a year is about 3px wide. */
export const MARK_SIZE = 10;
/** Room on both sides of the mark, so that one without a label is still 24px wide to a finger. */
export const MARK_PAD = 7;
/** Between a mark and its label. */
export const LABEL_GAP = 4;
/** A bar narrower than this has no room for a label, in px. */
const MIN_LABELLED_BAR = 40;

/** A stretch of the axis with a label of its own: a week of a month, or a month. */
export interface TimelineSegment {
  /** First day of the stretch. */
  date: Date;
  label: string;
  /** Number of days, the relative width of the stretch. */
  days: number;
  /** Where it starts, in percent of the window. */
  left: number;
}

/** The stretches of the axis, first to last. `narrow` writes a month as one letter. */
export function getTimelineSegments(
  win: TimelineWindow,
  view: TimelineScaleView,
  weekStartsOn: number,
  locale: string,
  narrow = false
): TimelineSegment[] {
  const total = daysBetween(win.start, win.end) + 1;
  const label: Intl.DateTimeFormatOptions =
    view === 'month'
      ? { day: 'numeric' }
      : { month: narrow ? 'narrow' : view === 'quarter' ? 'long' : 'short' };
  const segments: TimelineSegment[] = [];
  let date = win.start;
  while (date <= win.end) {
    const last =
      view === 'month'
        ? endOfWeek(date, weekStartsOn)
        : new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const end = clampDate(last, undefined, win.end);
    segments.push({
      date,
      label: formatDate(date, locale, label),
      days: daysBetween(date, end) + 1,
      left: (daysBetween(win.start, date) / total) * 100
    });
    date = nextDay(end);
  }
  return segments;
}

/**
 * Where a label goes that stands beside a point: after it, or before it when it fits there better,
 * because of the end of the lane or of a line that would run through it.
 */
interface BesidePlacement {
  side: 'after' | 'before';
  /** Most px the label may take. */
  room: number;
  /** The px the point and its label cover. */
  from: number;
  to: number;
}

function placeBeside(
  centre: number,
  half: number,
  label: number,
  track: number,
  lines: readonly number[] = []
): BesidePlacement {
  const from = Math.max(0, centre - half);
  const to = Math.min(track, centre + half);
  // Below zero where the mark itself would reach over the edge. Even without a label it then
  // has to be placed from the other side.
  const after = track - (centre + half) - LABEL_GAP;
  const before = centre - half - LABEL_GAP;
  // From the centre, because a line beside the mark can lie under its padding.
  const crossed = (start: number, end: number) => lines.some((at) => at > start && at < end);
  const clearAfter = label <= after && !crossed(centre, to + LABEL_GAP + label);
  const clearBefore = label <= before && !crossed(from - LABEL_GAP - label, centre);
  const goesAfter = clearAfter || (!clearBefore && (label <= after || after >= before));
  const side = goesAfter ? 'after' : 'before';
  const room = Math.max(0, goesAfter ? after : before);
  const taken = label > 0 ? LABEL_GAP + Math.min(label, room) : 0;
  return {
    side,
    room,
    from: side === 'before' ? from - taken : from,
    to: side === 'after' ? to + taken : to
  };
}

/** One item on a lane of a scale view. */
export interface ScaleItem<T> {
  span: TimelineSpanContext<T>;
  /** 0-based stack row inside the lane. */
  row: number;
  /** Start and width, in percent of the window. */
  left: number;
  width: number;
  /** Set when the item is a mark with its label beside it, instead of a bar around its label. */
  beside?: Pick<BesidePlacement, 'side' | 'room'>;
}

/** Options for {@link layoutScaleLane}. */
export interface ScaleLaneOptions<T> {
  /** Number of days in the window. */
  dayCount: number;
  /** Width of the lane, in px. */
  trackWidth: number;
  /** Width the label of an item needs beside its mark, in px. `0` without a label. */
  labelWidth: (span: TimelineSpanContext<T>) => number;
  /** Where lines cross the lane, in percent of the window. */
  lines?: readonly number[];
  /** Rows to keep; the rest are counted. */
  maxRows?: number;
}

/**
 * Stack the items of one lane. Bars take the upper rows, so that a lane's periods stay in one line
 * and its events gather below them. The items keep their order, earliest first.
 */
export function layoutScaleLane<T>(
  spans: readonly TimelineSpanContext<T>[],
  { dayCount, trackWidth, labelWidth, lines = [], maxRows }: ScaleLaneOptions<T>
): { items: ScaleItem<T>[]; rows: number; overflow: number } {
  const crossings = lines.map((left) => (left / 100) * trackWidth);
  const placed = spans.map((span) => {
    const left = (span.startCol / dayCount) * 100;
    const width = (span.spanCols / dayCount) * 100;
    const from = (left / 100) * trackWidth;
    const to = ((left + width) / 100) * trackWidth;
    if (span.totalDays > 1 && to - from >= MIN_LABELLED_BAR) {
      return { item: { span, row: 0, left, width } as ScaleItem<T>, from, to };
    }
    const beside = placeBeside(
      (from + to) / 2,
      Math.max(MARK_SIZE, to - from) / 2 + MARK_PAD,
      labelWidth(span),
      trackWidth,
      crossings
    );
    const { side, room } = beside;
    return {
      item: { span, row: 0, left, width, beside: { side, room } } as ScaleItem<T>,
      from: beside.from,
      to: beside.to
    };
  });

  const { packed, overflow } = packSpans(
    [...placed.filter(({ item }) => !item.beside), ...placed.filter(({ item }) => item.beside)],
    Math.max(1, Math.ceil(trackWidth)),
    // Two bars that meet share an edge, not a pixel.
    ({ from, to }) => ({ startCol: Math.round(from), endCol: Math.round(to) - 1 }),
    maxRows
  );
  const rows = new Map(packed.map(({ span, row }) => [span.item, row]));

  return {
    items: placed.flatMap(({ item }) => {
      const row = rows.get(item);
      return row === undefined ? [] : [{ ...item, row }];
    }),
    rows: packed.reduce((most, { row }) => Math.max(most, row + 1), 1),
    overflow
  };
}

/** A reference line inside the window, before its label has a place. */
export interface ScaleLine {
  key: string;
  date: Date;
  label: string;
  color?: string;
  isToday: boolean;
  /** The middle of its day, in percent of the window. */
  left: number;
}

/** A reference line with the place of its label above the lanes. */
export interface PlacedScaleLine extends ScaleLine {
  row: number;
  side: BesidePlacement['side'];
  /** Most px the label may take. */
  room: number;
}

/** The lines that fall into the window, earliest first. */
export function getScaleLines(
  lines: readonly TimelineReferenceLine[],
  win: TimelineWindow,
  today: { date: Date; label: string } | undefined
): ScaleLine[] {
  const total = daysBetween(win.start, win.end) + 1;
  const visible: ScaleLine[] = [];
  const add = (date: Date, line: Omit<ScaleLine, 'date' | 'left'>) => {
    if (date < win.start || date > win.end) return;
    visible.push({ ...line, date, left: ((daysBetween(win.start, date) + 0.5) / total) * 100 });
  };
  if (today) add(today.date, { key: 'today', label: today.label, isToday: true });
  lines.forEach(({ date: raw, label, color }, index) => {
    const date = parseTimelineDate(raw);
    if (date) add(date, { key: `${index}`, label, color, isToday: false });
    else if (import.meta.env?.DEV) {
      console.warn(
        `[ResourceTimeline] the reference line ${JSON.stringify(label)} has a date no calendar ` +
          "day could be read from, so it is not drawn. Pass a `Date` or a `'YYYY-MM-DD'` string."
      );
    }
  });
  return visible.sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** Give each line's label a side and a row, so that no two labels overlap. */
export function placeScaleLines(
  lines: readonly ScaleLine[],
  trackWidth: number,
  labelWidth: (line: ScaleLine) => number
): { lines: PlacedScaleLine[]; rows: number } {
  const placed = lines.map((line) => {
    return {
      line,
      ...placeBeside((line.left / 100) * trackWidth, 0, labelWidth(line), trackWidth)
    };
  });
  const { packed } = packSpans(placed, Math.max(1, Math.ceil(trackWidth)), ({ from, to }) => ({
    startCol: Math.floor(from),
    endCol: Math.ceil(to)
  }));
  return {
    lines: packed.map(({ span, row }) => ({ ...span.line, side: span.side, room: span.room, row })),
    rows: packed.reduce((most, { row }) => Math.max(most, row + 1), 0)
  };
}
