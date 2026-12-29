import { expect, test } from '@playwright/test';

// Where a note shows is decided by a container query alone, which jsdom does not evaluate.
const URL = '/blocks/components/sidenote';
const STAGE = '#examples [data-docs-preview]';

test('beside a wide text the notes stand in the margin, level with their line', async ({
  page
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(URL);
  const stage = page.locator(STAGE).first();
  const column = await stage.locator('article').boundingBox();
  // The marker is in the page twice as well; the button of the narrow form comes first.
  const marks = stage.getByText('1', { exact: true }).filter({ visible: true });
  const line = await marks.first().boundingBox();
  const note = await stage.getByRole('note').first().boundingBox();
  if (!column || !line || !note) throw new Error('text, marker or note is not on screen');

  expect(note.x).toBeGreaterThan(column.x + column.width);
  expect(Math.abs(note.y - line.y)).toBeLessThan(12);
  await expect(stage.getByRole('button')).toHaveCount(0);
});

test('without room for a margin the note opens from its marker', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(URL);
  await page.waitForSelector('html[data-hydrated]');
  const stage = page.locator(STAGE).first();
  await expect(stage.getByRole('note')).toHaveCount(0);

  await stage.getByRole('button').first().click();
  await expect(page.getByRole('dialog')).toHaveText('Ten metres of height make about one bar.');
});
