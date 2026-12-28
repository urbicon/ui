// @vitest-environment jsdom
/**
 * The URL binding against the mocked `$app` trio (see src/test-support/):
 * reads reactive, `goto` applying asynchronously — the timing that made URL
 * ownership racy in the old model, reproduced here so the self-navigation
 * marker and the coalescing writer are measured, not argued.
 *
 * The view double is `test-support/test-view.svelte.ts`, shared with the
 * prefix suite.
 */
import { flushSync } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  back,
  cancelNextNavigation,
  download,
  goto,
  link,
  navigationLog,
  resetMockApp,
  setNavigationLatency
} from '../test-support/app-harness.svelte';
import { TestView } from '../test-support/test-view.svelte';
import type { TableViewFilter } from './table-view';
import { updateUrlSearchParams } from './url.svelte';
import { __resetUrlWriterForTests } from './url-writer';
import { bindViewToUrl } from './view-binding.svelte';

// ── Harness plumbing ────────────────────────────────────────────────────────

import { page } from '../test-support/app-harness.svelte';

const search = () => page.url.search;

/** Flush the writer microtask, those of `goto`, then the effects. */
async function land(): Promise<void> {
  for (let tick = 0; tick < 5; tick++) await Promise.resolve();
  flushSync();
}

/** Advance fake timers by `ms`, then let a scheduled navigation land. */
async function advance(ms: number): Promise<void> {
  vi.advanceTimersByTime(ms);
  await land();
}

let roots: Array<() => void> = [];
function inRoot(fn: () => void): () => void {
  const destroy = $effect.root(fn);
  roots.push(destroy);
  flushSync();
  return destroy;
}

/** What Svelte does for the next page or the other branch: create it, destroy the old one, then run effects. */
function replaceRoot(destroyOld: () => void, fn: () => void): void {
  roots.push($effect.root(fn));
  destroyOld();
  roots = roots.filter((destroy) => destroy !== destroyOld);
  flushSync();
}

beforeEach(() => {
  vi.useFakeTimers();
  resetMockApp();
  __resetUrlWriterForTests();
});

afterEach(() => {
  for (const destroy of roots) destroy();
  roots = [];
  vi.useRealTimers();
});

// ── Init phase ──────────────────────────────────────────────────────────────

describe('bindViewToUrl — init', () => {
  it('applies the axes the URL names, synchronously, and marks them init-applied', () => {
    resetMockApp('?q=ada&sort=name&dir=desc');
    const view = new TestView({ pageSize: 25 });
    inRoot(() => bindViewToUrl(view));
    expect(view.search).toBe('ada');
    expect(view.sort).toEqual({ column: 'name', direction: 'desc' });
    expect(view.page).toBe(1); // unnamed axis: default stands
    expect(view.pageSize).toBe(25);
    expect(view.wasInitApplied('search')).toBe(true);
    expect(view.wasInitApplied('sort')).toBe(true);
    expect(view.wasInitApplied('page')).toBe(false);
  });

  it('treats `?sort=` as explicitly unsorted against a sorting default', () => {
    // Positive control (red seen): the parser treating the empty `sort=`
    // marker as an absent param → 2 tests red (this one and the snapshot
    // resolution in table-view.test.ts).
    resetMockApp('?sort=');
    const view = new TestView({ sort: { column: 'date', direction: 'desc' } });
    inRoot(() => bindViewToUrl(view));
    expect(view.sort).toBeNull();
  });

  // The `building` guard (prerender reads no query string) is tested in
  // `view-binding.ssr.test.ts` — against the server build, where
  // prerendering actually runs and effects are genuinely absent. (An older
  // comment here declared it untestable on a second-module-instance theory;
  // measured false — the alias is one module instance and `__setBuilding`
  // reaches the production module.)

  it('is fail-loud on a second url binding claiming the same axis', () => {
    const view = new TestView();
    expect(() =>
      inRoot(() => {
        bindViewToUrl(view, { axes: ['search', 'sort'] });
        bindViewToUrl(view, { axes: ['sort'] });
      })
    ).toThrow(/duplicate claim url:sort/);
  });

  it('lets the next page bind the same keys', () => {
    const leave = inRoot(() => bindViewToUrl(new TestView()));
    expect(() => replaceRoot(leave, () => bindViewToUrl(new TestView()))).not.toThrow();
    expect(() => inRoot(() => bindViewToUrl(new TestView()))).toThrow(/URL key "q"/);
  });

  it('releases its claims on destroy, so a remounting child can bind again', () => {
    const view = new TestView();
    const destroy = inRoot(() => bindViewToUrl(view));
    destroy();
    roots = roots.filter((d) => d !== destroy);
    expect(() => inRoot(() => bindViewToUrl(view))).not.toThrow();
  });
});

// ── View → URL ──────────────────────────────────────────────────────────────

describe('bindViewToUrl — view to URL', () => {
  it('writes a user change debounced, eliding defaults, via replaceState', async () => {
    const view = new TestView({ pageSize: 25 });
    inRoot(() => bindViewToUrl(view));
    view.search = 'ada';
    view.page = 3;
    flushSync();
    expect(navigationLog.gotoCount).toBe(0); // debounced
    await advance(300);
    expect(navigationLog.gotoCount).toBe(1);
    expect(navigationLog.pushCount).toBe(0); // replaceState default
    const sp = new URLSearchParams(search());
    expect(sp.get('q')).toBe('ada');
    expect(sp.get('page')).toBe('3');
    expect(sp.get('size')).toBeNull(); // equals default 25 → elided
  });

  it('the default debounce is 300ms — pinned at the boundary', async () => {
    // Prüfstein 22 names the value, so the value is the assertion: without a
    // `debounceMs` option, 299ms of silence must not navigate and the 300th
    // millisecond must. Every other test here passes the knob explicitly, so
    // only this boundary notices the default itself drifting — measured: with
    // the default changed to 0 the whole suite stayed green until this test
    // existed. Positive control (red seen): default `?? 0` → this test red.
    // (The knob itself is measured too: hard-coding 300 over the option went
    // red in 4 tests that bind with 100/400.)
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    view.search = 'ada';
    flushSync();
    await advance(299);
    expect(navigationLog.gotoCount).toBe(0);
    await advance(1);
    expect(navigationLog.gotoCount).toBe(1);
  });

  it('coalesces edits inside the debounce window into one navigation with the last state', async () => {
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    view.search = 'a';
    flushSync();
    vi.advanceTimersByTime(150);
    view.search = 'ada';
    flushSync();
    await advance(300);
    expect(navigationLog.gotoCount).toBe(1);
    expect(new URLSearchParams(search()).get('q')).toBe('ada');
  });

  it('preserves foreign params on write (merge semantics)', async () => {
    resetMockApp('?tab=settings');
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    view.search = 'ada';
    flushSync();
    await advance(300);
    const sp = new URLSearchParams(search());
    expect(sp.get('tab')).toBe('settings');
    expect(sp.get('q')).toBe('ada');
  });

  it('never lets an unbound axis reach the URL, and does not track it', async () => {
    const view = new TestView();
    inRoot(() => bindViewToUrl(view, { axes: ['search'] }));
    view.sort = { column: 'name', direction: 'asc' };
    flushSync();
    await advance(300);
    expect(navigationLog.gotoCount).toBe(0);
  });

  it('writes the empty filter marker when a filtering default is cleared', async () => {
    const filter: TableViewFilter = { column: 'status', operator: 'equals', value: 'open' };
    const view = new TestView({ filters: [filter] });
    inRoot(() => bindViewToUrl(view));
    view.filters = [];
    flushSync();
    await advance(300);
    expect(new URLSearchParams(search()).get('filter')).toBe('');
  });

  it('suppresses the echo: a landed own navigation triggers no second goto', async () => {
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    view.search = 'ada';
    flushSync();
    await advance(300);
    expect(navigationLog.gotoCount).toBe(1);
    // Let any (wrong) follow-up debounce run out.
    await advance(1000);
    expect(navigationLog.gotoCount).toBe(1);
    expect(view.search).toBe('ada');
  });

  it('mirrors an external application only with reflectExternal (then via replaceState)', async () => {
    const view = new TestView();
    const leave = inRoot(() => bindViewToUrl(view)); // default: false
    view.applyExternal({ search: 'stored' }, 'external');
    flushSync();
    await advance(1000);
    expect(navigationLog.gotoCount).toBe(0); // address bar untouched without interaction

    const mirrored = new TestView();
    replaceRoot(leave, () => bindViewToUrl(mirrored, { reflectExternal: true }));
    mirrored.applyExternal({ search: 'stored' }, 'external');
    flushSync();
    await advance(300);
    expect(navigationLog.gotoCount).toBe(1);
    expect(navigationLog.pushCount).toBe(0);
    expect(new URLSearchParams(search()).get('q')).toBe('stored');
  });

  it('an external application never submits a URL — only the reader mirrors', async () => {
    resetMockApp('?group=status');
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    expect(view.groupBy).toBe('status');
    view.applyExternal({ groupBy: null }, 'external');
    flushSync();
    await advance(300);
    // The applied value stands on the view, but the URL keeps its param:
    // a binding's own application must not mint a navigation.
    expect(view.groupBy).toBeNull();
    expect(new URLSearchParams(search()).get('group')).toBe('status');
  });
});

// ── URL → view (runtime) ────────────────────────────────────────────────────

describe('bindViewToUrl — URL to view', () => {
  it('back button: a bound axis whose param disappears returns to the default', async () => {
    // Positive control (red seen): the runtime effect applying only the axes
    // the URL names (instead of a full snapshot with defaults for the
    // missing ones) → 4 tests red — this one, the A5 foreign-navigation
    // case below, the two-bindings back test, and the prefix suite's
    // foreign-landing test.
    const view = new TestView();
    inRoot(() => bindViewToUrl(view, { replaceState: false, debounceMs: 100 }));
    view.search = 'a';
    flushSync();
    await advance(100);
    view.search = 'b';
    flushSync();
    await advance(100);
    expect(navigationLog.pushCount).toBe(2);

    back(); // → ?q=a
    flushSync();
    expect(view.search).toBe('a');
    back(); // → bare URL
    flushSync();
    expect(view.search).toBe('');
  });

  it('does not flatten a storage seed applied between init and the first navigation', () => {
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    // The storage binding's post-hydration apply, simulated:
    view.applyExternal({ search: 'stored' }, 'external');
    flushSync();
    expect(view.search).toBe('stored'); // the initial-run guard held
  });

  it('a foreign same-path navigation inside the debounce window wins over the pending edit', async () => {
    // The A5 contract, pinned: runtime absence on a bound axis means "apply
    // the default", and that includes absence delivered by a navigation the
    // binding did not send — last writer wins, and the foreign navigation is
    // the last writer. Red seen: with the runtime effect sabotaged to apply
    // only the axes the URL names (instead of a full snapshot with defaults
    // for the missing ones), the edit survived the landing, and the pending
    // debounce then wrote `?q=ada` back over the foreign URL.
    const view = new TestView();
    inRoot(() => bindViewToUrl(view, { debounceMs: 300 }));

    view.search = 'ada'; // the reader edits; the URL write is pending
    flushSync();
    // Before the debounce fires, something else navigates the same path
    // without the param (a link elsewhere on the page, a router redirect):
    await goto('/?tab=settings');
    await land();

    expect(view.search).toBe(''); // runtime absence applied the default

    // And the pending debounce must not resurrect the edit afterwards.
    await advance(1000);
    expect(view.search).toBe('');
    expect(new URLSearchParams(search()).get('q')).toBeNull();
    expect(navigationLog.gotoCount).toBe(1); // only the foreign navigation
  });

  it('survives the in-flight window: a stale own landing does not overwrite a newer edit', async () => {
    const view = new TestView();
    inRoot(() => bindViewToUrl(view, { debounceMs: 100 }));
    setNavigationLatency(50);

    view.search = 'ada';
    flushSync();
    vi.advanceTimersByTime(100); // debounce fires → goto in flight (lands at +50)
    await Promise.resolve();
    await Promise.resolve();

    view.search = 'grace'; // edit while the navigation is in flight
    flushSync();

    await advance(50); // the stale `?q=ada` lands
    expect(new URLSearchParams(search()).get('q')).toBe('ada'); // URL momentarily stale
    expect(view.search).toBe('grace'); // the marker kept the edit alive

    await advance(200); // the pending debounce fires the second navigation
    await advance(50); // …which lands after the same latency
    expect(new URLSearchParams(search()).get('q')).toBe('grace');
    expect(view.search).toBe('grace');
  });
});

// ── Two bindings, one page (prefix) ─────────────────────────────────────────

describe('bindViewToUrl — two tables, one page', () => {
  it('keeps both slices in the URL and neither binding tramples the other', async () => {
    const a = new TestView();
    const b = new TestView();
    inRoot(() => {
      bindViewToUrl(a, { prefix: 'a_', debounceMs: 100 });
      bindViewToUrl(b, { prefix: 'b_', debounceMs: 400 });
    });

    b.search = 'bee'; // pending, debounce 400
    a.search = 'aye'; // pending, debounce 100
    flushSync();

    await advance(100); // a's navigation lands while b's edit is still pending
    expect(new URLSearchParams(search()).get('a_q')).toBe('aye');
    expect(b.search).toBe('bee'); // b classified the landing as self — not flattened

    await advance(300); // b's debounce fires
    const sp = new URLSearchParams(search());
    expect(sp.get('a_q')).toBe('aye'); // merge preserved a's slice
    expect(sp.get('b_q')).toBe('bee');
  });

  it('coalesces same-tick submissions into a single navigation', async () => {
    const a = new TestView();
    const b = new TestView();
    inRoot(() => {
      bindViewToUrl(a, { prefix: 'a_' });
      bindViewToUrl(b, { prefix: 'b_' });
    });
    a.search = 'aye';
    b.search = 'bee';
    flushSync();
    await advance(300); // both debounces fire in the same advance
    expect(navigationLog.gotoCount).toBe(1);
    const sp = new URLSearchParams(search());
    expect(sp.get('a_q')).toBe('aye');
    expect(sp.get('b_q')).toBe('bee');
  });

  it('back button applies to both bindings (a foreign landing is foreign for both)', async () => {
    const a = new TestView();
    const b = new TestView();
    inRoot(() => {
      bindViewToUrl(a, { prefix: 'a_', replaceState: false });
      bindViewToUrl(b, { prefix: 'b_', replaceState: false });
    });
    a.search = 'aye';
    b.search = 'bee';
    flushSync();
    await advance(300);

    back(); // → bare URL
    flushSync();
    expect(a.search).toBe('');
    expect(b.search).toBe('');
  });
});

// ── The writer's intended-search basis (adversarial review of cc338a26) ─────
//
// While a navigation is in flight, `page.url` is stale. A flush that merges
// or compares against the live URL there works with yesterday's state — the
// two attacks below are the review's red counter-examples, pinned green
// against the `intendedSearch` basis.

describe('bindViewToUrl — flushes while a navigation is in flight', () => {
  it('a revert typed during a slow navigation ends with view and URL consistent (attack 1)', async () => {
    // Clear, then retype the same value while the clearing navigation is in
    // flight: against the stale live URL the corrective flush read as
    // "cancels out" and was swallowed — permanent view↔URL divergence.
    resetMockApp('?q=a');
    const view = new TestView();
    inRoot(() => bindViewToUrl(view, { debounceMs: 100 }));
    expect(view.search).toBe('a'); // init applied

    setNavigationLatency(200);

    view.search = ''; // the reader clears the search…
    flushSync();
    await advance(100); // …debounce fires → clearing goto in flight (lands at +200)

    view.search = 'a'; // …and retypes while it is in flight
    flushSync();
    await advance(100); // this flush must base itself on the INTENDED search

    await advance(200); // both navigations land
    await advance(2000); // let any corrective debounce run out

    expect(view.search).toBe('a');
    expect(new URLSearchParams(search()).get('q')).toBe('a');
  });

  it('two prefixed bindings with staggered debounces under latency keep BOTH slices (attack 2, Prüfstein 14)', async () => {
    // b's flush happens while a's navigation is still in flight; merging on
    // the stale live URL (bare) erased a's slice from the URL for good.
    const a = new TestView();
    const b = new TestView();
    inRoot(() => {
      bindViewToUrl(a, { prefix: 'a_', debounceMs: 100 });
      bindViewToUrl(b, { prefix: 'b_', debounceMs: 200 });
    });
    setNavigationLatency(300);

    a.search = 'aye';
    b.search = 'bee';
    flushSync();

    await advance(100); // a's goto departs (lands at +300)
    await advance(100); // b's flush merges onto the intended search, not the stale URL
    await advance(300); // a's navigation lands
    await advance(300); // b's navigation lands
    await advance(2000); // any corrective debounce

    const sp = new URLSearchParams(search());
    expect(a.search).toBe('aye');
    expect(b.search).toBe('bee');
    expect(sp.get('a_q')).toBe('aye');
    expect(sp.get('b_q')).toBe('bee');
  });
});

describe('bindViewToUrl — mirror-only submissions (attack 3)', () => {
  it('reflectExternal replaces even in push mode — a seed mirror mints no history entry', async () => {
    // `replaceState: false` configures the *reader's* navigations. A pure
    // external mirror (a storage seed reaching the URL) is not one — it must
    // never grow the back-button stack, whatever the binding's push mode.
    const view = new TestView();
    inRoot(() => bindViewToUrl(view, { reflectExternal: true, replaceState: false }));
    view.applyExternal({ search: 'stored' }, 'external');
    flushSync();
    await advance(300);
    expect(new URLSearchParams(search()).get('q')).toBe('stored');
    expect(navigationLog.pushCount).toBe(0);
  });
});

describe('bindViewToUrl — the writer-side key registry', () => {
  it('two prefixless bindings on two different views fail loud, pointing at `prefix`', () => {
    // The view-level claims cannot see this one: each binding claims axes on
    // its OWN view, yet both manage the same URL keys — last flush wins and a
    // shared link loads the wrong table. The writer is the one place that
    // sees every binding on the page.
    const a = new TestView();
    const b = new TestView();
    inRoot(() => bindViewToUrl(a));
    expect(() => inRoot(() => bindViewToUrl(b))).toThrow(/prefix/);
  });

  it('a destroyed binding releases its keys — a later binding on another view is legal', () => {
    const a = new TestView();
    const destroy = inRoot(() => bindViewToUrl(a));
    destroy();
    roots = roots.filter((d) => d !== destroy);
    const b = new TestView();
    expect(() => inRoot(() => bindViewToUrl(b))).not.toThrow();
  });
});

describe('bindViewToUrl — teardown withdraws unflushed writer jobs', () => {
  it('a job submitted in the same task as the unmount never navigates', async () => {
    // The debounce can fire in the task that also unmounts the component:
    // the job is submitted, the coalescing flush microtask has not run yet.
    // Teardown must pull the job back, or the dead table's params navigate
    // onto whatever page comes next.
    const view = new TestView();
    const destroy = inRoot(() => bindViewToUrl(view, { debounceMs: 100 }));
    view.search = 'ada';
    flushSync();
    vi.advanceTimersByTime(100); // debounce fires → job submitted, flush queued
    destroy(); // unmount before the microtask flush
    roots = roots.filter((d) => d !== destroy);
    await land(); // the writer flush runs — and must find nothing to send
    expect(navigationLog.gotoCount).toBe(0);
  });
});

describe('bindViewToUrl — next to the setters', () => {
  /** One binding with the default debounce on a page whose `load` takes 1 s. */
  function slowPage(start = ''): TestView {
    resetMockApp(start);
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    setNavigationLatency(1000);
    return view;
  }
  const type = (view: TestView, text: string) => {
    view.search = text;
    flushSync();
  };

  it.each([
    ['is still debounced', 100],
    ['is under way', 500]
  ])('a setter and a search that %s both reach the URL, and the text stays', async (_name, ms) => {
    const view = slowPage();
    type(view, 'ada');
    await advance(ms);
    updateUrlSearchParams({ status: 'open' });
    await advance(400);
    await advance(3000);
    expect(Object.fromEntries(new URLSearchParams(search()))).toEqual({ q: 'ada', status: 'open' });
    expect(view.search).toBe('ada');
  });

  it('the landing of a setter leaves a newer edit alone', async () => {
    const view = slowPage();
    updateUrlSearchParams({ status: 'open' });
    await advance(900);
    type(view, 'ada');
    await advance(100);
    expect(search()).toBe('?status=open');
    expect(view.search).toBe('ada');
    await advance(3000);
    await advance(3000);
    expect(search()).toBe('?status=open&q=ada');
  });

  it('takes a key a setter writes at once, and keeps the edit that is not sent yet', async () => {
    const view = slowPage('?page=3');
    expect(view.page).toBe(3);
    type(view, 'ada');
    updateUrlSearchParams({ page: null });
    expect(view.page).toBe(1);
    expect(view.search).toBe('ada');
    await advance(300);
    await advance(3000);
    expect(search()).toBe('?q=ada');
    expect(view.page).toBe(1);
  });

  it('takes what a setter wrote before the view was bound', async () => {
    // The `onMount` of a child runs before the effects of its parent.
    const view = new TestView();
    inRoot(() => {
      $effect.root(() => {
        $effect(() => updateUrlSearchParams({ q: 'saved' }));
      });
      bindViewToUrl(view);
    });
    expect(view.search).toBe('saved');
    expect(view.wasInitApplied('search')).toBe(true);
    expect(view.wasInitApplied('sort')).toBe(false);
    await advance(300);
    await advance(300);
    expect(search()).toBe('?q=saved');
    expect(view.search).toBe('saved');
  });

  it('does not run an effect again that calls a setter', async () => {
    let runs = 0;
    slowPage();
    inRoot(() => {
      $effect(() => {
        runs += 1;
        updateUrlSearchParams({ q: 'saved' });
      });
    });
    await advance(1000);
    await advance(1000);
    expect(search()).toBe('?q=saved');
    expect(runs).toBe(1);
  });

  it('takes what a setter wrote when the view is bound while it loads', async () => {
    resetMockApp('?page=3');
    setNavigationLatency(1000);
    updateUrlSearchParams({ q: 'ada', page: null });
    await advance(500);
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    expect([view.search, view.page]).toEqual(['ada', 1]);
    await advance(3000);
    expect(search()).toBe('?q=ada');
  });

  describe('a setter whose navigation never lands', () => {
    const write = () => updateUrlSearchParams({ q: 'ada', page: null });

    it.each([
      ['is refused', true],
      ['is overtaken by a link to the same address', false]
    ])('%s: the view gives back what it took', async (_name, refused) => {
      const view = slowPage('?page=3');
      if (refused) cancelNextNavigation();
      write();
      expect(view.search).toBe('ada');
      if (!refused) link('/?page=3');
      await advance(1000);
      expect(search()).toBe('?page=3');
      expect([view.search, view.page]).toEqual(['', 3]);
      await advance(3000);
      expect(navigationLog.gotoCount).toBe(1);
    });

    it('keeps what the reader has typed since', async () => {
      const view = slowPage('?page=3');
      cancelNextNavigation();
      write();
      type(view, 'grace');
      await land();
      await advance(300);
      await advance(3000);
      expect(search()).toBe('?q=grace&page=3');
      expect([view.search, view.page]).toEqual(['grace', 3]);
    });

    it('gives it back when the next one lands without it', async () => {
      const view = slowPage('?page=3');
      write();
      await land();
      link('/?page=3');
      updateUrlSearchParams({ status: 'open' });
      await advance(3000);
      expect(search()).toBe('?page=3&status=open');
      expect([view.search, view.page]).toEqual(['', 3]);
    });

    it('gives it back as soon as that link has landed', async () => {
      const view = slowPage('?page=3');
      write();
      await land();
      link('/?page=3');
      flushSync();
      expect([view.search, view.page]).toEqual(['', 3]);
      view.sort = { column: 'name', direction: 'asc' };
      flushSync();
      await advance(300);
      await advance(3000);
      expect(search()).toBe('?page=3&sort=name');
    });

    it('gives back what storage had restored', async () => {
      const view = slowPage();
      view.applyExternal({ search: 'old' }, 'external');
      cancelNextNavigation();
      write();
      expect(view.search).toBe('ada');
      await land();
      expect(view.search).toBe('old');
    });

    it('leaves it to the next one while that is under way', async () => {
      const view = slowPage('?page=3');
      write();
      await advance(500);
      updateUrlSearchParams({ status: 'open' });
      await advance(600);
      expect([view.search, view.page]).toEqual(['ada', 1]);
      await advance(3000);
      expect(search()).toBe('?q=ada&status=open');
    });
  });

  it.each([
    ['', '/?q=ada', '?tag=x', ''],
    ['?q=ada', '/?status=open', '?q=ada&tag=x', 'ada']
  ])('on "%s", a setter while the link %s loads: view and URL agree', async (start, to, end, q) => {
    const view = slowPage(start);
    link(to, 1000);
    await advance(100);
    updateUrlSearchParams({ tag: 'x' });
    await advance(3000);
    expect(search()).toBe(end);
    expect(view.search).toBe(q);
  });

  it('bound while a link loads, it does not take what that never brings', async () => {
    resetMockApp();
    link('/?q=ada', 1000);
    await land();
    const view = new TestView();
    inRoot(() => bindViewToUrl(view));
    link('/');
    await advance(3000);
    expect(view.search).toBe('');
  });

  it('takes a link whose landing has an effect call a setter', async () => {
    const view = new TestView();
    inRoot(() => {
      $effect(() => {
        if (page.url.searchParams.has('q')) updateUrlSearchParams({ status: 'open' });
      });
      bindViewToUrl(view);
    });
    link('/?q=ada');
    flushSync();
    expect(view.search).toBe('ada');
    await advance(1000);
    expect(search()).toBe('?q=ada&status=open');
    expect(view.search).toBe('ada');
  });

  it('back applies a query that a search sent earlier and never got to', async () => {
    const view = slowPage('?q=ada');
    link('/');
    flushSync();
    expect(view.search).toBe('');
    setNavigationLatency(5000);
    type(view, 'ada');
    await advance(300);
    setNavigationLatency(0);
    type(view, '');
    await advance(300);
    expect(search()).toBe('');
    back();
    flushSync();
    expect(search()).toBe('?q=ada');
    expect(view.search).toBe('ada');
  });

  it('a search that is still debounced does not call off a click on a link', async () => {
    const view = slowPage();
    type(view, 'ada');
    link('/two', 1000);
    await land();
    await advance(300);
    await advance(700);
    expect(page.url.pathname).toBe('/two');
  });

  it('writes a search after the click on a download', async () => {
    const view = slowPage();
    download('/export');
    type(view, 'ada');
    await advance(300);
    await advance(3000);
    expect(search()).toBe('?q=ada');
  });

  it('writes the search after all when that link leads nowhere', async () => {
    const view = slowPage();
    type(view, 'ada');
    link('/two', 1000);
    await land();
    await advance(300);
    link('/');
    await advance(300);
    await advance(1000);
    expect(page.url.pathname + search()).toBe('/?q=ada');
  });

  it('a search on the next page starts from that page, not from the one left loading', async () => {
    resetMockApp('one');
    const first = new TestView();
    const leave = inRoot(() => bindViewToUrl(first));
    setNavigationLatency(1000);
    type(first, 'abc');
    await advance(300);

    link('/two?tab=2');
    const second = new TestView();
    replaceRoot(leave, () => bindViewToUrl(second));
    type(second, 'hello');
    await advance(300);
    await advance(3000);
    expect(page.url.pathname + search()).toBe('/two?tab=2&q=hello');
  });
});
