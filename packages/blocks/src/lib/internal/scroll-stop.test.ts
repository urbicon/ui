// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isScrollStop, scrollStop } from './scroll-stop';

// jsdom has no layout: the sizes are set here and the observer's callback is
// run by hand. That a browser's arrow keys then scroll the box is asserted in
// e2e/overlay-focus.spec.ts.

let resized: () => void = () => {};
let observed = new Set<Element>();
let detach: (() => void) | undefined;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
        observed = new Set();
      }
      observe(el: Element) {
        observed.add(el);
      }
      unobserve(el: Element) {
        observed.delete(el);
      }
      disconnect() {}
    }
  );
});

afterEach(() => {
  detach?.();
  detach = undefined;
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

function box(content: number, height: number, overflow = 'auto', labelledBy?: string) {
  const node = document.createElement('div');
  node.setAttribute('role', 'group');
  node.style.overflowY = overflow;
  const size = { content, height };
  Object.defineProperty(node, 'scrollHeight', { get: () => size.content });
  Object.defineProperty(node, 'clientHeight', { get: () => size.height });
  document.body.append(node);
  detach = scrollStop(node, labelledBy);
  return { node, size };
}

describe('scrollStop', () => {
  it('is a Tab stop while the content overflows', () => {
    const { node, size } = box(900, 300);
    expect(node.getAttribute('tabindex')).toBe('0');
    expect(isScrollStop(node)).toBe(true);

    size.content = 300;
    resized();
    expect(node.hasAttribute('tabindex')).toBe(false);
    expect(isScrollStop(node)).toBe(false);
  });

  it('has a name while it is a stop, and leaves the role alone', () => {
    const { node, size } = box(900, 300, 'auto', 'terms-title');
    expect(node.getAttribute('aria-labelledby')).toBe('terms-title');

    size.content = 300;
    resized();
    expect(node.getAttributeNames()).toEqual(['role', 'style']);
  });

  it('takes a new name while it is a stop, focus included', () => {
    const { node } = box(900, 300, 'auto', 'old-title');
    node.focus();
    detach?.();
    detach = scrollStop(node, 'new-title');
    expect(node.getAttribute('aria-labelledby')).toBe('new-title');
    expect(document.activeElement).toBe(node);
  });

  it('is none without overflow, or with overflow that nothing can scroll', () => {
    expect(box(300, 300).node.hasAttribute('tabindex')).toBe(false);
    detach?.();
    expect(box(900, 300, 'hidden').node.hasAttribute('tabindex')).toBe(false);
  });

  it('becomes one when the content grows', () => {
    const { node, size } = box(300, 300);
    size.content = 900;
    resized();
    expect(node.getAttribute('tabindex')).toBe('0');
  });

  it('watches the size of content that is added later', async () => {
    const { node } = box(300, 300);
    const late = document.createElement('details');
    node.append(late);
    await Promise.resolve();
    expect(observed.has(late)).toBe(true);

    late.remove();
    await Promise.resolve();
    expect(observed.has(late)).toBe(false);
  });

  it('looks again when an image in the content has loaded', () => {
    const { node, size } = box(300, 300);
    node.innerHTML = '<a href="#"><img alt="" /></a>';
    size.content = 900;
    node.querySelector('img')?.dispatchEvent(new Event('load'));
    expect(node.getAttribute('tabindex')).toBe('0');
  });

  it('is asked for its layout now, before an observer has reported it', () => {
    const { node, size } = box(0, 0);
    size.content = 900;
    size.height = 300;
    expect(isScrollStop(node)).toBe(true);
    expect(node.getAttribute('tabindex')).toBe('0');
  });

  it('keeps the attribute while the box has focus and drops it on the way out', () => {
    const { node, size } = box(900, 300);
    node.focus();
    size.content = 300;
    resized();
    // jsdom leaves focus on an element that loses its `tabindex`, a browser does not.
    expect(node.getAttribute('tabindex')).toBe('0');
    expect(document.activeElement).toBe(node);

    node.blur();
    expect(node.hasAttribute('tabindex')).toBe(false);
  });
});
