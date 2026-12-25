import { expect, test } from '@playwright/test';
import { LAUNCH_ARGS } from '../playwright.config';

/**
 * `fit="viewport"` beside a scrollbar that takes width.
 *
 * A box that grows past the window gives the page a scrollbar, the scrollbar
 * makes everything narrower, and what is narrower can be less tall. Then the
 * rows have room without growing, the scrollbar goes, and the reason to grow is
 * back. Nothing in that circle ends by itself, and on screen it is a table that
 * trembles for as long as the window has that size.
 *
 * Headless Chromium hides its scrollbars, which hides the circle too. Dropping
 * the flag is per file, since `test.use` replaces `launchOptions`.
 */
test.use({ launchOptions: { args: LAUNCH_ARGS, ignoreDefaultArgs: ['--hide-scrollbars'] } });

const GUTTER = 15;
const WIDTH = 560;

test('the box comes to rest while its own scrollbar changes what is measured', async ({ page }) => {
  await page.setViewportSize({ width: WIDTH, height: 740 });
  await page.goto('/test-fixtures/table-contained?above=168&rows=60', { waitUntil: 'load' });
  await page.waitForSelector('html[data-hydrated]');
  await page.waitForSelector('[data-table-container]');

  const readings = await page.evaluate(async (gutter) => {
    const box = document.querySelector('[data-table-container]') as HTMLElement;
    const above = document.querySelector('[data-testid="above"]') as HTMLElement;

    // A toolbar that is taller where it is wider, switching between the two
    // widths the box has with and without the scrollbar.
    const style = document.createElement('style');
    style.textContent = `
      ::-webkit-scrollbar { width: ${gutter}px; }
      #tools { height: 20px; }
      @container (min-width: ${box.clientWidth - gutter / 2}px) { #tools { height: 80px; } }`;
    document.head.append(style);
    const tools = document.createElement('div');
    tools.id = 'tools';
    document.querySelector('[data-table-toolbar]')?.append(tools);

    let writes = 0;
    new MutationObserver((records) => {
      writes += records.length;
    }).observe(box, { attributes: true, attributeFilter: ['style'] });
    const frames = async (count: number) => {
      for (let i = 0; i < count; i++) await new Promise((done) => requestAnimationFrame(done));
    };

    const out: { height: number; scrollbar: number; writesAtRest: number }[] = [];
    for (let height = 120; height <= 260; height += 4) {
      above.style.height = `${height}px`;
      await frames(8);
      writes = 0;
      await frames(8);
      out.push({
        height,
        scrollbar: window.innerWidth - document.documentElement.clientWidth,
        writesAtRest: writes
      });
    }
    return out;
  }, GUTTER);

  // POSITIVE CONTROL: the sweep crosses the size where the page starts to
  // scroll, with a scrollbar that takes width on one side of it.
  expect(new Set(readings.map((reading) => reading.scrollbar))).toEqual(new Set([0, GUTTER]));

  expect(readings.filter((reading) => reading.writesAtRest > 0)).toEqual([]);
});

test('the rows get their share and no more beside a scrollbar that takes width', async ({
  page
}) => {
  // The toolbar is taller while the table mounts, and the scrollbar arrives with
  // the first height the box has.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/test-fixtures/table-contained?above=712&rows=60', { waitUntil: 'load' });
  await page.waitForSelector('html[data-hydrated]');

  const rows = page.locator('[data-table-layout="mobile"]');
  await expect
    .poll(() => rows.evaluate((el) => Math.round(el.getBoundingClientRect().height)))
    .toBe(Math.round(0.4 * 844));
  expect(
    await page.evaluate(() => window.innerWidth - document.documentElement.clientWidth)
  ).toBeGreaterThan(0);
});
