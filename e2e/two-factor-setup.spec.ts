import { expect, test } from '@playwright/test';

/**
 * Where focus is while `<TwoFactorManager>` confirms a setup. jsdom cannot
 * answer that: a focused element that is given the `disabled` attribute loses
 * focus to `<body>` in every engine, and jsdom does not implement it.
 *
 * It runs against the docs preview's mocked backend (350 ms of latency, see
 * `auth-demo-fetch.ts`), which refuses every code that is not six digits.
 */
test('TwoFactorManager keeps focus where it is while a setup is confirmed', async ({ page }) => {
  await page.goto('/auth/components/two-factor-manager');
  await page.waitForSelector('html[data-hydrated]');

  const enable = page.getByRole('button', { name: 'Enable two-factor authentication' }).first();
  await enable.click();
  await expect(page.getByRole('heading', { name: 'Set up two-factor' })).toBeFocused();

  // Tab reaches the password first and the code after it.
  const password = page.getByLabel('Current password');
  const code = page.getByLabel('Enter the 6-digit code');
  await page.keyboard.press('Tab');
  await expect(password).toBeFocused();
  await page.keyboard.type('any password');
  await code.focus();
  await page.keyboard.type('12345');
  const confirm = page.getByRole('button', { name: 'Confirm and enable' });
  await confirm.focus();

  // Sampled until the refusal is announced: the step stays, the alert marks the end.
  const trail = page.evaluate(async () => {
    const seen = new Set<string>();
    const deadline = Date.now() + 5000;
    while (
      Date.now() < deadline &&
      !document.querySelector('[role="alert"]')?.textContent?.trim()
    ) {
      const active = document.activeElement;
      seen.add(!active || active === document.body ? 'BODY' : active.tagName);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return [...seen];
  });
  await page.keyboard.press('Enter');
  expect(await trail).toEqual(['BUTTON']);
  await expect(confirm).toBeFocused();
  await expect(password).toHaveValue('any password');
  await expect(code).toHaveValue('12345');

  await code.fill('123456');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Save your backup codes' })).toBeFocused();
});
