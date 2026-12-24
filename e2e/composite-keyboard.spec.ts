import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

// Keys and focus of the widgets that hold several controls behind one Tab stop
// or replace the control that was pressed. What a browser does with the focus
// of an element that is disabled or removed, with `autofocus`, and with a press
// of the right button is its own, and jsdom has none of it.

const open = async (page: Page, name: string) => {
  await page.goto(`/test-fixtures/composite-keyboard?case=${name}`, { waitUntil: 'load' });
  await page.waitForSelector('html[data-hydrated]', { timeout: 30_000 });
};

// Safari leaves buttons out of the Tab order unless Option is held.
const tabKey = (browserName: string) =>
  browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const item = (page: Page, name: string) => page.getByRole('menuitem', { name });
const press = async (page: Page, ...keys: string[]) => {
  for (const key of keys) await page.keyboard.press(key);
};
const log = (page: Page) => page.getByTestId('log');

test.describe('Menu', () => {
  test('arrows walk header, items and footer in document order, past what is disabled', async ({
    page
  }) => {
    await open(page, 'menu');
    await button(page, 'Account').focus();
    await press(page, 'Enter');
    await expect(item(page, 'Profile')).toBeFocused();

    await press(page, 'ArrowDown');
    await expect(item(page, 'Team')).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(button(page, 'Sign out')).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(page.getByRole('searchbox')).toBeFocused();
    await press(page, 'ArrowUp');
    await expect(button(page, 'Sign out')).toBeFocused();
    await press(page, 'Home');
    await expect(page.getByRole('searchbox')).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(item(page, 'Profile')).toBeFocused();
    await press(page, 'End', 'Enter');
    await expect(log(page)).toHaveText('open:true Sign out');
  });

  test('a search field in the header keeps its text and caret keys', async ({ page }) => {
    await open(page, 'menu');
    await button(page, 'Account').click();
    const search = page.getByRole('searchbox');
    await search.click();
    await page.keyboard.type('a bc');
    await press(page, 'ArrowLeft', 'ArrowLeft');
    await page.keyboard.type('x');
    await expect(search).toHaveValue('a xbc');
    // Where these two put the caret differs by platform.
    await press(page, 'Home', 'End');
    await expect(search).toBeFocused();

    await press(page, 'Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(button(page, 'Account')).toBeFocused();
  });

  test('Tab closes the menu from an item and from the footer, and goes on from the trigger', async ({
    page,
    browserName
  }) => {
    await open(page, 'menu');
    for (const keys of [['Enter'], ['Enter', 'End']]) {
      await button(page, 'Account').focus();
      await press(page, ...keys, tabKey(browserName));
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(button(page, 'Actions')).toBeFocused();
    }
  });

  test('opens on the header field that has autofocus, and gives the focus back', async ({
    page
  }) => {
    await open(page, 'menu');
    await button(page, 'Search menu').click();
    await expect(page.getByRole('searchbox')).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(item(page, 'Profile')).toBeFocused();
    await press(page, 'Escape');
    await expect(button(page, 'Search menu')).toBeFocused();
  });

  test('a menu of nothing but header and footer opens on its first control', async ({ page }) => {
    await open(page, 'menu');
    await button(page, 'Only controls').focus();
    await press(page, 'Enter');
    await expect(page.getByRole('searchbox')).toBeFocused();
    await press(page, 'ArrowDown');
    await expect(button(page, 'Sign out')).toBeFocused();
  });

  test('ArrowRight opens a submenu and goes in, ArrowLeft and Escape go back one level', async ({
    page
  }) => {
    await open(page, 'menu');
    await button(page, 'Actions').focus();
    await press(page, 'Enter', 'ArrowDown', 'ArrowRight');
    await expect(item(page, 'Mail')).toBeFocused();

    await press(page, 'ArrowUp', 'ArrowRight');
    await expect(item(page, 'Mail')).toBeFocused();

    for (const back of ['ArrowLeft', 'Escape']) {
      await press(page, 'ArrowDown', back);
      await expect(item(page, 'Share')).toBeFocused();
      await expect(item(page, 'Mail')).toHaveCount(0);
      await press(page, 'ArrowRight');
      await expect(item(page, 'Mail')).toBeFocused();
    }

    await press(page, 'Escape', 'Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(button(page, 'Actions')).toBeFocused();
  });

  test('inside a Popover, Escape closes one layer at a time', async ({ page }) => {
    await open(page, 'menu');
    await button(page, 'Filters').click();
    await button(page, 'Inner').focus();
    await press(page, 'Enter', 'ArrowDown', 'ArrowRight');
    await expect(item(page, 'Mail')).toBeFocused();
    await press(page, 'Escape', 'Escape');
    await expect(button(page, 'Inner')).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await press(page, 'Escape');
    await expect(button(page, 'Inner')).toBeHidden();
    await expect(button(page, 'Filters')).toBeFocused();
  });

  test('inside a Dialog, Escape closes one layer at a time and Tab goes on in the dialog', async ({
    page,
    browserName
  }) => {
    await open(page, 'dialog');
    await button(page, 'Edit').click();
    const dialog = page.getByRole('dialog', { name: 'Edit' });
    await button(page, 'Actions').focus();
    await press(page, 'Enter', 'End');
    await expect(button(page, 'Sign out')).toBeFocused();
    await press(page, tabKey(browserName));
    await expect(page.getByTestId('last')).toBeFocused();
    await expect(page.getByRole('menu')).toHaveCount(0);

    await button(page, 'Actions').focus();
    await press(page, 'Enter', 'ArrowDown', 'ArrowRight', 'Escape');
    await expect(item(page, 'Share')).toBeFocused();
    await press(page, 'Escape');
    await expect(button(page, 'Actions')).toBeFocused();
    await expect(dialog).toBeVisible();
    await press(page, 'Escape');
    await expect(dialog).toBeHidden();
  });
});

// The a11y specs scan pages at rest, where neither is open.
test('an open Menu and an open Popover have a name, and the menu holds nothing but rows', async ({
  page
}) => {
  await open(page, 'menu');
  const violations = async () => {
    const rules = ['aria-dialog-name', 'aria-required-children', 'aria-required-parent'];
    const result = await new AxeBuilder({ page }).withRules(rules).analyze();
    return result.violations.map((violation) => violation.id);
  };
  await button(page, 'Account').click();
  await expect(page.getByRole('menu', { name: 'Account' })).toBeVisible();
  expect(await violations()).toEqual([]);
  await press(page, 'Escape');

  await button(page, 'Filters').click();
  await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
  expect(await violations()).toEqual([]);
  await button(page, 'Inner').focus();
  await press(page, 'Enter', 'ArrowDown', 'ArrowRight');
  await expect(page.getByRole('menu', { name: 'Share' })).toBeVisible();
  expect(await violations()).toEqual([]);
});

test('arrows in Tab and SegmentGroup follow the document after an insert and a reorder', async ({
  page
}) => {
  await open(page, 'order');
  await button(page, 'Insert B').click();
  for (const role of ['tab', 'radio'] as const) {
    const at = (name: string) => page.getByRole(role, { name });
    await at('A').focus();
    for (const next of ['B', 'C', 'A']) {
      await press(page, 'ArrowRight');
      await expect(at(next)).toBeFocused();
    }
  }
  await button(page, 'Reverse').click();
  for (const role of ['tab', 'radio'] as const) {
    const at = (name: string) => page.getByRole(role, { name });
    await at('A').focus();
    for (const next of ['C', 'B', 'A']) {
      await press(page, 'ArrowRight');
      await expect(at(next)).toBeFocused();
    }
    await press(page, 'Home');
    await expect(at('C')).toBeFocused();
  }
});

for (const slow of [false, true]) {
  test(`Pagination keeps the focus on the button that was pressed${slow ? ', while it loads too' : ''}`, async ({
    page
  }) => {
    await open(page, 'pagination');
    if (slow) await page.getByRole('checkbox').check();
    const current = page.locator('[aria-current="page"]');
    const steps = [
      { name: 'Last', page: '20', dead: true },
      { name: 'Previous', page: '19', dead: false },
      { name: 'Next', page: '20', dead: true },
      { name: '18', page: '18', dead: false },
      { name: 'First', page: '1', dead: true },
      { name: 'Next', page: '2', dead: false },
      { name: 'Previous', page: '1', dead: true }
    ];
    for (const step of steps) {
      const pressed = page.getByRole('button', { name: step.name, exact: true });
      await pressed.focus();
      await press(page, 'Enter');
      await expect(current).toHaveText(step.page);
      await expect(pressed).toBeFocused();
      if (slow) {
        await expect(pressed).toHaveAttribute('aria-disabled', 'true');
        await press(page, 'Enter');
        await expect(current).toBeEnabled();
        await expect(pressed).toBeFocused();
      }
      await expect(pressed).toHaveAttribute('aria-disabled', String(step.dead));
      if (step.dead) {
        await press(page, 'Enter', ' ');
        await expect(current).toHaveText(step.page);
      }
    }
    await expect(log(page)).toHaveText(steps.map((step) => `page:${step.page}`).join(' '));
    await page.getByTestId('after').focus();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
  });
}

test('Stepper keeps the focus on the step that was pressed', async ({ page, browserName }) => {
  await open(page, 'stepper');
  const step = (name: string) => page.getByRole('button', { name });
  await step('Address').focus();
  await press(page, 'Enter');
  await expect(log(page)).toHaveText('step:1');
  const focused = page.locator(':focus');
  await expect(focused).toContainText('Address');

  await press(page, 'Enter', ' ');
  await expect(log(page)).toHaveText('step:1');
  await press(page, tabKey(browserName));
  await expect(step('Payment')).toBeFocused();
  await press(page, 'Enter');
  await expect(log(page)).toHaveText('step:1 step:2');
  await expect(focused).toContainText('Payment');
});

test('SplitPane moves with the primary button only', async ({ page }) => {
  await open(page, 'split');
  const divider = page.getByRole('separator');
  const drag = async (which: 'left' | 'right' | 'middle') => {
    const box = await divider.boundingBox();
    if (!box) throw new Error('no divider');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: which });
    await page.mouse.move(box.x + 100, box.y + box.height / 2, { steps: 4 });
    await page.mouse.up({ button: which });
  };
  await drag('right');
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await drag('middle');
  await expect(divider).toHaveAttribute('aria-valuenow', '50');
  await drag('left');
  await expect(divider).not.toHaveAttribute('aria-valuenow', '50');
});

for (const kind of ['combobox', 'select', 'custom']) {
  test(`autofocus on a ${kind} focuses the control, in a Dialog and on its own, and opens no list`, async ({
    page
  }) => {
    await open(page, `autofocus-${kind}`);
    await page.getByTestId('mount').click();
    const field = page.getByRole('combobox', { name: 'Fruit' });
    await expect(field).toBeFocused();
    await expect(page.getByRole('option')).toHaveCount(0);

    await button(page, 'Edit').click();
    const dialog = page.getByRole('dialog', { name: 'Edit' });
    await expect(dialog.getByRole('combobox', { name: 'Fruit' })).toBeFocused();
    await expect(page.getByRole('option')).toHaveCount(0);

    await press(page, 'ArrowDown');
    await expect(dialog.getByRole('option')).toHaveCount(2);
    await press(page, 'Escape');
    await expect(dialog).toBeVisible();
  });
}
