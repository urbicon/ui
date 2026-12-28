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
const button = (page: Page, name: string) => page.getByRole('button', { name }).click();
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).click();

test('three quick clicks add three tags', async ({ page }) => {
  await open(page);
  for (const tag of ['noir', 'silent', 'war']) {
    await page.getByRole('button', { name: `Add ${tag}` }).click();
  }
  await expect(page.getByTestId('tags')).toHaveText('noir silent war');
  await expect(page.getByTestId('loaded')).toHaveText('?tag=noir&tag=silent&tag=war');
});

test('four tags added in a loop with `await tick()` all stay', async ({ page }) => {
  await open(page);
  await button(page, 'All tags');
  await expect(page.getByTestId('loaded')).toHaveText('?tag=noir&tag=silent&tag=war&tag=western');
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

test('a click on a `#hash` link leaves the change under way alone', async ({ page }) => {
  await open(page);
  await button(page, 'Open only');
  await link(page, 'To the table');
  await expect(page).toHaveURL(/#table$/);
  await button(page, 'Add noir');
  await expect(page.getByTestId('loaded')).toHaveText('?status=open&tag=noir');
});

test('a link to the same address takes back the change under way', async ({ page }) => {
  await open(page);
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await button(page, 'Search for Ada');
  await expect(search).toHaveValue('ada');
  await link(page, 'Start over');
  await expect(search).toHaveValue('');
  await button(page, 'Add noir');
  await expect(page.getByTestId('loaded')).toHaveText('?tag=noir');
  expect(query(page)).toEqual({ tag: 'noir' });
});

test('a filter clicked while a link is loading wins, and the table shows what the URL says', async ({
  page
}) => {
  await open(page);
  const search = page.getByRole('textbox', { name: 'Search', exact: true });
  await link(page, 'Search for Grace');
  await page.waitForTimeout(150);
  await button(page, 'Open only');
  await expect(page.getByTestId('loaded')).toHaveText('?status=open');
  await expect(search).toHaveValue('');

  await link(page, 'Search for Grace');
  await expect(page.getByTestId('loaded')).toHaveText('?q=grace');
  await expect(search).toHaveValue('grace');
  await page.goBack({ waitUntil: 'commit' });
  await page.waitForTimeout(150);
  await button(page, 'Add noir');
  await expect(page.getByTestId('loaded')).toHaveText('?q=grace&tag=noir');
  await expect(search).toHaveValue('grace');
});

test('a search after the click on a download reaches the URL', async ({ page }) => {
  // As with a file that the browser saves, the page stays; WebKit has no download for a
  // response that a test makes up.
  await page.route('**/robots.txt', (route) => route.fulfill({ status: 204 }));
  await open(page);
  const answered = page.waitForRequest('**/robots.txt');
  await link(page, 'Export');
  await answered;
  await page.getByRole('textbox', { name: 'Search', exact: true }).fill('ada');
  await expect(page.getByTestId('loaded')).toHaveText('?q=ada');
});

test('a table opened by the click that sets its search shows it', async ({ page }) => {
  await open(page);
  await button(page, 'Open the late table');
  const search = page.getByRole('textbox', { name: 'Late search' });
  await expect(search).toHaveValue('ada');
  await expect(page.getByTestId('loaded')).toHaveText('?late_q=ada');
  await expect(search).toHaveValue('ada');
});

// The search is sent 300 ms after typing: once while the next page is loading, once while
// this one fades out and the next one is there.
for (const [name, target] of [
  ['Page two', '?tab=2'],
  ['Page two, fast', '?fast']
] as const) {
  test(`${name}: a click after typing leads there, without the search`, async ({ page }) => {
    await open(page);
    await page.getByRole('textbox', { name: 'Search', exact: true }).fill('abc');
    await link(page, name);
    const heading = page.getByRole('heading', { name: /^URL state, page/ });
    await expect(heading).toHaveText(['URL state, page two']);
    await page.waitForTimeout(700);
    expect(new URL(page.url()).search).toBe(target);
    await expect(page.getByTestId('loaded')).toHaveText(target);
  });
}

/** Page one fades out, so for 400 ms both pages are there and bind the same keys. */
async function toPageTwo(page: Page) {
  await link(page, 'Page two');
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
