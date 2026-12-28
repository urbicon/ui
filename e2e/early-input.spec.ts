import { expect, type Page, test } from '@playwright/test';

/**
 * Browser guard for what a user enters before the page's JavaScript has run.
 * The server's controls take input at once, and hydration then writes each
 * component's state over a one-way `value` or `checked`: a field that does not
 * read its control first loses the entry, or shows it and posts something else.
 */

const PAGE = '/test-fixtures/early-input';

/** The server's page with its scripts held back until `hydrate()`. */
async function open(page: Page) {
  page.on('pageerror', (err) => {
    throw new Error(`Uncaught page error: ${err.message}`);
  });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/*', async (route) => {
    if (route.request().resourceType() === 'script') await held;
    await route.continue();
  });
  await page.goto(PAGE, { waitUntil: 'commit' });
  await page.getByRole('button', { name: 'Submit' }).waitFor();
  return async () => {
    release();
    await page.waitForSelector('[data-testid="early-input-fixtures"][data-hydrated]', {
      timeout: 30_000
    });
  };
}

const text = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const segments = (page: Page, group: string) =>
  page.getByRole('group', { name: group }).locator('input:not([type="hidden"])');

async function submit(page: Page) {
  await page.getByRole('button', { name: 'Submit' }).click();
  return JSON.parse((await page.getByTestId('ei-submitted').textContent()) || 'null');
}

test('every field keeps what was entered, posts it and reports it once', async ({ page }) => {
  const hydrate = await open(page);

  await text(page, 'Due').fill('20.02.2026');
  await text(page, 'Stay').fill('01.03.2026 – 04.03.2026');
  for (const [i, digits] of ['08', '15'].entries()) {
    await segments(page, 'At').nth(i).fill(digits);
  }
  for (const [i, digit] of [...'9238'].entries()) {
    await segments(page, 'Code').nth(i).fill(digit);
  }
  for (const label of ['Pro', 'Agree', 'News'])
    await page.getByText(label, { exact: true }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') });
  // An entry is taken over at once only where focus has moved on.
  await page.getByRole('button', { name: 'Submit' }).focus();
  await hydrate();

  await expect(text(page, 'Due')).toHaveValue('20.02.2026');
  await expect(text(page, 'Stay')).toHaveValue('01.03.2026 – 04.03.2026');
  await expect(segments(page, 'At').nth(1)).toHaveValue('15');
  await expect(segments(page, 'Code').nth(3)).toHaveValue('8');
  await expect(page.getByRole('radio', { name: 'Pro' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'News' })).toHaveAttribute('aria-checked', 'true');
  const reported = ((await page.getByTestId('ei-reported').textContent()) ?? '').split(' ');
  expect(reported.sort()).toEqual(['agree', 'at', 'due', 'news', 'papers', 'pin', 'plan', 'stay']);
  expect(await submit(page)).toEqual({
    due: '2026-02-20',
    stay_start: '2026-03-01',
    stay_end: '2026-03-04',
    at: '08:15',
    pin: '9238',
    plan: 'pro',
    agree: 'on',
    news: 'on',
    papers: 'a.txt'
  });
});

test('a date still being typed goes on as a draft', async ({ page }) => {
  const hydrate = await open(page);
  await text(page, 'Due').pressSequentially('20.02.');
  await hydrate();
  await expect(text(page, 'Due')).toBeFocused();
  await page.keyboard.type('2026');
  await expect(text(page, 'Due')).toHaveValue('20.02.2026');
  expect((await submit(page)).due).toBe('2026-02-20');
});

test('nothing entered reports nothing', async ({ page }) => {
  const hydrate = await open(page);
  await hydrate();
  await expect(page.getByTestId('ei-reported')).toHaveText('');
  await expect(page.getByRole('radio', { name: 'Free' })).toBeChecked();
});

// The browser puts the controls back into the state it kept, and nobody entered it now.
test('what the browser puts back on the way back reports nothing', async ({ page }) => {
  const reported = page.getByTestId('ei-reported');
  await (await open(page))();
  for (const [i, digit] of [...'9238'].entries()) {
    await segments(page, 'Code').nth(i).fill(digit);
  }
  for (const label of ['Pro', 'Agree', 'News'])
    await page.getByText(label, { exact: true }).click();
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') });
  await expect(reported).toHaveText('pin plan agree news papers');

  await page.goto('about:blank');
  await page.goBack();
  await page.waitForSelector('[data-testid="early-input-fixtures"][data-hydrated]');
  // A page kept whole in memory would still show what it had reported.
  await expect(reported).toHaveText('');
  await expect(page.getByRole('radio', { name: 'Pro' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Agree' })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'News' })).toBeChecked();
  expect(await submit(page)).toMatchObject({ plan: 'pro', agree: 'on', news: 'on', pin: '' });
});

test('what was sent is shown on the page that answers it, not on a later mount', async ({
  page
}) => {
  const hydrate = await open(page);
  await expect(page.getByRole('switch', { name: 'Sent' })).toBeChecked();
  await hydrate();
  await expect(page.getByRole('switch', { name: 'Sent' })).toBeChecked();

  await page.getByRole('button', { name: 'Open again' }).click();
  await expect(page.getByRole('switch', { name: 'Opened' })).not.toBeChecked();
});
