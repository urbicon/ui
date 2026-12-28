import { expect, test } from '@playwright/test';

/** What the stylesheets of blocks must leave to the utilities an app writes itself. */
test.beforeEach(async ({ page }) => {
  await page.goto('/test-fixtures/app-css', { waitUntil: 'load' });
  await page.waitForSelector('[data-hydrated]');
});

test('a skip link of the app shows when it has the focus', async ({ page }) => {
  const link = page.locator('#own-skip-link');
  const width = async () => (await link.boundingBox())?.width;
  expect(await width()).toBe(1);

  // By keyboard, as `:focus-visible` asks: from the last stop before it.
  await page.keyboard.press('Tab');
  await link.focus();
  await expect(link).toBeFocused();
  expect(await width()).toBeGreaterThan(50);
});

test('a utility on the body wins over the ground and text colour of the theme', async ({
  page
}) => {
  const colours = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      const { backgroundColor, color } = getComputedStyle(element);
      return { backgroundColor, color };
    });
  const own = await colours('#content');
  expect(await colours('body')).not.toEqual(own);
  await page
    .locator('body')
    .evaluate((body) => body.classList.add('bg-primary', 'text-text-on-primary'));
  expect(await colours('body')).toEqual(own);
});
