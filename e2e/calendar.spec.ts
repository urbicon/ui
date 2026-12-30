import { inflateSync } from 'node:zlib';
import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page, test } from '@playwright/test';

/**
 * Calendar interactions in a real browser (e2e/test-fixtures/calendar): month
 * navigation incl. the onMonthChange contract, day selection through the
 * bound value, roving keyboard navigation on the month grid, view switching
 * through bind:view, the hover event-popover → onEventClick path, and
 * min/max bounds disabling both nav directions. The fixture is anchored to a
 * FIXED June 2026 (never the wall clock) with `locale="en-US"`, so every
 * selector and label here is deterministic. No snapshots — Linux-CI-safe.
 */

const FIXTURE_URL = '/test-fixtures/calendar';

async function setupPage(page: Page) {
  page.on('pageerror', (err) => {
    throw new Error(`Uncaught page error: ${err.message}`);
  });
  await page.goto(FIXTURE_URL, { waitUntil: 'load' });
  await page.waitForSelector('[data-testid="calendar-fixtures"]', { timeout: 30_000 });
  await page.waitForSelector('html[data-hydrated]', { timeout: 30_000 });
}

const main = (page: Page) => page.getByTestId('cal-main');
const day = (page: Page, date: string) => main(page).locator(`[data-date="${date}"]`);
const probe = (page: Page, id: string) => page.getByTestId(id);

test.describe('Calendar interactions', () => {
  test('month navigation: next / previous update the grid and report onMonthChange', async ({
    page
  }) => {
    await setupPage(page);
    const m = main(page);

    await expect(m.getByRole('status')).toHaveText('June 2026');

    await m.getByRole('button', { name: 'Next month' }).click();
    await expect(m.getByRole('status')).toHaveText('July 2026');
    // 0-based month payload (getMonth()): July = 6.
    await expect(probe(page, 'cal-month')).toHaveText('6-2026');
    await expect(day(page, '2026-07-15')).toBeVisible();

    await m.getByRole('button', { name: 'Previous month' }).click();
    await expect(m.getByRole('status')).toHaveText('June 2026');
    await expect(probe(page, 'cal-month')).toHaveText('5-2026');
  });

  test('clicking a day selects it: aria-selected + bound value', async ({ page }) => {
    await setupPage(page);

    await expect(probe(page, 'cal-selected')).toHaveText('none');
    await day(page, '2026-06-18').click();

    await expect(day(page, '2026-06-18')).toHaveAttribute('aria-selected', 'true');
    await expect(probe(page, 'cal-selected')).toHaveText('2026-06-18');
  });

  test('keyboard: arrows rove the grid, Enter selects the focused day', async ({ page }) => {
    await setupPage(page);

    await day(page, '2026-06-15').click();
    await expect(day(page, '2026-06-15')).toHaveAttribute('aria-selected', 'true');

    // ArrowRight +1 day, ArrowDown +7 days — focus moves, selection stays put.
    await page.keyboard.press('ArrowRight');
    await expect(day(page, '2026-06-16')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(day(page, '2026-06-23')).toBeFocused();
    await expect(day(page, '2026-06-15')).toHaveAttribute('aria-selected', 'true');

    await page.keyboard.press('Enter');
    await expect(day(page, '2026-06-23')).toHaveAttribute('aria-selected', 'true');
    await expect(probe(page, 'cal-selected')).toHaveText('2026-06-23');
  });

  test('view switcher round-trips through bind:view', async ({ page }) => {
    await setupPage(page);
    const m = main(page);

    await expect(probe(page, 'cal-view')).toHaveText('month');

    await m.getByRole('radio', { name: 'Week' }).click();
    await expect(probe(page, 'cal-view')).toHaveText('week');

    await m.getByRole('radio', { name: 'Day' }).click();
    await expect(probe(page, 'cal-view')).toHaveText('day');

    await m.getByRole('radio', { name: 'Month' }).click();
    await expect(probe(page, 'cal-view')).toHaveText('month');
    await expect(m.getByRole('status')).toHaveText('June 2026');
  });

  test('hovering an event day opens the popover; clicking an event fires onEventClick', async ({
    page
  }) => {
    await setupPage(page);

    await expect(probe(page, 'cal-event-clicked')).toHaveText('none');

    // 2026-06-24 carries two events — the popover lists both; click one.
    await day(page, '2026-06-24').hover();
    const eventButton = page.getByRole('button', { name: /Release v7/ });
    await eventButton.click();

    await expect(probe(page, 'cal-event-clicked')).toHaveText('Release v7');
  });

  test('min/max bounds disable both nav directions on a one-month window', async ({ page }) => {
    await setupPage(page);
    const bounded = page.getByTestId('cal-bounded');

    await expect(bounded.getByRole('status')).toHaveText('June 2026');
    await expect(bounded.getByRole('button', { name: 'Previous month' })).toBeDisabled();
    await expect(bounded.getByRole('button', { name: 'Next month' })).toBeDisabled();
  });
});

/**
 * A day `isDateDisabled` closes is still a cell the grid's keys land on (the
 * ARIA grid pattern): a browser will not focus a `<button disabled>`, so the
 * day carries `aria-disabled` alone. The unit suite sends its keys to the grid
 * and reads the controller, not where DOM focus went. The fixture closes every
 * weekend.
 */
test.describe('Calendar: disabled days stay in the keyboard path', () => {
  const weekends = (page: Page) => page.getByTestId('cal-weekends');
  const weekendDay = (page: Page, date: string) => weekends(page).locator(`[data-date="${date}"]`);

  test('arrows cross a disabled weekend', async ({ page }) => {
    await setupPage(page);
    await expect(weekendDay(page, '2026-06-06')).toHaveAttribute('aria-disabled', 'true');

    await weekendDay(page, '2026-06-05').focus();
    for (const date of ['2026-06-06', '2026-06-07', '2026-06-08']) {
      await page.keyboard.press('ArrowRight');
      await expect(weekendDay(page, date)).toBeFocused();
    }
  });

  test('PageDown in a DatePicker lands on a disabled day of the next month', async ({ page }) => {
    await setupPage(page);
    const trigger = page
      .getByTestId('cal-picker-weekends')
      .getByRole('button', { name: 'Open calendar' });
    await trigger.click();
    const panel = page.locator(`[id="${await trigger.getAttribute('aria-controls')}"]`);
    const pickerDay = (date: string) => panel.locator(`[data-date="${date}"]`);

    await pickerDay('2026-06-04').focus();
    await page.keyboard.press('PageDown');
    await expect(pickerDay('2026-07-04')).toBeFocused();
    await expect(pickerDay('2026-07-04')).toHaveAttribute('aria-disabled', 'true');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  });

  test('a disabled day opens its event popover on keyboard focus', async ({ page }) => {
    await setupPage(page);

    await weekendDay(page, '2026-06-06').focus();
    await page.keyboard.press('ArrowRight');
    await expect(weekendDay(page, '2026-06-07')).toBeFocused();
    await expect(page.getByRole('button', { name: /Closed for inventory/ })).toBeVisible();
  });

  test('a range preview reaches a disabled day, which still ends no range', async ({ page }) => {
    await setupPage(page);
    const range = page.getByTestId('cal-weekends-range');

    await weekendDay(page, '2026-06-03').click();
    await expect(range).toHaveText('2026-06-03..2026-06-03');
    await weekendDay(page, '2026-06-06').hover();
    await expect(weekendDay(page, '2026-06-05')).toHaveAttribute('data-state', 'previewRange');

    // Playwright will not click an `aria-disabled` element unless forced; the
    // browser itself delivers the click.
    await weekendDay(page, '2026-06-06').click({ force: true });
    await expect(range).toHaveText('2026-06-03..2026-06-03');
    await expect(weekendDay(page, '2026-06-06')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(range).toHaveText('2026-06-03..2026-06-03');
  });
});

test('an animated month change keeps the focus on the day the arrow moved to', async ({ page }) => {
  await setupPage(page);

  // The June grid shows 1 July as a spill day; the July grid as a day of its own.
  await day(page, '2026-06-30').focus();
  await page.keyboard.press('ArrowRight');
  await expect(main(page).getByRole('status')).toHaveText('July 2026');
  await expect(day(page, '2026-07-01').and(page.locator('[data-state="default"]'))).toBeFocused();
  // One match left: the outgoing grid has slid out of the DOM.
  await expect(day(page, '2026-07-01')).toHaveCount(1);
  await expect(day(page, '2026-07-01')).toBeFocused();
});

test('Planner: an animated month change keeps the focus on the day the arrow moved to', async ({
  page
}) => {
  await setupPage(page);
  const cell = (date: string) => page.getByTestId('planner-month').locator(`[data-date="${date}"]`);

  // The March grid shows 1 April as a spill day; the April grid as a day of its own.
  await cell('2026-03-31').focus();
  await page.keyboard.press('ArrowRight');
  await expect(cell('2026-04-01')).toHaveCount(1);
  await expect(cell('2026-04-01')).toBeFocused();
});

/**
 * A day of the neighbouring month (a spill day) answers a pointer through its
 * click alone: focusing it turns the month, and a press that focused it would
 * replace the day under the pointer before the click. The keys still turn the
 * month through focus (the tests above).
 */
test.describe('Calendar: a click on a spill day', () => {
  test('an enabled one selects its date and turns to its month', async ({ page }) => {
    await setupPage(page);
    await expect(day(page, '2026-07-01')).toHaveAttribute('data-state', 'outsideMonth');

    await day(page, '2026-07-01').click();
    await expect(probe(page, 'cal-selected')).toHaveText('2026-07-01');
    await expect(main(page).getByRole('status')).toHaveText('July 2026');
    await expect(probe(page, 'cal-month')).toHaveText('6-2026');
    await expect(day(page, '2026-07-01')).toHaveCount(1);
    await expect(day(page, '2026-07-01')).toHaveAttribute('aria-selected', 'true');
    await expect(day(page, '2026-07-01')).toBeFocused();
  });

  test('a disabled one changes nothing', async ({ page }) => {
    await setupPage(page);
    const weekends = page.getByTestId('cal-weekends');
    const weekendDay = (date: string) => weekends.locator(`[data-date="${date}"]`);
    // 4 July 2026, a Saturday, sits in the June grid's last row.
    await expect(weekendDay('2026-07-04')).toHaveAttribute('aria-disabled', 'true');
    await weekendDay('2026-06-05').focus();

    await weekendDay('2026-07-04').click({ force: true });
    await expect(weekendDay('2026-06-05')).toBeFocused();
    await expect(weekends.getByRole('status')).toHaveText('June 2026');
    await expect(page.getByTestId('cal-weekends-month')).toHaveText('none');
    await expect(page.getByTestId('cal-weekends-range')).toHaveText('none');
  });
});

/**
 * Accessibility of every Calendar view in a real browser (#208), on the
 * fixture's `cal-a11y` section. The docs-page scan (a11y.spec.ts) sees only the
 * views its demos render, in light mode, on the Rooms skin; this covers the
 * mini calendar it never renders, every variant, and dark mode and the bare
 * library skin as well.
 */
const A11Y = '[data-testid="cal-a11y"]';
const MONTHS = '[data-testid^="cal-a11y-month-"]';

async function setupScheme(page: Page, scheme: 'light' | 'dark', skin: 'rooms' | 'library') {
  // Before navigation, so the first paint already resolves light-dark() and
  // the skin: only `emulateMedia` reaches the page's media queries.
  await page.emulateMedia({ colorScheme: scheme });
  if (skin === 'library') {
    await page.addInitScript(() => localStorage.setItem('urbicon-docs-theme', 'library'));
  }
  await setupPage(page);
  // Positive controls: a test that measured the wrong mode or skin would pass
  // for the wrong reason.
  expect(await page.evaluate(() => matchMedia('(prefers-color-scheme: dark)').matches)).toBe(
    scheme === 'dark'
  );
  expect(await page.evaluate(() => document.documentElement.classList.contains('docs-rooms'))).toBe(
    skin === 'rooms'
  );
}

/**
 * axe's contrast ratio for every text node of `include`: passed, failed, or
 * left incomplete — axe files some low-contrast nodes under incomplete, and a
 * node it could not measure counts as 0, so neither reads as a pass.
 */
async function contrastRatios(page: Page, include: string): Promise<number[]> {
  const results = await new AxeBuilder({ page })
    .include(include)
    .withRules(['color-contrast'])
    .analyze();
  return [...results.passes, ...results.violations, ...results.incomplete]
    .filter((r) => r.id === 'color-contrast')
    .flatMap((r) => r.nodes)
    .map((n) => (n.any[0]?.data as { contrastRatio?: number } | undefined)?.contrastRatio ?? 0);
}

test.describe('Calendar accessibility (#208)', () => {
  test('every grid owns only rows and every row only cells', async ({ page }) => {
    await setupPage(page);

    // Three month grids, the year grid, the mini calendar's grid and the
    // custom-cell month; the week view is a group, not a grid.
    await expect(page.locator(`${A11Y} [role="grid"]`)).toHaveCount(6);
    await expect(page.locator(`${A11Y} [role="group"][aria-label="Week view"]`)).toHaveCount(1);
    // The month grids carry the clickable multi-day bars this is about.
    await expect(page.locator(`${MONTHS} button[aria-colspan]`).first()).toBeVisible();

    const results = await new AxeBuilder({ page })
      .include(A11Y)
      .withRules(['aria-required-children', 'aria-required-parent', 'aria-allowed-role'])
      .analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)
    ).toEqual([]);
    // The rule ran on something: an empty pass list means the scan saw no grid.
    const judged = results.passes.find((r) => r.id === 'aria-required-children')?.nodes ?? [];
    expect(judged.length).toBeGreaterThan(5);
  });

  test('Enter on an event bar or an all-day item opens the event, not the day', async ({
    page
  }) => {
    await setupPage(page);
    const clicked = page.getByTestId('cal-a11y-clicked');
    await expect(clicked).toHaveText('none');

    // The month grid's own keys must not swallow a bar's activation.
    await page
      .getByTestId('cal-a11y-month-default')
      .locator('button[aria-colspan][title="Offsite"]')
      .focus();
    await page.keyboard.press('Enter');
    await expect(clicked).toHaveText('Offsite');

    // Nor the week view's, an all-day item's (Trip shows on two of its days).
    await page.getByTestId('cal-a11y-week').locator('button[title="Trip"]').first().focus();
    await page.keyboard.press('Enter');
    await expect(clicked).toHaveText('Trip');
  });

  test('day popover: keyboard focus can stay in it, and is never dropped to the page', async ({
    page
  }) => {
    await setupPage(page);
    const event = page.getByRole('button', { name: /Release v7/ });

    // Tab from the day into its popover and dwell: it used to close 150 ms after
    // the day lost focus and take the focused event with it.
    await day(page, '2026-06-24').focus();
    await page.keyboard.press('Tab');
    await expect(event).toBeFocused();
    await page.waitForTimeout(400);
    await expect(event).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(probe(page, 'cal-event-clicked')).toHaveText('Release v7');
    await page.waitForTimeout(400);
    await expect(event).toBeFocused();

    // When the pointer closes it with focus inside, focus goes back to the day.
    await event.hover();
    await page.mouse.move(0, 0);
    await expect(day(page, '2026-06-24')).toBeFocused();
    await expect(event).toHaveCount(0);
  });

  test('day popover: an outside click closes it without pulling focus to the day', async ({
    page
  }) => {
    await setupPage(page);

    await day(page, '2026-06-24').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /Release v7/ })).toBeFocused();
    await page.getByRole('heading', { name: 'Calendar fixtures' }).click();
    await expect(page.getByRole('button', { name: /Release v7/ })).toHaveCount(0);
    await page.waitForTimeout(400);
    await expect(day(page, '2026-06-24')).not.toBeFocused();
  });

  test('mini calendar: arrows move focus between days', async ({ page }) => {
    await setupPage(page);
    const mini = (iso: string) =>
      page.getByTestId('cal-a11y-week').locator(`[data-mini-date="${iso}"]`);

    await mini('2026-06-10').focus();
    await page.keyboard.press('ArrowRight');
    await expect(mini('2026-06-11')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(mini('2026-06-18')).toBeFocused();
  });

  for (const scheme of ['light', 'dark'] as const) {
    for (const skin of ['rooms', 'library'] as const) {
      test(`${scheme} · ${skin}: dimmed calendar text clears AA, still subdued`, async ({
        page
      }) => {
        await setupScheme(page, scheme, skin);

        const outside = await contrastRatios(page, `${MONTHS} [data-state="outsideMonth"]`);
        const weekNumbers = await contrastRatios(page, `${MONTHS} [role="rowheader"]`);
        const inMonth = await contrastRatios(page, `${MONTHS} [data-state="default"]`);
        // The ghost variant's weekday names are the lightest of the three.
        const ghostWeekdays = await contrastRatios(
          page,
          '[data-testid="cal-a11y-month-ghost"] [role="columnheader"]'
        );
        expect(ghostWeekdays.length).toBeGreaterThanOrEqual(7);
        expect(Math.min(...ghostWeekdays)).toBeGreaterThanOrEqual(4.5);

        // Three month grids, each with spill days and week numbers.
        expect(outside.length).toBeGreaterThanOrEqual(9);
        expect(weekNumbers.length).toBeGreaterThanOrEqual(15);
        expect(Math.min(...outside)).toBeGreaterThanOrEqual(4.5);
        expect(Math.min(...weekNumbers)).toBeGreaterThanOrEqual(4.5);
        // Subdued: every outside day reads lighter than every ordinary day.
        expect(Math.max(...outside)).toBeLessThan(Math.min(...inMonth));

        // The mini calendar's June grid and the days it spills into.
        const mini = '[data-testid="cal-a11y-week"]';
        const miniOutside = await contrastRatios(
          page,
          `${mini} [data-mini-date^="2026-05"], ${mini} [data-mini-date^="2026-07"]`
        );
        const miniInMonth = await contrastRatios(page, `${mini} [data-mini-date^="2026-06"]`);
        expect(miniOutside.length).toBeGreaterThanOrEqual(5);
        expect(Math.min(...miniOutside)).toBeGreaterThanOrEqual(4.5);
        expect(Math.max(...miniOutside)).toBeLessThan(Math.min(...miniInMonth));
      });

      test(`${scheme} · ${skin}: event labels clear AA on their fills`, async ({ page }) => {
        await setupScheme(page, scheme, skin);

        // Month bars on a consumer colour (#8b5cf6) and on the library's own
        // fill in every variant, and the week view's all-day items.
        const labels = await contrastRatios(
          page,
          `${MONTHS} [aria-colspan], [data-testid="cal-a11y-week"] button[title]`
        );
        expect(labels.length).toBeGreaterThanOrEqual(8);
        expect(Math.min(...labels)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

// The box and pointer maths of dragging. That the views name their days, and what
// a move does to a longer event, is in Calendar.eventDrag.svelte.test.ts.
test.describe('Calendar: dragging an event', () => {
  interface Point {
    x: number;
    y: number;
  }
  const cal = (page: Page) => page.getByTestId('cal-drag');
  const times = (page: Page, id: 'd1' | 'd2') => page.getByTestId(`cal-drag-${id}`);
  const event = (page: Page, title: string) => cal(page).getByRole('button', { name: title });
  const dropTarget = (page: Page, date: string, within = '') =>
    cal(page).locator(`${within}[data-drop-target="${date}"]`);
  const HOURS = '[data-day-column]';

  async function show(page: Page, view: 'Week' | 'Day' | 'Agenda') {
    // The hours open at the time of day. Around noon they stop a few px short of
    // their end, and a finger that starts on them scrolls no further than that.
    await page.clock.setFixedTime('2026-01-15T09:00:00');
    await setupPage(page);
    if (view !== 'Week') await cal(page).getByRole('radio', { name: view }).click();
    // A box measured while the page still moves is somewhere else: a late font
    // shifts it, and it scrolls smoothly.
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    await cal(page).evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  }

  /** The middle of a box, `down` px below. */
  async function middle(locator: Locator, down = 0): Promise<Point> {
    const box = await locator.boundingBox();
    if (!box) throw new Error('The element has no box.');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 + down };
  }

  /** What an hour measures in the grid, which shows ten of them. */
  async function hourHeight(page: Page): Promise<number> {
    const box = await cal(page).locator(HOURS).first().boundingBox();
    return (box?.height ?? 0) / 10;
  }

  async function drag(page: Page, from: Point, to: Point) {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();
  }

  test('week: another column is another day, further down is later', async ({ page }) => {
    await show(page, 'Week');
    const hour = await hourHeight(page);
    const from = await middle(event(page, 'Review'));
    const friday = await middle(dropTarget(page, '2026-06-19', HOURS));

    await drag(page, from, { x: friday.x, y: from.y + 1.5 * hour });
    await expect(times(page, 'd1')).toHaveText('2026-06-19 11:30 – 2026-06-19 12:30');

    // It is drawn where it was dropped, and can be picked up again there.
    const there = await middle(event(page, 'Review'));
    expect(Math.abs(there.y - (from.y + 1.5 * hour))).toBeLessThan(2);
    await drag(page, there, { x: there.x, y: there.y - 0.25 * hour });
    await expect(times(page, 'd1')).toHaveText('2026-06-19 11:15 – 2026-06-19 12:15');
  });

  test('week: the label says the time, and a move is no click and no swipe', async ({ page }) => {
    await show(page, 'Week');
    const hour = await hourHeight(page);
    const from = await middle(event(page, 'Review'));
    const monday = await middle(dropTarget(page, '2026-06-15', HOURS));

    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(monday.x, from.y + hour, { steps: 8 });
    const label = page.getByText('11:00 AM Review');
    await expect(label).toBeVisible();
    // Above a dialog that the calendar may be in.
    expect(await label.evaluate((el) => el.matches(':popover-open'))).toBe(true);
    await page.mouse.up();
    await expect(page.getByText('11:00 AM Review')).toHaveCount(0);
    await expect(times(page, 'd1')).toHaveText('2026-06-15 11:00 – 2026-06-15 12:00');

    // Within the event's own box, where the browser does send a click.
    const start = await middle(event(page, 'Review'), -hour / 4);
    await drag(page, start, { x: start.x, y: start.y + hour / 2 });
    await expect(times(page, 'd1')).toHaveText('2026-06-15 11:30 – 2026-06-15 12:30');
    await expect(page.getByTestId('cal-drag-clicks')).toHaveText('0');
    await expect(page.getByTestId('cal-drag-navigated')).toHaveText('0');

    await event(page, 'Review').click();
    await expect(page.getByTestId('cal-drag-clicks')).toHaveText('1');
  });

  test('week: the day an all-day event is picked up on lands where it is dropped', async ({
    page
  }) => {
    await show(page, 'Week');
    // Monday to Wednesday: Tuesday goes to Thursday.
    await drag(
      page,
      await middle(event(page, 'Fair').nth(1)),
      await middle(dropTarget(page, '2026-06-18', HOURS))
    );
    await expect(times(page, 'd2')).toHaveText('2026-06-17 00:00 – 2026-06-19 00:00');
  });

  test('day: another time, and another day in the mini calendar', async ({ page }) => {
    await show(page, 'Day');
    const hour = await hourHeight(page);
    const from = await middle(event(page, 'Review'));
    await drag(page, from, { x: from.x, y: from.y + 2 * hour });
    await expect(times(page, 'd1')).toHaveText('2026-06-17 12:00 – 2026-06-17 13:00');

    await drag(
      page,
      await middle(event(page, 'Review')),
      await middle(dropTarget(page, '2026-06-26', '[data-mini-date]'))
    );
    await expect(times(page, 'd1')).toHaveText('2026-06-26 12:00 – 2026-06-26 13:00');
  });

  test('agenda: a drop on the group of another day', async ({ page }) => {
    await show(page, 'Agenda');
    // From Wednesday on: the last day of the fair and the review.
    await drag(
      page,
      await middle(event(page, 'Review')),
      await middle(dropTarget(page, '2026-06-22', '[data-mini-date]'))
    );
    await expect(times(page, 'd1')).toHaveText('2026-06-22 10:00 – 2026-06-22 11:00');
    await drag(
      page,
      await middle(event(page, 'Fair')),
      await middle(dropTarget(page, '2026-06-22', 'section'))
    );
    await expect(times(page, 'd2')).toHaveText('2026-06-20 00:00 – 2026-06-22 00:00');
  });

  test('the lower edge changes the end, and a click on it nothing', async ({ page }) => {
    await show(page, 'Week');
    const hour = await hourHeight(page);
    const edge = await middle(event(page, 'Review').locator('.cursor-row-resize'));
    await page.mouse.click(edge.x, edge.y);
    await expect(times(page, 'd1')).toHaveText('2026-06-17 10:00 – 2026-06-17 11:00');

    const clicks = await page.getByTestId('cal-drag-clicks').textContent();
    await drag(page, edge, { x: edge.x, y: edge.y + 1.25 * hour });
    await expect(times(page, 'd1')).toHaveText('2026-06-17 10:00 – 2026-06-17 12:15');
    const box = await event(page, 'Review').boundingBox();
    expect(Math.abs((box?.height ?? 0) - 2.25 * hour)).toBeLessThan(2);
    await expect(page.getByTestId('cal-drag-clicks')).toHaveText(clicks ?? '');
  });

  test('week: a resize after a move turns no page', async ({ page }) => {
    await show(page, 'Week');
    const hour = await hourHeight(page);
    const from = await middle(event(page, 'Review'));
    const friday = await middle(dropTarget(page, '2026-06-19', HOURS));
    await drag(page, from, { x: friday.x, y: from.y });
    await expect(times(page, 'd1')).toHaveText('2026-06-19 10:00 – 2026-06-19 11:00');

    const edge = await middle(event(page, 'Review').locator('.cursor-row-resize'));
    await drag(page, edge, { x: edge.x, y: edge.y + hour });
    await expect(times(page, 'd1')).toHaveText('2026-06-19 10:00 – 2026-06-19 12:00');
    await expect(page.getByTestId('cal-drag-navigated')).toHaveText('0');
  });

  test('the hours stand at their lines, also where a click creates an event', async ({ page }) => {
    await show(page, 'Week');
    const line = await cal(page).locator(HOURS).first().getByLabel('17:00').boundingBox();
    const label = await cal(page).getByText('17:00', { exact: true }).boundingBox();
    expect(Math.abs((line?.y ?? 0) - (label?.y ?? 99))).toBeLessThan(10);
  });

  /** A finger that goes from one point to another, after a rest of so many ms. */
  async function finger(page: Page) {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
    return async (a: Point, b: Point, rest = 0) => {
      await touch('touchStart', [a]);
      if (rest) await page.waitForTimeout(rest);
      for (let i = 1; i <= 8; i++) {
        const x = a.x + ((b.x - a.x) * i) / 8;
        const y = a.y + ((b.y - a.y) * i) / 8;
        await touch('touchMove', [{ x, y }]);
      }
      await touch('touchEnd', []);
    };
  }

  test('a finger scrolls the page from an event, and drags it after a rest', async ({
    page,
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'Real touch input goes through CDP.');
    await show(page, 'Week');
    const swipe = await finger(page);
    // The page, and the hours in their own box.
    const scrolled = () =>
      cal(page)
        .locator(HOURS)
        .first()
        .evaluate((column) => window.scrollY + (column.parentElement?.scrollTop ?? 0));

    const hour = await hourHeight(page);
    const from = await middle(event(page, 'Review'));
    const before = await scrolled();
    await swipe(from, { x: from.x, y: from.y - 2 * hour });
    await expect.poll(scrolled).toBeGreaterThan(before + hour);
    await expect(times(page, 'd1')).toHaveText('2026-06-17 10:00 – 2026-06-17 11:00');

    // Back to where it was, and at rest: a box on the way is somewhere else.
    await show(page, 'Week');
    const start = await middle(event(page, 'Review'));
    const still = await scrolled();
    await swipe(start, { x: start.x, y: start.y + 2 * hour }, 600);
    await expect(times(page, 'd1')).toHaveText('2026-06-17 12:00 – 2026-06-17 13:00');
    expect(await scrolled()).toBe(still);
    await expect(page.getByTestId('cal-drag-clicks')).toHaveText('0');
    await expect(page.getByTestId('cal-drag-navigated')).toHaveText('0');
  });

  test('a finger turns the page from the hours and from the strip above', async ({
    page,
    browserName
  }) => {
    test.skip(browserName !== 'chromium', 'Real touch input goes through CDP.');
    const swipe = await finger(page);
    for (const [view, title] of [
      ['Week', 'Review'],
      ['Week', 'Fair'],
      ['Day', 'Review']
    ] as const) {
      await show(page, view);
      // Beside the mini calendar the week overflows, and the swipe would pan it.
      await cal(page).evaluate((el) => {
        el.style.maxWidth = 'none';
      });
      await expect(cal(page).locator(HOURS).first().locator('..')).toHaveCSS(
        'touch-action',
        'pan-y'
      );
      const turned = page.getByTestId('cal-drag-navigated');
      // The change of view counts as well.
      const before = Number(await turned.textContent());
      const from = await middle(event(page, title).first());
      await swipe(from, { x: from.x - 150, y: from.y });
      await expect(turned).toHaveText(String(before + 1));
    }
    await expect(times(page, 'd1')).toHaveText('2026-06-17 10:00 – 2026-06-17 11:00');
  });

  test('a day full of events above the hours leaves room for them', async ({ page }) => {
    await show(page, 'Week');
    const band = event(page, 'Fair').first();
    await band.evaluate((el) => {
      for (let i = 0; i < 25; i++) el.after(el.cloneNode(true));
    });
    const column = cal(page).locator(HOURS).first();
    const [free, port] = await column.evaluate((el) => {
      const grid = el.parentElement as HTMLElement;
      return [grid.clientHeight - (el as HTMLElement).offsetTop, grid.clientHeight];
    });
    expect(free).toBeGreaterThan(port / 2);
    // The last one can still be reached.
    await event(page, 'Fair').nth(25).focus();
    await expect(event(page, 'Fair').nth(25)).toBeInViewport();
    // A class from `slotClasses` beats the library's own height.
    await page.addStyleTag({ content: '@layer utilities { .own { max-height: 40px } }' });
    const strip = cal(page).locator('[data-head-cell] > div').first();
    await expect(strip).toHaveCSS('max-height', '128px');
    await strip.evaluate((el) => el.classList.add('own'));
    await expect(strip).toHaveCSS('max-height', '40px');
  });
});

test('a printed week has all of its hours and days', async ({ page }) => {
  await page.setViewportSize({ width: 794, height: 1123 });
  await setupPage(page);
  const grid = page.getByTestId('cal-a11y-week').getByRole('group', { name: /week/i });
  const hidden = () =>
    grid
      .locator('[data-day-column]')
      .first()
      .evaluate((column) => {
        const box = column.parentElement as HTMLElement;
        return [box.scrollWidth - box.clientWidth, box.scrollHeight - box.clientHeight];
      });
  expect(Math.min(...(await hidden()))).toBeGreaterThan(0);
  await page.emulateMedia({ media: 'print' });
  expect(Math.max(...(await hidden()))).toBeLessThanOrEqual(1);
});

/** How many boxes of this colour are painted in the PDF. */
function painted(pdf: Buffer, [r, g, b]: number[]): number {
  const text = pdf.toString('latin1');
  let boxes = 0;
  for (const { index, 0: head } of text.matchAll(/stream\r?\n/g)) {
    const from = index + head.length;
    let content: string;
    try {
      content = inflateSync(pdf.subarray(from, text.indexOf('endstream', from))).toString('latin1');
    } catch {
      continue; // A font or an image.
    }
    for (const fill of content.matchAll(/([\d.]+) ([\d.]+) ([\d.]+) rg/g)) {
      const [x, y, z] = fill.slice(1).map(Number);
      if (Math.max(Math.abs(x - r), Math.abs(y - g), Math.abs(z - b)) < 0.01) boxes += 1;
    }
  }
  return boxes;
}

test('a week that goes on over the page break prints the events before it', async ({
  page,
  browserName
}) => {
  test.skip(browserName !== 'chromium', 'Only Chromium prints to PDF here.');
  await setupPage(page);
  // The first page ends below the review at 10:00.
  await page.addStyleTag({
    content: `@media print {
      section:not([data-testid="cal-drag"]) { display: none }
      [data-testid="cal-drag"] { margin-top: 600px }
    }`
  });
  const events = page
    .getByTestId('cal-drag')
    .locator('button[title="Review"], button[title="Fair"]');
  await expect(events).toHaveCount(4);
  const colour = await events.first().evaluate((el) => {
    const context = document.createElement('canvas').getContext('2d') as CanvasRenderingContext2D;
    context.fillStyle = getComputedStyle(el).backgroundColor;
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((value) => value / 255);
  });
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect(painted(pdf, colour)).toBe(4);
});
