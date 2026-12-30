import { expect, test } from '@playwright/test';

/**
 * The two pages without docs chrome, at phone width: the landing's exhibit row
 * and the demo hotel. No docs page renders their layouts, so nothing else in
 * the suite sees a price pushed off the edge or an exhibit that closes up.
 */

test.use({ viewport: { width: 390, height: 844 } });

const HOUSES = ['Cala', 'Firn', 'Duna'];

test('every exhibit keeps the row’s width, and the agent’s card keeps its height', async ({
  page
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForSelector('html[data-hydrated]', { timeout: 30_000 });

  const tiles = page.locator('article.tile');
  // The chat mounts only when its tile comes near, and its form is the widest
  // content in the row.
  await tiles.nth(2).evaluate((el) => el.scrollIntoView({ inline: 'start', behavior: 'instant' }));
  await expect(tiles.nth(2).getByText('Book these nights')).toBeAttached();

  const widths = await tiles.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().width))
  );
  expect(widths).toHaveLength(5);
  expect(new Set(widths).size, `tile widths: ${widths.join(', ')}`).toBe(1);

  await tiles.nth(3).evaluate((el) => el.scrollIntoView({ inline: 'start', behavior: 'instant' }));
  const stage = tiles.nth(3).locator('.stage');
  await expect(tiles.nth(3).getByRole('button', { name: 'replay' })).toBeVisible();
  const { height } = (await stage.boundingBox()) ?? { height: 0 };
  expect(height, 'the card under the transcript').toBeGreaterThan(120);
});

test('the hotel’s lists stay inside the column, and a jump clears the masthead', async ({
  page
}) => {
  await page.goto('/hotel', { waitUntil: 'load' });
  await page.waitForSelector('html[data-hydrated]', { timeout: 30_000 });

  for (const house of HOUSES) {
    await page.getByRole('button', { name: house, exact: true }).click();
    const outside = await page
      .locator('[data-house="list"] span')
      .evaluateAll((els) =>
        els
          .filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth)
          .map((el) => el.textContent?.trim())
      );
    expect(outside, house).toEqual([]);

    // A time is one word to the eye: '06 — 08' on two lines reads as two rows.
    const time = page.getByText('06 — 08', { exact: true });
    const lines = await time.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    });
    expect(lines, `${house}: lines of the first time`).toBe(1);
  }

  for (const [link, title] of [
    ['Rooms', '#rooms-title'],
    ['The day', '#day-title'],
    ['Book', '#booking-title']
  ]) {
    await page
      .getByRole('navigation', { name: 'Hotel' })
      .getByRole('link', { name: link, exact: true })
      .click();
    await expect
      .poll(() =>
        page.evaluate((selector) => {
          const header = document.querySelector('header');
          const heading = document.querySelector(selector);
          if (!header || !heading) return null;
          const gap = heading.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
          return gap > 0 && gap < innerHeight / 2;
        }, title)
      )
      .toBe(true);
  }
});
