/** One scheduled job: an endpoint to hit and how often. */
export interface CronJob {
  /** Path (appended to {@link CronRunnerConfig.baseUrl}) to fetch on each tick. */
  path: string;
  /**
   * Interval between fires, in seconds: a number above 0 and at most 2147483
   * (24.8 days), the longest delay a JavaScript timer holds. For anything
   * longer, tick more often and let the endpoint decide what is due. The first
   * fire happens *after* one interval — there is no leading call at `start()`.
   */
  intervalSeconds: number;
  /**
   * HTTP method for the request. A `POST` carries an empty JSON object (`{}`)
   * as its body.
   * @default 'POST'
   */
  method?: 'GET' | 'POST';
}

/** Configuration for {@link createCronRunner}. */
export interface CronRunnerConfig {
  /**
   * Shared secret sent on every request in the {@link secretHeader} header, so
   * the target endpoint can distinguish a scheduled call from a public one.
   * Keep it in a private env var; the endpoint compares against the same value.
   */
  secret: string;
  /**
   * Header name carrying the {@link secret}.
   * @default 'x-cron-secret'
   */
  secretHeader?: string;
  /**
   * Origin the job paths are resolved against (e.g. `https://app.example.com`).
   * @default 'http://localhost:3000'
   */
  baseUrl?: string;
  /** Jobs to schedule; each runs on its own independent interval. */
  jobs: CronJob[];
  /**
   * Called when a job fails, with the failing {@link CronJob} and an `Error`.
   * Fires in two cases:
   * - the job's `fetch` **rejects** (network error, DNS failure, abort) — the
   *   `Error` is whatever `fetch` threw.
   * - the endpoint answers with a **non-2xx** status — the runner synthesises
   *   an `Error` naming the job and status, with the numeric code attached as
   *   `error.status` (e.g. `500`, `403`).
   *
   * Required: it is the runner's only outward channel, and nothing else
   * observes a job that has been answering 403 for weeks. May be `async` — the
   * runner awaits it; one that throws or rejects is reported on `console.error`
   * and does not stop the schedule.
   */
  onError: (job: CronJob, error: Error) => void | Promise<void>;
}

/** Handle returned by {@link createCronRunner}. */
export interface CronRunner {
  /**
   * Arm every job's interval timer. Idempotent — calling `start()` while
   * already running is a no-op (does not double-schedule).
   *
   * The timers do not keep the process alive: a server that has closed exits,
   * and so does a script with nothing else to do.
   *
   * When `import.meta.env.DEV` is set, two wiring mistakes are reported on
   * `console.warn`: a path another runner in this process already ticks, and
   * one listed twice in the same `jobs` array.
   */
  start(): void;
  /**
   * Clear every timer so nothing fires again, and flip {@link isRunning} to
   * `false`. Call this on shutdown / HMR teardown to avoid leaked intervals.
   */
  stop(): void;
  /** Whether the runner is currently armed (between `start()` and `stop()`). */
  isRunning(): boolean;
}

// Which job paths this process currently ticks, and how many runners tick each.
// The registry hangs off `globalThis` under a `Symbol.for` key rather than
// living in this module's scope: under `vite dev` a server module is
// re-evaluated on a hot reload, and the fresh evaluation gets a fresh
// module scope while the previous evaluation's timers keep firing — the very
// situation the warning below exists for. `globalThis` survives it, the module
// scope does not.
const CRON_REGISTRY: unique symbol = Symbol.for('urbicon-ui.sveltekit-utils.cron');

type RegistryHost = typeof globalThis & { [CRON_REGISTRY]?: Map<string, number> };

function armedPaths(): Map<string, number> {
  const host = globalThis as RegistryHost;
  const known = host[CRON_REGISTRY];
  if (known) return known;
  const paths = new Map<string, number>();
  host[CRON_REGISTRY] = paths;
  return paths;
}

/** Register one armed path; returns how many runners already ticked it. */
function claimPath(path: string): number {
  const paths = armedPaths();
  const armed = paths.get(path) ?? 0;
  paths.set(path, armed + 1);
  return armed;
}

function releasePath(path: string): void {
  const paths = armedPaths();
  const armed = (paths.get(path) ?? 1) - 1;
  if (armed > 0) paths.set(path, armed);
  else paths.delete(path);
}

function warnDoubleStart(path: string, armed: number): void {
  const others = armed === 1 ? 'another runner is' : `${armed} other runners are`;
  console.warn(
    `[createCronRunner] start() armed "${path}" while ${others} already ticking it in this process — every one of them fires and the endpoint sees the traffic of all. A hot reload under \`vite dev\` is the usual cause: put \`import.meta.hot?.dispose(() => runner.stop())\` next to the start() call. Otherwise call stop() on the runner you replaced.`
  );
}

/**
 * `setInterval` counts its delay in a signed 32-bit number of milliseconds. A
 * longer delay, and `NaN`, become 1 ms.
 */
const MAX_INTERVAL_SECONDS = Math.floor((2 ** 31 - 1) / 1000);

/** The delay to hand `setInterval` for a job. Throws for one it would not keep. */
function timerDelay({ path, intervalSeconds: seconds }: CronJob): number {
  if (Number.isFinite(seconds) && seconds > 0 && seconds <= MAX_INTERVAL_SECONDS) {
    return seconds * 1000;
  }
  const received = typeof seconds === 'string' ? JSON.stringify(seconds) : String(seconds);
  const remedy =
    seconds > MAX_INTERVAL_SECONDS
      ? 'For a longer interval, tick more often, hourly for example, and let the endpoint check what is due.'
      : typeof seconds === 'string'
        ? 'Environment variables are text: convert them with `Number()`.'
        : 'Check where the value comes from: `Number()` of an unset environment variable is NaN.';
  throw new RangeError(
    `[createCronRunner] the job "${path}" has intervalSeconds ${received}. It must be a number above 0 and at most ${MAX_INTERVAL_SECONDS} (24.8 days), the longest a timer can wait. ${remedy}`
  );
}

// One runner, one path listed twice: neither remedy above applies, so this is
// its own sentence rather than a plural of the one above.
function warnDuplicateJob(path: string): void {
  console.warn(
    `[createCronRunner] start() armed "${path}" twice from one jobs list; the endpoint gets every tick twice. Remove the duplicate entry.`
  );
}

/**
 * The request a job fires. A server-side `fetch` sends no `Origin`, and
 * SvelteKit's CSRF check refuses an Origin-less `POST` whose `Content-Type` is
 * a form type or absent — in a built app, before any hook runs. A JSON body
 * passes it.
 */
function cronRequestInit(job: CronJob, config: CronRunnerConfig): RequestInit {
  const method = job.method ?? 'POST';
  const headers: Record<string, string> = {
    [config.secretHeader ?? 'x-cron-secret']: config.secret
  };
  if (method === 'GET') return { method, headers };
  return { method, headers: { ...headers, 'content-type': 'application/json' }, body: '{}' };
}

/**
 * Create a background runner that fires HTTP requests at SvelteKit server
 * endpoints on a fixed interval — a minimal in-process cron for scheduled work
 * (digests, cleanup, cache warming).
 *
 * Deliberately simple: one `setInterval` per job, no drift compensation, no
 * distributed locking, no retry/backoff. Fits a **single-process** deployment;
 * for scale-out point a real scheduler (BullMQ, a platform cron) at the same
 * endpoints instead. The runner starts idle — call `start()` explicitly.
 *
 * Import from `@urbicon-ui/sveltekit-utils/cron`, not from the package root:
 * the root barrel carries `url.svelte`, whose `$app/*` imports have no business
 * in `hooks.server.ts`.
 *
 * @param config - Secret/header, base URL, the jobs to schedule, and the
 *   required `onError` handler.
 * @returns A {@link CronRunner} handle (`start` / `stop` / `isRunning`).
 * @throws TypeError if `onError` is not a function.
 * @throws RangeError if a job's `intervalSeconds` is not a number above 0 and at
 *   most 2147483. No job of the list is scheduled then, the valid ones included.
 * @example
 * ```typescript
 * // src/lib/server/cron.ts — both variables declared in src/env.ts, the
 * // secret with a schema that rejects the empty string (see the README)
 * import { createCronRunner } from '@urbicon-ui/sveltekit-utils/cron';
 * import { BASE_URL, CRON_SECRET } from '$app/env/private';
 *
 * export const cron = createCronRunner({
 *   secret: CRON_SECRET,
 *   baseUrl: BASE_URL,
 *   jobs: [
 *     { path: '/api/cron/send-digest', intervalSeconds: 3600 },
 *     { path: '/api/cron/cleanup', intervalSeconds: 900 }
 *   ],
 *   onError: (job, err) => console.error(`Cron ${job.path} failed`, err)
 * });
 *
 * cron.start();
 * import.meta.hot?.dispose(() => cron.stop());
 * ```
 */
export function createCronRunner(config: CronRunnerConfig): CronRunner {
  if (typeof config.onError !== 'function') {
    throw new TypeError(
      `[createCronRunner] onError is required and must be a function (received ${typeof config.onError}). It is the only channel a failing job has: without it a 403 or a 500 on every tick is indistinguishable from a job that works. Pass \`onError: (job, err) => console.error(job.path, err)\` if the server log is where you read it.`
    );
  }
  config.jobs.forEach(timerDelay);

  const timers: ReturnType<typeof setInterval>[] = [];
  // What this runner put into the process-wide registry, so `stop()` returns
  // exactly that — reading `config.jobs` again would release paths this runner
  // never claimed, and nothing at all if the consumer has since emptied the
  // array. Empty unless a `start()` claimed, which is also what makes a second
  // `stop()` a no-op without a flag to ask.
  let claimed: string[] = [];
  let running = false;

  // The handler is the consumer's error channel, so when it fails there is no
  // second one to report on — and letting the failure escape this async
  // interval callback ends the process: an unhandled rejection exits node
  // (25.2.1) and bun (1.4.2) with code 1, so one broken log call would take the
  // app down and stop every other job with it. The `await` is what makes that
  // hold for an `async` handler too: its rejection reaches no `try` block that
  // does not await it, and neither does any other thenable's.
  const report = async (job: CronJob, error: Error): Promise<void> => {
    try {
      await config.onError(job, error);
    } catch (handlerError) {
      console.error(
        `[createCronRunner] the onError handler threw or rejected while reporting a failure of "${job.path}"; the schedule keeps running. Handler error, then the job error:`,
        handlerError,
        error
      );
    }
  };

  return {
    start() {
      if (running) return;
      // Asked again, because the consumer owns `config.jobs` and may have changed
      // it since; and for every job before the first is armed, so that a throw
      // leaves no timer behind.
      const schedule = config.jobs.map((job) => ({ job, delay: timerDelay(job) }));
      running = true;

      if (import.meta.env?.DEV) {
        for (const path of config.jobs.map((job) => job.path)) {
          // One claim per path per runner: the registry counts runners, and a
          // path listed twice is its own mistake with its own warning.
          if (claimed.includes(path)) {
            warnDuplicateJob(path);
            continue;
          }
          claimed.push(path);
          const armed = claimPath(path);
          if (armed > 0) warnDoubleStart(path, armed);
        }
      }

      for (const { job, delay } of schedule) {
        const timer = setInterval(async () => {
          const base = config.baseUrl ?? 'http://localhost:3000';
          let response: Response;
          try {
            response = await fetch(`${base}${job.path}`, cronRequestInit(job, config));
          } catch (err) {
            // Network-level failure (DNS, connection refused, abort): fetch rejected.
            await report(job, err as Error);
            return;
          }
          // The request completed; a non-2xx status is still a failure.
          if (!response.ok) {
            const err = new Error(
              `Cron job "${job.path}" returned ${response.status} ${response.statusText}`
            ) as Error & { status: number };
            err.status = response.status;
            await report(job, err);
          }
        }, delay);
        // Node and Bun hand out an object that would hold the process open; a
        // browser hands out a number.
        timer.unref?.();
        timers.push(timer);
      }
    },

    stop() {
      for (const path of claimed) releasePath(path);
      claimed = [];
      running = false;
      timers.forEach(clearInterval);
      timers.length = 0;
    },

    isRunning() {
      return running;
    }
  };
}
