// @vitest-environment jsdom
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { type Component, flushSync, hydrate, mount, unmount } from 'svelte';
import { createServer, type ViteDevServer } from 'vite';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { svelteCompilerOptions } from '../../../../../scripts/svelte-compiler-options';
import { inTimeZone } from '../../../../blocks/src/lib/date/__fixtures__/time-zones';
import DatedTableHarness from './__fixtures__/DatedTableHarness.svelte';

/**
 * A table the server rendered in one time zone and the browser takes over in another.
 *
 * Hydration repairs text and leaves the `src` of an image, so the two have to agree on
 * the rows until it is done: otherwise a row keeps the picture of whoever stood there in
 * the server's HTML. Asserted on names next to pictures, before the first effect and
 * after it.
 */

type Person = { id: number; name: string; avatar: string; at: Date | string };
type Props = {
  items: Person[];
  timezone?: string;
  plain?: boolean;
  viewDefaults?: Record<string, unknown>;
};

let server: ViteDevServer;
let renderOnServer: (props: Props) => string;
let instance: Record<string, unknown> | undefined;

// A test file runs in one Vite environment, and jsdom takes the client build of every
// component. The server build comes from a Vite server of its own.
beforeAll(async () => {
  server = await createServer({
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    plugins: [svelte({ configFile: false, compilerOptions: svelteCompilerOptions })],
    server: { middlewareMode: true, hmr: false, watch: null, ws: false },
    optimizeDeps: { noDiscovery: true },
    ssr: { noExternal: [/^@urbicon-ui\//] }
  });
  const { render } = await server.ssrLoadModule('svelte/server');
  const file = '/src/lib/core/__fixtures__/DatedTableHarness.svelte';
  const harness = (await server.ssrLoadModule(file)).default as Component<Props>;
  renderOnServer = (props) => render(harness, { props }).body;
}, 60_000);
afterAll(() => server?.close());

afterEach(async () => {
  if (instance) await unmount(instance);
  instance = undefined;
  document.body.replaceChildren();
});

/** One person every hour from the 13th to the 17th of March, UTC. */
const HOURLY: Person[] = Array.from({ length: 120 }, (_, i) => ({
  id: i + 1,
  name: `P${i}`,
  avatar: `/P${i}.png`,
  at: new Date(Date.UTC(2021, 2, 13, i))
}));
const on = (value: string) => ({
  pageSize: 200,
  filters: [{ column: 'at', operator: 'equals', value }]
});

/** The rows on the desktop: who, whose picture, and the date shown. */
const rows = () =>
  [...document.querySelectorAll('[data-table-layout="desktop"] tbody tr[data-row-index]')].map(
    (row) => ({
      name: row.querySelector('[data-testid$="-name"]')?.textContent?.trim().match(/P\d+$/)?.[0],
      picture: row.querySelector('img')?.getAttribute('src'),
      date: row.querySelector('time')?.textContent?.trim()
    })
  );
const names = () => rows().map((row) => row.name);
const expectOwnPictures = () => {
  expect(rows().length).toBeGreaterThan(0);
  for (const { name, picture } of rows()) expect(picture).toBe(`/${name}.png`);
};

/** Who has a date on March 15 in a zone, by the calendar of `Intl`. */
const onThe15th = (timeZone: string) => {
  const day = new Intl.DateTimeFormat('en', { timeZone, day: 'numeric' });
  return HOURLY.filter(({ at }) => day.format(at as Date) === '15').map(({ name }) => name);
};

/** Renders in UTC, takes over in `zone`, and looks before and after the effects. */
function takeOver(zone: string, props: Props) {
  document.body.innerHTML = inTimeZone('UTC', () => renderOnServer(props));
  const served = names();
  return inTimeZone(zone, () => {
    instance = hydrate(DatedTableHarness, { target: document.body, props: props as never });
    const adopted = names();
    expectOwnPictures();
    flushSync();
    expectOwnPictures();
    return { served, adopted, settled: rows() };
  });
}

describe.each(['UTC', 'Europe/Berlin', 'America/Los_Angeles'])('taken over in %s', (zone) => {
  it('every name keeps its picture, and the filter follows the reader', () => {
    const props = { items: HOURLY, viewDefaults: on('2021-03-15') };
    const { served, adopted, settled } = takeOver(zone, props);
    expect(served).toEqual(onThe15th('UTC'));
    expect(adopted).toEqual(served);
    expect(settled.map((row) => row.name)).toEqual(onThe15th(zone));
    expect(new Set(settled.map((row) => row.date))).toEqual(new Set(['Mar 15, 2021']));
  });

  it('a column with a zone has the same rows all along', () => {
    const timezone = 'America/New_York';
    const props = { items: HOURLY, timezone, viewDefaults: on('2021-03-15') };
    const { served, adopted, settled } = takeOver(zone, props);
    expect(served).toEqual(onThe15th(timezone));
    expect(adopted).toEqual(served);
    expect(settled.map((row) => row.name)).toEqual(served);
    expect(new Set(settled.map((row) => row.date))).toEqual(new Set(['Mar 15, 2021']));
  });

  it('so has a column that names none and has no date cell', () => {
    const props = { items: HOURLY, plain: true, viewDefaults: on('2021-03-15') };
    const { served, adopted, settled } = takeOver(zone, props);
    expect(served).toEqual(onThe15th('UTC'));
    expect(adopted).toEqual(served);
    expect(settled.map((row) => row.name)).toEqual(served);
  });

  it('a day sorted among moments starts where the reader is', () => {
    const items = [
      { id: 200, name: 'P200', avatar: '/P200.png', at: '2021-03-15' },
      { id: 201, name: 'P201', avatar: '/P201.png', at: '2021-03-15T03:30' },
      ...HOURLY
    ];
    const viewDefaults = { pageSize: 200, sort: { column: 'at', direction: 'asc' } };
    const { served, adopted, settled } = takeOver(zone, { items, viewDefaults });
    expect(adopted).toEqual(served);
    expect(served.indexOf('P200')).toBe(48);
    const start = inTimeZone(zone, () => new Date(2021, 2, 15).getTime());
    const before = HOURLY.filter(({ at }) => (at as Date).getTime() < start).length;
    expect(settled.findIndex((row) => row.name === 'P200')).toBe(before);
  });
});

describe('mounted in the browser only', () => {
  it('has the rows of the reader before it can be painted', async () => {
    const previous = process.env.TZ;
    process.env.TZ = 'America/Los_Angeles';
    try {
      const props = { items: HOURLY, viewDefaults: on('2021-03-15') };
      instance = mount(DatedTableHarness, { target: document.body, props: props as never });
      // Microtasks only, which a browser runs before it paints. Not `tick()`: it flushes.
      for (let i = 0; i < 5; i++) await Promise.resolve();
      expect(names()).toEqual(onThe15th('America/Los_Angeles'));
      expectOwnPictures();
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });
});
