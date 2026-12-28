/**
 * The one place that navigates for `updateUrlSearchParams`, the setters of `useUrlParam`
 * and `bindViewToUrl`. A navigation lands only once its `load` is done, and until then
 * `page.url` is the old address: a change built on it would drop the one still under
 * way. So each change starts from the one sent before it. A link, the back button and a
 * `goto` of the app are not part of this: of those, the later navigation wins.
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
  done: boolean;
}

/**
 * What was sent and may still land, oldest first. One that is done stays as long as a
 * newer one is not: SvelteKit keeps an overtaken navigation in `navigating` until the
 * route of the next one is known.
 */
let sent: Sent[] = [];

/** Whether the setters or a view sent the page to `url`, and not a link or the back button. */
function isOurs({ href }: { href: string }): boolean {
  return navigating.type === 'goto' && sent.some((entry) => entry.href === href);
}

/** The click on a `#hash` link moves `page.url` and ends no navigation. */
function isHashMove(from: typeof page.url): boolean {
  const { pathname, search, hash } = page.url;
  return hash !== from.hash && search === from.search && pathname === from.pathname;
}

/** What was sent last, unless it has landed or something else has overtaken it. */
function waiting(): Sent | null {
  const latest = sent.at(-1);
  if (!latest || page.url.href === latest.href) return null;
  const { to } = navigating;
  if (to?.url.href === latest.href) return latest;
  const begun = to !== null && to !== latest.before && !isOurs(to.url);
  const landed = page.url !== latest.from && !isOurs(page.url) && !isHashMove(latest.from);
  if (!begun && !landed) return latest;
  // Should one land all the same, a view takes it like a link.
  sent = [];
  return null;
}

/** The query the next change starts from. */
export function currentSearch(): string {
  // An effect may call a setter, and must not run again for the navigation it causes.
  return untrack(() => (waiting() ?? page.url).search);
}

/** Whether something sent here is still under way. */
export function isUnderway(): boolean {
  return untrack(() => waiting() !== null);
}

/** For the effects of a landing: `navigating` stays until they have run. */
export function isOwnLanding(): boolean {
  return untrack(() => isOurs(page.url));
}

export function send(address: string, replace: boolean): void {
  const { href, search } = new URL(address, page.url.href);
  const entry: Sent = {
    href,
    search,
    // It takes the place of the one under way, and with it that one's history entry.
    replace: replace && (waiting()?.replace ?? true),
    from: page.url,
    before: navigating.to,
    done: false
  };
  // First, because it throws on the server, where this module serves every request.
  const landing = goto(address, { replace: entry.replace, reset: false });
  sent.push(entry);
  void landing.finally(() => {
    entry.done = true;
    // When the newest was refused, the one before it may still be under way.
    while (sent.at(-1)?.done) sent.pop();
    if (isUnderway()) return;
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
  sent = [];
  bindings.clear();
}

/** @internal test-only — lets the SSR suite see that no request leaves a binding behind. */
export function __urlWriterLiveKeyCountForTests(): number {
  return bindings.size;
}
