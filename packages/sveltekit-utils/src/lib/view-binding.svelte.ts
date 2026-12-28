/**
 * The URL binding for the v8 table view object — the SvelteKit-bound half of
 * the binding pair (`bindViewToStorage` lives in `@urbicon-ui/table`,
 * kit-free). Decorates a view with the URL as its home: deep links apply at
 * init (synchronously, during SSR too), navigations apply at runtime, and
 * the reader's changes reach the URL debounced, with every axis that equals
 * the view's defaults elided.
 *
 * Phase contract: defaults (constructor) → URL (init, synchronous) →
 * storage (after hydration) → runtime (URL navigations apply; storage never
 * applies again). At **init**, a missing param means *not claimed* — storage
 * may seed the axis (the deep-link precedence URL > storage, the one moment
 * presence matters). At **runtime**, a missing param on a bound axis means
 * *apply the default* (the back-button contract).
 *
 * ## One URL writer per page
 *
 * All bindings and the setters of `url.svelte` navigate through `url-writer`, which
 * starts each change from the address the page is going to. Bindings coalesce: jobs submitted in
 * the same tick land in ONE `goto`, each replacing only its own keys. A landing the
 * writer sent is not applied back onto the view, so an edit made while it was under way
 * survives.
 */
import { untrack } from 'svelte';
import { building } from '$app/env';
import { navigating, page } from '$app/state';
import {
  searchParamsToViewPartial,
  TABLE_VIEW_AXES,
  type TableViewAxis,
  type TableViewLike,
  type TableViewSnapshot,
  viewAxesNamedBy,
  viewAxisKeys,
  viewSnapshotToSearchParams
} from './table-view';
import { bindKeys, currentSearch, isOwnLanding, isUnderway, releaseKeys, send } from './url-writer';

/** Order-insensitive canonical form, for echo comparison only. */
function canonical(sp: URLSearchParams): string {
  return [...sp.entries()]
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join('&');
}

/** The binding's own slice of a search string — foreign params excluded. */
function ownSlice(search: string, keys: readonly string[]): URLSearchParams {
  const all = new URLSearchParams(search);
  const own = new URLSearchParams();
  for (const key of keys) {
    for (const value of all.getAll(key)) own.append(key, value);
  }
  return own;
}

interface WriterJob {
  /** The submitting binding — lets a teardown withdraw its unflushed jobs. */
  owner: object;
  keys: readonly string[];
  params: URLSearchParams;
  replaceState: boolean;
}

/** Jobs of one tick. Filled from timers only, which never run on the server. */
let jobs: WriterJob[] = [];

function submit(job: WriterJob): void {
  jobs.push(job);
  if (jobs.length === 1) queueMicrotask(flush);
}

function flush(): void {
  const batch = jobs;
  jobs = [];
  if (batch.length === 0) return;
  const baseline = currentSearch();
  const next = new URLSearchParams(baseline);
  let replaceState = true;
  for (const job of batch) {
    for (const key of job.keys) next.delete(key);
    for (const [key, value] of job.params) next.append(key, value);
    replaceState &&= job.replaceState;
  }
  const qs = next.toString();
  const search = qs ? `?${qs}` : '';
  if (search === baseline) return; // coalesced jobs cancelled out
  send(`${page.url.pathname}${search}${page.url.hash}`, replaceState);
}

/** Options for {@link bindViewToUrl}. */
export interface UrlViewBindingOptions {
  /** Axes to bind. @default all six */
  axes?: readonly TableViewAxis[];
  /** Debounce for view → URL writes in ms. @default 300 */
  debounceMs?: number;
  /**
   * Replace the current history entry instead of pushing a new one, so rapid
   * sort/filter/page edits do not flood the back button.
   *
   * Decided for v8: this default covers **all** binding writes — v7
   * continuity, keeping interactions from polluting the back button — and
   * there is deliberately no per-interaction-type history mapping (a page
   * turn pushing while a keystroke replaces); this one global option is the
   * whole knob. Mirror-only writes (`reflectExternal`) always replace,
   * whatever this is set to.
   * @default true
   */
  replaceState?: boolean;
  /**
   * Key prefix (`prefix: 't_'` → `?t_q=…&t_page=…`) — namespace for a second
   * bound table on the same page.
   * @default ''
   */
  prefix?: string;
  /**
   * Whether *external* changes (a storage seed) are mirrored into the URL.
   *
   * - `false` (default): the address bar does not change without a reader
   *   interaction — a restored "yesterday's view" stays out of the URL until
   *   the reader's first edit, which then serializes the full snapshot.
   * - `true`: an external application reaches the URL immediately, always
   *   via `replaceState` (a mirror is not a reader action, so it never
   *   mints a history entry) — the restored state becomes shareable without
   *   an interaction.
   * @default false
   */
  reflectExternal?: boolean;
}

const zeroRevisions = (): Record<TableViewAxis, number> => ({
  search: 0,
  sort: 0,
  page: 0,
  pageSize: 0,
  filters: 0,
  groupBy: 0
});

/** Read exactly the bound axes through the view's getters — tracked. */
function readAxes(view: TableViewLike, axes: readonly TableViewAxis[]): void {
  for (const axis of axes) void view[axis];
}

/**
 * Bind a view to the page URL. Call during component initialisation: the
 * init half runs synchronously (SSR-safe — a `?sort=…` link renders sorted
 * server HTML), the runtime halves are effects.
 *
 * @example
 * ```svelte
 * <script lang="ts">
 *   import { Table, createTableView } from '@urbicon-ui/table';
 *   import { bindViewToUrl } from '@urbicon-ui/sveltekit-utils/url.svelte';
 *
 *   const view = createTableView({ defaults: { pageSize: 25 } });
 *   bindViewToUrl(view);
 * </script>
 *
 * <Table {items} {columns} {view} />
 * ```
 */
export function bindViewToUrl(view: TableViewLike, options: UrlViewBindingOptions = {}): void {
  const axes = options.axes ?? TABLE_VIEW_AXES;
  const debounceMs = options.debounceMs ?? 300;
  const replaceState = options.replaceState ?? true;
  const reflectExternal = options.reflectExternal ?? false;
  const prefix = options.prefix ?? '';
  const managedKeys = viewAxisKeys(axes, prefix);
  /** Identity handle for the writer's job/key bookkeeping. */
  const owner = {};

  view.claimAxes('url', axes);
  /** Applies what a query says about `applied`: what it does not name is at its default. */
  function applyQuery(search: string, applied: readonly TableViewAxis[]): void {
    const partial = searchParamsToViewPartial(new URLSearchParams(search), view.defaults, prefix);
    const full: Partial<TableViewSnapshot> = {};
    for (const axis of applied) {
      (full as Record<TableViewAxis, unknown>)[axis] =
        partial[axis] !== undefined ? partial[axis] : view.defaults[axis];
    }
    view.applyExternal(full, 'external');
  }

  /** What a query says under some of the keys. */
  const slice = (search: string, keys: readonly string[]): string =>
    canonical(ownSlice(search, keys));
  const axisSlice = (search: string, axis: TableViewAxis): string =>
    slice(search, viewAxisKeys([axis], prefix));

  /** What a setter wrote, by axis, with the revision the axis got from it. */
  const received = new Map<
    TableViewAxis,
    { slice: string; revision: number; before: Partial<TableViewSnapshot> }
  >();

  // A setter wrote some of the keys. The view takes those axes at once, not when the
  // navigation lands: until then it would write its old values over them.
  function receive(search: string, written: readonly string[]): void {
    const named = axes.filter((axis) =>
      viewAxisKeys([axis], prefix).some((key) => written.includes(key))
    );
    lastSubmitted = slice(search, managedKeys);
    const now = view.snapshot();
    applyQuery(search, named);
    for (const axis of named) {
      const before = received.get(axis)?.before ?? { [axis]: now[axis] };
      const { revision } = view.originOf(axis);
      received.set(axis, { slice: axisSlice(search, axis), revision, before });
    }
  }

  // Refused, redirected or overtaken by a link: what the setter wrote is not in the URL,
  // so the view gives it back, unless the reader has changed it since. What the URL does
  // not name goes back to what it was: storage may have restored it.
  function settled(): void {
    lastSubmitted = null;
    const { pathname: current, search } = page.url;
    const missed = [...received].filter(
      ([axis, taken]) =>
        taken.revision === view.originOf(axis).revision && taken.slice !== axisSlice(search, axis)
    );
    received.clear();
    if (current !== pathname) return;
    for (const [axis, { before }] of missed) {
      if (axisSlice(search, axis)) applyQuery(search, [axis]);
      else view.applyExternal(before, 'external');
    }
  }

  /** The page the view is on. Effects stop while it fades out, so this stays that page. */
  let pathname = untrack(() => page.url.pathname);

  // In an effect, not at once: Svelte creates the next page, or the other branch of an
  // `{#if}`, before it destroys this one, and both may bind the same keys.
  $effect(() => {
    pathname = page.url.pathname;
    bindKeys(owner, { keys: managedKeys, pathname, receive, settled });
    return () => releaseKeys(owner);
  });

  // Once: a setter that ran before the line above did not reach the view. It can be the
  // `onMount` of a child, or the click that opens the table.
  $effect(() => {
    untrack(() => {
      const search = currentSearch();
      const written = managedKeys.filter(
        (key) => slice(search, [key]) !== slice(page.url.search, [key])
      );
      if (written.length === 0) return;
      receive(search, written);
      // As at init: storage keeps off what the URL names.
      view.markInitApplied([...received.keys()]);
    });
  });

  // ── Init phase: URL → view, synchronous. Absence means "not claimed" here
  // (storage may seed the axis later) — the only moment presence matters.
  // While prerendering there is no query string to read (SvelteKit forbids
  // touching `url.searchParams`), so the defaults are the truth for that
  // render; the client applies the real URL through the runtime effect.
  const initialSearch = building ? '' : untrack(() => page.url.search);
  if (!building) {
    const initialParams = new URLSearchParams(initialSearch);
    const named = viewAxesNamedBy(initialParams, prefix).filter((axis) => axes.includes(axis));
    const initialPartial = searchParamsToViewPartial(initialParams, view.defaults, prefix);
    const initApply: Partial<TableViewSnapshot> = {};
    for (const axis of named) {
      (initApply as Record<TableViewAxis, unknown>)[axis] = initialPartial[axis];
    }
    view.applyExternal(initApply, 'external');
    view.markInitApplied(named);
  }

  // ── Runtime: URL → view. From here on, absence on a *bound* axis means
  // "apply the default" (the back-button contract). Guarded against the
  // initial run so a storage seed applied between init and the first
  // navigation is not flattened back to the defaults — the precise line
  // where "init absence = unclaimed" turns into "runtime absence = default".
  let lastSeenSearch = initialSearch;
  $effect(() => {
    const { search } = page.url; // another object with each landing
    untrack(() => {
      // The view already holds what the writer sent — or a NEWER state, when the
      // reader kept editing while the navigation was in flight, and applying the
      // stale landing would overwrite their edit.
      if (search !== lastSeenSearch && !isOwnLanding()) {
        received.clear();
        // Not `search`: an effect that ran before this one can have called a setter.
        receive(currentSearch(), managedKeys);
      }
      lastSeenSearch = search;
      // Also after a link to the same address, which has overtaken what was sent.
      if (!isUnderway()) settled();
    });
  });

  // ── Runtime: view → URL, debounced. Echo suppression compares only the
  // binding's OWN key slice (canonicalised — key order in the URL is not the
  // binding's to dictate), against the slice it last *submitted* while a
  // navigation is in flight — comparing against the live URL there would
  // re-send (and re-race) states the writer is already carrying.
  const lastSeenRevision = zeroRevisions();
  for (const axis of axes) lastSeenRevision[axis] = untrack(() => view.originOf(axis).revision);

  let lastSubmitted: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const currentBaseline = (): string => lastSubmitted ?? slice(page.url.search, managedKeys);

  // Whether the pending debounce window saw a reader change, as opposed to
  // a pure external mirror (`reflectExternal`): a storage seed reaching the
  // URL must never mint a history entry the reader did not cause, so a
  // mirror-only submission always replaces.
  let pendingHasUserChange = false;

  function write(): void {
    timer = null;
    // The page fades out, and the address is that of the next one.
    if (page.url.pathname !== pathname) return;
    // The reader clicked a link to another page: writing now would call that off. A
    // download never gets there, and SvelteKit has it in `navigating` until the next one.
    if (navigating.to && !navigating.willUnload && navigating.to.url.pathname !== pathname) {
      timer = setTimeout(write, debounceMs);
      return;
    }
    // Serialize from the *live* view — the debounce window may have seen
    // further changes; the last state is the one worth navigating to.
    const latest = viewSnapshotToSearchParams(view.snapshot(), view.defaults, axes, prefix);
    const latestCanonical = canonical(latest);
    const mirrorOnly = !pendingHasUserChange;
    pendingHasUserChange = false;
    if (latestCanonical === currentBaseline()) return;
    lastSubmitted = latestCanonical;
    submit({
      owner,
      keys: managedKeys,
      params: latest,
      replaceState: mirrorOnly ? true : replaceState
    });
  }

  $effect(() => {
    readAxes(view, axes); // track exactly the bound axes
    untrack(() => {
      let shouldMirror = reflectExternal;
      let sawUserChange = false;
      for (const axis of axes) {
        const { revision, origin } = view.originOf(axis);
        if (revision > lastSeenRevision[axis]) {
          lastSeenRevision[axis] = revision;
          // Only the reader's own change mirrors; `external` (a binding
          // applying) stays silent.
          if (origin === 'user') {
            shouldMirror = true;
            sawUserChange = true;
          }
        }
      }
      if (!shouldMirror) return;
      if (sawUserChange) pendingHasUserChange = true;
      const serialized = viewSnapshotToSearchParams(view.snapshot(), view.defaults, axes, prefix);
      if (canonical(serialized) === currentBaseline()) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, debounceMs);
    });
    // No per-run teardown — the timer must survive unrelated re-runs, or
    // every keystroke would cancel the pending write.
  });

  // Destroy-only teardown: a dependency-free effect runs once; its teardown
  // fires when the owning scope is destroyed. Without it, a pending debounce
  // outlives the component and navigates with the dead table's params onto
  // whatever page comes next — and the claims would block a remounting child
  // (`{#if}`) on a longer-lived view from binding again.
  $effect(() => {
    return () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      view.releaseAxes('url', axes);
      // A debounce that fired in the same task as the unmount must not navigate with
      // the dead binding's params.
      jobs = jobs.filter((job) => job.owner !== owner);
    };
  });
}
