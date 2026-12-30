// @vitest-environment jsdom
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { StatTileProps } from './index';
import StatTile from './StatTile.svelte';

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(props: Partial<StatTileProps> = {}) {
  const instance = mount(StatTile, {
    target: document.body,
    props: { label: 'Open invoices', value: '5', ...props }
  });
  dispose = () => unmount(instance);
  flushSync();
  return document.body.firstElementChild as HTMLElement;
}

const snippet = (html: string) => createRawSnippet(() => ({ render: () => html }));
const text = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();
const holding = (word: string) =>
  [...document.querySelectorAll('p, div')].filter((el) => text(el) === word).at(-1);

describe('StatTile', () => {
  it('is a label and a number, with nothing standing in for a missing trend', () => {
    const tile = render();
    expect(tile.tagName).toBe('DIV');
    expect(text(tile)).toBe('Open invoices 5');
    expect(tile.querySelectorAll('p')).toHaveLength(2);
    expect(tile.querySelector('svg, [aria-hidden]')).toBeNull();
  });

  it('reads name, number, change and context in that order', () => {
    const tile = render({
      sublabel: 'vs. April',
      trend: snippet('<span>+12%</span>'),
      children: snippet('<span>chart</span>')
    });
    expect(text(tile)).toBe('Open invoices 5 +12% vs. April chart');
  });

  it('is one link with href, and keeps the icon out of its name', () => {
    const tile = render({
      href: '/invoices',
      icon: snippet('<svg><title>Receipt</title></svg>')
    });
    expect(tile.tagName).toBe('A');
    expect(tile.getAttribute('href')).toBe('/invoices');
    expect(tile.querySelector('svg')?.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('colours the value and nothing else', () => {
    render({ sublabel: 'two overdue' });
    const before = [holding('Open invoices')?.className, holding('two overdue')?.className];
    dispose?.();
    document.body.replaceChildren();

    const tile = render({ sublabel: 'two overdue', intent: 'warning' });
    expect(holding('5')?.className).toContain('text-warning-text');
    expect([holding('Open invoices')?.className, holding('two overdue')?.className]).toEqual(
      before
    );
    expect(tile.className).not.toContain('warning');
  });

  it('hands disabled to the card', () => {
    const tile = render({ href: '/invoices', disabled: true });
    expect(tile.getAttribute('aria-disabled')).toBe('true');
    expect(tile.tabIndex).toBe(-1);
  });

  it('drops the classes of the card together with its own', () => {
    const tile = render({ unstyled: true, class: 'mine', slotClasses: { value: 'big' } });
    expect(tile.className).toBe('mine');
    expect(holding('5')?.className).toBe('big');
    expect([...tile.querySelectorAll('[class]')].map((el) => el.className).filter(Boolean)).toEqual(
      ['big']
    );
  });
});
