import { expect, type Page, test } from '@playwright/test';

/**
 * What `column.width` holds, measured by the engine that decides it.
 *
 * In the auto table layout a cell's `width` is a preference: a column is never
 * narrower than the longest content of its cells, and text on one line is as
 * long as the line. `max-width` on the cell is what bounds it, and CSS leaves
 * `max-width` on table cells undefined, so nothing short of a browser can say
 * that it works. jsdom pins which cells ask for it
 * (`Table.columnwidth.svelte.test.ts`); this file pins what comes of it.
 */

const FIXTURE_URL = '/test-fixtures/table-column-width';

interface Reading {
  width: number;
  /** An ellipsis is showing somewhere in the cell. */
  cut: boolean;
  /** The widest box holding cut text, against the room between the cell's paddings. */
  textWidth: number;
  room: number;
  /** Content drawn past the cell's own edge, where the next column is. */
  spills: boolean;
  /** The declared width in px, whatever unit it is in: the wider of what the
   *  header and this cell make of it, since `ch` and `em` follow their fonts. */
  declared: number;
}

/** Every cell of the first data row of a case, in column order. */
async function readRow(page: Page, id: string): Promise<{ box: number; cells: Reading[] }> {
  return page.evaluate((caseId) => {
    const box = document.querySelector<HTMLElement>(`[data-testid="case-${caseId}"]`);
    const row = [...(box?.querySelectorAll('[data-table-layout="desktop"] tbody tr') ?? [])].find(
      (tr) => tr.querySelector('td[title], td[data-testid]')
    );
    if (!box || !row) throw new Error(`No data row in case "${caseId}"`);
    const cells = [...row.querySelectorAll<HTMLElement>(':scope > td[data-testid]')].map((td) => {
      const rect = td.getBoundingClientRect();
      const style = getComputedStyle(td);
      const inner = [...td.querySelectorAll<HTMLElement>('*')];
      const clips = (el: Element) => getComputedStyle(el).overflowX !== 'visible';
      const cutBoxes = inner.filter(
        (el) =>
          clips(el) &&
          getComputedStyle(el).textOverflow === 'ellipsis' &&
          el.scrollWidth > el.clientWidth
      );
      const visible = inner.filter((el) => {
        for (let p = el.parentElement; p && p !== td; p = p.parentElement)
          if (clips(p)) return false;
        return el.getClientRects().length > 0;
      });
      const resolve = (el: Element) => {
        const probe = document.createElement('div');
        probe.style.cssText = `position: absolute; width: ${box.dataset.declaredWidth}`;
        el.append(probe);
        const { width } = probe.getBoundingClientRect();
        probe.remove();
        return width;
      };
      const header = box.querySelector(`th[aria-colindex="${td.ariaColIndex}"]`);
      return {
        width: rect.width,
        cut: cutBoxes.length > 0,
        textWidth: Math.max(0, ...cutBoxes.map((el) => el.getBoundingClientRect().width)),
        room:
          rect.width - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight),
        spills: visible.some((el) => {
          const r = el.getBoundingClientRect();
          return r.right > rect.right + 0.5 || r.left < rect.left - 0.5;
        }),
        declared: Math.max(resolve(td), header ? resolve(header) : 0)
      };
    });
    return { box: box.clientWidth, cells };
  }, id);
}

const total = (cells: Reading[]) => cells.reduce((sum, cell) => sum + cell.width, 0);

test.beforeEach(async ({ page }) => {
  await page.goto(FIXTURE_URL);
  await expect(
    page.locator('[data-testid="case-cells-virtualized"] tr[data-row-index]').first()
  ).toBeAttached();
  await page.evaluate(() => document.fonts.ready);
});

test('a text longer than the width ends in an ellipsis and leaves the next column in view', async ({
  page
}) => {
  // Control: the same text without a width takes the whole line, so the box is
  // one the text does not fit and a pass below is the cap's doing.
  const free = await readRow(page, 'no-width');
  expect(free.cells[0].width).toBeGreaterThan(free.box * 2);

  for (const id of ['long', 'long-rtl', 'long-padded', 'long-grouped', 'long-search']) {
    const { box, cells } = await readRow(page, id);
    const [note, amount] = cells;
    expect(note.width, id).toBeCloseTo(320, 0);
    expect(note.cut, id).toBe(true);
    expect(total([note, amount]), id).toBeLessThanOrEqual(box);
  }
  // The virtualized table is `table-fixed` and always held its widths.
  const { cells } = await readRow(page, 'long-virtualized');
  expect(cells[0].width).toBeCloseTo(320, 0);
  expect(cells[0].cut).toBe(true);
});

test('a column whose text fits keeps its content width when the box is too narrow', async ({
  page
}) => {
  const { box, cells } = await readRow(page, 'fits-narrow');
  expect(cells).toHaveLength(4);
  // The table scrolls sideways instead of cutting text that has room in 20rem.
  expect(total(cells)).toBeGreaterThan(box);
  for (const cell of cells) expect(cell.cut).toBe(false);
});

test('text uses the room its column has, not the room it asked for', async ({ page }) => {
  const { box, cells } = await readRow(page, 'surplus');
  expect(total(cells)).toBeCloseTo(box, 0);
  expect(cells[0].width).toBeGreaterThan(128 * 1.5);
  expect(cells[0].cut).toBe(true);
  expect(cells[0].textWidth).toBeCloseTo(cells[0].room, 0);
});

test('minWidth wins over a smaller width', async ({ page }) => {
  const { cells } = await readRow(page, 'min-above-width');
  expect(cells[0].width).toBeCloseTo(200, 0);
  expect(cells[0].cut).toBe(true);
});

test('every kind of length holds, and what is not a length leaves the column to its content', async ({
  page
}) => {
  const count = await page.locator('[data-testid^="case-width-"]').count();
  expect(count).toBe(12);
  for (let i = 0; i < count; i++) {
    const { box, cells } = await readRow(page, `width-${i}`);
    const declared = await page
      .locator(`[data-testid="case-width-${i}"]`)
      .getAttribute('data-declared-width');
    const isLength =
      !declared?.includes('%') && !['auto', 'max-content', 'fit-content'].includes(declared ?? '');
    if (isLength) {
      expect(cells[0].declared, declared ?? '').toBeGreaterThan(100);
      expect(cells[0].width, declared ?? '').toBeCloseTo(cells[0].declared, 0);
      expect(cells[0].cut, declared ?? '').toBe(true);
    } else {
      expect(cells[0].width, declared ?? '').toBeGreaterThan(box * 2);
      expect(cells[0].cut, declared ?? '').toBe(false);
    }
  }
});

test('a header longer than the width stays whole, and the text uses what it adds', async ({
  page
}) => {
  const header = await page.evaluate(() => {
    const th = document.querySelector('[data-testid="case-header"] th') as HTMLElement;
    const right = th.getBoundingClientRect().right;
    const parts = [...th.querySelectorAll('span, button, [role="button"]')];
    return {
      width: th.getBoundingClientRect().width,
      titleCut: parts.some((el) => el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0),
      beyond: parts.some((el) => el.getBoundingClientRect().right > right + 0.5)
    };
  });
  expect(header.titleCut).toBe(false);
  expect(header.beyond).toBe(false);
  expect(header.width).toBeGreaterThan(128);

  const { cells } = await readRow(page, 'header');
  expect(cells[0].width).toBeCloseTo(header.width, 0);
  expect(cells[0].cut).toBe(true);
  expect(cells[0].textWidth).toBeCloseTo(cells[0].room, 0);
});

test('a number grows its column, in the body and in the summary', async ({ page }) => {
  // On its own, because a longer sum would make room for it.
  const [number] = (await readRow(page, 'number')).cells;
  expect(number.width).toBeGreaterThan(64);
  expect(number.cut).toBe(false);
  expect(number.spills).toBe(false);

  const { cells } = await readRow(page, 'summary');
  expect(cells[0].width).toBeCloseTo(320, 0);

  const sum = await page.evaluate(() => {
    const td = document.querySelector(
      '[data-testid="case-summary"] [data-testid="summary-cell-amount"]'
    ) as HTMLElement;
    const value = td.querySelector('span:last-child') as HTMLElement;
    const cell = td.getBoundingClientRect();
    const box = value.getBoundingClientRect();
    return {
      text: value.textContent?.trim(),
      inside: box.left >= cell.left && box.right <= cell.right
    };
  });
  expect(sum.text).toMatch(/^2469135/);
  expect(sum.inside).toBe(true);
});

test('what the consumer draws is neither cut nor drawn over the next column', async ({ page }) => {
  const { cells } = await readRow(page, 'own-content');
  const [note, actions, snippet, mixed] = cells;
  expect(note.width).toBeCloseTo(320, 0);
  for (const cell of [actions, snippet, mixed]) {
    expect(cell.width).toBeGreaterThan(64);
    expect(cell.cut).toBe(false);
    expect(cell.spills).toBe(false);
  }
});

test('the built-in cells that end in an ellipsis do so at the width', async ({ page }) => {
  const { cells } = await readRow(page, 'cells');
  const [user, link, custom, ...growing] = cells;
  // The box leaves no surplus: what the last three need is more than they ask for.
  for (const cell of [user, link, custom]) {
    expect(cell.cut).toBe(true);
    expect(cell.spills).toBe(false);
    expect(cell.width).toBeLessThan(400);
  }
  const [vertical] = (await readRow(page, 'avatar-vertical')).cells;
  expect(vertical.width).toBeCloseTo(160, 0);
  expect(vertical.cut).toBe(true);
  expect(vertical.spills).toBe(false);

  expect(growing).toHaveLength(3);
  for (const cell of growing) {
    expect(cell.width).toBeGreaterThan(64);
    expect(cell.cut).toBe(false);
    expect(cell.spills).toBe(false);
  }
});

test('a link stays inside its column in a virtualized table', async ({ page }) => {
  const { cells } = await readRow(page, 'cells-virtualized');
  expect(cells[1].cut).toBe(true);
  expect(cells[1].spills).toBe(false);
});
