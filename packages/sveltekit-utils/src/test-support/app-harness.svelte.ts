/**
 * Test double for the `$app/state` / `$app/navigation` / `$app/env`
 * trio, wired up via `test.alias` in vitest.config.ts. Models what makes URL
 * ownership racy in real SvelteKit: `goto` applies **asynchronously** (a
 * microtask by default; `setNavigationLatency` stretches it into a timer,
 * standing in for a navigation's load phase), while reads of `page.url` are
 * reactive. A later navigation keeps an earlier one from landing, and `goto`
 * settles after the effects of its landing, or without one. Keeps a history
 * stack so the back button is testable.
 */
import { settled } from 'svelte';

class MockPageUrl {
  #url = $state(new URL('http://localhost/'));

  get url(): URL {
    return this.#url;
  }

  _set(url: URL): void {
    this.#url = url;
  }
}

export const page = new MockPageUrl();

let history: string[] = ['http://localhost/'];
let latencyMs = 0;
/** The navigation that may land. */
let current = {};
/** Set to have the next `goto` refused, like `cancel()` in a `beforeNavigate`. */
let cancelNext = false;

export const navigationLog = {
  /**
   * The `path` argument of every `goto`, verbatim. Kept unresolved on purpose:
   * `?q=1` and `/films?q=1` resolve alike against this harness's base, so the
   * resolved URL cannot tell a relative target from a qualified one.
   */
  targets: [] as string[],
  pushCount: 0,
  get gotoCount(): number {
    return this.targets.length;
  }
};

import type { GotoOptions } from '$app/navigation';
import { __setBuilding } from './app-env';

export function setNavigationLatency(ms: number): void {
  latencyMs = ms;
}

export function cancelNextNavigation(): void {
  cancelNext = true;
}

export function resetMockApp(initial = ''): void {
  current = {};
  cancelNext = false;
  const href = `http://localhost/${initial}`;
  history = [href];
  latencyMs = 0;
  navigationLog.targets.length = 0;
  navigationLog.pushCount = 0;
  __setBuilding(false);
  page._set(new URL(href));
}

export async function goto(path: string, opts: GotoOptions = {}): Promise<void> {
  navigationLog.targets.push(path);
  const href = new URL(path, page.url).href;
  if (cancelNext) {
    cancelNext = false;
    return;
  }
  const mine = {};
  current = mine;
  await (latencyMs > 0 ? new Promise((resolve) => setTimeout(resolve, latencyMs)) : null);
  if (current !== mine) return;
  if (opts.replace) {
    history[history.length - 1] = href;
  } else {
    history.push(href);
    navigationLog.pushCount += 1;
  }
  page._set(new URL(href));
  await settled();
}

/** A link that lands at once. */
export function link(path: string): void {
  current = {};
  history.push(new URL(path, page.url).href);
  page._set(new URL(path, page.url));
}

/** The back button — synchronous, like a popstate delivering a new URL. */
export function back(): void {
  current = {};
  if (history.length > 1) {
    history.pop();
    page._set(new URL(history[history.length - 1]));
  }
}
