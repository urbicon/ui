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

test('many labels are measured by one observer, and laid out once', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.ResizeObserver;
    const seen: number[] = [];
    Object.assign(window, { seen });
    window.ResizeObserver = class extends Native {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          const labels = entries.filter(({ target }) => /^Appointment/.test(target.textContent));
          if (labels.length > 0) seen.push(labels.length);
          callback(entries, observer);
        });
      }
    };
  });
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(`${URL}?crowded`);
  await page.waitForSelector('html[data-hydrated]');
  const seen = () => page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  await expect.poll(async () => (await seen())[0]).toBe(200);
  await page.waitForTimeout(300);
  // Later ones are the labels whose room the first layout has changed.
  expect((await seen()).length).toBeLessThan(5);
});

test('the months of a year are all named, or all one letter', async ({ page }) => {
  // 540px and 640px: the padding of the axis grows with the container, so that the names have
  // less room there than in a narrower one.
  for (const locale of ['en', 'fr', 'ru', 'fi']) {
    await page.setViewportSize({ width: 320, height: 700 });
    await page.goto(`${URL}?locale=${locale}`);
    await page.waitForSelector('html[data-hydrated]');
    const lengths = new Set<string>();
    for (let width = 320; width <= 1000; width += 20) {
      await page.setViewportSize({ width, height: 700 });
      const found = async () =>
        page.locator(`${AXIS} > span > span`).evaluateAll((labels) => {
          const shown = labels.filter((label) => {
            const range = document.createRange();
            range.selectNodeContents(label);
            return range.getBoundingClientRect().top < label.getBoundingClientRect().bottom;
          });
          const letters = labels.every((label) => label.textContent.length === 1);
          return `${shown.length} ${letters ? 'letters' : 'names'}`;
        });
      await expect.poll(found, `${locale} at ${width}px`).toMatch(/^12 /);
      lengths.add(await found());
    }
    expect([...lengths].sort(), locale).toEqual(['12 letters', '12 names']);
  }
});

test('the label of a line ends at the edge of the lane', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  const long = 'Last day on which the tenant can give notice for the end of the year';
  await page.goto(`${URL}?line=${encodeURIComponent(long)}`);
  await page.waitForSelector('html[data-hydrated]');
  const label = page.getByTestId('stage').getByRole('listitem').filter({ hasText: long });
  await expect
    .poll(() => label.evaluate((el) => el.scrollWidth > el.clientWidth && el.clientWidth > 100))
    .toBe(true);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  ).toBeLessThanOrEqual(0);
});

test('an item without a row gets one again when a shorter label fits', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 700 });
  await page.goto(`${URL}?rows=2`);
  await page.waitForSelector('html[data-hydrated]');
  await expect(page.getByRole('button', { name: /^Replacement/ })).toBeVisible();
  await page.setViewportSize({ width: 700, height: 700 });
  await expect(page.getByText('1 more')).toBeVisible();
  await page.getByRole('button', { name: 'Rename' }).click();
  await expect(page.getByRole('button', { name: /^Windows/ })).toBeVisible();
  await expect(page.getByText('1 more')).toHaveCount(0);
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
