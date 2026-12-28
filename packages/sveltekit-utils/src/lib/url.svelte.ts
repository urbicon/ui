import { building } from '$app/env';
import { page } from '$app/state';
import type { ReadableSearchParams, SearchParamsPatch } from './search-params';
import { currentSearch, sendPatch } from './url-writer';

// The pure core of the two writers below, re-exported so this import path
// carries it next to them. Its own module — and its own `./search-params`
// subpath — because it must stay free of `$app`: importing this one pulls
// SvelteKit's client runtime, which a `load` or a form action must not.
export { type SearchParamsPatch, withSearchParams } from './search-params';

// The v8 view-object binding lives in its own module; re-exported here so the
// documented import path (`@urbicon-ui/sveltekit-utils/url.svelte`) carries it.
// The mirror types (TableViewLike, TableViewSnapshot, …) are exported from the
// package root via `table-view` — not re-exported here, which would make the
// root's star exports ambiguous and silently drop them. The v7
// `createTableQueryUrlSync` factory is gone with the table's `query` prop —
// the URL home of a table view is `bindViewToUrl`; the load-path serializers
// (`searchParamsToViewSnapshot` & friends) live in `table-view`.
export { bindViewToUrl, type UrlViewBindingOptions } from './view-binding.svelte';

/**
 * How {@link useUrlArrayParam} maps an array onto the URL:
 * - `repeat` — one entry per key: `?tag=a&tag=b`
 * - `csv` — a single delimited value: `?tag=a,b`
 */
export type UrlArrayStrategy = 'repeat' | 'csv';

/** Codec + seed for {@link useUrlParam} / {@link createUrlParam}. */
export type UrlParamOptions<T> = {
  /**
   * Read the value out of the current search params. Return `null`/`undefined`
   * to signal "absent" — the getter then yields {@link initial}.
   */
  parse: (sp: ReadableSearchParams) => T | null | undefined;
  /**
   * Encode the value as the entries of the param's key — the one key the
   * setter manages. A string sets it, an array writes one entry per element
   * (`?tag=a&tag=b`), and `null` or an empty array removes the key from the
   * URL; an empty string is a value and keeps it (`?q=`). Every prior entry of
   * the key is replaced at the position of its first occurrence; every other
   * param keeps its value and its position.
   */
  serialize: (value: T) => string | string[] | null;
  /** Value the getter returns when {@link parse} yields `null`/`undefined`. */
  initial: T;
  /**
   * Replace the current history entry instead of pushing a new one, so rapid
   * filter/pagination edits don't flood the back button.
   * @default true
   */
  replaceState?: boolean;
};

/**
 * Low-level escape hatch to update several params at once via `goto` (without a
 * full navigation). Navigates to the address {@link withSearchParams} builds
 * from the current URL and `next`, so every unrelated param is kept; the merge
 * semantics per key are documented there. While another change made here is still
 * loading, it builds on that one.
 *
 * @param next - Params to apply, as `URLSearchParams` or a plain record. A
 *   record value of `null`/`undefined` deletes that key.
 * @param opts - `replaceState` (default `true`) — replace vs. push history.
 * @example
 * ```typescript
 * // on /films?filter=old
 * updateUrlSearchParams({ page: '1', tag: ['a', 'b'], filter: null });
 * // navigates to /films?page=1&tag=a&tag=b   (the prior `filter` param is dropped)
 * ```
 */
// This writer and `createUrlParam`'s setter hand `goto` the pathname-qualified
// address, never a bare `?query`: `goto` resolves a relative target against
// `document.baseURI` (`@sveltejs/kit/src/runtime/client/utils.js` `resolve_url`,
// which falls back to the first `<base>` tag), so with a `<base href>` in the
// document `?page=2` keeps the base's path, not the page's. No harness can
// separate the two spellings by outcome — both resolve against `page.url` there
// — so `url.test.ts` pins the string `goto` was handed instead.
// The address is not a route id either, so no `resolve()` here; callers are
// free to call it at their composition point.
export function updateUrlSearchParams(next: SearchParamsPatch, opts?: { replaceState?: boolean }) {
  sendPatch(next, opts?.replaceState ?? true);
}

/**
 * Non-reactive core of {@link useUrlParam}: builds the `get(sp)` / `set(value)`
 * pair without touching the `page` rune, so `get` can be evaluated against any
 * `URLSearchParams`. Prefer {@link useUrlParam} in components — this is the
 * escape hatch when you need to read against a snapshot other than the live
 * page URL (tests, a server `load`).
 *
 * `set` replaces `key` with what `options.serialize` returns and keeps every
 * other param, then navigates with `goto` to the address
 * {@link withSearchParams} builds (`replace` per `replaceState`, `reset: false`).
 * Given a function, it calls it with the value set last, which `get` does not
 * return before its navigation has landed.
 *
 * @param key - The param the setter manages. `options.parse` receives all
 *   params, so it reads this key by name itself.
 * @param options - Parse/serialize codec, initial value, history behaviour.
 * @returns `{ get, set }` — `get(sp)` reads a value from the given params
 *   (falling back to `initial`), `set(value)` or `set((current) => value)` writes
 *   it to the URL.
 */
export function createUrlParam<T>(key: string, options: UrlParamOptions<T>) {
  const get = (sp: ReadableSearchParams) => options.parse(sp) ?? options.initial;
  function setValue(next: T | ((current: T) => T)) {
    const value =
      typeof next === 'function'
        ? (next as (current: T) => T)(get(new URLSearchParams(currentSearch())))
        : next;
    sendPatch({ [key]: options.serialize(value) }, options.replaceState ?? true);
  }
  return { get, set: setValue } as const;
}

/**
 * Bind a typed value to a URL search param, reactively. The returned getter
 * reads through the `page` rune, so it re-evaluates whenever the URL changes;
 * the setter writes the value back via `goto` (no full navigation).
 *
 * SSR-safe: the getter only reads `page.url` (populated on the server), so the
 * initial render reflects the incoming URL. The setter calls the client-only
 * `goto` and is meant to run from event handlers/effects — never during SSR.
 *
 * Prerender-safe: SvelteKit forbids reading `url.searchParams` while
 * prerendering (the emitted HTML must not depend on a query string that will
 * not exist at request time). During `building` the getter therefore yields
 * {@link UrlParamOptions.initial} — "absent" is the truth for that render;
 * after hydration the client re-reads the real URL reactively.
 *
 * A **getter**, not a store, is returned on purpose: call it lazily inside
 * `$derived`/`$effect` and the read is tracked there.
 *
 * @typeParam T - The decoded value type.
 * @param key - The param the setter manages; see {@link createUrlParam}.
 * @param options - Parse/serialize codec, initial value, history behaviour.
 * @returns `[get, set]` — `get()` reads the live value, `set(value)` writes it, and
 *   `set((current) => value)` builds on the value set last.
 * @example
 * ```svelte
 * <script lang="ts">
 *   import { useUrlParam } from '@urbicon-ui/sveltekit-utils/url.svelte';
 *
 *   const [page, setPage] = useUrlParam<number>('page', {
 *     parse: (sp) => Number(sp.get('page') ?? '1'),
 *     serialize: (v) => String(v),
 *     initial: 1
 *   });
 * </script>
 *
 * <button onclick={() => setPage((n) => n + 1)}>Next — {page()}</button>
 * ```
 */
export function useUrlParam<T>(key: string, options: UrlParamOptions<T>) {
  const { get, set } = createUrlParam<T>(key, options);
  const getBound = building ? () => options.initial : () => get(page.url.searchParams);
  return [getBound, set] as const;
}

/**
 * {@link useUrlParam} specialised for a `string[]`, with the encoding handled
 * for you. Reactive read + `goto`-based write, same as {@link useUrlParam}.
 *
 * Without the param the getter returns `initial`, so a bookmark without it opens with
 * `initial` selected. An empty array removes the param and leaves the URL clean; with a
 * non-empty `initial` it writes `?tag=`, which reads as `[]`. `csv` also drops empty
 * segments on read.
 *
 * @param key - The param key.
 * @param opts - `initial` seed, `strategy` (default `'repeat'`), and
 *   `delimiter` for `csv` (default `','`). See {@link UrlArrayStrategy}.
 * @returns `[get, set]` — `get()` reads the current `string[]`, `set(values)`
 *   writes it. Add to it with a function: `set((tags) => [...tags, 'noir'])`.
 * @example
 * ```typescript
 * const [tags, setTags] = useUrlArrayParam('tag', { initial: [] });            // ?tag=a&tag=b
 * const [cats, setCats] = useUrlArrayParam('cat', { initial: [], strategy: 'csv' }); // ?cat=a,b
 * ```
 */
export function useUrlArrayParam(
  key: string,
  opts: {
    initial: string[];
    strategy?: UrlArrayStrategy;
    delimiter?: string;
  }
) {
  const strategy = opts.strategy ?? 'repeat';
  const delimiter = opts.delimiter ?? ',';

  const parse = (sp: ReadableSearchParams): string[] | null => {
    const entries = sp.getAll(key);
    if (entries.length === 0) return null;
    if (strategy === 'csv') return entries[0].split(delimiter).filter(Boolean);
    // Only with an `initial` is `?tag=` an empty selection, see `serialize`.
    return opts.initial.length && entries.length === 1 && entries[0] === '' ? [] : entries;
  };

  const serialize = (values: string[]): string | string[] | null => {
    // Without its key the param would read as `initial` again.
    if (values.length === 0) return opts.initial.length ? '' : null;
    return strategy === 'repeat' ? values : values.join(delimiter);
  };

  const [get, set] = useUrlParam<string[]>(key, { parse, serialize, initial: opts.initial });
  // A copy, because a `push` into what it returned would change `initial` for good.
  return [() => [...get()], set] as const;
}
