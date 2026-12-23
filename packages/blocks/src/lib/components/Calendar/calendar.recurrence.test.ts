/**
 * The recurrence engine against an independent oracle.
 *
 * `expandRecurrence` jumps to the window it is asked for. The oracle does the
 * opposite: it walks every calendar day from the start of the series, in UTC and
 * without any code of the engine, and asks of each day whether the rule names it.
 * Both have to agree for random rules, starts, durations and windows, in every
 * zone, so a result can depend neither on the window nor on the clocks.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inTimeZone, ZONES } from '#lib/date/__fixtures__/time-zones.js';
import { expandRecurrence } from './calendar.engine';
import type { CalendarEvent, RecurrenceRule } from './calendar.types';

// ─── Oracle: calendar days as UTC midnights ───────────────────

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const isoOf = (day: number) => new Date(day).toISOString().slice(0, 10);
const weekday = (day: number) => new Date(day).getUTCDay();
const dayOfMonth = (day: number) => new Date(day).getUTCDate();
const monthIndex = (day: number) =>
  new Date(day).getUTCFullYear() * 12 + new Date(day).getUTCMonth();
const mondayOf = (day: number) => day - ((weekday(day) + 6) % 7) * DAY;

/** A rule with its dates as `YYYY-MM-DD`, so one case reads the same in every zone. */
interface PlainRule {
  frequency: RecurrenceRule['frequency'];
  interval: number;
  byDay?: number[];
  byMonthDay?: number[];
  until?: string;
  count?: number;
  exceptions: string[];
}

interface Case {
  start: string;
  clock: [number, number];
  /** Whole days from the start day to the end day; `null` for no `end`. */
  spanDays: number | null;
  endClock: [number, number];
  allDay: boolean;
  rule: PlainRule;
}

/** Whether the rule names this day, straight from the definition of each frequency. */
function names(rule: PlainRule, start: number, day: number): boolean {
  const months = monthIndex(day) - monthIndex(start);
  switch (rule.frequency) {
    case 'daily':
      return (
        ((day - start) / DAY) % rule.interval === 0 &&
        (!rule.byDay?.length || rule.byDay.some((named) => named % 7 === weekday(day)))
      );
    case 'weekly':
      return (
        ((mondayOf(day) - mondayOf(start)) / (7 * DAY)) % rule.interval === 0 &&
        (rule.byDay?.length ? rule.byDay : [weekday(start)]).some(
          (named) => named % 7 === weekday(day) // 7 is Sunday, as 0 is
        )
      );
    case 'monthly':
      return (
        months % rule.interval === 0 &&
        (rule.byMonthDay?.length ? rule.byMonthDay : [dayOfMonth(start)]).includes(dayOfMonth(day))
      );
    case 'yearly':
      return months % (12 * rule.interval) === 0 && dayOfMonth(day) === dayOfMonth(start);
  }
}

/** The start days of the series up to `horizon`. */
function occurrencesOf({ rule, start: startIso }: Case, horizon: number): number[] {
  const start = utc(startIso);
  const last = rule.until ? Math.min(horizon, utc(rule.until)) : horizon;
  const found: number[] = [];
  for (let day = start; day <= last && found.length < (rule.count ?? Infinity); day += DAY) {
    if (names(rule, start, day) && !rule.exceptions.includes(isoOf(day))) found.push(day);
  }
  return found;
}

/** The last day an occurrence starting on `day` covers. */
function lastDayOf(testCase: Case, day: number): number {
  if (testCase.spanDays === null) return day;
  const endsAtMidnight =
    !testCase.allDay && testCase.endClock[0] === 0 && testCase.endClock[1] === 0;
  return day + (testCase.spanDays - (endsAtMidnight && testCase.spanDays > 0 ? 1 : 0)) * DAY;
}

// ─── The engine, asked in local dates ─────────────────────────

const local = (iso: string, [hour, minute]: [number, number] = [0, 0]) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, hour, minute);
};

function eventOf(testCase: Case): CalendarEvent {
  const { rule, start, clock, spanDays, endClock, allDay } = testCase;
  return {
    id: 'e',
    title: 'E',
    allDay,
    start: local(start, clock),
    end: spanDays === null ? undefined : local(isoOf(utc(start) + spanDays * DAY), endClock),
    recurrence: {
      ...rule,
      until: rule.until ? local(rule.until) : undefined,
      exceptions: rule.exceptions.map((iso) => local(iso))
    }
  };
}

const expand = (testCase: Case, from: string, to: string) =>
  expandRecurrence(eventOf(testCase), local(from), local(to));
const idDay = (event: CalendarEvent) => event.id.slice(2);
const localIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ─── Random cases from fixed seeds ────────────────────────────

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Past the end of every window below. */
const HORIZON = utc('2030-12-31');

function randomCase(seed: number): Case {
  const random = mulberry32(seed);
  const int = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const chance = (p: number) => random() < p;
  const pick = <T>(from: readonly T[]) => from[int(0, from.length - 1)];
  // Unsorted and with repeats: neither may show in the output.
  const list = (min: number, max: number) => Array.from({ length: int(1, 6) }, () => int(min, max));

  // Month ends and the leap day are where a step from the previous occurrence drifts.
  const start = chance(0.4)
    ? pick(['2024-02-29', '2024-01-31', '2025-03-31', '2025-12-31', '2026-01-30', '2026-03-29'])
    : isoOf(utc('2024-01-01') + int(0, 900) * DAY);
  const frequency = pick(['daily', 'weekly', 'monthly', 'yearly'] as const);
  const spanDays = chance(0.3) ? null : pick([0, 0, 1, 1, 2, 9, 40]);
  // 02:30 and 00:00 are the times a spring night can lack.
  const clock = pick([
    [0, 0],
    [2, 30],
    [9, 15],
    [22, 0]
  ] as [number, number][]);
  const endClock: [number, number] =
    spanDays === 0
      ? [23, 30]
      : pick([
          [0, 0],
          [2, 45],
          [6, 0]
        ]);
  const allDay = chance(0.4);

  const rule: PlainRule = { frequency, interval: int(1, 4), exceptions: [] };
  if (frequency === 'daily' && chance(0.5)) rule.byDay = list(0, 7);
  if (frequency === 'weekly' && chance(0.8)) rule.byDay = list(0, 7);
  if (frequency === 'monthly' && chance(0.7)) rule.byMonthDay = list(1, 31);
  if (chance(0.3)) rule.until = isoOf(utc(start) + int(0, 700) * DAY);
  if (chance(0.4)) rule.count = int(1, 40);

  const testCase: Case = { start, clock, spanDays, endClock, allDay, rule };
  const series = occurrencesOf(testCase, HORIZON);
  if (chance(0.4) && series.length > 0) {
    rule.exceptions = Array.from({ length: int(1, 4) }, () => isoOf(pick(series.slice(0, 30))));
  }
  return testCase;
}

/** Windows of the sizes the views ask for: a day, a week, a month grid, a year. */
function windowsOf(testCase: Case, seed: number): Array<[from: string, to: string]> {
  const random = mulberry32(seed ^ 0x5eed);
  return [0, 6, 41, 364].flatMap((length) =>
    Array.from({ length: 3 }, (): [string, string] => {
      const from = utc(testCase.start) + Math.floor(random() * 1100 - 30) * DAY;
      return [isoOf(from), isoOf(from + length * DAY)];
    })
  );
}

const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const CASES = SEEDS.map((seed) => {
  const testCase = randomCase(seed);
  return {
    label: `seed ${seed}: ${JSON.stringify(testCase)}`,
    testCase,
    series: occurrencesOf(testCase, HORIZON),
    windows: windowsOf(testCase, seed)
  };
});

describe('expandRecurrence against a day-by-day enumeration', () => {
  // The generated rules name Sunday as 0 and as 7, and 7 warns.
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));
  afterEach(() => void vi.restoreAllMocks());

  it('the generated cases reach every branch (control)', () => {
    const count = (of: (c: Case) => unknown) => CASES.filter((c) => of(c.testCase)).length;
    expect(count((c) => c.rule.frequency === 'daily' && c.rule.byDay)).toBeGreaterThan(20);
    expect(count((c) => c.rule.frequency === 'weekly' && c.rule.interval > 1)).toBeGreaterThan(20);
    expect(count((c) => c.rule.byMonthDay?.some((d) => d > 28))).toBeGreaterThan(20);
    expect(count((c) => c.rule.frequency === 'yearly')).toBeGreaterThan(20);
    expect(count((c) => c.rule.count && c.rule.exceptions.length)).toBeGreaterThan(20);
    expect(count((c) => c.rule.until)).toBeGreaterThan(20);
    // Windows that hold something, or "both empty" would be most of the agreement.
    const filled = CASES.flatMap(({ testCase, series, windows }) =>
      windows.filter(([from, to]) =>
        series.some((day) => day <= utc(to) && lastDayOf(testCase, day) >= utc(from))
      )
    );
    expect(filled.length).toBeGreaterThan(1000);
  });

  it.each(ZONES)('%s: every window holds exactly the days the rule names', (zone) => {
    inTimeZone(zone, () => {
      for (const { label, testCase, series, windows } of CASES) {
        for (const [from, to] of windows) {
          const expected = series.filter(
            (day) => day <= utc(to) && lastDayOf(testCase, day) >= utc(from)
          );
          expect(expand(testCase, from, to).map(idDay), `${label} ${from}..${to}`).toEqual(
            expected.map(isoOf)
          );
        }
      }
    });
  });

  it.each(ZONES)('%s: an instance starts and ends on its own days, in that order', (zone) => {
    inTimeZone(zone, () => {
      for (const { label, testCase, windows } of CASES) {
        const [from, to] = windows[windows.length - 1];
        for (const event of expand(testCase, from, to)) {
          const day = idDay(event);
          expect(localIso(event.start), label).toBe(day);
          if (testCase.spanDays === null) {
            expect(event.end, label).toBeUndefined();
            continue;
          }
          const end = event.end as Date;
          expect(localIso(end), label).toBe(isoOf(utc(day) + testCase.spanDays * DAY));
          if (!testCase.allDay) expect(end > event.start, label).toBe(true);
        }
      }
    });
  });

  it.each(ZONES)('%s: a small window is a cutout of a large one', (zone) => {
    inTimeZone(zone, () => {
      for (const { label, testCase, windows } of CASES) {
        const [from, to] = windows[windows.length - 1];
        const all = expand(testCase, from, to);
        for (let day = utc(from) + 100 * DAY; day < utc(from) + 107 * DAY; day += DAY) {
          const cutout = all.filter(
            (e) => utc(idDay(e)) <= day && lastDayOf(testCase, utc(idDay(e))) >= day
          );
          expect(expand(testCase, isoOf(day), isoOf(day)), `${label} ${isoOf(day)}`).toEqual(
            cutout
          );
        }
      }
    });
  });
});

describe('expandRecurrence keeps the clock', () => {
  const nightShift = (start: Date, end: Date): CalendarEvent => ({
    id: 'e',
    title: 'Night shift',
    allDay: false,
    start,
    end,
    recurrence: { frequency: 'daily' }
  });
  const clock = (d: Date) =>
    `${localIso(d)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  it('ends a 22:00–06:00 shift at 06:00 in the night the clocks change', () => {
    inTimeZone('Europe/Berlin', () => {
      const shift = nightShift(new Date(2026, 2, 1, 22), new Date(2026, 2, 2, 6));
      const got = expandRecurrence(shift, new Date(2026, 2, 29), new Date(2026, 2, 29));
      expect(got.map((e) => [clock(e.start), clock(e.end as Date)])).toEqual([
        ['2026-03-28 22:00', '2026-03-29 06:00'],
        ['2026-03-29 22:00', '2026-03-30 06:00']
      ]);
      // Seven hours on the clockwork, eight on the clock.
      expect((got[0].end as Date).getTime() - got[0].start.getTime()).toBe(7 * 3_600_000);
    });
  });

  it('keeps an instance whose time the day does not have, at its full length', () => {
    inTimeZone('Europe/Berlin', () => {
      // 02:00–03:00 does not exist on 29 March: 02:30 is 03:30, which is past 03:00.
      const early = nightShift(new Date(2026, 2, 1, 2, 30), new Date(2026, 2, 1, 3));
      const got = expandRecurrence(early, new Date(2026, 2, 28), new Date(2026, 2, 30));
      expect(got.map((e) => [clock(e.start), clock(e.end as Date)])).toEqual([
        ['2026-03-28 02:30', '2026-03-28 03:00'],
        ['2026-03-29 03:30', '2026-03-29 04:00'],
        ['2026-03-30 02:30', '2026-03-30 03:00']
      ]);
    });
  });

  it('shows an instance the missing hour pushes past midnight on the day it lands on', () => {
    // Nuuk skips 23:00–24:00 on 28 March 2026, so 23:30 that day is 00:30 the next.
    inTimeZone('America/Nuuk', () => {
      const late = nightShift(new Date(2026, 2, 1, 23, 30), new Date(2026, 2, 1, 23, 45));
      const on = (day: number) =>
        expandRecurrence(late, new Date(2026, 2, day), new Date(2026, 2, day)).map((e) =>
          clock(e.start)
        );
      expect(on(27)).toEqual(['2026-03-27 23:30']);
      expect(on(28)).toEqual([]);
      expect(on(29)).toEqual(['2026-03-29 00:30', '2026-03-29 23:30']);
    });
  });

  it('hands the first occurrence out at the very instant it was given', () => {
    inTimeZone('Europe/Berlin', () => {
      // The second 02:30 of 25 October: rebuilt from its clock time it would be the first.
      const start = new Date(new Date(2026, 9, 25, 2, 30).getTime() + 3_600_000);
      expect(clock(start)).toBe('2026-10-25 02:30');
      const event = nightShift(start, new Date(start.getTime() + 900_000));
      const [first] = expandRecurrence(event, start, start);
      expect(first.start.getTime()).toBe(start.getTime());
      expect((first.end as Date).getTime()).toBe(start.getTime() + 900_000);
    });
  });
});
