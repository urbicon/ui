/**
 * Test-only: run a block with the process in a given time zone.
 *
 * Under `__fixtures__/`, so it never ships and is never collected as a test.
 */

/**
 * The zones the date suites cover, each for its own reason:
 *
 * - `Europe/Berlin`, `America/New_York`: a 23-hour and a 25-hour day, the clock moving at night.
 * - `America/Santiago`, `Africa/Cairo`: the clock moves at midnight, so one day a year starts at
 *   01:00 and has no 00:00.
 * - `Australia/Lord_Howe`: the clock moves by 30 minutes.
 * - `Asia/Kathmandu`: an offset that is no whole hour, and no clock change.
 * - `UTC`: the control, where none of this happens.
 */
export const ZONES = [
  'UTC',
  'Europe/Berlin',
  'America/New_York',
  'America/Santiago',
  'Africa/Cairo',
  'Australia/Lord_Howe',
  'Asia/Kathmandu'
] as const;

/**
 * Run `fn` (synchronously) in `zone`. Throws when the runtime did not follow the
 * switch: every assertion inside would otherwise pass in the machine's own zone
 * without having tested anything.
 */
export function inTimeZone<T>(zone: string, fn: () => T): T {
  const previous = process.env.TZ;
  process.env.TZ = zone;
  try {
    const clock = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      day: 'numeric',
      hour: '2-digit',
      hourCycle: 'h23'
    });
    for (const month of [0, 6]) {
      const seen = clock.format(new Date(2026, month, 15));
      if (seen !== '15, 00') throw new Error(`The runtime did not switch to ${zone}: ${seen}`);
    }
    return fn();
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
}
