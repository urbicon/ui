// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { TableOfContentsHeading, TableOfContentsProps } from './index';
import TableOfContents from './TableOfContents.svelte';

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

const heading = (id: string, level: number): TableOfContentsHeading => ({ id, level, text: id });

function render(props: TableOfContentsProps) {
  const state = $state(props);
  const instance = mount(TableOfContents, { target: document.body, props: state });
  dispose = () => unmount(instance);
  flushSync();
  return state;
}

/** The list as nested arrays of link texts. */
function outline(list = document.querySelector('nav > ul')): unknown[] {
  return [...(list?.children ?? [])].flatMap((item) => {
    const sub = item.querySelector(':scope > ul');
    const text = item.querySelector(':scope > a')?.textContent;
    return sub ? [text, outline(sub)] : [text];
  });
}

describe('TableOfContents', () => {
  it('nests the headings by rank, whatever rank comes first or is left out', () => {
    render({
      headings: [
        heading('a', 3),
        heading('b', 2),
        heading('b1', 4),
        heading('b2', 3),
        heading('b2x', 4),
        heading('c', 2)
      ]
    });
    expect(outline()).toEqual(['a', 'b', ['b1', 'b2', ['b2x']], 'c']);
  });

  it('links each entry to its heading and names the navigation', () => {
    render({ headings: [heading('größe', 2)] });
    expect(screen.getByRole('navigation', { name: 'Page contents' })).toBeTruthy();
    expect(screen.getByRole('link').getAttribute('href')).toBe('#größe');
  });

  it('leaves the name to a heading that is given for it', () => {
    render({ headings: [heading('a', 2)], 'aria-labelledby': 'contents' });
    const nav = document.querySelector('nav');
    expect(nav?.getAttribute('aria-labelledby')).toBe('contents');
    expect(nav?.hasAttribute('aria-label')).toBe(false);
  });

  it('marks the section it is told, and only that one', () => {
    const props = render({ headings: [heading('a', 2), heading('a1', 3)], activeId: 'a1' });
    const current = () =>
      screen.getAllByRole('link').map((link) => link.getAttribute('aria-current'));
    expect(current()).toEqual([null, 'location']);
    props.activeId = 'a';
    flushSync();
    expect(current()).toEqual(['location', null]);
  });

  it('lists the lower headings of the current section only, when asked to', () => {
    const headings = [
      heading('a', 2),
      heading('a1', 3),
      heading('a1x', 4),
      heading('b', 2),
      heading('b1', 3)
    ];
    const props = render({ headings, subheadings: 'current', activeId: '' });
    expect(outline()).toEqual(['a', 'b']);
    props.activeId = 'a1x';
    flushSync();
    expect(outline()).toEqual(['a', ['a1', ['a1x']], 'b']);
  });

  it('follows the scroll position by itself', () => {
    const section = document.createElement('h2');
    section.id = 'a';
    section.getBoundingClientRect = () => ({ top: 10 }) as DOMRect;
    document.body.append(section);
    render({ headings: [heading('a', 2), heading('b', 2)] });
    expect(screen.getByRole('link', { current: 'location' }).textContent).toBe('a');
  });
});
