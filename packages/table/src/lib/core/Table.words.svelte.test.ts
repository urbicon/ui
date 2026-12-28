// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import LocaleTableHarness from './__fixtures__/LocaleTableHarness.svelte';

/** The words the table writes for a value that has none of its own. */

const ITEMS = [
  { id: 1, name: 'a', open: true },
  { id: 2, name: 'b', open: false },
  { id: 3, name: 'c', open: null },
  { id: 4, name: 'd', open: '' }
];
const COLUMNS = [
  { accessor: 'name', title: 'Name' },
  { accessor: 'open', title: 'Open' }
];

let comp: Record<string, unknown> | undefined;
afterEach(() => {
  if (comp) unmount(comp);
  comp = undefined;
  document.body.replaceChildren();
});

function mountTable(locale: string, props: Record<string, unknown> = {}) {
  comp = mount(LocaleTableHarness as never, {
    target: document.body,
    props: { locale, items: ITEMS, columns: COLUMNS, ...props } as never
  }) as Record<string, unknown>;
  flushSync();
}
const texts = (selector: string) =>
  [...document.querySelectorAll(selector)].map((el) => el.textContent?.trim());

describe.each([
  ['en', ['Yes', 'No'], ['Unassigned', '(No group)']],
  ['de', ['Ja', 'Nein'], ['Nicht zugeordnet', '(Keine Gruppe)']]
])('in %s', (locale, words, noValue) => {
  it('a boolean', () => {
    mountTable(locale);
    expect(texts('tbody td[data-testid$="-open"]').slice(0, 2)).toEqual(words);
    const cards = texts('[data-table-layout="mobile"] [data-testid^="mobile-card-"]');
    for (const [i, word] of words.entries()) {
      expect(cards.some((card) => card?.includes(ITEMS[i].name) && card.includes(word))).toBe(true);
    }
  });

  it('the group of a boolean, and of rows without a value', () => {
    mountTable(locale, { viewDefaults: { groupBy: 'open' } });
    const headers = [
      ...document.querySelectorAll('[data-table-layout="desktop"] [data-group-toggle]')
    ].map((el) => el.getAttribute('aria-label') ?? '');
    const mobile = texts('[data-table-layout="mobile"] :is(h2, h3, h4)');
    for (const [i, name] of [...words, ...noValue].entries()) {
      expect(
        headers.some((header) => header.startsWith(`${name} `)),
        name
      ).toBe(true);
      expect(
        mobile.some((header) => header?.startsWith(name)),
        `${i}: ${name}`
      ).toBe(true);
    }
  });
});

it('`groupOrder` goes by the value, not by the word', () => {
  mountTable('de', {
    viewDefaults: { groupBy: 'open' },
    groupOrder: ['Unassigned', 'false', 'true']
  });
  const keys = [...document.querySelectorAll<HTMLElement>('tr[data-group-key]')].map(
    (row) => row.dataset.groupKey
  );
  expect(keys).toEqual(['Unassigned', 'false', 'true', '']);
});
