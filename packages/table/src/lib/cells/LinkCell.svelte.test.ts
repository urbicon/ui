// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TableColumns } from '#lib/factories/index.js';
import type { LinkCellProps } from './cells.types';
import LinkCell from './LinkCell.svelte';
import { isLinkAddress } from './link-address';

/**
 * Which addresses `LinkCell` turns into a link. A row's data is often written
 * by somebody other than the reader who clicks it, so a scheme that would run
 * code in the app, or open a document made from the address itself, is drawn
 * as an invalid link — wherever the address came from.
 */

type Row = Record<string, unknown>;

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function renderCell(props: LinkCellProps<Row>) {
  const instance = mount(LinkCell<Row>, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
  return {
    anchor: document.body.querySelector('a'),
    text: document.body.textContent?.trim(),
    title: document.body.querySelector('a, span')?.getAttribute('title')
  };
}

/** The ways an address reaches the cell. */
const SOURCES: Record<string, (address: unknown) => LinkCellProps<Row>> = {
  urlKey: (url) => ({ item: { url }, urlKey: 'url' }),
  'a nested urlKey': (url) => ({ item: { site: { url } }, urlKey: 'site.url' }),
  'an href string': (url) => ({ item: {}, href: url as string }),
  'an href function': (url) => ({ item: { url }, href: (item) => item.url as string }),
  'the link() factory': (url) =>
    TableColumns.link<Row>('url').componentProps?.({ url }) as LinkCellProps<Row>
};

const LINKS = [
  'https://example.com/a?b=c#d',
  'HTTP://EXAMPLE.COM',
  '//example.com/a',
  '/orders/7',
  'orders/7',
  '../7',
  '?page=2',
  '#notes',
  'mailto:ada@example.com',
  'tel:+4912345',
  // An app's own scheme is the app's own decision.
  'slack://channel?id=C1',
  'vscode://file/a.ts',
  'blob:https://example.com/0b1c',
  // A scheme needs to be one: these words are in the path or the query.
  '/docs/javascript:intro',
  './data:sheet',
  '?next=javascript:'
];

const NOT_LINKS = [
  'javascript:void 0',
  'JavaScript:void 0',
  ' javascript:void 0',
  '\u0000\u001fjavascript:void 0',
  'java\tscript:void 0',
  'java\r\nscript:void 0',
  'javascript\n:void 0',
  'javascript://example.com/%0avoid 0',
  'vbscript:x',
  'VBScript:x',
  'data:text/html,hello',
  'data:,hello',
  '\tDATA:text/plain,hello',
  // No address at all to the URL parser.
  'https://',
  'http://['
];

describe.each(Object.entries(SOURCES))('an address from %s', (_, from) => {
  it.each(LINKS)('%j is a link, unchanged', (address) => {
    const { anchor } = renderCell(from(address));
    expect(anchor?.getAttribute('href')).toBe(address);
  });

  it.each(NOT_LINKS)('%j is drawn as an invalid link', (address) => {
    const { anchor, title } = renderCell(from(address));
    expect(anchor).toBeNull();
    expect(document.body.innerHTML).not.toContain('href');
    expect(title).toBe('Invalid link');
  });

  it.each([null, undefined, '', '   ', 42, { href: '/x' }])('%j is no address', (address) => {
    expect(renderCell(from(address)).anchor).toBeNull();
  });
});

describe('an invalid link', () => {
  it('shows the label the row was given', () => {
    const { text } = renderCell({
      item: { url: 'data:,hello', label: 'Report' },
      urlKey: 'url',
      textKey: 'label'
    });
    expect(text).toBe('Report');
  });

  it('shows the address itself when there is no label', () => {
    expect(renderCell({ item: { url: 'data:,hello' }, urlKey: 'url' }).text).toBe('data:,hello');
  });

  it('answers to no click and no key', () => {
    const onClick = vi.fn();
    renderCell({ item: { url: 'data:,hello' }, urlKey: 'url', onClick });
    const cell = document.body.querySelector('span[title]') as HTMLElement;
    cell.click();
    cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onClick).not.toHaveBeenCalled();
    expect(cell.tabIndex).toBe(-1);
  });
});

describe('a disabled link', () => {
  const props = { item: {}, href: 'https://example.com/a', text: 'Report', disabled: true };

  it('is a link that leads nowhere, by pointer and by key', () => {
    const onClick = vi.fn();
    const { anchor } = renderCell({ ...props, onClick });
    expect(anchor).toBeNull();
    expect(document.body.innerHTML).not.toContain('href');

    const link = screen.getByRole('link', { name: 'Report' });
    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.tabIndex).toBe(-1);
    link.click();
    link.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('is not called invalid', () => {
    renderCell(props);
    expect(screen.queryByTitle('Invalid link')).toBeNull();
  });

  // A name of its own beside the title of the box around it: Firefox reads the
  // cell as "Report Report" then.
  it('carries its label as text only', () => {
    renderCell(props);
    expect(document.querySelector('[aria-label]')).toBeNull();
  });
});

describe('a label that may be cut', () => {
  const url = 'https://example.com/a/b';
  const label = 'A label longer than its column';
  /** What a pointer over the text shows: the nearest title from the text outwards. */
  const hover = (shown: string) => {
    let node: Element | null = screen.getByText(shown, { ignore: false });
    // `pointer-events-none` on the link hands the pointer to the box around it.
    if (node.closest('.pointer-events-none'))
      node = node.closest('.pointer-events-none')!.parentElement;
    return node?.closest('[title]')?.getAttribute('title');
  };

  it.each([
    { what: 'whole', maxLength: undefined, shown: label },
    { what: 'cut by maxLength', maxLength: 10, shown: 'A label...' }
  ])('$what: the hover has label and address, the link says each once', ({ maxLength, shown }) => {
    renderCell({ item: {}, href: url, text: label, maxLength });
    expect(hover(shown)).toBe(`${label}\n${url}`);
    expect(screen.getAllByRole('link', { name: label, description: url })).toHaveLength(1);
    // The title with the label in it stays out of the accessibility tree.
    expect(
      document.querySelector('[title*="A label"]')?.closest('[aria-hidden="true"]')
    ).not.toBeNull();
  });

  it.each([
    { what: 'the address itself', props: { text: url }, shown: url },
    { what: 'taken from the address', props: {}, shown: 'example.com/a/b' }
  ])('$what: the hover has the address once', ({ props, shown }) => {
    renderCell({ item: {}, href: url, ...props });
    expect(hover(shown)).toBe(url);
    expect(screen.getAllByTitle(url)).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: shown })).toHaveLength(1);
  });

  it.each([
    { what: 'invalid', props: { href: 'data:,x' } },
    { what: 'disabled', props: { href: url, disabled: true } }
  ])('a link that is $what shows the label on hover', ({ props }) => {
    renderCell({ item: {}, text: label, ...props });
    expect(hover(label)).toBe(label);
  });
});

it.each([
  ['active', false],
  ['disabled', true]
])('has a test id, %s', (_, disabled) => {
  const item = { id: 7, url: 'https://example.com' };
  renderCell({ item, urlKey: 'url', disabled });
  expect(document.querySelector('[data-testid="link-cell-7"]')).not.toBeNull();
  dispose?.();
  renderCell({ item, urlKey: 'url', disabled, testId: 'site' });
  expect(document.querySelector('[data-testid="site"]')).not.toBeNull();
});

it('reads the scheme like the element the cell renders does', () => {
  // The anchor's own parser is the oracle: over every short run of characters
  // in front of, inside and behind the scheme's name, no address passes whose
  // element reports one of the three. Asked of the function, because a mounted
  // cell per address takes longer than a test may on a slow runner.
  const fillers = ['', ' ', '\t', '\n', '\r', '\u0000', '\u0001', '\u000b', '\u000c', '\u001f'];
  fillers.push('\u007f', '\u00a0', '\u200b', '\ufeff', '/', '\\', '%', '.');
  const probe = document.createElement('a');
  let scripts = 0;
  const wrong: string[] = [];

  for (const word of ['javascript', 'vbscript', 'data']) {
    for (const before of fillers) {
      for (const inside of fillers) {
        for (const behind of fillers) {
          const address = `${before}${word.slice(0, 3)}${inside}${word.slice(3)}${behind}:x`;
          probe.setAttribute('href', address);
          const runs = ['javascript:', 'vbscript:', 'data:'].includes(probe.protocol);
          if (runs) scripts++;
          if (runs === isLinkAddress(address)) wrong.push(JSON.stringify(address));
        }
      }
    }
  }
  expect(wrong).toEqual([]);
  // Positive control: the walk met both kinds.
  expect(scripts).toBeGreaterThan(100);
});
