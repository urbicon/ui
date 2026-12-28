import { expect, type Page, test } from '@playwright/test';

/**
 * The URL helpers next to each other on SvelteKit's own router. The unit suites run
 * against a double of `goto`; what it is told to do about an overtaken navigation, and
 * when `goto` settles, is held against the real one here. Each `load` takes 500 ms.
 */
async function open(page: Page) {
  await page.goto('/test-fixtures/url-state/one', { waitUntil: 'load' });
  await page.waitForSelector('[data-hydrated]');
}

const query = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

test('three quick clicks add three tags', async ({ page }) => {
  await open(page);
  for (const tag of ['noir', 'silent', 'war']) {
    await page.getByRole('button', { name: `Add ${tag}` }).click();
  }
  await expect(page.getByTestId('tags')).toHaveText('noir silent war');
  await expect(page.getByTestId('loaded')).toHaveText('?tag=noir&tag=silent&tag=war');
});

for (const [when, wait] of [
  ['still debounced', 50],
  ['loading', 450]
] as const) {
  test(`a filter clicked while the search is ${when} keeps the search`, async ({ page }) => {
    await open(page);
    const search = page.getByRole('textbox', { name: 'Search', exact: true });
    await search.fill('ada');
    await page.waitForTimeout(wait);
    await page.getByRole('button', { name: 'Open only' }).click();
    await expect(page.getByTestId('loaded')).toHaveText(/status=open/);
    await expect(page.getByTestId('loaded')).toHaveText(/q=ada/);
    await expect(search).toHaveValue('ada');
    expect(query(page)).toEqual({ q: 'ada', status: 'open' });
  });
}

test('text typed while the search is loading stays', async ({ page }) => {
  await open(page);
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await search.fill('a');
  await page.waitForTimeout(700);
  await search.fill('ada');
  await expect(page.getByTestId('loaded')).toHaveText('?q=ada');
  await expect(search).toHaveValue('ada');
});

/** Page one fades out, so for 400 ms both pages are there and bind the same keys. */
async function toPageTwo(page: Page) {
  await page.getByRole('link', { name: 'Page two' }).click();
  const heading = page.getByRole('heading', { name: /^URL state, page/ });
  await expect(heading).toHaveCount(2);
  await expect(heading).toHaveText(['URL state, page two']);
}

test('back restores the search', async ({ page }) => {
  await page.goto('/test-fixtures/url-state/one?q=grace', { waitUntil: 'load' });
  await page.waitForSelector('[data-hydrated]');
  await toPageTwo(page);
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await expect(search).toHaveValue('');
  await page.goBack();
  await expect(search).toHaveValue('grace');
});

test('a search on the next page starts from that page', async ({ page }) => {
  await open(page);
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await search.fill('abc');
  await page.waitForTimeout(400);
  await toPageTwo(page);
  await search.fill('hello');
  await expect(page.getByTestId('loaded')).toHaveText('?tab=2&q=hello');
});
