import { expect, test } from '@playwright/test';

// The end of a page is where a section cannot be scrolled up to where it would be read, so
// each link of the list has to mark its own section wherever the page stops.
for (const path of ['/blocks/primitives/badge', '/blocks/components/table-of-contents']) {
  test(`a click on an entry marks that entry: ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 1500, height: 900 });
    await page.goto(path);
    await page.waitForSelector('html[data-hydrated]');
    const list = page.getByRole('navigation', { name: 'On this page' }).first();
    const current = list.locator('[aria-current="location"]');
    const targets = await list
      .getByRole('link')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    expect(targets.length).toBeGreaterThan(3);
    for (const href of targets.reverse()) {
      await list.locator(`a[href="${href}"]`).click();
      await expect(current).toHaveAttribute('href', href ?? '');
    }
  });
}
