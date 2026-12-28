/**
 * The two URL writers against the mocked `$app` trio (see src/test-support/):
 * both hand `goto` the pathname-qualified address, never a bare `?query`. The
 * assertions read `goto`'s argument verbatim rather than the URL it resolves
 * to — the two forms resolve alike here, which is how the writers came to
 * disagree without a test noticing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  back,
  cancelNextNavigation,
  hashLink,
  link,
  navigationLog,
  page,
  resetMockApp,
  setNavigationLatency,
  setRouteLatency
} from '../test-support/app-harness.svelte';
import { createUrlParam, updateUrlSearchParams, useUrlArrayParam, useUrlParam } from './url.svelte';
import { __resetUrlWriterForTests } from './url-writer';

const START = 'films?sort=title&page=3';

const pageParam = createUrlParam<number>('page', {
  parse: (sp) => Number(sp.get('page') ?? '1'),
  serialize: (v) => String(v),
  initial: 1
});

beforeEach(() => {
  resetMockApp(START);
  __resetUrlWriterForTests();
});

describe('updateUrlSearchParams', () => {
  it('navigates to the pathname-qualified address of the patch', () => {
    updateUrlSearchParams({ page: '4', tag: ['a', 'b'], sort: null });
    expect(navigationLog.targets).toEqual(['/films?page=4&tag=a&tag=b']);
  });

  it('navigates to the bare pathname once the patch empties the query', () => {
    updateUrlSearchParams({ sort: null, page: null });
    expect(navigationLog.targets).toEqual(['/films']);
  });
});

describe('createUrlParam().set', () => {
  it('rewrites only its own key, at a pathname-qualified address', () => {
    pageParam.set(4);
    expect(navigationLog.targets).toEqual(['/films?sort=title&page=4']);
  });
});

/** What `write` hands `goto` when the page is at `start`. */
function targetsFrom(start: string, write: () => void): string[] {
  resetMockApp(start);
  __resetUrlWriterForTests();
  write();
  return [...navigationLog.targets];
}

// Each start carries a foreign param on either side of the managed key, so one
// assertion pins both that they stay and that they keep their order.
describe('a setter removes its key for an empty value', () => {
  it('useUrlArrayParam, repeat: [] removes every entry, an array fills the first slot', () => {
    const [, setTags] = useUrlArrayParam('tag', { initial: [] });
    const start = 'films?sort=x&tag=a&q=1&tag=b';

    expect(targetsFrom(start, () => setTags([]))).toEqual(['/films?sort=x&q=1']);
    expect(targetsFrom(start, () => setTags(['c', 'd']))).toEqual([
      '/films?sort=x&tag=c&tag=d&q=1'
    ]);
  });

  it('useUrlArrayParam, csv: [] removes the param, an array replaces it in place', () => {
    const [, setCats] = useUrlArrayParam('cat', { initial: [], strategy: 'csv' });
    const start = 'films?sort=x&cat=a%2Cb&q=1';

    expect(targetsFrom(start, () => setCats([]))).toEqual(['/films?sort=x&q=1']);
    expect(targetsFrom(start, () => setCats(['c', 'd']))).toEqual(['/films?sort=x&cat=c%2Cd&q=1']);
  });

  it('useUrlParam: null removes the param, a value replaces it in place', () => {
    const [, setSlug] = useUrlParam<string | null>('c', {
      parse: (sp) => sp.get('c'),
      serialize: (value) => value,
      initial: null
    });
    const start = 'films?sort=x&c=slug&q=1';

    expect(targetsFrom(start, () => setSlug(null))).toEqual(['/films?sort=x&q=1']);
    expect(targetsFrom(start, () => setSlug('other'))).toEqual(['/films?sort=x&c=other&q=1']);
  });
});

it('both writers reach the same address for the same patch', () => {
  updateUrlSearchParams(new URLSearchParams({ page: '4' }));
  const viaPatch = navigationLog.targets[0];

  resetMockApp(START);
  __resetUrlWriterForTests();
  pageParam.set(4);

  expect(navigationLog.targets).toEqual([viaPatch]);
});

describe('a change while another one is still loading', () => {
  const [sort, setSort] = useUrlParam<string>('sort', {
    parse: (sp) => sp.get('sort'),
    serialize: (value) => value,
    initial: 'title'
  });
  const [tags, setTags] = useUrlArrayParam('tag', { initial: [] });
  const settle = () => vi.advanceTimersByTimeAsync(1000);

  beforeEach(() => {
    vi.useFakeTimers();
    setNavigationLatency(400);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps both, in one handler and across handlers', async () => {
    setSort('year');
    pageParam.set(1);
    await vi.advanceTimersByTimeAsync(100);
    updateUrlSearchParams({ q: 'noir' });
    await settle();
    expect(page.url.search).toBe('?sort=year&page=1&q=noir');
  });

  it('hands a function the value set last, and the getter the one that landed', async () => {
    for (const tag of ['noir', 'silent', 'war']) {
      setTags((current) => [...current, tag]);
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(tags()).toEqual([]);
    await settle();
    expect(tags()).toEqual(['noir', 'silent', 'war']);

    setSort((current) => `${current}-desc`);
    await settle();
    expect(sort()).toBe('title-desc');
  });

  it('does not build on one that was refused', async () => {
    cancelNextNavigation();
    setSort('year');
    await vi.advanceTimersByTimeAsync(0);
    pageParam.set(1);
    await settle();
    expect(page.url.search).toBe('?sort=title&page=1');
  });

  it('does not build on one that a link overtook', async () => {
    setSort('year');
    link('/archive?tab=2');
    pageParam.set(1);
    await settle();
    expect(page.url.href).toBe('http://localhost/archive?tab=2&page=1');
  });

  it('does not build on one that a link to the same address overtook', async () => {
    setSort('year');
    await vi.advanceTimersByTimeAsync(100);
    link(`/${START}`);
    pageParam.set(1);
    await settle();
    expect(page.url.search).toBe('?sort=title&page=1');
  });

  it('does not build on one that was left behind, back on the page it came from', async () => {
    setSort('year');
    await vi.advanceTimersByTimeAsync(100);
    link('/archive');
    back();
    pageParam.set(1);
    await settle();
    expect(page.url.search).toBe('?sort=title&page=1');
  });

  // At once: a `#hash` link whose `onclick` calls a setter.
  it.each([0, 100])('keeps one across a click on a `#hash` link %i ms later', async (ms) => {
    setSort('year');
    if (ms > 0) await vi.advanceTimersByTimeAsync(ms);
    hashLink('#foo');
    pageParam.set(1);
    await settle();
    expect(page.url.search).toBe('?sort=year&page=1');
  });

  it('wins over a link to this page that is still loading, and does not build on it', async () => {
    setSort('year');
    link('/films?q=noir', 400);
    await vi.advanceTimersByTimeAsync(100);
    pageParam.set(1);
    await settle();
    expect(page.url.search).toBe('?sort=title&page=1');
  });

  // SvelteKit has the overtaken navigation in `navigating` until it knows the next route.
  it.each([0, 40, 90, 140])('keeps every one, %i ms apart with a slow `reroute`', async (ms) => {
    setRouteLatency(150);
    for (const tag of ['a', 'b', 'c', 'd']) {
      setTags((current) => [...current, tag]);
      await vi.advanceTimersByTimeAsync(ms);
    }
    await settle();
    expect(tags()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('builds on the one before it when the last was refused', async () => {
    setSort('year');
    await vi.advanceTimersByTimeAsync(100);
    cancelNextNavigation();
    pageParam.set(1);
    await vi.advanceTimersByTimeAsync(0);
    updateUrlSearchParams({ q: 'noir' });
    await settle();
    expect(page.url.search).toBe('?sort=year&page=3&q=noir');
  });

  it('keeps the history entry of the one it replaces', async () => {
    const pushed = createUrlParam<string>('tab', {
      parse: (sp) => sp.get('tab'),
      serialize: (value) => value,
      initial: 'a',
      replaceState: false
    });
    pushed.set('b');
    pageParam.set(1);
    await settle();
    expect(page.url.search).toBe('?sort=title&page=1&tab=b');
    back();
    expect(page.url.search).toBe('?sort=title&page=3');
  });
});

describe.each(['repeat', 'csv'] as const)('useUrlArrayParam, %s, with an `initial`', (strategy) => {
  const [status, setStatus] = useUrlArrayParam('s', { initial: ['open', 'due'], strategy });

  it('reads it where the param is absent, and an empty selection as empty', async () => {
    expect(status()).toEqual(['open', 'due']);
    setStatus([]);
    await vi.waitFor(() => expect(page.url.searchParams.get('s')).toBe(''));
    expect(status()).toEqual([]);
    setStatus(['paid', 'due']);
    await vi.waitFor(() => expect(status()).toEqual(['paid', 'due']));
  });

  it('gives a copy of `initial`', () => {
    status().push('paid');
    expect(status()).toEqual(['open', 'due']);
  });
});

it('useUrlArrayParam reads `?tag=` as an entry where `initial` is empty', () => {
  const [tags] = useUrlArrayParam('tag', { initial: [] });
  resetMockApp('films?tag=');
  expect(tags()).toEqual(['']);
});
