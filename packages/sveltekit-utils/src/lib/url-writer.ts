/**
 * The one place that navigates for `updateUrlSearchParams`, the setters of `useUrlParam`
 * and `bindViewToUrl`. A navigation lands only once its `load` is done, and until then
 * `page.url` is the old address: a change built on it would drop the one still under
 * way. So each change starts from the address sent last.
 *
 * The state of this module is that of one page, so nothing may touch it on the server:
 * `send` calls `goto` first, which throws there, and `bindViewToUrl` registers in an effect.
 */
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { type SearchParamsPatch, withSearchParams } from './search-params';

interface Sent {
  /** Where the page was. Once it is elsewhere, this one has landed or never will. */
  from: string;
  search: string;
  replace: boolean;
}

/** What `goto` has not settled yet: it does so once the page and its effects are done. */
const unsettled = new Set<Sent>();
let latest: Sent | null = null;

function underWay(): Sent | null {
  return latest?.from === page.url.href ? latest : null;
}

/** The query the next change starts from. */
export function currentSearch(): string {
  return underWay()?.search ?? page.url.search;
}

/** Whether a landed query is one that was sent here, and not a link or the back button. */
export function isOwnLanding(search: string): boolean {
  for (const sent of unsettled) if (sent.search === search) return true;
  return false;
}

export function send(address: string, replace: boolean): void {
  const sent: Sent = {
    from: page.url.href,
    search: new URL(address, page.url.href).search,
    // It takes the place of the one under way, and with it that one's history entry.
    replace: replace && (underWay()?.replace ?? true)
  };
  // First, because it throws on the server, where this module serves every request.
  const landing = goto(address, { replace: sent.replace, reset: false });
  unsettled.add(sent);
  latest = sent;
  void landing.finally(() => {
    unsettled.delete(sent);
    if (latest === sent) latest = null;
  });
}

/** A view that keeps its state under `keys`. */
export interface BoundKeys {
  keys: readonly string[];
  /** The page it is on. One that fades out stays bound while the next page is there. */
  pathname: string;
  /** Called when a setter writes one of `keys`, with the query it sends. */
  receive: (search: string, written: readonly string[]) => void;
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
  const { origin, pathname } = page.url;
  const searchParams = new URLSearchParams(currentSearch());
  send(withSearchParams({ origin, pathname, searchParams }, patch), replace);

  const written = patch instanceof URLSearchParams ? [...patch.keys()] : Object.keys(patch);
  const search = currentSearch();
  for (const { keys, receive } of bindings.values()) {
    if (written.some((key) => keys.includes(key))) receive(search, written);
  }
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
