import { expect, test } from '@playwright/test';

/**
 * No page of the docs site scrolls sideways at 320 px, the width WCAG 1.4.10
 * asks content to reflow to. What widens a page is often a component in a flex
 * or grid parent, which no component test lays out. Content that `overflow: hidden`
 * cuts off does not widen the page, so it passes here.
 *
 * The pages come from the site's own sitemap, in `CHUNKS` tests that can run
 * beside each other.
 */
const CHUNKS = 6;

test.use({ viewport: { width: 320, height: 800 } });

for (let chunk = 0; chunk < CHUNKS; chunk++) {
  test(`no page is wider than a 320 px screen (${chunk + 1}/${CHUNKS})`, async ({
    context,
    request
  }) => {
    test.setTimeout(240_000);

    const sitemap = await (await request.get('/sitemap.xml')).text();
    const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      ([, url]) => new URL(url as string).pathname
    );
    expect(paths.length).toBeGreaterThan(CHUNKS);

    const wide: string[] = [];
    for (const path of paths.filter((_, index) => index % CHUNKS === chunk)) {
      // A tab of its own: on the dev server a tab that goes from page to page misses a
      // hydration now and then.
      const page = await context.newPage();
      await page.goto(path);
      await page.waitForSelector('html[data-hydrated]');
      const excess = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      if (excess > 0) wide.push(`${path}: ${excess}px`);
      await page.close();
    }

    expect(wide).toEqual([]);
  });
}
