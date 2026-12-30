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

test('of two markers side by side, each opens its own note', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/test-fixtures/sidenotes');
  await page.waitForSelector('html[data-hydrated]');
  const panel = page.getByRole('dialog');
  for (const name of ['first', 'second']) {
    // A real click at the middle of the marker: whatever lies on top there takes it.
    const box = await page.getByTestId(name).boundingBox();
    if (!box) throw new Error(`${name} is not on screen`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(panel).toHaveText(`The ${name} note.`);
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
  }
});

for (const width of [794, 1600]) {
  test(`in print a note follows its marker, on ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/test-fixtures/sidenotes');
    await page.emulateMedia({ media: 'print' });
    const text = page.getByTestId('text');
    const notes = page.getByRole('note');
    await expect(notes).toHaveCount(3);
    await expect(text.getByRole('button')).toHaveCount(0);
    // Inside the column, not in a margin the paper may not have.
    const column = await text.boundingBox();
    for (const note of await notes.all()) {
      const box = await note.boundingBox();
      expect(box && column && box.x + box.width <= column.x + column.width + 1).toBe(true);
      expect(await note.evaluate((el) => getComputedStyle(el, '::before').content)).toBe('" ("');
    }
    // The number stands in the text already.
    await expect(notes.first()).toHaveText('1The first note.', { useInnerText: false });
    expect(await notes.first().evaluate((el) => (el as HTMLElement).innerText)).toBe(
      'The first note.'
    );
  });
}
