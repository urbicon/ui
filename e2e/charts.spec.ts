import { expect, type Locator, test } from '@playwright/test';

/** What needs a real font: whether the charts place their labels by how wide they are. */
const URL = '/test-fixtures/charts';

/** Per chart: the labels that touch the one before, and those that leave the chart. */
const labels = (charts: Locator) =>
  charts.evaluateAll((svgs) =>
    svgs.map((svg) => {
      const { left, width } = svg.getBoundingClientRect();
      const boxes = (anchor: string) =>
        [...svg.querySelectorAll(`text[text-anchor="${anchor}"]`)].map((text) => {
          const box = text.getBoundingClientRect();
          return { left: box.left - left, right: box.right - left, text: text.textContent };
        });
      const categories = boxes('middle');
      return {
        touching: categories.filter((box, i) => i > 0 && box.left <= categories[i - 1].right),
        drawn: categories.length,
        outside: [...boxes('end'), ...categories].filter((box) => box.left < 0 || box.right > width)
      };
    })
  );

const expectApart = (charts: Locator) =>
  expect
    .poll(async () =>
      (await labels(charts)).flatMap((chart) => [chart.touching, chart.outside].flat())
    )
    .toEqual([]);

for (const width of [360, 720, 1280]) {
  test(`axis labels neither touch nor leave the chart at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(URL, { waitUntil: 'load' });
    // The server draws at 320px; the measured width replaces it in the browser.
    await expect
      .poll(() =>
        page
          .locator('[data-testid="axes-days"] svg')
          .first()
          .evaluate((svg) => {
            const drawn = Number(svg.getAttribute('viewBox')?.split(' ')[2]);
            return Math.abs(drawn - svg.getBoundingClientRect().width);
          })
      )
      .toBeLessThan(1);

    const charts = await labels(page.locator('[data-testid^="axes-"] svg'));
    expect(charts).toHaveLength(18);
    for (const chart of charts) {
      expect(chart).toMatchObject({ touching: [], outside: [] });
      expect(chart.drawn).toBeGreaterThan(1);
    }
  });
}

test('a chart measures its labels when it is shown later', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  const section = page.getByTestId('shown-later');
  await section.evaluate((element) => element.removeAttribute('hidden'));
  await expectApart(section.locator('svg'));
});

test('a chart measures its labels again in a larger text size', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  await page.goto(URL, { waitUntil: 'networkidle' });
  const section = page.getByTestId('axes-large');
  // Another width would have it measure too.
  await section.evaluate((element) => {
    element.style.width = '600px';
  });
  await expectApart(section.locator('svg'));
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '24px';
  });
  await expectApart(section.locator('svg'));
});

test('a chart measures its labels again when the font has arrived', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 900 });
  let fonts = 0;
  await page.route('**/*.woff2', async (route) => {
    fonts += 1;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.goto(URL, { waitUntil: 'load' });
  await expect.poll(() => page.evaluate(() => document.fonts.status)).toBe('loaded');
  expect(fonts).toBeGreaterThan(0);
  await expectApart(page.locator('[data-testid^="axes-"] svg'));
});

test('a ring with a sliver missing is drawn', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  const [up] = await page
    .locator('[data-testid="sliver"] svg path')
    .evaluateAll((paths) => paths.map((path) => (path as SVGPathElement).getBBox().width));
  expect(up).toBeCloseTo(220, 0);
});
