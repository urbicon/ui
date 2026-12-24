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
