import { expect, type Page, test } from '@playwright/test';

/**
 * Browser guard for one rule: what a field shows is what its form posts, or the
 * form does not go out. Half of it is the browser's own work that jsdom does
 * not do: holding a submit back over an invalid control, and running microtasks
 * between the listeners of one keystroke, which is where a bound text was
 * written back over an emptied field.
 */

const FIXTURE_URL = '/test-fixtures/form-values';
const MOUNTED = {
  due: '2026-01-05',
  stay_start: '2026-03-10',
  stay_end: '2026-03-20',
  fruit: 'apple'
};

async function setupPage(page: Page, query = '') {
  page.on('pageerror', (err) => {
    throw new Error(`Uncaught page error: ${err.message}`);
  });

  await page.goto(FIXTURE_URL + query, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="form-values-fixtures"][data-hydrated]', {
    timeout: 30_000
  });
}

const due = (page: Page) => page.getByRole('textbox', { name: 'Due' });
const stay = (page: Page) => page.getByRole('textbox', { name: 'Stay' });
const fruit = (page: Page) => page.getByRole('combobox', { name: 'Fruit' });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const submitted = (page: Page) => page.getByTestId('fv-submitted');

async function submit(page: Page, name = 'Submit') {
  await press(page, name);
  return JSON.parse((await submitted(page).textContent()) || 'null');
}

test.describe('Form values', () => {
  test('tabbing through every field changes none of them', async ({ page }) => {
    await setupPage(page);
    await due(page).focus();
    // Two pickers of three stops each, then the Combobox and what follows it.
    for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');

    await expect(due(page)).toHaveValue('05.01.2026');
    await expect(stay(page)).toHaveValue('10.03.2026 – 20.03.2026');
    await expect(fruit(page)).toHaveValue('Apple');
    await expect(page.getByTestId('fv-changes')).toHaveText('0');
    expect(await submit(page)).toEqual(MOUNTED);
  });

  for (const button of ['Submit', 'Submit from outside']) {
    test(`text that is no date holds the form back: ${button}`, async ({ page }) => {
      await setupPage(page);
      await due(page).fill('31.02.2026');
      expect(await submit(page, button)).toBeNull();
      await expect(due(page)).toBeFocused();
      await expect(due(page)).toHaveValue('31.02.2026');

      await due(page).fill('28.02.2026');
      await stay(page).fill('20.03.2026 – 10.03.2026');
      expect(await submit(page, button)).toBeNull();

      await stay(page).fill('10.03.2026 – 11.03.2026');
      expect(await submit(page, button)).toEqual({
        ...MOUNTED,
        due: '2026-02-28',
        stay_end: '2026-03-11'
      });
    });
  }

  test('without validation such text posts as empty, not as the old date', async ({ page }) => {
    await setupPage(page, '?novalidate');
    await due(page).fill('31.02.2026');
    await stay(page).fill('soon');
    expect(await submit(page)).toEqual({ ...MOUNTED, due: '', stay_start: '', stay_end: '' });
  });

  test('a value set from code and a reset release the form', async ({ page }) => {
    await setupPage(page);
    await due(page).fill('31.02.2026');
    await press(page, 'Set from code');
    expect(await submit(page)).toEqual({ ...MOUNTED, due: '2026-06-07', fruit: 'cherry' });

    await due(page).fill('31.02.2026');
    await press(page, 'Reset');
    await expect(due(page)).toHaveValue('07.06.2026');
    await expect(fruit(page)).toHaveValue('Cherry');
    await press(page, 'Clear from code');
    expect(await submit(page)).toEqual({ ...MOUNTED, due: '', fruit: '' });
    await expect(fruit(page)).toHaveValue('');
  });

  for (const key of ['Backspace', 'Delete', 'ControlOrMeta+x']) {
    test(`select-all and ${key} empties the Combobox at once`, async ({ page }) => {
      await setupPage(page);
      await fruit(page).click();
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press(key);
      await expect(fruit(page)).toHaveValue('');
      await expect(page.getByRole('option')).toHaveCount(3);
      await page.keyboard.press('Escape');
      expect(await submit(page)).toEqual({ ...MOUNTED, fruit: '' });
      await expect(fruit(page)).toHaveValue('');
    });
  }

  test('the server renders the texts the form posts', async ({ request }) => {
    const html = await (await request.get(FIXTURE_URL)).text();
    for (const text of ['05.01.2026', '10.03.2026 – 20.03.2026', 'Apple']) {
      expect(html).toContain(`value="${text}"`);
    }
  });
});
