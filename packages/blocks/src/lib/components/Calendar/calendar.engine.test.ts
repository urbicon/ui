import { describe, expect, it, vi } from 'vitest';
import { inTimeZone, ZONES } from '#lib/date/__fixtures__/time-zones.js';
import { eachDayOfRange, getMonthGrid, toIso } from '#lib/date/index.js';
import {
  compareDayEvents,
  createEventIndex,
  expandRecurrence,
  generateTimeSlots,
  getContrastTextColor,
  getEventDayInfo,
  getEventDays,
  getMultiDayEventLayout,
  moveDroppedEvent,
  moveEventToDay,
  positionEvents
} from './calendar.engine';
import type { CalendarEvent } from './calendar.types';

// ---------------------------------------------------------------------------
// expandRecurrence
// ---------------------------------------------------------------------------
describe('expandRecurrence', () => {
  /** Helper to create a minimal CalendarEvent with recurrence. */
  function makeEvent(
    overrides: Partial<CalendarEvent> & { start: Date; recurrence: CalendarEvent['recurrence'] }
  ): CalendarEvent {
    return {
      id: 'evt',
      title: 'Test Event',
      ...overrides
    };
  }

  // --- Daily ---
  describe('daily recurrence', () => {
    it('generates daily occurrences within the range', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: { frequency: 'daily' }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 5));
      expect(results).toHaveLength(5);
      expect(results[0].id).toBe('evt-2026-03-01');
      expect(results[4].id).toBe('evt-2026-03-05');
    });

    it('respects interval > 1 (every 3 days)', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: { frequency: 'daily', interval: 3 }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 10));
      // Mar 1, 4, 7, 10
      expect(results).toHaveLength(4);
      expect(results.map((r) => r.start.getDate())).toEqual([1, 4, 7, 10]);
    });

    // #136: `byDay` used to be ignored entirely on a daily rule, so the natural
    // spelling of a weekday standup — the one a reader reaches for first — put
    // events on Saturdays and Sundays. RFC 5545 defines BYDAY under FREQ=DAILY
    // as a filter over the days the interval produces.
    describe('byDay filters the generated days (RFC 5545)', () => {
      it('keeps a weekday rule off the weekend', () => {
        // Mar 1 2026 is a Sunday, so the range opens on a day byDay excludes.
        const event = makeEvent({
          start: new Date(2026, 2, 1),
          recurrence: { frequency: 'daily', byDay: [1, 2, 3, 4, 5] }
        });
        const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 14));

        expect(results.map((r) => r.start.getDate())).toEqual([2, 3, 4, 5, 6, 9, 10, 11, 12, 13]);
        expect(results.every((r) => r.start.getDay() !== 0 && r.start.getDay() !== 6)).toBe(true);
      });

      it('filters rather than generates, so it composes with interval', () => {
        // THE case that separates the two readings. Every other day from Mar 2
        // is Mar 2,4,6,8,10,12,14 — of which Mar 8 (Sun) and Mar 14 (Sat) drop.
        // Were byDay a generator (the `weekly` semantics), this would instead
        // yield every weekday of every other week.
        const event = makeEvent({
          start: new Date(2026, 2, 2),
          recurrence: { frequency: 'daily', interval: 2, byDay: [1, 2, 3, 4, 5] }
        });
        const results = expandRecurrence(event, new Date(2026, 2, 2), new Date(2026, 2, 14));

        expect(results.map((r) => r.start.getDate())).toEqual([2, 4, 6, 10, 12]);
      });

      it('spends `count` on kept occurrences only, not on filtered-out days', () => {
        // Ten weekday standups must span two working weeks, not one calendar
        // week plus change — a filtered day must not consume the budget.
        const event = makeEvent({
          start: new Date(2026, 2, 2),
          recurrence: { frequency: 'daily', byDay: [1, 2, 3, 4, 5], count: 10 }
        });
        const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));

        expect(results).toHaveLength(10);
        expect(results.map((r) => r.start.getDate())).toEqual([2, 3, 4, 5, 6, 9, 10, 11, 12, 13]);
      });

      it('a single-day byDay degenerates to a weekly cadence', () => {
        const event = makeEvent({
          start: new Date(2026, 2, 2),
          recurrence: { frequency: 'daily', byDay: [3] }
        });
        const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));

        expect(results.map((r) => r.start.getDate())).toEqual([4, 11, 18, 25]);
      });

      it('an empty byDay array is not a filter', () => {
        // `[]` reads as "no restriction stated", not "exclude every day" — the
        // latter would silently produce an empty calendar.
        const event = makeEvent({
          start: new Date(2026, 2, 1),
          recurrence: { frequency: 'daily', byDay: [] }
        });
        const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 5));

        expect(results).toHaveLength(5);
      });

      // The loop ends when a period begins past the range, and a filtered-out day
      // brings nothing else that could end it. An interval that does not step
      // forward would hang the tab — and `Number('')` is 0, so a form field
      // reaches it. Each case gets a real deadline, because the failure mode
      // under test is "never returns", which no assertion can catch.
      it.each([
        ['zero', 0],
        ['negative', -1],
        ['NaN', Number.NaN],
        ['fractional', 0.5]
      ])('terminates on a %s interval instead of hanging', (_label, interval) => {
        const event = makeEvent({
          start: new Date(2026, 2, 1),
          recurrence: { frequency: 'daily', interval, byDay: [1] }
        });

        const started = performance.now();
        const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));

        expect(performance.now() - started).toBeLessThan(1000);
        // A degenerate interval is read as 1, so the Mondays of March survive.
        expect(results.map((r) => r.start.getDate())).toEqual([2, 9, 16, 23, 30]);
      });

      // `7` is how ISO 8601 numbers Sunday, and the one value outside 0–6 whose
      // meaning is not in doubt.
      it.each([
        ['daily', [7], [8, 15]],
        ['weekly', [7], [8, 15]],
        ['weekly', [1, 7], [2, 8, 9, 15]],
        ['weekly', [0, 7], [8, 15]] // the same day twice is one occurrence
      ] as const)('reads 7 as Sunday, and says so in DEV: %s %j', (frequency, byDay, expected) => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
          const event = makeEvent({
            start: new Date(2026, 2, 2), // Monday
            recurrence: { frequency, byDay: [...byDay] }
          });
          const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 15));

          expect(results.map((r) => r.start.getDate())).toEqual(expected);
          expect(warn).toHaveBeenCalledTimes(1);
          expect(warn.mock.calls[0][0]).toMatch(/7.*read as Sunday.*Write 0/);
        } finally {
          warn.mockRestore();
        }
      });

      it.each([
        ['daily', [9], []],
        ['daily', [-1, 1], [2, 9]],
        ['weekly', [1, 8], [2, 9]],
        ['weekly', [1.5], []]
      ] as const)(
        'lets any other value name no day, and warns: %s %j',
        (frequency, byDay, expected) => {
          const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
          try {
            const event = makeEvent({
              start: new Date(2026, 2, 2),
              recurrence: { frequency, byDay: [...byDay] }
            });
            const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 15));

            expect(results.map((r) => r.start.getDate())).toEqual(expected);
            expect(warn).toHaveBeenCalledTimes(1);
            expect(warn.mock.calls[0][0]).toContain('no weekday can equal');
          } finally {
            warn.mockRestore();
          }
        }
      );

      it('stays quiet for a byDay that is entirely in range', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
          const event = makeEvent({
            start: new Date(2026, 2, 1),
            recurrence: { frequency: 'daily', byDay: [0, 6] }
          });
          expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));

          expect(warn).not.toHaveBeenCalled();
        } finally {
          warn.mockRestore();
        }
      });

      it('leaves the weekly branch generating, not filtering', () => {
        // Same byDay, same interval, deliberately different result — the
        // regression guard for anyone tempted to "unify" the two branches.
        const event = makeEvent({
          start: new Date(2026, 2, 2),
          recurrence: { frequency: 'weekly', interval: 2, byDay: [1, 2, 3, 4, 5] }
        });
        const results = expandRecurrence(event, new Date(2026, 2, 2), new Date(2026, 2, 14));

        expect(results.map((r) => r.start.getDate())).toEqual([2, 3, 4, 5, 6]);
      });
    });
  });

  // --- Weekly ---
  describe('weekly recurrence', () => {
    it('generates weekly occurrences without byDay', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 2), // Monday Mar 2
        recurrence: { frequency: 'weekly' }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      // Mar 2, 9, 16, 23, 30
      expect(results).toHaveLength(5);
      for (const r of results) {
        expect(r.start.getDay()).toBe(1); // Monday
      }
    });

    it('generates occurrences with byDay [1,3,5] (Mon/Wed/Fri)', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 2), // Monday Mar 2
        recurrence: { frequency: 'weekly', byDay: [1, 3, 5] }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 2), new Date(2026, 2, 8));
      // Week of Mar 2: Mon Mar 2, Wed Mar 4, Fri Mar 6
      expect(results).toHaveLength(3);
      expect(results[0].start.getDate()).toBe(2); // Mon
      expect(results[1].start.getDate()).toBe(4); // Wed
      expect(results[2].start.getDate()).toBe(6); // Fri
    });

    it('all byDay days appear every week (not just days >= cursor day)', () => {
      // Start on Wednesday Mar 4, byDay includes Mon(1), Wed(3), Fri(5)
      const event = makeEvent({
        start: new Date(2026, 2, 4), // Wednesday Mar 4
        recurrence: { frequency: 'weekly', byDay: [1, 3, 5] }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 4), new Date(2026, 2, 15));
      // First iteration: Wed Mar 4, Fri Mar 6 (Mon Mar 2 is before start)
      // Second iteration: Mon Mar 9, Wed Mar 11, Fri Mar 13
      expect(results).toHaveLength(5);
      const dates = results.map((r) => r.start.getDate());
      expect(dates).toEqual([4, 6, 9, 11, 13]);
    });

    it('respects interval 2 (every 2 weeks)', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 2), // Monday Mar 2
        recurrence: { frequency: 'weekly', interval: 2 }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      // Mar 2, 16, 30
      expect(results).toHaveLength(3);
      expect(results.map((r) => r.start.getDate())).toEqual([2, 16, 30]);
    });
  });

  // The property suite (calendar.recurrence.test.ts) covers the rules at large.
  // These are the cases a reader wants to see spelled out.
  const days = (
    event: Pick<CalendarEvent, 'start' | 'recurrence'>,
    from: Date,
    to: Date
  ): string[] =>
    expandRecurrence({ id: 'evt', title: 'evt', ...event }, from, to).map((e) => toIso(e.start));

  describe('weeks run from Monday to Sunday', () => {
    it('keeps the two days of "every other weekend" together', () => {
      const event: Pick<CalendarEvent, 'start' | 'recurrence'> = {
        start: new Date(2026, 0, 3), // Saturday
        recurrence: { frequency: 'weekly', interval: 2, byDay: [6, 0] }
      };
      expect(days(event, new Date(2026, 0, 1), new Date(2026, 1, 1))).toEqual([
        '2026-01-03',
        '2026-01-04',
        '2026-01-17',
        '2026-01-18',
        '2026-01-31',
        '2026-02-01'
      ]);
    });

    it('finds the Sunday of a week that begins before the range', () => {
      const event: Pick<CalendarEvent, 'start' | 'recurrence'> = {
        start: new Date(2026, 0, 3),
        recurrence: { frequency: 'weekly', byDay: [6, 0] }
      };
      expect(days(event, new Date(2026, 0, 11), new Date(2026, 0, 11))).toEqual(['2026-01-11']);
    });

    it('includes the `until` day itself', () => {
      const event: Pick<CalendarEvent, 'start' | 'recurrence'> = {
        start: new Date(2026, 0, 1), // Thursday
        recurrence: { frequency: 'weekly', byDay: [1, 5], until: new Date(2026, 0, 12) }
      };
      expect(days(event, new Date(2026, 0, 1), new Date(2026, 0, 31))).toEqual([
        '2026-01-02',
        '2026-01-05',
        '2026-01-09',
        '2026-01-12'
      ]);
    });
  });

  it('gives each day once, in order, for a list that is unsorted and repeats itself', () => {
    const start = new Date(2026, 2, 2);
    const march: [Date, Date] = [new Date(2026, 2, 1), new Date(2026, 2, 31)];
    expect(
      days({ start, recurrence: { frequency: 'weekly', byDay: [5, 1, 5, 1], count: 3 } }, ...march)
    ).toEqual(['2026-03-02', '2026-03-06', '2026-03-09']);
    expect(
      days({ start, recurrence: { frequency: 'monthly', byMonthDay: [20, 5, 20] } }, ...march)
    ).toEqual(['2026-03-05', '2026-03-20']);
  });

  it('spends `count` from the start of the series, however far away the range is', () => {
    const event: Pick<CalendarEvent, 'start' | 'recurrence'> = {
      start: new Date(2020, 0, 31),
      // Seven months a year have a 31st: 35 of them by the end of 2024, five more by August.
      recurrence: { frequency: 'monthly', byMonthDay: [31], count: 40 }
    };
    const all = days(event, new Date(2020, 0, 1), new Date(2040, 0, 1));
    expect(all).toHaveLength(40);
    expect(all.at(-1)).toBe('2025-08-31');
    expect(days(event, new Date(2025, 7, 1), new Date(2026, 11, 31))).toEqual(['2025-08-31']);
    expect(days(event, new Date(2025, 9, 1), new Date(2025, 9, 31))).toEqual([]);
  });

  it.each([0, -1, Number.NaN])('yields nothing for a count of %s', (count) => {
    expect(
      days(
        { start: new Date(2026, 2, 1), recurrence: { frequency: 'daily', count } },
        new Date(2026, 2, 1),
        new Date(2026, 2, 31)
      )
    ).toEqual([]);
  });

  it('does not cut an unbounded series off inside a long range', () => {
    expect(
      days(
        { start: new Date(2020, 0, 1), recurrence: { frequency: 'daily' } },
        new Date(2020, 0, 1),
        new Date(2025, 11, 31)
      )
    ).toHaveLength(2192);
  });

  it('finds an occurrence that began before the range and lasts longer than the period', () => {
    const event: CalendarEvent = {
      id: 'evt',
      title: 'evt',
      start: new Date(2026, 2, 2),
      end: new Date(2026, 2, 18), // 17 days, every week
      recurrence: { frequency: 'weekly' }
    };
    const day = new Date(2026, 3, 1);
    expect(expandRecurrence(event, day, day).map((e) => e.id)).toEqual([
      'evt-2026-03-16',
      'evt-2026-03-23',
      'evt-2026-03-30'
    ]);
  });

  // A rule that names no day at all, or steps by no usable amount, still has to
  // come back. Asked for the far future, because a loop that only ends when a day
  // is found, or when `count` is spent, would not.
  it.each<[string, CalendarEvent['recurrence']]>([
    ['a daily step that never meets its weekday', { frequency: 'daily', interval: 7, byDay: [3] }],
    ['a weekday that does not exist', { frequency: 'weekly', byDay: [9] }],
    ['a day no month of the series has', { frequency: 'monthly', interval: 12, byMonthDay: [31] }],
    ['a day that does not exist', { frequency: 'monthly', byMonthDay: [0, 32, -1, 1.5] }],
    ['an infinite interval', { frequency: 'weekly', interval: Infinity, byDay: [9] }],
    ['an interval past the end of time', { frequency: 'monthly', interval: 1e300, byMonthDay: [9] }]
  ])('returns for %s, with and without a count', (_label, recurrence) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const start = new Date(2026, 1, 2); // a Monday in February
    const started = performance.now();
    for (const count of [undefined, 5]) {
      const event = { start, recurrence: { ...recurrence, count } as CalendarEvent['recurrence'] };
      expect(days(event, new Date(3000, 0, 1), new Date(3000, 11, 31))).toEqual([]);
    }
    expect(performance.now() - started).toBeLessThan(1000);
    vi.restoreAllMocks();
  });

  it('shows an event whose frequency does not exist once, as if it had no rule', () => {
    const event = {
      id: 'evt',
      title: 'evt',
      start: new Date(2026, 2, 5),
      recurrence: { frequency: 'fortnightly' }
    } as unknown as CalendarEvent;
    expect(createEventIndex([event]).on(new Date(2026, 2, 5))).toEqual([event]);
    expect(createEventIndex([event]).on(new Date(2026, 2, 19))).toEqual([]);
  });

  // --- Monthly ---
  describe('monthly recurrence', () => {
    it('skips the months without the start day, and never leaves it', () => {
      const event: Pick<CalendarEvent, 'start' | 'recurrence'> = {
        start: new Date(2026, 0, 31),
        recurrence: { frequency: 'monthly' }
      };
      const year = days(event, new Date(2026, 0, 1), new Date(2026, 11, 31));
      expect(year).toEqual([
        '2026-01-31',
        '2026-03-31',
        '2026-05-31',
        '2026-07-31',
        '2026-08-31',
        '2026-10-31',
        '2026-12-31'
      ]);
      const months = Array.from({ length: 12 }, (_, m) =>
        days(event, new Date(2026, m, 1), new Date(2026, m + 1, 0))
      );
      expect(months.flat()).toEqual(year);
    });

    it('does not name a day before the series starts', () => {
      expect(
        days(
          {
            start: new Date(2026, 0, 20),
            recurrence: { frequency: 'monthly', byMonthDay: [5, 20] }
          },
          new Date(2026, 0, 1),
          new Date(2026, 1, 28)
        )
      ).toEqual(['2026-01-20', '2026-02-05', '2026-02-20']);
    });

    it('generates monthly occurrences without byMonthDay', () => {
      const event = makeEvent({
        start: new Date(2026, 0, 15), // Jan 15
        recurrence: { frequency: 'monthly' }
      });
      const results = expandRecurrence(event, new Date(2026, 0, 1), new Date(2026, 5, 30));
      // Jan 15, Feb 15, Mar 15, Apr 15, May 15, Jun 15
      expect(results).toHaveLength(6);
      for (const r of results) {
        expect(r.start.getDate()).toBe(15);
      }
    });

    it('generates occurrences with byMonthDay', () => {
      const event = makeEvent({
        start: new Date(2026, 0, 1),
        recurrence: { frequency: 'monthly', byMonthDay: [5, 20] }
      });
      const results = expandRecurrence(event, new Date(2026, 0, 1), new Date(2026, 1, 28));
      // Jan 5, Jan 20, Feb 5, Feb 20
      expect(results).toHaveLength(4);
      expect(results.map((r) => r.start.getDate())).toEqual([5, 20, 5, 20]);
    });

    it('skips day 31 in months with fewer days', () => {
      const event = makeEvent({
        start: new Date(2026, 0, 31), // Jan 31
        recurrence: { frequency: 'monthly', byMonthDay: [31] }
      });
      const results = expandRecurrence(event, new Date(2026, 0, 1), new Date(2026, 5, 30));
      // Jan 31, Mar 31, May 31 (Feb/Apr/Jun have <31 days)
      const months = results.map((r) => r.start.getMonth());
      expect(months).toEqual([0, 2, 4]); // Jan, Mar, May
    });
  });

  // --- Yearly ---
  describe('yearly recurrence', () => {
    it('generates yearly occurrences', () => {
      const event = makeEvent({
        start: new Date(2024, 5, 15), // Jun 15 2024
        recurrence: { frequency: 'yearly' }
      });
      const results = expandRecurrence(event, new Date(2024, 0, 1), new Date(2028, 11, 31));
      // 2024, 2025, 2026, 2027, 2028
      expect(results).toHaveLength(5);
      for (const r of results) {
        expect(r.start.getMonth()).toBe(5);
        expect(r.start.getDate()).toBe(15);
      }
    });

    it('handles leap year (Feb 29)', () => {
      const event = makeEvent({
        start: new Date(2024, 1, 29), // Feb 29 2024 (leap year)
        recurrence: { frequency: 'yearly' }
      });
      const results = expandRecurrence(event, new Date(2024, 0, 1), new Date(2032, 11, 31));
      // Feb 29 only exists in leap years, and the years between are skipped.
      expect(results.map((r) => toIso(r.start))).toEqual([
        '2024-02-29',
        '2028-02-29',
        '2032-02-29'
      ]);
    });
  });

  // --- Count limit ---
  describe('count limit', () => {
    it('stops after count occurrences', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: { frequency: 'daily', count: 3 }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      expect(results).toHaveLength(3);
    });
  });

  // --- Until limit ---
  describe('until limit', () => {
    it('stops after until date', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: { frequency: 'daily', until: new Date(2026, 2, 5) }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      expect(results).toHaveLength(5); // Mar 1-5 inclusive
      expect(results[4].start.getDate()).toBe(5);
    });
  });

  // --- Exceptions ---
  describe('exceptions', () => {
    it('skips exception dates', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: {
          frequency: 'daily',
          exceptions: [new Date(2026, 2, 3), new Date(2026, 2, 5)]
        }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 7));
      // 7 days minus 2 exceptions = 5
      expect(results).toHaveLength(5);
      const dates = results.map((r) => r.start.getDate());
      expect(dates).not.toContain(3);
      expect(dates).not.toContain(5);
    });

    it('exceptions do NOT count against the count limit', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: {
          frequency: 'daily',
          count: 5,
          exceptions: [new Date(2026, 2, 2), new Date(2026, 2, 4)]
        }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      // count=5 means 5 actual occurrences. Exceptions are skipped but NOT counted.
      expect(results).toHaveLength(5);
      const dates = results.map((r) => r.start.getDate());
      expect(dates).not.toContain(2);
      expect(dates).not.toContain(4);
    });
  });

  // --- Edge cases ---
  describe('edge cases', () => {
    it('fast-forwards when event start is before rangeStart', () => {
      const event = makeEvent({
        start: new Date(2026, 0, 1), // Jan 1
        recurrence: { frequency: 'weekly' }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      // Event started Jan 1, weekly. Range is March only → only March occurrences.
      expect(results.length).toBeGreaterThan(0);
      for (const r of results) {
        expect(r.start.getMonth()).toBe(2); // all in March
      }
    });

    it('returns empty array for empty range', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1),
        recurrence: { frequency: 'daily' }
      });
      // Event starts Mar 2026, range is Jan 2025 → cursor starts past rangeEnd.
      const emptyResults = expandRecurrence(event, new Date(2025, 0, 1), new Date(2025, 0, 31));
      expect(emptyResults).toHaveLength(0);
    });

    it('returns the event as-is when there is no recurrence rule', () => {
      const event: CalendarEvent = {
        id: 'no-recur',
        title: 'Single Event',
        start: new Date(2026, 2, 5)
      };
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 31));
      expect(results).toHaveLength(1);
      expect(results[0]).toBe(event); // same reference
    });

    it('preserves event duration on expanded instances', () => {
      const event = makeEvent({
        start: new Date(2026, 2, 1, 10, 0),
        end: new Date(2026, 2, 1, 12, 0), // 2 hours
        recurrence: { frequency: 'daily', count: 3 }
      });
      const results = expandRecurrence(event, new Date(2026, 2, 1), new Date(2026, 2, 10));
      for (const r of results) {
        const duration = r.end!.getTime() - r.start.getTime();
        expect(duration).toBe(2 * 60 * 60 * 1000);
      }
    });
  });
});

// ---------------------------------------------------------------------------
// getMultiDayEventLayout
// ---------------------------------------------------------------------------
describe('getMultiDayEventLayout', () => {
  /** Helper to create a month grid for a known month. */
  function marchGrid() {
    // March 2026, Monday start
    return getMonthGrid(2026, 2, 1);
  }

  it('places a simple 3-day event within one week', () => {
    const events = [
      { id: 'a', start: new Date(2026, 2, 10), end: new Date(2026, 2, 12) } // Tue-Thu
    ];
    const grid = marchGrid();
    const layout = getMultiDayEventLayout(events, grid);

    const weekIdx = grid.findIndex((week) =>
      week.some((d) => d.getDate() === 10 && d.getMonth() === 2)
    );
    const seg = layout[weekIdx].segments;
    expect(seg).toHaveLength(1);
    expect(seg[0].event).toBe(events[0]);
    expect(seg[0].spanCols).toBe(3); // Tue, Wed, Thu
    expect(seg[0].isFirstSegment).toBe(true);
    expect(seg[0].isLastSegment).toBe(true);
    expect(seg[0].row).toBe(0);
  });

  it('splits an event spanning a week boundary into two segments', () => {
    // Mar 14 (Sat) to Mar 16 (Mon) spans a week boundary (Mon start)
    const events = [{ id: 'b', start: new Date(2026, 2, 14), end: new Date(2026, 2, 16) }];
    const grid = marchGrid();
    const layout = getMultiDayEventLayout(events, grid);

    const weeksWithEvent = layout.filter((w) => w.segments.length > 0);
    expect(weeksWithEvent).toHaveLength(2);

    const firstWeekSegs = weeksWithEvent[0].segments;
    expect(firstWeekSegs[0].isFirstSegment).toBe(true);
    expect(firstWeekSegs[0].isLastSegment).toBe(false);

    const secondWeekSegs = weeksWithEvent[1].segments;
    expect(secondWeekSegs[0].isFirstSegment).toBe(false);
    expect(secondWeekSegs[0].isLastSegment).toBe(true);
  });

  it('stacks multiple overlapping events vertically', () => {
    const events = [
      { id: 'x', start: new Date(2026, 2, 10), end: new Date(2026, 2, 12) },
      { id: 'y', start: new Date(2026, 2, 10), end: new Date(2026, 2, 11) }
    ];
    const grid = marchGrid();
    const layout = getMultiDayEventLayout(events, grid);

    const weekIdx = grid.findIndex((week) =>
      week.some((d) => d.getDate() === 10 && d.getMonth() === 2)
    );
    const seg = layout[weekIdx].segments;
    expect(seg).toHaveLength(2);
    const rows = seg.map((s) => s.row);
    expect(new Set(rows).size).toBe(2);
  });

  it('reports overflow when events exceed maxRows', () => {
    const events = [
      { id: 'a', start: new Date(2026, 2, 10), end: new Date(2026, 2, 12) },
      { id: 'b', start: new Date(2026, 2, 10), end: new Date(2026, 2, 12) },
      { id: 'c', start: new Date(2026, 2, 10), end: new Date(2026, 2, 12) },
      { id: 'd', start: new Date(2026, 2, 10), end: new Date(2026, 2, 12) }
    ];
    const grid = marchGrid();
    const layout = getMultiDayEventLayout(events, grid, 2);

    const weekIdx = grid.findIndex((week) =>
      week.some((d) => d.getDate() === 10 && d.getMonth() === 2)
    );
    expect(layout[weekIdx].segments).toHaveLength(2); // maxRows = 2
    expect(layout[weekIdx].overflow).toBe(2); // 2 events overflowed
  });

  it('handles events at the very start of the month', () => {
    // Event starting on Feb 28 and ending Mar 2 (crosses month boundary)
    const events = [{ id: 'edge', start: new Date(2026, 1, 28), end: new Date(2026, 2, 2) }];
    const grid = marchGrid();
    const layout = getMultiDayEventLayout(events, grid);

    const weeksWithEvent = layout.filter((w) => w.segments.length > 0);
    expect(weeksWithEvent.length).toBeGreaterThanOrEqual(1);
  });

  it('ignores single-day events (no end or same-day end)', () => {
    const events = [
      { id: 'single', start: new Date(2026, 2, 10) },
      { id: 'sameday', start: new Date(2026, 2, 10), end: new Date(2026, 2, 10) }
    ];
    const grid = marchGrid();
    const layout = getMultiDayEventLayout(events, grid);

    for (const week of layout) {
      expect(week.segments).toHaveLength(0);
    }
  });
});

// ---------------------------------------------------------------------------
// positionEvents (includes resolveOverlaps internally)
// ---------------------------------------------------------------------------
describe('positionEvents', () => {
  const day = new Date(2026, 2, 10);
  const startHour = 8;
  const endHour = 18;

  /** Helper to create a CalendarEvent for position tests. */
  function timedEvent(
    id: string,
    startH: number,
    startM: number,
    endH: number,
    endM: number
  ): CalendarEvent {
    return {
      id,
      title: id,
      start: new Date(2026, 2, 10, startH, startM),
      end: new Date(2026, 2, 10, endH, endM)
    };
  }

  it('positions a single event correctly', () => {
    const events = [timedEvent('a', 9, 0, 10, 0)];
    const result = positionEvents(events, day, startHour, endHour);
    expect(result).toHaveLength(1);
    // 9:00 is 60 min after startHour (8:00), so top = (60/600)*100 = 10%
    expect(result[0].top).toBeCloseTo(10, 1);
    expect(result[0].height).toBeCloseTo(10, 1);
    expect(result[0].column).toBe(0);
    expect(result[0].totalColumns).toBe(1);
  });

  it('assigns columns to two overlapping events', () => {
    const events = [timedEvent('a', 9, 0, 10, 30), timedEvent('b', 9, 30, 11, 0)];
    const result = positionEvents(events, day, startHour, endHour);
    expect(result).toHaveLength(2);

    const columns = result.map((r) => r.column).sort();
    expect(columns).toEqual([0, 1]);
    for (const r of result) {
      expect(r.totalColumns).toBe(2);
    }
  });

  it('handles three events in chain (A overlaps B, B overlaps C, not A-C)', () => {
    const events = [
      timedEvent('a', 9, 0, 10, 0), // 9:00 - 10:00
      timedEvent('b', 9, 30, 10, 30), // 9:30 - 10:30 (overlaps A and C)
      timedEvent('c', 10, 0, 11, 0) // 10:00 - 11:00 (overlaps B but not A)
    ];
    const result = positionEvents(events, day, startHour, endHour);
    expect(result).toHaveLength(3);

    const columns = result.map((r) => r.column);
    expect(new Set(columns).size).toBeGreaterThanOrEqual(2);

    const totals = new Set(result.map((r) => r.totalColumns));
    expect(totals.size).toBe(1);
  });

  it('enforces minimum height of 2%', () => {
    const events = [timedEvent('tiny', 9, 0, 9, 1)];
    const result = positionEvents(events, day, startHour, endHour);
    expect(result).toHaveLength(1);
    expect(result[0].height).toBe(2);
  });

  it('defaults to 1 hour duration when event has no end', () => {
    const event: CalendarEvent = {
      id: 'noend',
      title: 'No End',
      start: new Date(2026, 2, 10, 14, 0)
    };
    const result = positionEvents([event], day, startHour, endHour);
    expect(result).toHaveLength(1);
    expect(result[0].height).toBeCloseTo(10, 1);
  });

  it('returns empty array for no events', () => {
    expect(positionEvents([], day, startHour, endHour)).toHaveLength(0);
  });

  /** Where an event is drawn on `on`, as clock hours of a 0–24 grid. */
  function drawnAt(start: Date, end: Date | undefined, on: Date): [number, number] | null {
    const [drawn] = positionEvents([{ id: 'e', title: 'e', allDay: false, start, end }], on, 0, 24);
    if (!drawn) return null;
    const hour = (percent: number) => Math.round(percent * 0.24 * 1000) / 1000;
    return [hour(drawn.top), hour(drawn.top + drawn.height)];
  }

  it.each(ZONES)('%s: draws an event at its clock time on every day of the year', (zone) => {
    inTimeZone(zone, () => {
      for (const date of eachDayOfRange(new Date(2026, 0, 1), new Date(2026, 11, 31))) {
        const at = (hour: number, minute = 0) =>
          new Date(date.getFullYear(), date.getMonth(), date.getDate(), hour, minute);
        expect(drawnAt(at(10), at(11), date), toIso(date)).toEqual([10, 11]);
        expect(drawnAt(at(23, 15), at(23, 45), date), toIso(date)).toEqual([23.25, 23.75]);
        // Overnight, on both of its days.
        expect(drawnAt(at(22), at(30), date), toIso(date)).toEqual([22, 24]);
        expect(drawnAt(at(-2), at(6), date), toIso(date)).toEqual([0, 6]);
        // Up to the midnight that closes the day, and nothing on the next one.
        expect(drawnAt(at(20), at(24), date), toIso(date)).toEqual([20, 24]);
        expect(drawnAt(at(-4), at(0), date), toIso(date)).toBeNull();
      }
    });
  });

  it('draws an hour for an event without a usable end', () => {
    const at = (hour: number, minute = 0) => new Date(2026, 2, 10, hour, minute);
    expect(drawnAt(at(14), undefined, day)).toEqual([14, 15]);
    expect(drawnAt(at(14), at(14), day)).toEqual([14, 15]);
    expect(drawnAt(at(14), at(13), day)).toEqual([14, 15]);
    expect(drawnAt(at(23, 30), undefined, day)).toEqual([23.5, 24]);
    // Midnight to the same midnight is that moment, not the day before.
    expect(drawnAt(at(0), at(0), day)).toEqual([0, 1]);
  });

  it('draws an event that ends in the second pass of the repeated hour', () => {
    inTimeZone('Europe/Berlin', () => {
      const autumn = new Date(2026, 9, 25);
      const first = new Date(2026, 9, 25, 2, 30);
      // 02:30 summer time to 02:15 winter time: 45 minutes, and an earlier clock.
      const end = new Date(first.getTime() + 45 * 60_000);
      expect([end.getHours(), end.getMinutes()]).toEqual([2, 15]);
      expect(drawnAt(first, end, autumn)).toEqual([2.5, 3.25]);
    });
  });
});

// ---------------------------------------------------------------------------
// moveEventToDay
// ---------------------------------------------------------------------------
describe('moveEventToDay', () => {
  it.each(ZONES)(
    '%s: an all-day event keeps its number of days on every day of the year',
    (zone) => {
      inTimeZone(zone, () => {
        const event = { start: new Date(2026, 2, 28), end: new Date(2026, 2, 30) };
        for (const day of eachDayOfRange(new Date(2026, 0, 1), new Date(2026, 11, 31))) {
          const { first, last } = getEventDays(moveEventToDay(event, day));
          expect(toIso(first)).toBe(toIso(day));
          expect(eachDayOfRange(first, last), toIso(day)).toHaveLength(3);
        }
      });
    }
  );

  it.each(ZONES)('%s: a night shift keeps its hours on every day of the year', (zone) => {
    inTimeZone(zone, () => {
      const event = {
        allDay: false,
        start: new Date(2026, 2, 28, 22),
        end: new Date(2026, 2, 29, 6)
      };
      for (const day of eachDayOfRange(new Date(2026, 0, 1), new Date(2026, 11, 31))) {
        const moved = moveEventToDay(event, day);
        const [y, m, d] = [day.getFullYear(), day.getMonth(), day.getDate()];
        expect(moved.start).toEqual(new Date(y, m, d, 22));
        expect(moved.end).toEqual(new Date(y, m, d + 1, 6));
      }
    });
  });

  it('leaves an event without an end without one, and an end at the start at the start', () => {
    const start = new Date(2026, 2, 10, 14);
    const day = new Date(2026, 2, 12);
    const moved = new Date(2026, 2, 12, 14);
    expect(moveEventToDay({ start, allDay: false }, day)).toEqual({ start: moved, end: undefined });
    for (const end of [start, new Date(2026, 2, 10, 13)]) {
      expect(moveEventToDay({ start, end, allDay: false }, day)).toEqual({
        start: moved,
        end: moved
      });
    }
  });

  it('keeps an all-day event on its day when the day lacks its clock time', () => {
    inTimeZone('America/Nuuk', () => {
      // 23:00–24:00 does not exist on 28 March 2026 in Nuuk.
      const event = { start: new Date(2026, 2, 10, 23, 30) };
      expect(toIso(moveEventToDay(event, new Date(2026, 2, 28)).start)).toBe('2026-03-28');
    });
  });
});

describe('moveDroppedEvent', () => {
  const hours = { startHour: 8, endHour: 18 };
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 2, day, hour, minute);
  const on = (day: number) => new Date(2026, 2, day);
  const meeting = { start: at(10, 9, 5), end: at(10, 10), allDay: false };
  /** Of the ten hours shown, so many minutes further down. */
  const down = (minutes: number) => minutes / 600;

  it('moves the time in steps of 15 minutes, from where it was', () => {
    const move = (minutes: number) =>
      moveDroppedEvent(meeting, on(10), { date: on(10), share: down(minutes) }, hours)?.start;
    expect(move(7)).toBeUndefined();
    expect(move(8)).toEqual(at(10, 9, 20));
    expect(move(-22)).toEqual(at(10, 8, 50));
  });

  it('starts within the hours shown', () => {
    const move = (event: typeof meeting, minutes: number) =>
      moveDroppedEvent(event, on(10), { date: on(10), share: down(minutes) }, hours)?.start;
    expect(move(meeting, -300)).toEqual(at(10, 8));
    expect(move(meeting, 900)).toEqual(at(10, 17, 45));
    const evening = { ...meeting, start: at(10, 20), end: at(10, 21) };
    expect(move(evening, -120)).toEqual(at(10, 17, 45));
    // One that starts above them stays as far out as it is.
    const early = { ...meeting, start: at(10, 6) };
    expect(move(early, -60)).toBeUndefined();
    expect(move(early, 60)).toEqual(at(10, 7));
  });

  it('leaves the time alone outside of an hour column, and for an all-day event', () => {
    expect(moveDroppedEvent(meeting, on(10), { date: on(12), share: undefined }, hours)).toEqual({
      start: at(12, 9, 5),
      end: at(12, 10)
    });
    const drop = { date: on(12), share: down(120) };
    const allDay = moveDroppedEvent({ start: on(10) }, on(10), drop, hours);
    expect(allDay?.start).toEqual(on(12));
  });

  it('moves a night shift by its second day', () => {
    const shift = { start: at(10, 22), end: at(11, 6), allDay: false };
    const drop = { date: on(13), share: down(60) };
    expect(moveDroppedEvent(shift, on(11), drop, hours)).toEqual({
      start: at(12, 23),
      end: at(13, 7)
    });
  });

  it('counts on the clock on the days it changes', () => {
    inTimeZone('Europe/Berlin', () => {
      // 29 March 2026 has no 02:00 to 03:00.
      const event = { start: at(27, 1), end: at(27, 5), allDay: false };
      const drop = { date: on(29), share: 180 / 1440 };
      expect(moveDroppedEvent(event, on(27), drop, { startHour: 0, endHour: 24 })).toEqual({
        start: at(29, 4),
        end: at(29, 8)
      });
    });
  });
});

// ---------------------------------------------------------------------------
// createEventIndex
// ---------------------------------------------------------------------------
describe('createEventIndex', () => {
  const series: CalendarEvent = {
    id: 'camp',
    title: 'Camp',
    start: new Date(2026, 0, 29),
    end: new Date(2026, 1, 3),
    recurrence: { frequency: 'monthly' }
  };

  it('lists an event that spans two months on each of its days, as one object', () => {
    const index = createEventIndex([series]);
    const seen = eachDayOfRange(new Date(2026, 6, 28), new Date(2026, 7, 4)).map((day) =>
      index.on(day)
    );
    expect(seen.map((events) => events.length)).toEqual([0, 1, 1, 1, 1, 1, 1, 0]);
    const [july, august] = [seen[1][0], seen[5][0]];
    expect(july.id).toBe('camp-2026-07-29');
    expect(august).toBe(july);
    expect(index.between(new Date(2026, 6, 31), new Date(2026, 6, 31))[0]).toBe(july);
  });

  it('answers the same whatever was asked before', () => {
    const asked = createEventIndex([series]);
    for (const day of [new Date(2030, 0, 1), new Date(2020, 0, 1), new Date(2026, 6, 30)]) {
      asked.on(day);
    }
    const day = new Date(2026, 3, 30);
    expect(asked.on(day)).toEqual(createEventIndex([series]).on(day));
    expect(asked.on(day)).toHaveLength(1);
  });

  it('keeps the order of `events` between two days, and the reading order on one', () => {
    const at = (hour: number) => new Date(2026, 2, 10, hour);
    const late: CalendarEvent = { id: 'late', title: 'late', allDay: false, start: at(15) };
    const early: CalendarEvent = { id: 'early', title: 'early', allDay: false, start: at(9) };
    const index = createEventIndex([late, early]);
    expect(index.between(at(0), at(0))).toEqual([late, early]);
    expect(index.on(at(0))).toEqual([early, late]);
  });
});

// ---------------------------------------------------------------------------
// generateTimeSlots
// ---------------------------------------------------------------------------
describe('generateTimeSlots', () => {
  it('generates 60-minute interval slots', () => {
    const slots = generateTimeSlots(8, 12, 60);
    expect(slots).toHaveLength(4); // 8, 9, 10, 11
    expect(slots[0]).toEqual({ hour: 8, minute: 0, label: '08:00' });
    expect(slots[3]).toEqual({ hour: 11, minute: 0, label: '11:00' });
  });

  it('generates 30-minute interval slots', () => {
    const slots = generateTimeSlots(8, 10, 30);
    expect(slots).toHaveLength(4); // 8:00, 8:30, 9:00, 9:30
    expect(slots[0]).toEqual({ hour: 8, minute: 0, label: '08:00' });
    expect(slots[1]).toEqual({ hour: 8, minute: 30, label: '08:30' });
    expect(slots[2]).toEqual({ hour: 9, minute: 0, label: '09:00' });
    expect(slots[3]).toEqual({ hour: 9, minute: 30, label: '09:30' });
  });

  it('handles full day (0-24)', () => {
    const slots = generateTimeSlots(0, 24, 60);
    expect(slots).toHaveLength(24);
    expect(slots[0].label).toBe('00:00');
    expect(slots[23].label).toBe('23:00');
  });

  it('returns empty for startHour >= endHour', () => {
    expect(generateTimeSlots(12, 12, 60)).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// compareDayEvents
// ---------------------------------------------------------------------------
describe('compareDayEvents', () => {
  const day = 16; // every event below lives on 2026-06-16
  const at = (hour: number, minute: number) => new Date(2026, 5, day, hour, minute);

  /** Timed event; the `allDay: false` is what makes it one. */
  const timed = (id: string, start: Date, end?: Date): CalendarEvent => ({
    id,
    title: id,
    start,
    end,
    allDay: false
  });

  const sorted = (events: CalendarEvent[]) => [...events].sort(compareDayEvents).map((e) => e.id);

  it('orders a day interleaved by resource chronologically (#95 repro)', () => {
    // The array shape a per-resource generator produces: chair 1 first, then
    // chair 2 — which read 12:20, 12:15, 13:20, 13:15 in the agenda.
    const events = [
      timed('chair1-12:20', at(12, 20)),
      timed('chair1-13:20', at(13, 20)),
      timed('chair2-12:15', at(12, 15)),
      timed('chair2-13:15', at(13, 15))
    ];
    expect(sorted(events)).toEqual([
      'chair2-12:15',
      'chair1-12:20',
      'chair2-13:15',
      'chair1-13:20'
    ]);
  });

  it('puts all-day events ahead of timed ones regardless of their clock time', () => {
    const allDayAtNoon: CalendarEvent = {
      id: 'holiday',
      title: 'holiday',
      start: at(12, 0),
      allDay: true
    };
    expect(sorted([timed('early', at(8, 0)), allDayAtNoon])).toEqual(['holiday', 'early']);
  });

  it('treats a missing allDay as all-day — the documented default is true', () => {
    const unmarked: CalendarEvent = { id: 'unmarked', title: 'unmarked', start: at(23, 0) };
    expect(sorted([timed('timed', at(1, 0)), unmarked])).toEqual(['unmarked', 'timed']);
  });

  it('breaks a start-time tie in favour of the longer event', () => {
    // Same rule as the grid's stacking (getMultiDayEventLayout, resolveOverlaps),
    // so the list order matches the order the same events stack.
    const short = timed('short', at(9, 0), at(9, 30));
    const long = timed('long', at(9, 0), at(11, 0));
    expect(sorted([short, long])).toEqual(['long', 'short']);
  });

  it('keeps the input order for events that are equal under both keys', () => {
    const a = timed('a', at(9, 0), at(10, 0));
    const b = timed('b', at(9, 0), at(10, 0));
    expect(sorted([a, b])).toEqual(['a', 'b']);
    expect(sorted([b, a])).toEqual(['b', 'a']);
  });

  it('sorts a continuing multi-day span ahead of the day it continues into', () => {
    // On 2026-06-16 the span started the day before, so its start is earlier.
    const span: CalendarEvent = {
      id: 'span',
      title: 'span',
      start: new Date(2026, 5, 15),
      end: new Date(2026, 5, 17),
      allDay: true
    };
    const sameDay: CalendarEvent = { id: 'sameDay', title: 'sameDay', start: at(0, 0) };
    expect(sorted([sameDay, span])).toEqual(['span', 'sameDay']);
  });
});

// ---------------------------------------------------------------------------
// getEventDays
// ---------------------------------------------------------------------------
describe('getEventDays', () => {
  const span = (start: Date, end: Date | undefined, allDay?: boolean) => {
    const { first, last } = getEventDays({ start, end, allDay });
    return [toIso(first), toIso(last)];
  };

  it.each(ZONES)('%s: a timed event up to 00:00 ends with the day before', (zone) => {
    inTimeZone(zone, () => {
      for (const day of eachDayOfRange(new Date(2026, 0, 1), new Date(2026, 11, 31))) {
        const [y, m, d] = [day.getFullYear(), day.getMonth(), day.getDate()];
        const evening = new Date(y, m, d - 1, 20);
        const before = toIso(new Date(y, m, d - 1));
        expect(span(evening, new Date(y, m, d), false)).toEqual([before, before]);
        // Controls: a minute past the start of the day, and the same end all-day.
        const later = new Date(new Date(y, m, d).getTime() + 60_000);
        expect(span(evening, later, false)).toEqual([before, toIso(day)]);
        expect(span(evening, new Date(y, m, d))).toEqual([before, toIso(day)]);
      }
    });
  });

  it('reads an end that says nothing as none', () => {
    const noon = new Date(2026, 2, 10, 12);
    const midnight = new Date(2026, 2, 10);
    const only = ['2026-03-10', '2026-03-10'];
    expect(span(noon, noon, false)).toEqual(only);
    expect(span(midnight, midnight, false)).toEqual(only);
    expect(span(noon, new Date(2026, 2, 8), false)).toEqual(only);
    expect(span(noon, new Date(2026, 2, 8))).toEqual(only);
    expect(span(noon, new Date(Number.NaN), false)).toEqual(only);
    expect(span(noon, new Date(Number.NaN))).toEqual(only);
    // An all-day event is its days: an earlier clock on the same day is no inversion.
    expect(span(noon, midnight)).toEqual(only);
  });
});

// ---------------------------------------------------------------------------
// getEventDayInfo
// ---------------------------------------------------------------------------
describe('getEventDayInfo', () => {
  it('returns correct info for a single-day event', () => {
    const event = { start: new Date(2026, 2, 10), end: new Date(2026, 2, 10) };
    const info = getEventDayInfo(event, new Date(2026, 2, 10));
    expect(info.totalDays).toBe(1);
    expect(info.dayIndex).toBe(0);
    expect(info.isStart).toBe(true);
    expect(info.isEnd).toBe(true);
  });

  it('returns correct info for start of a multi-day event', () => {
    const event = { start: new Date(2026, 2, 10), end: new Date(2026, 2, 13) };
    const info = getEventDayInfo(event, new Date(2026, 2, 10));
    expect(info.totalDays).toBe(4);
    expect(info.dayIndex).toBe(0);
    expect(info.isStart).toBe(true);
    expect(info.isEnd).toBe(false);
  });

  it('returns correct info for a middle day of a multi-day event', () => {
    const event = { start: new Date(2026, 2, 10), end: new Date(2026, 2, 13) };
    const info = getEventDayInfo(event, new Date(2026, 2, 11));
    expect(info.totalDays).toBe(4);
    expect(info.dayIndex).toBe(1);
    expect(info.isStart).toBe(false);
    expect(info.isEnd).toBe(false);
  });

  it('returns correct info for end of a multi-day event', () => {
    const event = { start: new Date(2026, 2, 10), end: new Date(2026, 2, 13) };
    const info = getEventDayInfo(event, new Date(2026, 2, 13));
    expect(info.totalDays).toBe(4);
    expect(info.dayIndex).toBe(3);
    expect(info.isStart).toBe(false);
    expect(info.isEnd).toBe(true);
  });

  it('treats event without end as single day', () => {
    const event = { start: new Date(2026, 2, 10) };
    const info = getEventDayInfo(event, new Date(2026, 2, 10));
    expect(info.totalDays).toBe(1);
    expect(info.isStart).toBe(true);
    expect(info.isEnd).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// getContrastTextColor
// ---------------------------------------------------------------------------
describe('getContrastTextColor', () => {
  // The pick is whichever of white and black has the higher WCAG 2 contrast
  // ratio. The crossover sits at relative luminance ≈ 0.179, i.e. between the
  // greys #757575 (white 4.61 : black 4.56) and #767676 (white 4.54 : black 4.62).
  describe('picks the higher WCAG ratio, not a brightness threshold', () => {
    it.each([
      // The three category colours the #208 scan caught with white labels.
      ['#8b5cf6', 'black'], // white 4.23 : black 4.96
      ['#3b82f6', 'black'], // white 3.68 : black 5.71
      ['#ef4444', 'black'], // white 3.76 : black 5.58
      // White genuinely wins.
      ['#6b7280', 'white'], // white 4.83 : black 4.34
      ['#000080', 'white']
    ] as const)('%s → %s', (color, expected) => {
      expect(getContrastTextColor(color)).toBe(expected);
    });

    it('flips exactly at the crossover between #757575 and #767676', () => {
      expect(getContrastTextColor('#757575')).toBe('white');
      expect(getContrastTextColor('#767676')).toBe('black');
    });

    it('takes the extremes the obvious way', () => {
      expect(getContrastTextColor('#ffffff')).toBe('black');
      expect(getContrastTextColor('#000000')).toBe('white');
      expect(getContrastTextColor('#ffff00')).toBe('black');
    });
  });

  describe('oklch colors', () => {
    it('crosses over at the same luminance for a neutral (L ≈ 0.564)', () => {
      expect(getContrastTextColor('oklch(0.567 0 0)')).toBe('black');
      expect(getContrastTextColor('oklch(0.561 0 0)')).toBe('white');
    });

    it('agrees with the hex form of the same colour', () => {
      // #3b82f6 ≈ oklch(0.6231 0.188 259.81); #6b7280 ≈ oklch(0.551 0.0234 264.36).
      expect(getContrastTextColor('oklch(0.6231 0.188 259.81)')).toBe(
        getContrastTextColor('#3b82f6')
      );
      expect(getContrastTextColor('oklch(0.551 0.0234 264.36)')).toBe(
        getContrastTextColor('#6b7280')
      );
    });

    it('reads percentage lightness and chroma', () => {
      expect(getContrastTextColor('oklch(62.31% 47% 259.81)')).toBe('black');
      expect(getContrastTextColor('oklch(30% 0.1 150)')).toBe('white');
    });

    it('reads `none` as 0 and a negative or `deg` hue', () => {
      expect(getContrastTextColor('oklch(0.9 0 none)')).toBe('black');
      expect(getContrastTextColor('oklch(0.9 none 100)')).toBe('black');
      expect(getContrastTextColor('oklch(0.85 0.1 -30)')).toBe('black');
      expect(getContrastTextColor('oklch(0.85 0.1 330deg)')).toBe('black');
      expect(getContrastTextColor('oklch(none 0 0)')).toBe('white');
    });

    it('reads a hue in turn, rad or grad', () => {
      // Each is a light colour that falls back to white when the unit is not read.
      expect(getContrastTextColor('oklch(0.7 0.15 0.5turn)')).toBe('black');
      expect(getContrastTextColor('oklch(0.85 0.1 3rad)')).toBe('black');
      expect(getContrastTextColor('oklch(0.85 0.1 100grad)')).toBe('black');
    });
  });

  describe('hex and rgb forms', () => {
    it('expands shorthand', () => {
      expect(getContrastTextColor('#fff')).toBe('black');
      expect(getContrastTextColor('#000')).toBe('white');
    });

    it('reads rgb() and rgba()', () => {
      expect(getContrastTextColor('rgb(255, 255, 255)')).toBe('black');
      expect(getContrastTextColor('rgb(0, 0, 128)')).toBe('white');
      expect(getContrastTextColor('rgb(59 130 246)')).toBe('black');
    });

    it('reads a colour whose alpha is full as opaque', () => {
      expect(getContrastTextColor('#ffff')).toBe('black');
      expect(getContrastTextColor('#3b82f6ff')).toBe('black');
      expect(getContrastTextColor('rgba(59, 130, 246, 1)')).toBe('black');
      expect(getContrastTextColor('rgb(59 130 246 / 100%)')).toBe('black');
      expect(getContrastTextColor('oklch(0.9 0 0 / 1)')).toBe('black');
    });
  });

  // A translucent fill shows the page through it, so it is judged painted over
  // white and over black; the ink whose worse ratio of the two is higher wins.
  describe('translucent colours', () => {
    it('gives translucent yellow black: worst 4.19 against white’s 1.18', () => {
      expect(getContrastTextColor('#ffdd0080')).toBe('black');
      expect(getContrastTextColor('rgba(255, 221, 0, 0.5)')).toBe('black');
      expect(getContrastTextColor('oklch(0.9 0.1 100 / 0.5)')).toBe('black');
    });

    it('gives translucent mid-blue black, narrowly: worst 2.10 against white’s 1.85', () => {
      expect(getContrastTextColor('#3b82f680')).toBe('black');
      expect(getContrastTextColor('rgb(59 130 246 / 50%)')).toBe('black');
    });

    it('gives translucent near-black white: worst 3.57 against black’s 1.05', () => {
      expect(getContrastTextColor('#11111180')).toBe('white');
      expect(getContrastTextColor('#0008')).toBe('white');
    });
  });

  describe('fallback — colours this module cannot read get white', () => {
    it.each([
      // Only the page resolves these — a colour nested inside one is not the
      // painted colour, so it must not be read as if it were.
      'var(--color-primary)',
      'var(--x, oklch(0.9 0 0))',
      'var(--x, rgb(255 255 255))',
      'color-mix(in oklab, var(--color-primary) 80%, black)',
      'color-mix(in oklch, oklch(0.9 0.1 100) 30%, black)',
      // Not parsed here.
      'hsl(120, 50%, 50%)',
      'rebeccapurple',
      '#12345',
      'not-a-color'
    ])('%s → white', (color) => {
      expect(getContrastTextColor(color)).toBe('white');
    });
  });
});
