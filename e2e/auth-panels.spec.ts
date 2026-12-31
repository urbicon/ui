import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * What jsdom cannot answer about the auth panels: where focus is while a request
 * runs, and whether a row fits a phone. A focused control that is given
 * `disabled` loses focus to `<body>` in every engine, and jsdom does not
 * implement it. PasskeyManager and TwoFactorManager's setup step have their own
 * specs (`passkey-rename`, `two-factor-setup`).
 */

const FIXTURE = '/test-fixtures/panels-auth';

async function openPanel(page: Page, panel: string, query = '') {
  await page.goto(`${FIXTURE}${query}`);
  await page.waitForSelector('html[data-hydrated]');
  return page.locator(`[data-panel="${panel}"]`);
}

const fill = async (scope: Locator, fields: Record<string, string>) => {
  for (const [label, value] of Object.entries(fields)) {
    await scope.getByLabel(label, { exact: true }).fill(value);
  }
};

const PASSWORD = 'Str0ng-enough!';

/** Everything in the package that sends, and what has to be typed before it does. */
const SENDS: Array<{
  panel: string;
  button: string;
  prepare?: (scope: Locator) => Promise<void>;
}> = [
  {
    panel: 'login',
    button: 'Sign in',
    prepare: (s) => fill(s, { 'Email address': 'a@example.com', Password: PASSWORD })
  },
  { panel: 'login', button: 'Sign in with passkey' },
  {
    panel: 'login-code',
    button: 'Verify',
    prepare: async (s) => {
      await fill(s, { 'Email address': 'a@example.com', Password: PASSWORD });
      await s.getByRole('button', { name: 'Sign in' }).click();
      await fill(s, { 'Authentication code': '123456' });
    }
  },
  {
    panel: 'register',
    button: 'Create account',
    prepare: (s) =>
      fill(s, {
        'Full name': 'Ada',
        'Email address': 'a@example.com',
        Password: PASSWORD,
        'Confirm password': PASSWORD
      })
  },
  {
    panel: 'forgot',
    button: 'Send reset link',
    prepare: (s) => fill(s, { 'Email address': 'a@example.com' })
  },
  {
    panel: 'reset',
    button: 'Reset password',
    prepare: (s) => fill(s, { 'New password': PASSWORD, 'Confirm new password': PASSWORD })
  },
  { panel: 'account', button: 'Save' },
  {
    panel: 'account',
    button: 'Change email',
    prepare: async (s) => {
      await fill(s, { 'New email': 'b@example.com' });
      await s.getByLabel('Current password').first().fill(PASSWORD);
    }
  },
  {
    panel: 'account',
    button: 'Change password',
    prepare: async (s) => {
      await s.getByLabel('Current password').nth(1).fill(PASSWORD);
      await fill(s, { 'New password': PASSWORD });
    }
  },
  {
    panel: 'invitations',
    button: 'Send',
    prepare: (s) => fill(s, { 'Email address': 'a@example.com' })
  },
  { panel: 'sessions', button: 'Sign out other devices' },
  { panel: 'sessions', button: 'Sign out — Safari · iOS' },
  { panel: 'two-factor', button: 'Enable two-factor authentication' },
  {
    panel: 'two-factor-on',
    button: 'Disable',
    prepare: (s) => fill(s, { 'Current password': PASSWORD })
  }
];

test.describe('auth panels keep focus on the button that sends', () => {
  for (const { panel, button: name, prepare } of SENDS) {
    test(`${panel}: ${name}`, async ({ page }) => {
      const scope = await openPanel(page, panel, '?hold');
      await prepare?.(scope);
      const button = scope.getByRole('button', { name, exact: true });
      await button.focus();
      await page.keyboard.press('Enter');

      await expect(button).toHaveAttribute('aria-busy', 'true');
      // The browser takes focus off a disabled control with the next frame, not
      // with the attribute.
      await page.evaluate(
        () =>
          new Promise((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve(null)))
          )
      );
      expect(await button.evaluate((el) => el === document.activeElement)).toBe(true);
    });
  }
});

test.describe('auth panels fit a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** What sticks out of the panel on the right, and which headings are cut short. */
  const misfits = (scope: Locator) =>
    scope.evaluate((panel) => {
      const { right } = panel.getBoundingClientRect();
      const text = (el: Element) => el.textContent?.trim();
      return {
        outside: [...panel.querySelectorAll('button, code, input')]
          .filter((el) => el.getBoundingClientRect().right > right + 0.5)
          .map(text),
        cut: [...panel.querySelectorAll('h2, h3')]
          .filter((el) => el.scrollWidth > el.clientWidth)
          .map(text)
      };
    });
  const NONE = { outside: [], cut: [] };

  for (const locale of ['en', 'de']) {
    test(`TwoFactorManager, every step (${locale})`, async ({ page }) => {
      const scope = await openPanel(page, 'two-factor', `?locale=${locale}`);
      await expect(scope.getByRole('button')).toHaveCount(1);
      expect(await misfits(scope), 'the enable step').toEqual(NONE);

      await scope.getByRole('button').click();
      const code = scope.locator('input[inputmode="numeric"]');
      await expect(code).toBeVisible();
      expect(await misfits(scope), 'the setup step').toEqual(NONE);

      await scope.locator('input[type="password"]').fill(PASSWORD);
      await code.fill('123456');
      await code.press('Enter');
      await expect(scope.getByRole('listitem')).toHaveCount(10);
      expect(await misfits(scope), 'the backup codes').toEqual(NONE);
    });

    test(`SessionManager (${locale})`, async ({ page }) => {
      const scope = await openPanel(page, 'sessions', `?locale=${locale}`);
      await expect(scope.getByRole('listitem')).toHaveCount(3);
      expect(await misfits(scope)).toEqual(NONE);
    });
  }
});
