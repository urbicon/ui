/**
 * The one place that navigates for `updateUrlSearchParams`, the setters of `useUrlParam`
 * and `bindViewToUrl`. A navigation lands only once its `load` is done, and until then
 * `page.url` is the old address: a change built on it would drop the one still under
 * way. So each change starts from the address the page is going to.
 *
 * The state of this module is that of one page, so nothing may touch it on the server:
 * `send` calls `goto` first, which throws there, and `bindViewToUrl` registers in an effect.
 */
import { untrack } from 'svelte';
import { goto } from '$app/navigation';
import { navigating, page } from '$app/state';
import { type SearchParamsPatch, withSearchParams } from './search-params';

interface Sent {
  href: string;
  search: string;
  replace: boolean;
  /** Where the page was: `page.url` is another object once something has landed. */
  from: typeof page.url;
  /** What was under way. As long as it still is, this one has not begun. */
  before: typeof navigating.to;
}

/** What may still land, or has landed with its effects still to run. */
const unsettled = new Set<Sent>();
let latest: Sent | null = null;

/** What was sent last, unless it has landed or something else has. */
function waiting(): Sent | null {
  if (!latest || page.url.href === latest.href) return null;
  // The click on a `#hash` link moves `page.url` and leaves the navigation alone.
  const loads = navigating.to?.url.href === latest.href;
  return loads || latest.from === page.url ? latest : null;
}

/** The query the next change starts from. */
export function currentSearch(): string {
  // An effect may call a setter, and must not run again for the navigation it causes.
  return untrack(() => {
    const sent = waiting();
    const { to } = navigating;
    // It can be a link or the back button that has overtaken what was sent.
    if (to && to !== sent?.before && to.url.pathname === page.url.pathname) return to.url.search;
    return (sent ?? page.url).search;
  });
}

/** Whether a landed query is one that was sent here, and not a link or the back button. */
export function isOwnLanding(search: string): boolean {
  for (const sent of unsettled) if (sent.search === search) return true;
  return false;
}

export function send(address: string, replace: boolean): void {
  const { href, search } = new URL(address, page.url.href);
  const overtaken = waiting();
  const sent: Sent = {
    href,
    search,
    // It takes the place of the one under way, and with it that one's history entry.
    replace: replace && (overtaken?.replace ?? true),
    from: page.url,
    before: navigating.to
  };
  // First, because it throws on the server, where this module serves every request.
  const landing = goto(address, { replace: sent.replace, reset: false });
  if (overtaken) unsettled.delete(overtaken);
  unsettled.add(sent);
  latest = sent;
  void landing.finally(() => {
    unsettled.delete(sent);
    // The next one carries what this one did.
    if (latest !== sent) return;
    latest = null;
    for (const { settled } of bindings.values()) settled();
  });
}

/** A view that keeps its state under `keys`. */
export interface BoundKeys {
  keys: readonly string[];
  /** The page it is on. One that fades out stays bound while the next page is there. */
  pathname: string;
  /** Called when a setter writes one of `keys`, with the query it sends. */
  receive: (search: string, written: readonly string[]) => void;
  /** Called when nothing sent here is under way any more. */
  settled: () => void;
}

/** Every live `bindViewToUrl`, by owner. */
const bindings = new Map<object, BoundKeys>();

export function bindKeys(owner: object, bound: BoundKeys): void {
  // Two bindings on one key would overwrite each other, and a shared link would load the
  // wrong table.
  for (const { keys, pathname } of bindings.values()) {
    if (pathname !== bound.pathname) continue;
    const clash = bound.keys.find((key) => keys.includes(key));
    if (clash) {
      throw new Error(
        `[bindViewToUrl] two url bindings on this page manage the URL key "${clash}" — give one of them a \`prefix\`.`
      );
    }
  }
  bindings.set(owner, bound);
}

export function releaseKeys(owner: object): void {
  bindings.delete(owner);
}

/** Navigate to the address the page has after `patch`. */
export function sendPatch(patch: SearchParamsPatch, replace: boolean): void {
  untrack(() => {
    const { origin, pathname } = page.url;
    const searchParams = new URLSearchParams(currentSearch());
    send(withSearchParams({ origin, pathname, searchParams }, patch), replace);

    const written = patch instanceof URLSearchParams ? [...patch.keys()] : Object.keys(patch);
    const search = currentSearch();
    for (const { keys, receive } of bindings.values()) {
      if (written.some((key) => keys.includes(key))) receive(search, written);
    }
  });
}

/** @internal test-only — one module instance serves every test of a file. */
export function __resetUrlWriterForTests(): void {
  unsettled.clear();
  latest = null;
  bindings.clear();
}

/** @internal test-only — lets the SSR suite see that no request leaves a binding behind. */
export function __urlWriterLiveKeyCountForTests(): number {
  return bindings.size;
}
