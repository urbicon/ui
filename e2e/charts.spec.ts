import { expect, test } from '@playwright/test';

/**
 * The charts estimate how wide a label is, because the server cannot measure one.
 * This holds the estimate against the font of a real browser.
 */
const URL = '/test-fixtures/charts';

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

    const charts = await page.locator('[data-testid^="axes-"] svg').evaluateAll((svgs) =>
      svgs.map((svg) => {
        const left = svg.getBoundingClientRect().left;
        const boxes = (anchor: string) =>
          [...svg.querySelectorAll(`text[text-anchor="${anchor}"]`)].map((text) => {
            const box = text.getBoundingClientRect();
            return { left: box.left - left, right: box.right - left, text: text.textContent };
          });
        const categories = boxes('middle');
        return {
          touching: categories.filter((box, i) => i > 0 && box.left <= categories[i - 1].right),
          drawn: categories.length,
          outside: boxes('end').filter((box) => box.left < 0)
        };
      })
    );
    expect(charts).toHaveLength(12);
    for (const chart of charts) {
      expect(chart).toMatchObject({ touching: [], outside: [] });
      expect(chart.drawn).toBeGreaterThan(1);
    }
  });
}

test('a ring with a sliver missing is drawn', async ({ page }) => {
  await page.goto(URL, { waitUntil: 'load' });
  const [up] = await page
    .locator('[data-testid="sliver"] svg path')
    .evaluateAll((paths) => paths.map((path) => (path as SVGPathElement).getBBox().width));
  expect(up).toBeCloseTo(220, 0);
});
