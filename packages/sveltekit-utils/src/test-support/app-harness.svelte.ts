/**
 * Test double for the `$app/state` / `$app/navigation` / `$app/env`
 * trio, wired up via `test.alias` in vitest.config.ts. Models what makes URL
 * ownership racy in real SvelteKit: `goto` applies **asynchronously** (a
 * microtask by default; `setNavigationLatency` stretches it into a timer,
 * standing in for a navigation's load phase), while reads of `page.url` are
 * reactive. `navigating` follows once the route is known (`setRouteLatency`, by
 * default a tick), also for a navigation that has been overtaken by then, and stays
 * until the effects of the landing have run. A later navigation keeps an earlier one
 * from landing, and `goto` settles after the effects of its landing, or without one.
 * Keeps a history stack so the back button is testable.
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

interface MockNavigation {
  to: { url: URL } | null;
  type: 'goto' | 'link' | null;
  willUnload: boolean | null;
}
const IDLE: MockNavigation = { to: null, type: null, willUnload: null };

class MockNavigating {
  #current = $state.raw(IDLE);

  get to(): MockNavigation['to'] {
    return this.#current.to;
  }
  get type(): MockNavigation['type'] {
    return this.#current.type;
  }
  get willUnload(): MockNavigation['willUnload'] {
    return this.#current.willUnload;
  }

  _set(navigation: MockNavigation): void {
    this.#current = navigation;
  }
}

export const navigating = new MockNavigating();

let history: string[] = ['http://localhost/'];
let latencyMs = 0;
let routeLatencyMs = 0;
/** The navigation that may land. `instant` ones have left nothing of those before them. */
let current = { instant: false };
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

export function setRouteLatency(ms: number): void {
  routeLatencyMs = ms;
}

export function cancelNextNavigation(): void {
  cancelNext = true;
}

export function resetMockApp(initial = ''): void {
  current = { instant: true };
  cancelNext = false;
  const href = `http://localhost/${initial}`;
  history = [href];
  latencyMs = 0;
  routeLatencyMs = 0;
  navigationLog.targets.length = 0;
  navigationLog.pushCount = 0;
  navigating._set(IDLE);
  __setBuilding(false);
  page._set(new URL(href));
}

const wait = (ms: number) => (ms > 0 ? new Promise((resolve) => setTimeout(resolve, ms)) : null);

async function navigate(
  href: string,
  type: 'goto' | 'link',
  latency: number,
  enter: () => void
): Promise<void> {
  const mine = { instant: false };
  current = mine;
  const loaded = wait(routeLatencyMs + latency);
  await wait(routeLatencyMs);
  if (current.instant) return;
  navigating._set({ to: { url: new URL(href) }, type, willUnload: false });
  await loaded;
  if (current !== mine) return;
  enter();
  page._set(new URL(href));
  await settled();
  if (current === mine) navigating._set(IDLE);
}

export async function goto(path: string, opts: GotoOptions = {}): Promise<void> {
  navigationLog.targets.push(path);
  const href = new URL(path, page.url).href;
  if (cancelNext) {
    cancelNext = false;
    return;
  }
  await navigate(href, 'goto', latencyMs, () => {
    if (opts.replace) {
      history[history.length - 1] = href;
    } else {
      history.push(href);
      navigationLog.pushCount += 1;
    }
  });
}

/** A link to a page whose `load` takes `latency`, by default nothing: it lands at once. */
export function link(path: string, latency = 0): void {
  const href = new URL(path, page.url).href;
  if (latency > 0) {
    void navigate(href, 'link', latency, () => history.push(href));
    return;
  }
  current = { instant: true };
  navigating._set(IDLE);
  history.push(href);
  page._set(new URL(href));
}

/** A link to a file. The browser saves it, and the page is never left. */
export function download(path: string): void {
  current = { instant: false };
  navigating._set({ to: { url: new URL(path, page.url) }, type: 'link', willUnload: true });
}

/** A link to a place on the page. It moves `page.url` and ends no navigation. */
export function hashLink(hash: string): void {
  const href = new URL(hash, page.url).href;
  history.push(href);
  page._set(new URL(href));
}

/** The back button — synchronous, like a popstate delivering a new URL. */
export function back(): void {
  current = { instant: true };
  navigating._set(IDLE);
  if (history.length > 1) {
    history.pop();
    page._set(new URL(history[history.length - 1]));
  }
}
