import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * What a user can reach while a layer is open, and where they are once it has
 * closed: initial focus, Tab and scrolling inside a modal, focus return, the
 * dismiss order of stacked layers, and toasts under an open Dialog. All of it is
 * the browser's part (inertness, the top layer, light dismiss, sequential focus
 * navigation, the accessibility tree), which jsdom does not have.
 * `overlay-modal.spec.ts` guards the promotion to a modal itself.
 */

async function openFixture(page: Page) {
  page.on('pageerror', (err) => {
    throw new Error(`Uncaught page error: ${err.message}`);
  });
  await page.goto('/test-fixtures/overlay-focus', { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="overlay-focus-fixtures"]', { timeout: 30_000 });
  // Server-rendered: a press before hydration would do nothing.
  const probe = page.getByTestId('open-form');
  await expect(async () => {
    await probe.click();
    await expect(page.getByTestId('form')).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('form')).toBeHidden();
}

const isModal = (dialog: Locator) => dialog.evaluate((el) => el.matches(':modal'));

/** Opens with the keyboard, so the opener has focus in every engine. */
async function openModal(page: Page, opener: string, dialog: string) {
  await page.getByTestId(opener).press('Enter');
  const el = page.getByTestId(dialog);
  await expect.poll(() => isModal(el)).toBe(true);
  return el;
}

/** Until the exit has run, the dialog keeps the page inert. */
const closed = (page: Page) => expect(page.locator('dialog')).toHaveCount(0);

test.beforeEach(async ({ page }) => openFixture(page));

test.describe('inside a modal', () => {
  test('starts on the first control, whatever kind it is', async ({ page }) => {
    await openModal(page, 'open-form', 'form');
    await expect(page.getByTestId('form-first')).toBeFocused();
  });

  test('starts on an editing host, ahead of the text that scrolls around it', async ({ page }) => {
    const note = await openModal(page, 'open-note', 'note');
    await expect(note.locator('[tabindex="0"]')).toHaveCount(1);
    await expect(page.getByTestId('note-text')).toBeFocused();
  });

  test('opens long text at its beginning, unless `autofocus` is further down', async ({ page }) => {
    const agree = await openModal(page, 'open-agree', 'agree');
    const text = agree.locator('[tabindex="0"]');
    await expect(text).toBeFocused();
    expect(await text.evaluate((n) => n.scrollTop)).toBe(0);
    await page.keyboard.press('Tab');
    await expect(agree.getByRole('button', { name: 'Accept' })).toBeFocused();
    await page.keyboard.press('Escape');
    await closed(page);

    const later = await openModal(page, 'open-later', 'later');
    await expect(later.getByRole('button', { name: 'Accept' })).toBeFocused();
    await expect(later.getByRole('button', { name: 'Accept' })).toBeInViewport();
  });

  test('has focus again after it was reopened while it closed', async ({ page }) => {
    const blink = await openModal(page, 'open-blink', 'blink');
    await page.getByTestId('reopen').press('Enter');
    await expect(blink).toHaveAttribute('data-state', 'closed');
    await expect(blink).toHaveAttribute('data-state', 'open');
    await expect(blink.getByRole('button').first()).toBeFocused();
  });

  test('a dialog around it that closes takes it along, which is no cancel', async ({ page }) => {
    await openModal(page, 'open-edit', 'edit');
    const confirm = await openModal(page, 'discard', 'confirm');
    await expect(confirm).toHaveAccessibleDescription('End session');
    await page.getByTestId('end-edit').press('Enter');
    await closed(page);
    await expect(page.getByTestId('open-edit')).toBeFocused();
    await expect(page.getByTestId('dismissals')).toHaveText('');
  });

  test('Tab reaches every control and never the page behind', async ({ page }) => {
    const form = await openModal(page, 'open-form', 'form');
    const reached = new Set<string>();
    for (let i = 0; i < 9; i++) {
      reached.add(
        await form.evaluate((dialog) => {
          const active = document.activeElement as HTMLElement;
          // On the way round, focus is in the browser's own controls.
          if (active === document.body) return 'browser';
          return dialog.contains(active) ? (active.dataset.testid ?? 'dialog') : 'page';
        })
      );
      await page.keyboard.press('Tab');
    }
    expect([...reached]).toEqual(
      expect.arrayContaining(['form-first', 'form-name', 'form-tip', 'form-last'])
    );
    expect(reached).not.toContain('page');
  });

  for (const [opener, dialog] of [
    ['open-terms', 'terms'],
    ['open-drawer', 'drawer']
  ]) {
    test(`the keyboard scrolls overflowing text (${dialog})`, async ({ page }) => {
      const el = await openModal(page, opener, dialog);
      // The role and the name are what a screen reader announces at this stop.
      const body = el.getByRole('group', { name: 'Terms' });
      // The text is for reading there, not for one long announcement on opening.
      await expect(el).toHaveAccessibleDescription('');
      await page.keyboard.press('Tab');
      await expect(body).toBeFocused();
      await page.keyboard.press('End');
      await expect
        .poll(() => body.evaluate((n) => n.scrollHeight - n.clientHeight - n.scrollTop))
        .toBeLessThan(2);
      expect(await body.evaluate((n) => n.scrollTop)).toBeGreaterThan(0);
    });
  }
});

test.describe('focus return', () => {
  test('goes to the trigger of the Popover the dialog was opened from', async ({ page }) => {
    await page.getByTestId('popover').press('Enter');
    await openModal(page, 'popover-form', 'form');
    await page.keyboard.press('Escape');
    await closed(page);
    await expect(page.getByTestId('popover')).toBeFocused();
  });

  test('goes past a dialog that has made room for the next one', async ({ page }) => {
    await openModal(page, 'open-steps', 'step-one');
    await openModal(page, 'next', 'step-two');
    await page.keyboard.press('Escape');
    await closed(page);
    await expect(page.getByTestId('open-steps')).toBeFocused();
  });
});

test.describe('Popover', () => {
  test('a click into a field leaves focus and the scroll position there', async ({ page }) => {
    await page.getByTestId('popover').click();
    await expect(page.getByTestId('popover-content')).toBeVisible();
    await page.getByTestId('far-field').scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    await page.getByTestId('far-field').click();
    await expect(page.getByTestId('popover-content')).toBeHidden();
    await page.keyboard.type('hello');
    await expect(page.getByTestId('far-field')).toHaveValue('hello');
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('a click on plain text gives focus back without scrolling', async ({ page }) => {
    await page.getByTestId('popover').click();
    await page.getByTestId('far-text').scrollIntoViewIfNeeded();
    const scrolled = await page.evaluate(() => window.scrollY);
    await page.getByTestId('far-text').click();
    await expect(page.getByTestId('popover-content')).toBeHidden();
    await expect(page.getByTestId('popover')).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('reports the dismiss that closed it, not the Escape before', async ({ page }) => {
    await page.getByTestId('popover').click();
    await page.getByTestId('inner-popover').click();
    await expect(page.getByTestId('inner-content')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('inner-content')).toBeHidden();
    await expect(page.getByTestId('popover-content')).toBeVisible();
    await page.getByTestId('popover').scrollIntoViewIfNeeded();
    await page.mouse.click(5, 300);
    await expect(page.getByTestId('popover-content')).toBeHidden();
    await expect(page.getByTestId('dismissals')).toHaveText('outside');

    await page.getByTestId('popover').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('dismissals')).toHaveText('outside escape');
  });
});

test.describe('Tooltip', () => {
  test('describes the control, next to the description it already has', async ({ page }) => {
    await expect(page.getByTestId('tip')).toHaveAccessibleDescription(
      'Last saved today. Saves the draft'
    );
  });

  test('stays while the pointer moves onto it, slowly, and goes when it leaves', async ({
    page
  }) => {
    const tip = page.getByRole('tooltip', { name: 'Saves the draft' });
    const trigger = (await page.getByTestId('tip').boundingBox())!;
    await page.getByTestId('tip').hover();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveCSS('opacity', '1');
    const panel = (await tip.boundingBox())!;
    const x = trigger.x + trigger.width / 2;
    // Placed above or below, whichever side has room.
    const from = panel.y < trigger.y ? trigger.y + 2 : trigger.y + trigger.height - 2;
    const to = panel.y + panel.height / 2;
    for (let i = 0; i <= 12; i++) {
      await page.mouse.move(x, from + ((to - from) * i) / 12);
      await page.waitForTimeout(60);
    }
    await page.waitForTimeout(300);
    await expect(tip).toBeVisible();

    await page.mouse.move(5, 400);
    await expect(tip).toBeHidden();
  });

  test('a click on it goes to what lies under it, never to the row around its trigger', async ({
    page
  }) => {
    const clicks = page.getByTestId('clicks');
    const centre = async (el: Locator) => {
      const box = (await el.boundingBox())!;
      return [box.x + box.width / 2, box.y + box.height / 2] as const;
    };
    await page.getByTestId('delete-two').hover();
    const tip = page.getByRole('tooltip', { name: 'Deletes two' });
    await expect(tip).toBeVisible();
    const under = await centre(page.getByTestId('delete-one'));
    const panel = (await tip.boundingBox())!;
    expect(under[1]).toBeGreaterThan(panel.y);
    expect(under[1]).toBeLessThan(panel.y + panel.height);
    await page.mouse.click(...under);
    await expect(clicks).toHaveText('delete one');

    // The tooltip of the row above has the page under it, and no action.
    const first = page.getByRole('tooltip', { name: 'Deletes one' });
    await expect(first).toBeVisible();
    await page.mouse.click(...(await centre(first)));
    await expect(clicks).toHaveText('delete one');
  });

  test('Escape closes one opened by hover, and only that', async ({ page }) => {
    const form = await openModal(page, 'open-form', 'form');
    await page.getByTestId('form-name').focus();
    await page.getByTestId('form-tip').hover();
    const tip = page.getByRole('tooltip', { name: 'Sends the form' });
    await expect(tip).toHaveCSS('opacity', '1');

    await page.keyboard.press('Escape');
    await expect(tip).toBeHidden();
    expect(await isModal(form)).toBe(true);
    await expect(form).toHaveAttribute('data-state', 'open');

    await page.keyboard.press('Escape');
    await closed(page);
  });
});

test('Sidebar: Escape closes the Popover in it first', async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 800 });
  const sidebar = page.getByTestId('sidebar');
  await page.getByTestId('open-sidebar').click();
  await expect(sidebar).toHaveAttribute('data-state', 'open');
  await page.getByTestId('sidebar-popover').click();
  await expect(page.getByTestId('sidebar-popover-content')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('sidebar-popover-content')).toBeHidden();
  await expect(sidebar).toHaveAttribute('data-state', 'open');

  await page.keyboard.press('Escape');
  await expect(sidebar).toHaveAttribute('data-state', 'closed');
});

test.describe('Toaster', () => {
  test('the progress bar goes on where it was when a Dialog opens', async ({ page }) => {
    const elapsed = () =>
      page
        .locator('.blocks-toast-progress-bar')
        .evaluate((bar) => Number(bar.getAnimations()[0].currentTime));
    await page.getByTestId('timed-toast').press('Enter');
    await expect.poll(elapsed).toBeGreaterThan(2000);
    const before = await elapsed();
    await openModal(page, 'open-form', 'form');
    await expect(page.locator('dialog .blocks-toast-progress-bar')).toHaveCount(1);
    expect(await elapsed()).toBeGreaterThanOrEqual(before);
  });

  test('a toast raised from a Dialog is announced, operable and outlives it', async ({ page }) => {
    await openModal(page, 'open-save', 'save');
    await page.getByTestId('save-fails').press('Enter');

    // `getByRole` reads the accessibility rules, and an inert subtree is not in them.
    const toast = page.getByRole('alert');
    await expect(toast).toContainText('Save failed');
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByTestId('retries')).toHaveText('1');
    await expect(page.getByTestId('save')).toHaveAttribute('data-state', 'open');

    const viewport = page.viewportSize()!;
    const box = (await page.locator('[data-toast-id]').boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(viewport.width - 40);
    expect(box.y + box.height).toBeGreaterThan(viewport.height - 40);

    // Until a toast has been out for a moment it counts as unread and stays an
    // alert. Waited for in the page, whose timers run in order.
    await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
    await page.keyboard.press('Escape');
    await closed(page);
    await expect(page.getByText('Save failed')).toBeVisible();
    // Read out once: back on the page it is no alert any more.
    await expect(page.getByRole('alert')).toHaveCount(0);
    // The press on Retry put focus there, and closing the dialog left it.
    await expect(page.getByRole('button', { name: 'Retry' })).toBeFocused();
  });
});
