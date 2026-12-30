import { expect, test } from '@playwright/test';

// What fits on a lane follows from measured widths, and jsdom measures nothing.
const URL = '/test-fixtures/timeline-scale';
const AXIS = '[data-testid="stage"] [aria-hidden="true"]';

test('the layout settles once its labels are measured', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.ResizeObserver;
    const count = { observers: 0, loops: 0 };
    Object.assign(window, { count });
    window.ResizeObserver = class extends Native {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        count.observers++;
      }
    };
    window.addEventListener('error', ({ message }) => {
      if (/ResizeObserver loop/.test(message)) count.loops++;
    });
  });
  const counted = () =>
    page.evaluate(() => ({
      ...(window as unknown as { count: { observers: number; loops: number } }).count
    }));

  await page.setViewportSize({ width: 900, height: 700 });
  await page.goto(URL);
  await page.waitForSelector('html[data-hydrated]');
  await expect(page.getByRole('button', { name: /^Survey/ })).toBeVisible();
  await page.waitForTimeout(500);
  const settled = await counted();
  expect(settled.observers).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  expect(await counted()).toEqual(settled);

  // A new width lays the lane out again, with the observers there are.
  await page.setViewportSize({ width: 600, height: 700 });
  await page.waitForTimeout(500);
  expect(await counted()).toEqual(settled);
});

test('a week too narrow for its date has none, instead of half of one', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(`${URL}?view=month`);
  await page.waitForSelector('html[data-hydrated]');
  const inSight = () =>
    page.locator(`${AXIS} > span > span`).evaluateAll((labels) =>
      labels.flatMap((label) => {
        const box = label.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(label);
        const text = range.getBoundingClientRect();
        if (text.top >= box.bottom) return [];
        return [text.right > box.right + 0.5 ? `cut: ${label.textContent}` : label.textContent];
      })
    );
  // August 2026 starts on a Saturday, and its 31st is a Monday.
  expect(await inSight()).toEqual(['1', '3', '10', '17', '24']);
  await page.setViewportSize({ width: 1200, height: 700 });
  await expect.poll(inSight).toEqual(['1', '3', '10', '17', '24', '31']);
});

test('a label with too little room ends in an ellipsis', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(URL);
  await page.waitForSelector('html[data-hydrated]');
  const label = page.getByRole('button', { name: /^Replacement/ }).getByText(/^Replacement/);
  // The text itself has to be what overflows: a box around it is cut without one.
  const found = await label.evaluate((el) => ({
    cut: el.scrollWidth > el.clientWidth,
    overflow: getComputedStyle(el).textOverflow,
    boxes: el.childElementCount
  }));
  expect(found).toEqual({ cut: true, overflow: 'ellipsis', boxes: 0 });
});

test('from right to left every part of the scale is mirrored', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  const centres = async (url: string) => {
    await page.goto(url);
    await page.waitForSelector('html[data-hydrated]');
    await page.waitForTimeout(300);
    return page.evaluate((axisOf) => {
      const middle = (el: Element | undefined) => {
        if (!el) throw new Error('part not found');
        const { left, right } = el.getBoundingClientRect();
        return (left + right) / 2;
      };
      const button = (name: string) =>
        [...document.querySelectorAll('li button')].find((b) =>
          b.getAttribute('aria-label')?.startsWith(name)
        );
      const axis = [...document.querySelectorAll(`${axisOf} > span`)];
      const track = button('Lease')?.closest('ul')?.parentElement;
      const lines = [...(track?.children ?? [])].filter(({ tagName }) => tagName === 'SPAN');
      return {
        January: middle(axis[0]),
        December: middle(axis[11]),
        Lease: middle(button('Lease')),
        dot: middle(button('Survey')?.firstElementChild ?? undefined),
        February: middle(lines[0]),
        notice: middle(lines.at(-1))
      };
    }, AXIS);
  };
  const ltr = await centres(URL);
  const rtl = await centres(`${URL}?rtl`);
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  for (const part of Object.keys(ltr) as (keyof typeof ltr)[]) {
    expect(Math.abs(width - ltr[part] - rtl[part]), part).toBeLessThan(1.5);
  }
});
