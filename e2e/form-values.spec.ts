import { expect, type Page, test } from '@playwright/test';

/**
 * Browser guard for what a form posts against what its fields show. A date
 * picker posts the date it shows, or the form does not go out. A Combobox with
 * a value shows that value's label once focus has left it. One without a value
 * posts as empty whatever its text says, a label typed out in full included:
 * only a pick selects. A number, an amount, a time and a radio group post what
 * they show, a disabled field posts nothing.
 *
 * Half of it is the browser's own work that jsdom does not do: holding a submit
 * back over an invalid control, and running microtasks between the listeners of
 * one keystroke, which is where a bound text was written back over an emptied
 * field.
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

  for (const calendar of ['closed', 'open']) {
    test(`Enter that also submits posts the typed date, calendar ${calendar}`, async ({ page }) => {
      await setupPage(page);
      await due(page).click();
      if (calendar === 'open') {
        await page.keyboard.press('ArrowDown');
        await expect(page.getByRole('dialog')).toBeVisible();
      }
      await due(page).fill('28.02.2026');
      await page.keyboard.press('ControlOrMeta+Enter');

      expect(JSON.parse((await submitted(page).textContent()) || 'null')).toEqual({
        ...MOUNTED,
        due: '2026-02-28'
      });
      await expect(page.getByRole('dialog')).toHaveCount(0);
    });
  }

  test('a date refused for the limit another field sets counts once that field allows it', async ({
    page
  }) => {
    await setupPage(page);
    const until = page.getByRole('textbox', { name: 'Until' });
    await until.fill('10.01.2026');
    await page.getByRole('textbox', { name: 'From' }).fill('05.01.2026');
    await expect(until).toHaveAttribute('aria-invalid', 'true');

    // One click: it moves focus out of From, which commits it, and submits.
    expect(await submit(page, 'Book')).toEqual({ from: '2026-01-05', until: '2026-01-10' });
    await expect(until).toHaveValue('10.01.2026');
    await expect(until).not.toHaveAttribute('aria-invalid');
  });

  // A click on a reset button runs microtasks between the listeners of the reset,
  // so what they change is rendered before the pickers have discarded their text.
  test('a reset that also lifts the limit discards the refused dates', async ({ page }) => {
    await setupPage(page);
    const day = page.getByRole('textbox', { name: 'Day' });
    const trip = page.getByRole('textbox', { name: 'Trip' });
    await page.getByRole('checkbox', { name: 'Weekdays only' }).check();
    await day.fill('10.01.2026');
    await trip.fill('10.01.2026 – 12.01.2026');
    await page.getByRole('checkbox', { name: 'Weekdays only' }).focus();
    await expect(day).toHaveAttribute('aria-invalid', 'true');
    await expect(trip).toHaveAttribute('aria-invalid', 'true');

    await press(page, 'Reset plan');
    await expect(page.getByRole('checkbox', { name: 'Weekdays only' })).not.toBeChecked();
    await expect(day).toHaveValue('07.01.2026');
    await expect(trip).toHaveValue('07.01.2026 – 08.01.2026');
    expect(await submit(page, 'Plan')).toEqual({
      day: '2026-01-07',
      trip_start: '2026-01-07',
      trip_end: '2026-01-08'
    });
    await expect(page.getByTestId('fv-changes')).toHaveText('0');
  });

  test("the values a form's onreset sets win over a refused date", async ({ page }) => {
    await setupPage(page);
    const until = page.getByRole('textbox', { name: 'Until' });
    await until.fill('10.01.2026');
    await until.blur();
    await expect(until).toHaveAttribute('aria-invalid', 'true');

    await press(page, 'Reset booking');
    await expect(until).toHaveValue('20.01.2026');
    expect(await submit(page, 'Book')).toEqual({ from: '2026-01-05', until: '2026-01-20' });
  });

  test('text typed before hydration gives way to a value set later', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() === 'script') await held;
      await route.continue();
    });
    await page.goto(`${FIXTURE_URL}?empty`, { waitUntil: 'commit' });
    await fruit(page).fill('Ban');
    await page.getByRole('button', { name: 'Set from code' }).focus();
    release();
    await page.waitForSelector('[data-testid="form-values-fixtures"][data-hydrated]');
    await expect(fruit(page)).toHaveValue('Ban');

    await press(page, 'Set from code');
    await expect(fruit(page)).toHaveValue('Cherry');
    expect((await submit(page)).fruit).toBe('cherry');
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

  const share = (page: Page) => page.getByRole('spinbutton', { name: 'Share' });
  const pickCountry = async (page: Page) => {
    await page.getByRole('combobox', { name: 'Country' }).fill('Ban');
    await page.getByRole('option', { name: 'Banana' }).click();
  };
  const NUMBERS = {
    extra: '7',
    share: '',
    refund: '',
    start: '',
    size: 'apple',
    level: '150',
    country: 'banana',
    plan: 'free'
  };

  for (const key of ['Enter', 'ControlOrMeta+Enter']) {
    test(`${key} posts a number and a time within their bounds`, async ({ page }) => {
      await setupPage(page);
      await pickCountry(page);
      await share(page).fill('150,559');
      await page.keyboard.press(key);
      await expect(submitted(page)).toHaveText(JSON.stringify({ ...NUMBERS, share: '100' }));
      await expect(share(page)).toHaveValue('100.00');

      await page.getByRole('spinbutton', { name: 'Hours' }).focus();
      await page.keyboard.type('0600');
      await page.keyboard.press(key);
      await expect(submitted(page)).toHaveText(
        JSON.stringify({ ...NUMBERS, share: '100', start: '08:00' })
      );
    });
  }

  for (const by of ['Enter', 'click']) {
    test(`text that is no number holds the form back: ${by}`, async ({ page }) => {
      await setupPage(page);
      await pickCountry(page);
      await share(page).fill('1.23,45');
      if (by === 'Enter') await page.keyboard.press('Enter');
      else await press(page, 'Send');
      await expect(share(page)).toBeFocused();
      await expect(share(page)).toHaveValue('1.23,45');
      await expect(share(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(submitted(page)).toHaveText('');

      await share(page).fill('1.234,50');
      await expect(share(page)).not.toHaveAttribute('aria-invalid');
      await share(page).fill('12,50 %');
      expect(await submit(page, 'Send')).toEqual({ ...NUMBERS, share: '12.5' });
    });
  }

  test('a parent that answers null with a number does not cut the text short', async ({ page }) => {
    await setupPage(page);
    const amount = page.getByRole('spinbutton', { name: 'Count' });
    for (const [text, number] of [
      ['-5', '-5'],
      ['.75', '0.75']
    ]) {
      await amount.click();
      await page.keyboard.press('ControlOrMeta+A');
      await page.keyboard.type(text);
      await expect(amount).toHaveValue(text);
      await expect(amount).toHaveAttribute('aria-valuenow', number);
    }
  });

  test('an amount pasted with the minus sign of its locale stays negative', async ({ page }) => {
    await setupPage(page);
    await pickCountry(page);
    await page.getByRole('textbox', { name: 'Refund' }).fill('\u22125,00');
    expect(await submit(page, 'Send')).toEqual({ ...NUMBERS, refund: '-500' });
  });

  test('a choice the parent refuses is not posted, by mouse or by keyboard', async ({ page }) => {
    await setupPage(page);
    await pickCountry(page);
    await page.getByText('Pro', { exact: true }).click();
    await expect(page.getByRole('radio', { name: 'Free' })).toBeChecked();
    expect(await submit(page, 'Send')).toEqual(NUMBERS);

    await page.getByRole('radio', { name: 'Free' }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('radio', { name: 'Free' })).toBeChecked();
    expect(await submit(page, 'Send')).toEqual(NUMBERS);
  });

  test('a required Combobox with text and no pick holds the form back', async ({ page }) => {
    await setupPage(page);
    const country = page.getByRole('combobox', { name: 'Country' });
    await country.fill('Banana');
    await page.keyboard.press('Tab');
    await press(page, 'Send');
    await expect(submitted(page)).toHaveText('');
    await expect(country).toBeFocused();

    await pickCountry(page);
    expect(await submit(page, 'Send')).toEqual(NUMBERS);
  });

  test('a disabled part of a form posts nothing', async ({ page }) => {
    await setupPage(page);
    await pickCountry(page);
    await share(page).fill('5');
    expect(await submit(page, 'Send')).toEqual({ ...NUMBERS, share: '5' });
    await page.getByRole('checkbox', { name: 'Locked' }).check();
    expect(await submit(page, 'Send')).toEqual({});
  });

  test('typed text reaches a remote field as typed, and set() only what code writes', async ({
    page
  }) => {
    await setupPage(page);
    const held = (name: string) => page.getByTestId('fv-fields').getByText(`${name}=`);
    const city = page.getByRole('textbox', { name: 'City' });
    // Inside the text, where a rewritten input would move the caret to the end.
    for (let i = 0; i < 2; i++) await city.press('ArrowRight');
    await city.pressSequentially('XY');
    await expect(city).toHaveValue('BeXYrlin');
    await expect(held('city')).toHaveText('city=BeXYrlin after 0 set()');

    // The binding makes capitals of it.
    const code = page.getByRole('textbox', { name: 'Code' });
    await code.pressSequentially('ab1');
    await expect(code).toHaveValue('AB1');
    await expect(held('code')).toHaveText('code=AB1 after 0 set()');

    const note = page.getByRole('textbox', { name: 'Note' });
    await note.pressSequentially('abc');
    await note.press('ControlOrMeta+z');
    await expect(note).toHaveValue('');
    await note.pressSequentially('one\ntwo');
    await expect(held('note')).toHaveText('note=one two after 0 set()');

    await press(page, 'Reset address');
    await expect(city).toHaveValue('BeXYrlin');
    await expect(note).toHaveValue('one\ntwo');

    await city.press('Escape');
    await expect(city).toHaveValue('');
    await expect(held('city')).toHaveText('city= after 0 set()');

    await press(page, 'Move to Kiel');
    await expect(held('city')).toHaveText('city=Kiel after 1 set()');
    expect(await submit(page, 'Save')).toEqual({ city: 'Kiel', code: 'AB1', note: 'one\ntwo' });
  });

  test('the labels of a slider stand between its track and the text below', async ({ page }) => {
    await setupPage(page);
    const box = async (text: string) => {
      const found = await page.getByText(text, { exact: true }).boundingBox();
      if (!found) throw new Error(`no box for ${text}`);
      return found;
    };
    const helper = await box('Around 150 is common, and nobody has needed more than that.');
    const thumb = await page.getByRole('slider', { name: 'Level' }).boundingBox();
    for (const label of ['100', '150', '200 at most']) {
      const { y, height } = await box(label);
      expect(y).toBeGreaterThan((thumb?.y ?? Infinity) + (thumb?.height ?? 0));
      expect(y + height).toBeLessThan(helper.y);
    }
  });

  test('the server renders the texts the form posts', async ({ request }) => {
    const html = await (await request.get(FIXTURE_URL)).text();
    for (const text of ['05.01.2026', '10.03.2026 – 20.03.2026', 'Apple']) {
      expect(html).toContain(`value="${text}"`);
    }
  });
});
