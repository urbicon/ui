import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, test } from '@playwright/test';

/**
 * The contained scroll model (`fit="viewport"`) in a real browser — the half of
 * the table's two scroll models that nothing in this repo executed until #277.
 *
 * What is here is what only a layout engine can answer: whether the box really
 * caps at `100dvh` minus its measured offset, which of the two layout roots is
 * actually displayed at a given container × viewport pair, whether the pinned
 * layers land flush against each other, and whether the page around the table
 * stays still. The write side of the same subsystem — which of the four
 * `--blocks-table-*` properties are set, with which values — is pinned in jsdom
 * by `packages/table/src/lib/core/Table.sticky.svelte.test.ts`.
 *
 * Two rigs, deliberately:
 *   - `/test-fixtures/table-contained` is the measurement rig. Its `?fit=` and
 *     `?box=` knobs exist because the questions here are PAIRS: the viewport
 *     half is Playwright's, and the container half has to move independently of
 *     it, which is the only way to show that the layout switch reads the box
 *     while the height cap reads the window.
 *   - `/table/sticky-pinning/contained` is the live demo a reader meets, framed
 *     on the sticky-pinning page. It is covered here because a demo that
 *     silently stops demonstrating its feature is exactly what #277 was filed
 *     about.
 *
 * The feedback through a scrollbar that takes width has a file of its own,
 * `table-contained-scrollbar.spec.ts`: it needs a browser launched differently.
 *
 * No screenshots, so no `@pixel` tag: every assertion is a measurement.
 */

const FIXTURE = '/test-fixtures/table-contained';
const DEMO = '/table/sticky-pinning/contained';
const DOCS_PAGE = '/table/sticky-pinning';

/**
 * Everything one page tells us about the model, read in one pass so the numbers
 * describe the same layout state.
 *
 * `display` rather than presence: BOTH layout roots are in the DOM in every
 * configuration (pinned in the jsdom suite), so asking whether a node exists
 * answers a different question than which layout the reader sees.
 */
async function readModel(page: Page) {
  return page.evaluate(() => {
    const container = document.querySelector('[data-table-container]') as HTMLElement;
    const style = getComputedStyle(container);
    const desktop = container.querySelector('[data-table-layout="desktop"]') as HTMLElement;
    const mobile = container.querySelector('[data-testid="mobile-table"]') as HTMLElement;
    const doc = document.scrollingElement as HTMLElement;
    const box = container.getBoundingClientRect();
    const scrolls = (el: HTMLElement) => ({
      y: el.scrollHeight > el.clientHeight + 1,
      x: el.scrollWidth > el.clientWidth + 1
    });

    return {
      fit: container.dataset.fit,
      maxHeight: style.maxHeight,
      availTop: style.getPropertyValue('--blocks-table-avail-top'),
      boxHeight: box.height,
      boxWidth: box.width,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      desktopInDom: !!desktop,
      mobileInDom: !!mobile,
      desktopDisplay: getComputedStyle(desktop).display,
      mobileDisplay: getComputedStyle(mobile).display,
      desktopScrolls: scrolls(desktop),
      mobileScrolls: scrolls(mobile),
      pageScrolls: scrolls(doc)
    };
  });
}

const pxOf = (value: string) => Number.parseFloat(value.replace('px', ''));

async function open(page: Page, url: string, viewport: { width: number; height: number }) {
  page.on('pageerror', (err) => {
    throw new Error(`Uncaught page error: ${err.message}`);
  });
  await page.setViewportSize(viewport);
  await page.goto(url, { waitUntil: 'load' });
  // `html[data-hydrated]` is the root layout's own mount marker: the measuring
  // attachments are client-side, so a reading taken before it is a reading of
  // the inert SSR markup.
  await page.waitForSelector('html[data-hydrated]');
  await page.waitForSelector('[data-table-container]');
}

test.describe('fit="viewport" — the contained scroll model', () => {
  test('the box caps at the window minus its own measured offset, and the page stays still', async ({
    page
  }) => {
    await open(page, FIXTURE, { width: 1280, height: 800 });
    // The offset is written by a ResizeObserver-backed attachment, so it is the
    // last thing to land; polling it beats sleeping on it.
    await expect.poll(async () => (await readModel(page)).availTop.trim()).not.toBe('');

    const contained = await readModel(page);

    expect(contained.fit).toBe('viewport');
    // The app-shell bar plus the page's own top padding — measured, not
    // assumed, because the whole point of the property is that the component
    // works it out rather than being told.
    const availTop = pxOf(contained.availTop);
    expect(availTop).toBeGreaterThan(0);
    expect(pxOf(contained.maxHeight)).toBeCloseTo(contained.viewport.height - availTop, 0);
    expect(contained.boxHeight).toBeCloseTo(contained.viewport.height - availTop, 0);

    // Both axes are contained: the rows scroll inside the box, and the page
    // neither grows past the window nor scrolls sideways. The sideways half is
    // the reason the model exists.
    expect(contained.desktopScrolls).toEqual({ x: true, y: true });
    expect(contained.pageScrolls).toEqual({ x: false, y: false });

    // POSITIVE CONTROL, same rig, same readings: with the default model the box
    // is uncapped and the PAGE is what scrolls. Without this the assertions
    // above would also pass against a rig that measures nothing.
    await open(page, `${FIXTURE}?fit=content`, { width: 1280, height: 800 });
    const free = await readModel(page);

    expect(free.fit).toBe('content');
    expect(free.maxHeight).toBe('none');
    expect(free.availTop.trim()).toBe('');
    expect(free.boxHeight).toBeGreaterThan(free.viewport.height);
    expect(free.pageScrolls.y).toBe(true);
    expect(free.desktopScrolls.y).toBe(false);
  });

  test('the layout switch reads the box while the cap reads the window', async ({ page }) => {
    // Same window, two container widths. This pair is the one that cannot be
    // faked by a rig that only resizes the viewport: at 1280 the cap applies in
    // both, and only the layout changes.
    await open(page, FIXTURE, { width: 1280, height: 800 });
    const wideBox = await readModel(page);

    await open(page, `${FIXTURE}?box=narrow`, { width: 1280, height: 800 });
    const narrowBox = await readModel(page);

    // The grid renders in a box that has room for it…
    expect(wideBox.boxWidth).toBeGreaterThan(512);
    expect(wideBox.desktopDisplay).toBe('block');
    expect(wideBox.mobileDisplay).toBe('none');

    // …and the record cards in one that does not — at the SAME window width,
    // so the switch cannot be reading the window.
    expect(narrowBox.boxWidth).toBeLessThan(512);
    expect(narrowBox.desktopDisplay).toBe('none');
    expect(narrowBox.mobileDisplay).toBe('block');

    // Presence is not the answer, in either configuration.
    expect([wideBox.desktopInDom, wideBox.mobileInDom]).toEqual([true, true]);
    expect([narrowBox.desktopInDom, narrowBox.mobileInDom]).toEqual([true, true]);

    // The cap is unmoved by the layout switch: the narrow box is capped too,
    // and the card list scrolls INSIDE it rather than growing the page.
    expect(narrowBox.maxHeight).not.toBe('none');
    expect(narrowBox.boxHeight).toBeCloseTo(
      narrowBox.viewport.height - pxOf(narrowBox.availTop),
      0
    );
    expect(narrowBox.mobileScrolls.y).toBe(true);
    expect(narrowBox.pageScrolls).toEqual({ x: false, y: false });
  });

  test('a pinned group header lands against the bottom edge of the pinned column header', async ({
    page
  }) => {
    await open(page, FIXTURE, { width: 1280, height: 800 });

    const seam = await page.evaluate(async () => {
      const container = document.querySelector('[data-table-container]') as HTMLElement;
      const scroller = container.querySelector('[data-table-layout="desktop"]') as HTMLElement;
      // Far enough that the second group's header has reached its pin line and
      // is being held there by the first group's rows scrolling past.
      scroller.scrollTop = 1400;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

      const thead = container.querySelector('thead') as HTMLElement;
      const groupTops = [...container.querySelectorAll('tbody tr[data-testid^="grouped-row-"]')]
        .map((row) => row.getBoundingClientRect().top)
        .sort((a, b) => a - b);

      return {
        theadBottom: thead.getBoundingClientRect().bottom,
        theadHeight: thead.getBoundingClientRect().height,
        // The header of the group whose rows are on screen: the one pinned
        // directly under the column header.
        pinnedGroupTop: groupTops[0],
        // What CSS was asked to do: sticky-top + toolbar-h + thead-h.
        declaredTheadHeight: getComputedStyle(container).getPropertyValue('--blocks-table-thead-h')
      };
    });

    // Flush: the pinned group header's top edge IS the pinned column header's
    // bottom edge.
    //
    // The number the seam is made of is the third assertion: a pinned thead
    // carries no collapsed border (its underline is a shadow, which takes no
    // layout space), so it is exactly its cells' height — 40px at a 16px root,
    // `size="md"` — and that is what `--blocks-table-thead-h` has to publish,
    // unrounded. Written as an equality on purpose: a tolerance wide enough to
    // cover a half-pixel drift would report nothing when the seam moves again,
    // and half a pixel is what this is about (#272) — a gap of that size
    // between two opaque layers shows the scrolling content through it at DPR
    // 2 while an overlap of it does not.
    expect(seam.pinnedGroupTop - seam.theadBottom).toBeCloseTo(0, 1);
    expect(seam.theadHeight).toBeCloseTo(40, 1);
    expect(seam.declaredTheadHeight.trim()).toBe('40px');
  });

  test('at a phone width the table is contained rather than handed to the page', async ({
    page
  }) => {
    // `fit="viewport"` carries no width term of any kind: it is a consumer's
    // assertion that the table owns the page height, which no breakpoint can
    // check. A `md:` gate on the contained classes withheld the treatment
    // exactly where horizontal overflow hurts most — measured at 390 × 844 with
    // the gate in place: `max-height: none`, a box 4361px tall, `overflow:
    // visible` on the scroll area, and the whole page scrolling (#269).
    //
    // This is the assertion that gate has to get past to come back.
    await open(page, DEMO, { width: 390, height: 844 });
    await expect.poll(async () => (await readModel(page)).availTop.trim()).not.toBe('');

    const phone = await readModel(page);

    expect(phone.fit).toBe('viewport');
    expect(phone.maxHeight).not.toBe('none');
    expect(phone.boxHeight).toBeCloseTo(phone.viewport.height - pxOf(phone.availTop), 0);
    // The record cards are what renders at this width, and they scroll inside
    // the box; the page itself does not move.
    expect(phone.mobileDisplay).toBe('block');
    expect(phone.desktopDisplay).toBe('none');
    expect(phone.mobileScrolls.y).toBe(true);
    expect(phone.pageScrolls).toEqual({ x: false, y: false });

    // POSITIVE CONTROL for the same reading path at a width the model always
    // covered: if the phone assertions above ever fail because the rig stopped
    // measuring, these fail with them.
    await open(page, DEMO, { width: 1280, height: 800 });
    await expect.poll(async () => (await readModel(page)).availTop.trim()).not.toBe('');
    const desktop = await readModel(page);

    expect(desktop.fit).toBe('viewport');
    expect(desktop.maxHeight).not.toBe('none');
    expect(desktop.boxHeight).toBeCloseTo(desktop.viewport.height - pxOf(desktop.availTop), 0);
    expect(desktop.desktopDisplay).toBe('block');
    expect(desktop.pageScrolls).toEqual({ x: false, y: false });
  });
});

test.describe('the live demo on the sticky-pinning page', () => {
  test('the framed demo really renders the contained model', async ({ page }) => {
    // The page shipped a `<CodeExample code={…}>` with no rendered table for as
    // long as `fit` existed, which is why three defects in this model reached
    // the docs unseen (#277). This asserts the demo is a live contained table
    // and not a picture of one.
    //
    // It is also the phone assertion one level up: the docs article column is
    // 624px wide at a 1280px window, and the frame's width IS the demo's
    // viewport, so any width gate on the contained classes turns this demo back
    // into a picture — silently, which is how it stayed unseen the first time.
    await open(page, DOCS_PAGE, { width: 1280, height: 900 });

    const frame = page.locator('#contained-scroll iframe');
    await frame.scrollIntoViewIfNeeded();
    await expect(frame).toHaveAttribute('title', /contained scroll demo/i);

    const inner = page.frameLocator('#contained-scroll iframe');
    await expect(inner.locator('[data-table-container]')).toHaveAttribute('data-fit', 'viewport');

    const handle = await frame.elementHandle();
    const content = await handle?.contentFrame();
    if (!content) throw new Error('the demo frame never loaded');

    await expect
      .poll(async () =>
        content.evaluate(() => {
          const container = document.querySelector('[data-table-container]') as HTMLElement;
          return getComputedStyle(container).getPropertyValue('--blocks-table-avail-top').trim();
        })
      )
      .not.toBe('');

    const demo = await content.evaluate(() => {
      const container = document.querySelector('[data-table-container]') as HTMLElement;
      const style = getComputedStyle(container);
      const scroller = container.querySelector('[data-table-layout="desktop"]') as HTMLElement;
      const doc = document.scrollingElement as HTMLElement;
      return {
        frameHeight: window.innerHeight,
        availTop: Number.parseFloat(style.getPropertyValue('--blocks-table-avail-top')),
        boxHeight: container.getBoundingClientRect().height,
        scrollsY: scroller.scrollHeight > scroller.clientHeight + 1,
        scrollsX: scroller.scrollWidth > scroller.clientWidth + 1,
        frameDocScrollsY: doc.scrollHeight > doc.clientHeight + 1
      };
    });

    // The frame is the demo's window, so the cap is measured against it.
    expect(demo.boxHeight).toBeCloseTo(demo.frameHeight - demo.availTop, 0);
    expect(demo.scrollsY).toBe(true);
    expect(demo.scrollsX).toBe(true);
    expect(demo.frameDocScrollsY).toBe(false);

    // And the docs page around it is untouched — no sideways scroll, which is
    // the failure the model prevents.
    const outerScrollsX = await page.evaluate(() => {
      const doc = document.scrollingElement as HTMLElement;
      return doc.scrollWidth > doc.clientWidth + 1;
    });
    expect(outerScrollsX).toBe(false);

    // The demo's own control is live, not a picture of a control: switching it
    // to the other model changes what the container reports, in the frame, on
    // the docs page.
    await inner.getByTestId('fit-content').click();
    await expect(inner.locator('[data-table-container]')).toHaveAttribute('data-fit', 'content');
    await inner.getByTestId('fit-viewport').click();
    await expect(inner.locator('[data-table-container]')).toHaveAttribute('data-fit', 'viewport');
  });
});

/**
 * One reading of the summary rig at a given scroll position, taken in one pass
 * so every number describes the same frame.
 *
 * The bottom edge is the SCROLLPORT's, not the element's box: a contained table
 * scrolls sideways, and a classic horizontal scrollbar sits between the two. A
 * `bottom: 0` sticky foot pins above the scrollbar, so comparing it with the
 * element's border box would measure the scrollbar's height and call it drift.
 */
async function readSummary(page: Page, at: number | 'max') {
  return page.evaluate(async (position) => {
    const scroller = document.querySelector('[data-table-layout="desktop"]') as HTMLElement;
    scroller.scrollTop = position === 'max' ? scroller.scrollHeight : (position as number);
    // Two frames: one for the scroll to land, one for the sticky layers to be
    // painted at their new offsets.
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

    const box = scroller.getBoundingClientRect();
    const foot = scroller.querySelector('tfoot') as HTMLElement | null;
    const rect = (el: Element | null) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
    };
    const rows = [...scroller.querySelectorAll<HTMLElement>('tbody tr[data-row-index]')].map(
      (row) => ({ index: Number(row.dataset.rowIndex), ...rect(row)! })
    );

    return {
      scrollTop: scroller.scrollTop,
      windowHeight: window.innerHeight,
      scrollportLeft: box.left + scroller.clientLeft,
      scrollportBottom: box.top + scroller.clientTop + scroller.clientHeight,
      containerBottom: (
        document.querySelector('[data-table-container]') as HTMLElement
      ).getBoundingClientRect().bottom,
      footPosition: foot ? getComputedStyle(foot).position : null,
      foot: rect(foot),
      inBody: !!scroller.querySelector('tbody [data-testid="summary-row-total"]'),
      rows
    };
  }, at);
}

test.describe('fit="viewport" — the summary row pins to the bottom edge of the box', () => {
  const SUMMARY = `${FIXTURE}?summary=on`;

  test('the foot holds the bottom edge at rest, mid-list and at the far end', async ({ page }) => {
    await open(page, SUMMARY, { width: 1280, height: 800 });
    await page.waitForSelector('tfoot [data-testid="summary-row-total"]');

    for (const position of [0, 600, 'max'] as const) {
      const r = await readSummary(page, position);
      const label = `at scrollTop ${r.scrollTop}`;

      expect(r.foot, `foot ${label}`).not.toBeNull();
      // The totals are a `<tfoot>`, not the last row of the `<tbody>` — which
      // is what lets them pin at all.
      expect(r.inBody, `summary in the body ${label}`).toBe(false);
      expect(r.footPosition, `foot position ${label}`).toBe('sticky');
      expect(
        Math.abs(r.foot!.bottom - r.scrollportBottom),
        `foot bottom ${label}`
      ).toBeLessThanOrEqual(0.5);
      // And it stays inside the capped box rather than hanging out of it.
      expect(r.foot!.bottom).toBeLessThanOrEqual(r.containerBottom + 0.5);
    }

    // Mid-list the rows pass UNDER the foot: at least one rendered row's box
    // reaches into the band the foot covers. Without this the assertions above
    // also pass against a foot that is merely the last thing in a list short
    // enough never to reach it.
    const middle = await readSummary(page, 600);
    const covered = middle.rows.filter(
      (row) => row.bottom > middle.foot!.top + 1 && row.top < middle.foot!.bottom
    );
    expect(covered.length, 'rows passing under the pinned foot').toBeGreaterThan(0);

    // At the far end the last row stops at the foot's top edge instead of
    // disappearing behind it — the scroll extent has to account for the foot.
    const end = await readSummary(page, 'max');
    const last = end.rows.reduce((a, b) => (a.index > b.index ? a : b));
    expect(last.index, 'the last row is rendered at the far end').toBe(59);
    expect(last.bottom).toBeLessThanOrEqual(end.foot!.top + 1);
    expect(last.bottom).toBeGreaterThanOrEqual(end.foot!.top - 1);
  });

  test('the cap still holds with a pinned foot in the box', async ({ page }) => {
    await open(page, SUMMARY, { width: 1280, height: 800 });
    await expect.poll(async () => (await readSummary(page, 0)).foot).not.toBeNull();
    await expect.poll(async () => (await readModel(page)).availTop.trim()).not.toBe('');

    const model = await readModel(page);

    // The foot is a flow child of the scrolling table, so it costs scroll
    // length and not box height: the same cap as the grouped rig next door.
    expect(model.fit).toBe('viewport');
    expect(model.boxHeight).toBeCloseTo(model.viewport.height - pxOf(model.availTop), 0);
    expect(model.desktopScrolls).toEqual({ x: true, y: true });
    expect(model.pageScrolls).toEqual({ x: false, y: false });
  });

  test('the summary keeps its rule while pinned', async ({ page }) => {
    await open(page, SUMMARY, { width: 1280, height: 800 });
    await page.waitForSelector('tfoot [data-testid="summary-row-total"]');

    // Under `border-collapse` the table paints the borders at their static
    // positions, so a collapsed top border does not travel with a pinned
    // `<tfoot>`. The rule is therefore a shadow on the summary row, and this
    // reads the pixels of that seam at two scroll positions — through the first
    // column's left inset, where nothing but background sits under the line.
    // The clip starts SIX pixels above the foot's box. A `0 -2px 0 0` shadow
    // paints outside the element it is on, so the rule occupies [top−2, top):
    // indices 0-3 are the row above it, 4 and 5 are the rule, 6 onwards the
    // summary's own ground.
    const LEAD = 6;
    const seam = async (at: number | 'max') => {
      const r = await readSummary(page, at);
      const x = Math.round(r.scrollportLeft + 6);
      const y0 = Math.round(r.foot!.top) - LEAD;
      const shot = await page.screenshot({
        clip: { x, y: y0, width: 1, height: LEAD + 4 },
        scale: 'css'
      });
      return page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        const px: number[][] = [];
        for (let y = 0; y < img.height; y++) {
          const d = ctx.getImageData(0, y, 1, 1).data;
          px.push([d[0], d[1], d[2]]);
        }
        return px;
      }, shot.toString('base64'));
    };

    // 620, deliberately NOT a multiple of the 40px row pitch: at 600 the rows
    // under the foot land on exactly the offsets they had at 0, so a foot that
    // let them through would still read identical at the two positions and the
    // equality below could not fail. Measured with both of the foot's grounds
    // deleted (`bg-surface-elevated` on the `<tfoot>`, `bg-summary-subtle` on
    // the row): 620 red, 600 green. Deleting either one alone stays green —
    // each is opaque by itself, and that is the point of stacking them.
    const rest = await seam(0);
    const scrolled = await seam(620);
    const luminance = (p: number[]) => (p[0] + p[1] + p[2]) / 3;

    for (const [label, column] of [
      ['at rest', rest],
      ['scrolled', scrolled]
    ] as const) {
      const darkest = column.reduce(
        (best, px, i) => (luminance(px) < luminance(column[best]) ? i : best),
        0
      );
      // The rule is where the shadow puts it — directly above the foot's top
      // edge, one index either way for a fractional edge — and it is darker
      // than the row it separates the totals from.
      expect(darkest, `${label}: where the rule sits`).toBeGreaterThanOrEqual(LEAD - 3);
      expect(darkest, `${label}: where the rule sits`).toBeLessThanOrEqual(LEAD - 1);
      expect(luminance(column[darkest]), `${label}: the rule is darker than the row`).toBeLessThan(
        luminance(column[0]) - 4
      );
    }
    // And it is the same line, with the same opaque ground under it: rows
    // passing beneath the foot change no pixel of this column.
    expect(scrolled).toEqual(rest);
  });

  test('the grid passes an axe scan with the summary out of the body', async ({ page }) => {
    // The totals row left the `<tbody>` for a `<tfoot>`, a row group of the same
    // table. Asked of axe rather than argued — a row group added between a
    // `<tbody>` and the table's accessible name is exactly what a reading
    // review waves through. This rig is not interactive, so the scan covers
    // the implicit `table` role; the same markup under `role="grid"` with
    // `aria-rowcount` is scanned by `table-virtualized.spec.ts`, whose fixture
    // is `selectionMode="multi"` and has a `<tfoot>` of its own.
    await open(page, SUMMARY, { width: 1280, height: 800 });
    await page.waitForSelector('tfoot [data-testid="summary-row-total"]');

    const results = await new AxeBuilder({ page })
      .include('[data-table-layout="desktop"]')
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze();
    expect(
      results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html).join(' | ')}`)
    ).toEqual([]);
  });

  test('a page-relative table with the same summary does not pin it', async ({ page }) => {
    // The control for every assertion above. `fit="content"` is the default
    // model: the table has no bottom edge of its own, the foot rides in the
    // flow behind the last row, and the page is what scrolls.
    await open(page, `${FIXTURE}?summary=on&fit=content`, { width: 1280, height: 800 });
    await page.waitForSelector('tfoot [data-testid="summary-row-total"]');

    const free = await readSummary(page, 0);

    expect(free.footPosition).toBe('static');
    expect(free.inBody).toBe(false);
    // Right behind the last row, and — with the page as the scroll context and
    // 60 rows above it — well below the fold: the totals are exactly as far out
    // of view as they were before any of this, which is the model's own answer
    // and not a regression of it.
    const last = free.rows.reduce((a, b) => (a.index > b.index ? a : b));
    expect(Math.abs(free.foot!.top - last.bottom)).toBeLessThanOrEqual(1);
    expect(free.foot!.top).toBeGreaterThan(free.windowHeight);

    const model = await readModel(page);
    expect(model.fit).toBe('content');
    expect(model.pageScrolls.y).toBe(true);
  });
});

/** Which rows a reader can hit right now, and how the box around them stands. */
async function readRows(page: Page) {
  return page.evaluate(() => {
    const box = document.querySelector('[data-table-container]') as HTMLElement;
    const area = [...box.querySelectorAll<HTMLElement>('[data-table-layout]')].find(
      (el) => getComputedStyle(el).display !== 'none'
    )!;
    const cards = area.dataset.tableLayout === 'mobile';
    const rows = [
      ...area.querySelectorAll(
        cards ? '[data-testid^="mobile-card-headline-"]' : 'tbody tr[data-row-index]'
      )
    ];
    // Asked of the point and not of the rectangle: a row under the clip or under
    // the pinned header has a rectangle like any other.
    const hit = (el: Element | null | undefined) => {
      if (!el) return false;
      const { top, height, left } = el.getBoundingClientRect();
      const at = document.elementFromPoint(left + 30, top + height / 2);
      return !!at && el.contains(at);
    };
    const visible = rows.map((row, i) => (hit(row) ? i : -1)).filter((i) => i >= 0);
    return {
      layout: area.dataset.tableLayout,
      visible,
      count: rows.length,
      rowsHeight: area.getBoundingClientRect().height,
      boxHeight: box.getBoundingClientRect().height,
      boxBottom: box.getBoundingClientRect().bottom,
      windowHeight: window.innerHeight,
      pager: hit(box.querySelector('nav')),
      pageScrolls: document.scrollingElement!.scrollHeight > window.innerHeight
    };
  });
}

/** Scroll everything that scrolls to its end, from the rows outwards. */
async function scrollAllTheWay(page: Page) {
  await page.evaluate(() => {
    const row = document.querySelector('[data-table-layout]') as HTMLElement;
    const areas = [...document.querySelectorAll<HTMLElement>('[data-table-layout]')];
    for (const el of areas) el.scrollTo({ top: 1e6, behavior: 'instant' });
    for (let el = row.parentElement; el; el = el.parentElement) {
      // What a reader can scroll. A clipping box scrolls from script alone.
      if (/^(auto|scroll)$/.test(getComputedStyle(el).overflowY)) {
        el.scrollTo({ top: 1e6, behavior: 'instant' });
      }
    }
    window.scrollTo({ top: 1e6, behavior: 'instant' });
  });
}

const PHONE = { width: 390, height: 844 };
const WIDE = { width: 1280, height: 720 };

/**
 * Wait until the box has kept its height for ten frames. The toolbar renders
 * taller in its first ones, and the rows can have their final height meanwhile,
 * so a value that is already right does not say that the layout is done.
 */
async function atRest(page: Page) {
  await page.evaluate(async () => {
    const box = document.querySelector('[data-table-container]') as HTMLElement;
    let last = 0;
    for (let still = 0; still < 10; still++) {
      await new Promise((done) => requestAnimationFrame(done));
      const { height } = box.getBoundingClientRect();
      if (height !== last) still = 0;
      last = height;
    }
  });
}

/** The rows at their least height, and staying there. */
async function settledAtLeastHeight(page: Page) {
  await atRest(page);
  expect((await readRows(page)).rowsHeight).toBeCloseTo(0.4 * PHONE.height, 0);
}

/** Run `change` as soon as there is a body, before the table mounts. */
async function onDocument(page: Page, change: () => void) {
  await page.addInitScript(`addEventListener('DOMContentLoaded', ${change})`);
}

async function growToolbar(page: Page, by: number) {
  await page.evaluate((height) => {
    const line = document.createElement('div');
    line.style.height = `${height}px`;
    document.querySelector('[data-table-toolbar]')!.append(line);
  }, by);
}

const overflowOfBox = (page: Page) =>
  page.evaluate(() => {
    const box = document.querySelector('[data-table-container]')!;
    return { y: getComputedStyle(box).overflowY, by: box.scrollHeight - box.clientHeight };
  });

/** Too little room and nothing that scrolls: 10rem of rows, and all in reach. */
async function expectShell(page: Page) {
  const rest = await readRows(page);
  expect(rest.boxBottom).toBeLessThanOrEqual(rest.windowHeight + 1);
  expect(rest.rowsHeight).toBeCloseTo(160, 0);

  await scrollAllTheWay(page);
  const end = await readRows(page);
  expect(end.visible.at(-1)).toBe(end.count - 1);
  expect(end.pager).toBe(true);
}

test.describe('fit="viewport" — the rows under content that fills the viewport', () => {
  // The measured case of #678: 712px of filters above the list on a phone. What
  // the box had left went to the search field and the pager, and the rows got
  // the 2px of their own border.
  for (const shell of ['page', 'pane', 'card', 'fixed-bar']) {
    test(`they keep a readable share, and all of them are in reach (${shell})`, async ({
      page
    }) => {
      await open(page, `${FIXTURE}?above=712&rows=60&shell=${shell}`, PHONE);
      await settledAtLeastHeight(page);
      const rest = await readRows(page);
      // The price, and the reason the share is not larger: one scroller more.
      expect(rest.pageScrolls).toBe(shell !== 'pane');

      await scrollAllTheWay(page);
      const end = await readRows(page);
      expect(end.visible.at(-1)).toBe(end.count - 1);
      expect(end.visible.length).toBeGreaterThanOrEqual(3);
      expect(end.pager).toBe(true);
    });
  }

  test('a pane whose own end is cut off scrolls to the rows all the same', async ({ page }) => {
    // As tall as the window and below a bar, like `100vh` under the address bar
    // of a phone.
    await onDocument(page, () => {
      const style = document.createElement('style');
      style.textContent = 'main { flex: none; height: 100dvh; padding-bottom: 5rem; }';
      document.head.append(style);
    });
    await open(page, `${FIXTURE}?above=900&rows=60&shell=pane`, PHONE);
    await settledAtLeastHeight(page);

    await scrollAllTheWay(page);
    const end = await readRows(page);
    expect(end.visible.at(-1)).toBe(end.count - 1);
    expect(end.pager).toBe(true);
  });

  test('a grid keeps rows between its pinned header and its pinned summary', async ({ page }) => {
    for (const viewport of [
      { width: 844, height: 390 },
      { width: 1280, height: 500 }
    ]) {
      await open(page, `${FIXTURE}?summary=on&above=${viewport.height - 80}`, viewport);
      await atRest(page);
      await page.evaluate(() => window.scrollTo({ top: 1e6, behavior: 'instant' }));
      const rows = await readRows(page);
      expect(rows.layout).toBe('desktop');
      expect(rows.visible.length, `rows at ${viewport.height}px`).toBeGreaterThanOrEqual(2);
    }
  });

  test('a short table stays as tall as its content', async ({ page }) => {
    for (const shell of ['page', 'frozen']) {
      await open(page, `${FIXTURE}?above=690&rows=1&shell=${shell}`, PHONE);
      await atRest(page);
      const one = await readRows(page);
      expect(one.count).toBe(1);
      expect(one.rowsHeight).toBeLessThan(120);
      expect(one.rowsHeight).toBeGreaterThan(40);
    }
  });

  test('the box changes with the window and never jumps', async ({ page }) => {
    // From where the box fills its room to where the rows are at their least
    // height, and past the size at which nothing is left below the content.
    const heights: number[] = [];
    await open(page, `${FIXTURE}?above=300&rows=60`, { width: 390, height: 780 });
    for (let height = 780; height >= 240; height -= 12) {
      await page.setViewportSize({ width: 390, height });
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
      );
      heights.push((await readRows(page)).boxHeight);
    }
    const steps = heights.slice(1).map((height, i) => Math.abs(height - heights[i]));

    expect(Math.max(...steps)).toBeLessThanOrEqual(12.5);
    // POSITIVE CONTROL: it did change, over both halves of the cap.
    expect(heights[0] - heights[heights.length - 1]).toBeGreaterThan(150);
  });

  test('a line of chips costs the rows nothing once they are at their least height', async ({
    page
  }) => {
    await open(page, `${FIXTURE}?above=712&rows=60`, PHONE);
    await settledAtLeastHeight(page);
    const before = await readRows(page);

    // Under the scroll lock of an open sheet, which is where filters are picked
    // on a phone: the lock reads like a shell that does not scroll.
    await page.evaluate(() => {
      document.body.style.overflow = 'hidden';
      const chips = document.createElement('div');
      chips.style.height = '36px';
      document.querySelector('[data-table-toolbar]')?.append(chips);
    });
    await expect
      .poll(async () => (await readRows(page)).boxHeight)
      .toBeCloseTo(before.boxHeight + 36, 0);
    expect((await readRows(page)).rowsHeight).toBeCloseTo(before.rowsHeight, 0);
  });

  // The library locks through the style of <body>, others through a class. Neither
  // resizes anything when it ends.
  for (const lock of ['style', 'class']) {
    test(`a table that mounts under the lock of a closing drawer grows when that ends (${lock})`, async ({
      page
    }) => {
      await onDocument(page, () => {
        const style = document.createElement('style');
        style.textContent = '.locked { overflow: hidden; }';
        document.head.append(style);
      });
      await onDocument(
        page,
        lock === 'style'
          ? () => {
              document.body.style.overflow = 'hidden';
            }
          : () => {
              document.documentElement.classList.add('locked');
            }
      );
      await open(page, `${FIXTURE}?above=660&rows=60`, PHONE);
      await atRest(page);
      // Until then the page is a shell like any other.
      await expectShell(page);

      await page.evaluate(() => {
        document.body.style.overflow = '';
        document.documentElement.classList.remove('locked');
      });
      await settledAtLeastHeight(page);
    });
  }

  test('a page that becomes a shell keeps the box to its room', async ({ page }) => {
    await onDocument(page, () => {
      const style = document.createElement('style');
      style.textContent = '.full, .full body { height: 100%; overflow: hidden; }';
      document.head.append(style);
    });
    await open(page, `${FIXTURE}?above=660&rows=60`, PHONE);
    await settledAtLeastHeight(page);

    await page.evaluate(() => document.documentElement.classList.add('full'));
    await atRest(page);
    await expectShell(page);
  });

  test('a body that scrolls under a fixed html is a pane', async ({ page }) => {
    await onDocument(page, () => {
      const style = document.createElement('style');
      style.textContent =
        'html, body { height: 100%; } html { overflow: hidden; } body { overflow: auto; }';
      document.head.append(style);
    });
    await open(page, `${FIXTURE}?above=712&rows=60`, PHONE);
    await settledAtLeastHeight(page);

    await scrollAllTheWay(page);
    const end = await readRows(page);
    expect(end.visible.at(-1)).toBe(end.count - 1);
    expect(end.pager).toBe(true);
  });

  for (const shell of ['frozen', 'wrapped']) {
    test(`where nothing scrolls the box ends with the window, and as a whole it scrolls (${shell})`, async ({
      page
    }) => {
      await open(page, `${FIXTURE}?above=660&rows=60&shell=${shell}`, PHONE);
      await atRest(page);
      await expectShell(page);
    });
  }

  test('a short table that gets long ends with the window as well', async ({ page }) => {
    await open(page, `${FIXTURE}?above=450&rows=1&shell=frozen&nested=on`, WIDE);
    // A parent with a height of its own: the box growing in it resizes nothing.
    await page.evaluate(() => {
      document.querySelector('[data-table-container]')!.parentElement!.style.height = '270px';
    });
    await atRest(page);
    const short = await readRows(page);
    expect(short.boxBottom).toBeLessThan(short.windowHeight);

    await page.locator('tbody tr[data-row-index] button').first().click();
    await atRest(page);
    const long = await readRows(page);
    expect(long.rowsHeight).toBeGreaterThan(short.rowsHeight);
    expect(long.boxBottom).toBeLessThanOrEqual(long.windowHeight + 1);
  });

  test('where nothing scrolls and the rows have 10rem, they are all that does', async ({
    page
  }) => {
    await open(page, `${FIXTURE}?above=330&rows=60&shell=frozen`, WIDE);
    await atRest(page);
    const rest = await readRows(page);
    expect(rest.boxHeight).toBeCloseTo(WIDE.height - 330, 0);
    // Less than the share a page would scroll for, and more than 10rem.
    expect(rest.rowsHeight).toBeGreaterThan(160);
    expect(rest.rowsHeight).toBeLessThan(0.4 * WIDE.height);
    expect(await overflowOfBox(page)).toEqual({ y: 'visible', by: 0 });

    // The reader's place holds while the window changes, down to where the box
    // scrolls too and back, and the pager never leaves.
    await scrollAllTheWay(page);
    for (const height of [715, 660, 600, 715, 720]) {
      await page.setViewportSize({ width: WIDE.width, height });
      await atRest(page);
      if (height > 600) expect((await readRows(page)).pager, `${height}px`).toBe(true);
    }
    const end = await readRows(page);
    expect(end.visible.at(-1)).toBe(end.count - 1);
  });

  test('a box that scrolls as a whole stays where it was scrolled to', async ({ page }) => {
    await open(page, `${FIXTURE}?above=660&rows=60&shell=frozen`, PHONE);
    await atRest(page);
    await scrollAllTheWay(page);
    const tops = () =>
      page.evaluate(() =>
        [
          document.querySelector('[data-table-container]')!,
          ...document.querySelectorAll('[data-table-layout]')
        ].map((el) => Math.round(el.scrollTop))
      );
    const before = await tops();
    expect(Math.min(before[0], Math.max(...before.slice(1)))).toBeGreaterThan(0);

    await growToolbar(page, 1);
    await atRest(page);
    // Scroll anchoring may follow the pixel.
    const moved = (await tops()).map((top, i) => Math.abs(top - before[i]));
    expect(Math.max(...moved)).toBeLessThanOrEqual(1);
    expect((await readRows(page)).pager).toBe(true);
  });

  test('the box grows once the panel around it is open', async ({ page }) => {
    await open(page, `${FIXTURE}?above=660&rows=60&shell=pane`, PHONE);
    await page.evaluate(() => {
      const around = document.querySelector('[data-table-container]')!.parentElement!;
      const panel = document.createElement('div');
      panel.id = 'panel';
      panel.style.cssText = 'height: 120px; overflow: hidden';
      around.replaceWith(panel);
      panel.append(around);
    });
    await growToolbar(page, 1);
    await atRest(page);
    expect((await readRows(page)).boxHeight).toBeCloseTo(PHONE.height - 660, 0);

    // The panel is all that changes: the box in it has kept its height.
    await page.evaluate(() => {
      document.getElementById('panel')!.style.height = '';
    });
    await settledAtLeastHeight(page);
  });

  test('a table in the detail of a row keeps its rows inside its own box', async ({ page }) => {
    await open(page, `${FIXTURE}?above=560&rows=5&shell=frozen&nested=on`, WIDE);
    await page.locator('tbody tr[data-row-index] button').first().click();
    // Rendered into the cards too, which are not on screen here.
    const NESTED = '[data-table-layout="desktop"] [data-table-container]';
    await expect(page.locator(NESTED)).toHaveCount(1);
    await atRest(page);

    const [outer, inner] = await page.evaluate(
      (nested) =>
        ['[data-table-container]', nested].map((selector) => {
          const box = document.querySelector(selector)!;
          const area = [...box.children].find(
            (el) => el.matches('[data-table-layout]') && getComputedStyle(el).display !== 'none'
          )!;
          const { bottom, height } = area.getBoundingClientRect();
          return { past: bottom - box.getBoundingClientRect().bottom, height };
        }),
      NESTED
    );
    // POSITIVE CONTROL: the outer one scrolls as a whole, so its rows do go past.
    expect(outer.past).toBeGreaterThan(0);
    expect(inner.past).toBeLessThanOrEqual(0);
    expect(inner.height).toBeCloseTo(0.4 * WIDE.height, 0);
  });

  for (const shell of ['page', 'frozen']) {
    test(`a transition on every property of the box comes to an end (${shell})`, async ({
      page
    }) => {
      await open(page, `${FIXTURE}?above=560&rows=60&shell=${shell}&motion=on`, PHONE);
      // `!important` cannot be switched off for the measurement, and where the
      // page scrolls it does not have to be.
      const weight = shell === 'page' ? '!important' : '';
      await page.addStyleTag({
        content: `html [data-table-container] { transition: all 0.3s ${weight}; }`
      });
      await growToolbar(page, 2);
      await page.waitForTimeout(800);
      const writes = await page.evaluate(async () => {
        let count = 0;
        new MutationObserver((records) => {
          count += records.length;
        }).observe(document.querySelector('[data-table-container]')!, { attributes: true });
        for (let i = 0; i < 30; i++) await new Promise((done) => requestAnimationFrame(done));
        return count;
      });
      expect(writes).toBe(0);
      if (shell === 'page') await settledAtLeastHeight(page);
      else await expectShell(page);
    });
  }
});
