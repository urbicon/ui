import { type BrowserContextOptions, expect, type Page, test } from '@playwright/test';

/**
 * The height a control has under a finger. `--blocks-touch-target-min` is 44px
 * on a coarse pointer, and Button, CopyButton, SegmentItem and the fields are at
 * least as high there at every size. On a fine pointer nothing about them changes.
 */

test.use({ channel: 'chromium', viewport: { width: 390, height: 844 } });

const FLOOR = 44;

type Size = { width: number; height: number };

/** Every control in each of the fixture's sections, in document order. */
async function measure(page: Page): Promise<Record<string, Size[]>> {
  await page.goto('/test-fixtures/touch-targets');
  await expect(page.getByTestId('touch-targets')).toBeVisible();
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-group]')].map((group) => [
        group.getAttribute('data-group') ?? '',
        [...group.querySelectorAll('button, a')].map((el) => {
          const { width, height } = el.getBoundingClientRect();
          return { width, height };
        })
      ])
    )
  );
}

/** The height of every field in the sections named `field-…` and the two special ones. */
async function measureFields(page: Page): Promise<Record<string, Record<string, number>>> {
  await page.goto('/test-fixtures/touch-targets');
  await expect(page.getByTestId('touch-targets')).toBeVisible();
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-group*="field"]')].map((group) => [
        group.getAttribute('data-group') ?? '',
        Object.fromEntries(
          [...group.querySelectorAll('[data-field]')].map((el) => [
            el.getAttribute('data-field') ?? '',
            Math.round(el.getBoundingClientRect().height)
          ])
        )
      ])
    )
  );
}

const heights = (sizes: Size[]) => sizes.map(({ height }) => Math.round(height));
// `tags` is not here: that one grows with its content.
const FIELDS = ['input', 'select', 'combobox', 'number', 'currency', 'date', 'range'];
const all = (height: number) => Object.fromEntries(FIELDS.map((name) => [name, height]));
const smallest = (values: number[]) => Math.min(...values);

test.describe('on a coarse pointer', () => {
  const touch: BrowserContextOptions = { hasTouch: true, isMobile: true };
  test.use(touch);

  test('every size of every control is at least as high as the token', async ({ page }) => {
    const groups = await measure(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

    const floored = Object.entries(groups).filter(
      ([name]) => name !== 'own-height' && !name.includes('field')
    );
    expect(floored.length).toBeGreaterThan(10);
    for (const [name, sizes] of floored) {
      expect(sizes.length, name).toBeGreaterThan(0);
      expect(smallest(heights(sizes)), name).toBeGreaterThanOrEqual(FLOOR);
    }
  });

  test('an icon-only copy button and a page number are as wide as they are high', async ({
    page
  }) => {
    const groups = await measure(page);
    for (const name of ['copy-button', 'pagination-sm']) {
      expect(smallest(groups[name].map(({ width }) => width)), name).toBeGreaterThanOrEqual(FLOOR);
    }
  });

  test('a height of the consumer wins, above the floor and below it', async ({ page }) => {
    const [taller, none, token] = heights((await measure(page))['own-height']);
    expect({ taller, none, token }).toEqual({ taller: 56, none: 24, token: 24 });
  });

  test('every size of every field is at least as high as the token', async ({ page }) => {
    const groups = await measureFields(page);
    expect(groups['field-xs']).toMatchObject(all(44));
    expect(groups['field-sm']).toMatchObject(all(44));
    expect(groups['field-md']).toMatchObject(all(44));
    expect(groups['field-lg']).toMatchObject(all(48));
    expect(groups['field-xl']).toMatchObject(all(56));
    for (const size of ['xs', 'sm', 'md']) {
      expect(groups[`field-${size}`].tags, size).toBeGreaterThanOrEqual(FLOOR);
    }
    expect(groups['field-sm-segmented']).toEqual({ time: 44, pin: 44 });
    expect(groups['field-md-segmented']).toEqual({ time: 44, pin: 44 });
  });

  test('a bare field is as high as its text', async ({ page }) => {
    const { input, select, combobox, tags } = (await measureFields(page))['bare-field'];
    expect(Math.max(input, select, combobox, tags)).toBeLessThan(FLOOR);
  });

  test('a field height of the consumer wins too', async ({ page }) => {
    const { taller, slot: none, token } = (await measureFields(page))['own-field-height'];
    expect({ taller, none, token }).toEqual({ taller: 56, none: 32, token: 32 });
  });

  test('a field and the button beside it end at the same line', async ({ page }) => {
    await measure(page);
    const row = page.locator('[data-group="row"]');
    const [field, button] = await Promise.all([
      row.getByRole('textbox').boundingBox(),
      row.getByTestId('beside-input').boundingBox()
    ]);
    expect(field?.y).toBe(button?.y);
    expect(field?.height).toBe(button?.height);
  });

  test('a row too narrow for the button squeezes the text, not the label', async ({ page }) => {
    await measure(page);
    const button = page.getByRole('button', { name: 'Book these nights' });
    const [outer, label] = await button.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el.lastElementChild ?? el);
      return [el.getBoundingClientRect().width, range.getBoundingClientRect().width];
    });
    expect(outer).toBeGreaterThan(label);
  });
});

// The virtualizer strides in the height of one row, so a row whose action is hidden
// has to be as high as the row that shows it.
for (const hasTouch of [true, false]) {
  test.describe(`rows with an action, ${hasTouch ? 'coarse' : 'fine'} pointer`, () => {
    // Wide enough for the grid; narrower, the rows are cards.
    test.use({ hasTouch, isMobile: hasTouch, viewport: { width: 820, height: 1180 } });

    for (const size of ['sm', 'md', 'lg']) {
      test(`a ${size} row without its action is as high as one with it`, async ({ page }) => {
        await measure(page);
        // The last row has half its border less in a collapsed table.
        const rows = page.getByTestId(`action-rows-${size}`).locator('tbody tr:not(:last-child)');
        const found = await rows.evaluateAll((all) =>
          all.map((row) => ({
            buttons: row.querySelectorAll('button').length,
            height: row.getBoundingClientRect().height
          }))
        );
        expect(found.map(({ buttons }) => buttons)).toEqual([0, 1, 0]);
        expect(new Set(found.map(({ height }) => height)).size, JSON.stringify(found)).toBe(1);
      });
    }
  });
}

test.describe('on a fine pointer', () => {
  test('the sizes are the ones the variants name', async ({ page }) => {
    const groups = await measure(page);
    expect(heights(groups.button)).toEqual([16, 24, 32, 40, 48, 56]);
    expect(heights(groups['copy-button'])).toEqual([16, 24, 32, 40, 48, 56]);
    expect(heights(groups['segment-sm-default'])).toEqual([28, 28]);
  });

  test('the fields are as high as their size says', async ({ page }) => {
    const groups = await measureFields(page);
    expect(groups['field-xs']).toMatchObject(all(28));
    expect(groups['field-sm']).toMatchObject(all(32));
    expect(groups['field-md']).toMatchObject(all(40));
    expect(groups['field-sm-segmented']).toEqual({ time: 32, pin: 36 });
  });

  // `min-height: 0px`, which the token would be here, is not `auto`.
  test('a flex column shorter than its buttons leaves each the height of its label', async ({
    page
  }) => {
    expect(smallest(heights((await measure(page))['short-column']))).toBeGreaterThanOrEqual(24);
  });
});
