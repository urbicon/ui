import { expect, test } from '@playwright/test';

// The panel is higher than a low window. Its buttons stay in sight while the columns scroll
// below them, so a field that takes the focus must not come to rest behind them.
for (const hasTouch of [false, true]) {
  test.describe(hasTouch ? 'coarse pointer' : 'fine pointer', () => {
    test.use({ hasTouch, isMobile: hasTouch, viewport: { width: 1280, height: 560 } });

    test('every field of the filter panel is in sight while it has the focus', async ({ page }) => {
      await page.goto('/table/filtering');
      await page.waitForSelector('html[data-hydrated]');
      await page.getByRole('button', { name: 'Add filter' }).first().click();
      const panel = page.getByRole('dialog', { name: 'Add filter' });
      const apply = panel.getByRole('button', { name: 'Apply' });
      await expect(apply).toBeInViewport({ ratio: 1 });
      expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

      const covered: string[] = [];
      let stops = 0;
      while (!(await apply.evaluate((el) => el === document.activeElement))) {
        await page.keyboard.press('Tab');
        stops++;
        expect(stops).toBeLessThan(40);
        const hidden = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el) return 'nothing has the focus';
          const { left, top, width, height } = el.getBoundingClientRect();
          const on = document.elementFromPoint(left + width / 2, top + height / 2);
          const inSight = on && (el.contains(on) || on.contains(el.parentElement));
          return inSight ? null : (el.getAttribute('aria-label') ?? el.textContent);
        });
        if (hidden) covered.push(hidden);
      }
      expect(stops).toBeGreaterThan(6);
      expect(covered).toEqual([]);
    });
  });
}
