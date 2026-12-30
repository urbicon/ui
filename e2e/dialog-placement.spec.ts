import { expect, type Page, test } from '@playwright/test';

/**
 * Where a Dialog's panel sits in the window. The distance to the edges is the
 * padding of the `<dialog>`, and the panel is as high as that padding leaves
 * room for, so a rule that outranks the padding shows in every number here.
 * jsdom lays nothing out, and the class strings stay right while such a rule
 * is in force.
 */

test.use({ channel: 'chromium' });

const VIEWS = {
  phone: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
  desktop: { width: 1280, height: 800 }
} as const;

/** Distance of the panel to each edge of the window, in px. */
async function edges(page: Page, query: Record<string, string>) {
  await page.goto(`/test-fixtures/dialog-placement?${new URLSearchParams(query)}`);
  const panel = page.locator('dialog:modal [role="document"]');
  await expect(panel).toBeVisible();
  return panel.evaluate((el) => {
    const box = el.getBoundingClientRect();
    return {
      top: Math.round(box.top),
      right: Math.round(window.innerWidth - box.right),
      bottom: Math.round(window.innerHeight - box.bottom),
      left: Math.round(box.left)
    };
  });
}

const LONG = { lines: '80' };

for (const [name, expected] of [
  ['phone', { top: 48, right: 16, bottom: 16, left: 16 }],
  ['landscape', { top: 64, bottom: 24 }],
  ['desktop', { top: 64, bottom: 32 }]
] as const) {
  test(`placement="top" keeps its distance, and a long one ends inside the window: ${name}`, async ({
    page
  }) => {
    await page.setViewportSize(VIEWS[name]);
    expect(await edges(page, { placement: 'top', ...LONG })).toMatchObject(expected);
    expect(await edges(page, { placement: 'top' })).toMatchObject({ top: expected.top });
  });
}

test('placement="center" is a sheet on a phone and keeps its distance on a desktop', async ({
  page
}) => {
  await page.setViewportSize(VIEWS.phone);
  expect(await edges(page, LONG)).toMatchObject({ right: 0, bottom: 0, left: 0 });
  await page.setViewportSize(VIEWS.desktop);
  expect(await edges(page, LONG)).toMatchObject({ top: 32, bottom: 32 });
});

test('size="fullscreen" reaches every edge, whatever the placement', async ({ page }) => {
  for (const view of Object.values(VIEWS)) {
    await page.setViewportSize(view);
    for (const placement of ['center', 'top']) {
      expect(
        await edges(page, { size: 'fullscreen', placement }),
        `${placement} at ${view.width}×${view.height}`
      ).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
    }
  }
});

test('a padding in slotClasses.dialog replaces the distance', async ({ page }) => {
  await page.setViewportSize(VIEWS.desktop);
  expect(await edges(page, { placement: 'top', dialogClass: 'pt-10 sm:pt-10' })).toMatchObject({
    top: 40
  });
});
