import { devices, expect, type Page, test } from '@playwright/test';

// Select and Combobox keep the focus on the trigger or the input and move a
// highlight through `aria-activedescendant`. The keys work only while that
// holds, and Escape closes the list instead of the dialog around it. What takes
// the focus away is the browser's own doing — a press on an option, on a
// disabled one, a finger, a Tab — and jsdom does none of it, or not the same.

test.beforeEach(async ({ page }) => {
  await page.goto('/test-fixtures/listbox-focus', { waitUntil: 'load' });
  await page.waitForSelector('html[data-hydrated]', { timeout: 30_000 });
});

const field = (page: Page, name: string) => page.getByRole('combobox', { name });
const option = (page: Page, name: string) => page.getByRole('option', { name });

test('Tab opens a Combobox on the way in, closes it on the way out and stops on no option', async ({
  page
}) => {
  await page.getByTestId('before').focus();
  await page.keyboard.press('Tab');
  await expect(field(page, 'Fruit')).toBeFocused();
  await expect(option(page, 'Apple')).toBeVisible();

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('after')).toBeFocused();
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(field(page, 'Fruit')).toHaveValue('');
});

for (const [name, kind] of [
  ['Topping', 'Combobox'],
  ['Topics', 'Select']
]) {
  test(`a press on any option of a ${kind} leaves the focus, so Escape closes the list and not the dialog`, async ({
    page
  }) => {
    await page.getByRole('button', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit' });
    await field(page, name).click();

    // Disabled: the press is all that arrives.
    await option(page, 'Quince').click({ force: true });
    await expect(field(page, name)).toBeFocused();
    await expect(option(page, 'Apple')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('option')).toHaveCount(0);
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
}

test('picking several options with the mouse leaves the keys working', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit' }).click();
  await field(page, 'Topics').click();
  await option(page, 'Banana').click();
  await option(page, 'Apple').click();
  await page.keyboard.press('m');
  await expect(field(page, 'Topics')).toHaveAttribute(
    'aria-activedescendant',
    (await option(page, 'Mango').getAttribute('id')) ?? ''
  );
  await page.keyboard.press('Enter');
  await expect(option(page, 'Mango')).toHaveAttribute('aria-selected', 'true');

  // A click takes the keys along to its row, on "Apple" still without a move.
  await page.mouse.down();
  await page.mouse.up();
  await expect(option(page, 'Apple')).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Enter');
  await expect(option(page, 'Apple')).toHaveAttribute('aria-selected', 'true');
  await expect(option(page, 'Mango')).toHaveAttribute('aria-selected', 'true');
});

test('a dialog that closes hands the focus back to a Combobox without opening it', async ({
  page
}) => {
  await field(page, 'Ask first').click();
  await option(page, 'Mango').click();
  const notice = page.getByRole('dialog', { name: 'Notice' });
  await expect(notice).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(notice).toBeHidden();
  await expect(field(page, 'Ask first')).toBeFocused();
  await expect(page.getByRole('option')).toHaveCount(0);

  await field(page, 'Ask first').click();
  await expect(option(page, 'Mango')).toBeVisible();
});

test.describe('under a pointer at rest', () => {
  const highlighted = (page: Page, id: string) =>
    expect(page.locator('[role="combobox"][aria-activedescendant]')).toHaveAttribute(
      'aria-activedescendant',
      id
    );
  const idOf = async (page: Page, name: string) =>
    (await option(page, name).getAttribute('id')) ?? 'no such option';
  /** Shows that the browser has noticed the row, which is when it would take the highlight. */
  const underPointer = (page: Page) => page.locator('[role="option"]:hover');

  /** Leaves the pointer where the row will be once the list opens again. */
  async function restOn(page: Page, name: string, open: () => Promise<void>) {
    await open();
    await option(page, name).hover();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('option')).toHaveCount(0);
  }

  test('a letter highlights its match in a Select, and Enter picks it', async ({ page }) => {
    const size = field(page, 'Size');
    await restOn(page, 'Banana', () => size.click());
    await page.keyboard.press('m');
    await expect(underPointer(page)).toHaveText('Banana');
    await highlighted(page, await idOf(page, 'Mango'));
    // One row looks picked, not two.
    await expect(option(page, 'Mango')).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(underPointer(page)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

    await option(page, 'Banana').hover({ position: { x: 9, y: 9 } });
    await highlighted(page, await idOf(page, 'Banana'));

    // The arrows, from there on.
    await page.keyboard.press('ArrowDown');
    await highlighted(page, await idOf(page, 'Mango'));
    await page.keyboard.press('Enter');
    await expect(size).toHaveText('Mango');
  });

  test('a letter keeps its match when the list scrolls to it', async ({ page }) => {
    const row = field(page, 'Row');
    await row.click();
    await option(page, 'A 2').hover();
    await highlighted(page, await idOf(page, 'A 2'));
    await page.keyboard.press('m');
    await expect(option(page, 'M 1')).toBeInViewport();
    await expect(underPointer(page)).not.toHaveText('A 2');
    await highlighted(page, await idOf(page, 'M 1'));
    await page.keyboard.press('Enter');
    await expect(row).toHaveText('M 1');
  });

  test('typing in a Combobox highlights nothing, and the arrows start at the top', async ({
    page
  }) => {
    const fruit = field(page, 'Fruit');
    await restOn(page, 'Banana', () => fruit.click());
    await page.keyboard.type('an');
    // "Banana" and "Mango" are left, the second under the pointer.
    await expect(underPointer(page)).toHaveText('Mango');
    await expect(fruit).not.toHaveAttribute('aria-activedescendant');
    await page.keyboard.press('ArrowDown');
    await highlighted(page, await idOf(page, 'Banana'));
    await page.keyboard.press('Enter');
    await expect(fruit).toHaveValue('Banana');
  });

  test('a CommandPalette starts at its first command', async ({ page }) => {
    const open = page.getByRole('button', { name: 'Commands' });
    await restOn(page, 'Mango', () => open.click());
    await open.press('Enter');
    await expect(underPointer(page)).toHaveText('Mango');
    await highlighted(page, await idOf(page, 'Apple'));
  });
});

test('a trigger that the open list replaces hands on the focus', async ({ page }) => {
  await page.getByRole('button', { name: 'Edit' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit' });
  await field(page, 'Show sizes').click();
  await expect(field(page, 'Hide sizes')).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(field(page, 'Show sizes')).toBeFocused();
  await expect(page.getByRole('option')).toHaveCount(0);
  await expect(dialog).toBeVisible();
});

test('the custom trigger is the control that shows at the width of the window', async ({
  page
}) => {
  await field(page, 'Wide').focus();
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(field(page, 'Narrow')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(option(page, 'Apple')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(field(page, 'Wide')).toBeFocused();
});

test.describe('by finger', () => {
  test.use({ hasTouch: true, viewport: devices['Pixel 7'].viewport });

  test('a custom trigger opens and closes the list, and its second button does not', async ({
    page
  }) => {
    const trigger = field(page, 'Tags');
    await trigger.tap();
    await option(page, 'Banana').tap();
    await expect(trigger).toHaveText('Tags 1');
    await expect(trigger).toBeFocused();
    await trigger.tap();
    await expect(page.getByRole('option')).toHaveCount(0);

    await page.getByRole('button', { name: 'Clear' }).tap();
    await expect(trigger).toHaveText('Tags 0');
    await expect(page.getByRole('option')).toHaveCount(0);
  });
});
