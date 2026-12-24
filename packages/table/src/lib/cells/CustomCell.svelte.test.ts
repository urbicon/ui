// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import CopyButton from './CopyButton.svelte';
import CustomCell from './CustomCell.svelte';
import type { CustomCellProps } from './cells.types';

type Row = { id: number; note: string };

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

describe('CustomCell content', () => {
  it('renders the returned string as text, never as markup', () => {
    const note = '<img src=x onerror="window.__customCellXss = true">';
    const instance = mount(CustomCell<Row>, {
      target: document.body,
      props: { item: { id: 1, note }, content: (row: Row) => row.note }
    });
    dispose = () => unmount(instance);
    flushSync();

    const cell = document.querySelector('[data-testid="custom-cell-1"]');
    expect(cell?.querySelector('img')).toBeNull();
    expect(cell?.textContent?.trim()).toBe(note);
  });
});

describe('CustomCell title', () => {
  const titleOf = (props: Partial<CustomCellProps<Row>>) => {
    const instance = mount(CustomCell<Row>, {
      target: document.body,
      props: { item: { id: 1, note: 'First line\nsecond line' }, ...props }
    });
    dispose = () => unmount(instance);
    flushSync();
    return document.querySelector('[data-testid="custom-cell-1"]')?.getAttribute('title');
  };
  const content = (row: Row) => row.note;

  it('is the content, which may be cut', () => {
    expect(titleOf({ content })).toBe('First line second line');
  });

  it('gives way to a title of its own', () => {
    expect(titleOf({ content, title: 'Own' })).toBe('Own');
  });

  it.each([
    ['content that wraps', { content, wrap: true }],
    ['no text', { content: () => '' }],
    ['a component, which goes before the content', { content, component: CopyButton }],
    ['neither', {}]
  ] as Array<[string, Partial<CustomCellProps<Row>>]>)('is missing for %s', (_, props) => {
    expect(titleOf(props)).toBeNull();
  });
});
