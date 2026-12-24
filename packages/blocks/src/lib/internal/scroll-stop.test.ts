// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isScrollStop, scrollStop } from './scroll-stop';

// jsdom has no layout: the sizes are set here and the observer's callback is
// run by hand. That a browser's arrow keys then scroll the box is asserted in
// e2e/overlay-focus.spec.ts.

let resized: () => void = () => {};
let detach: (() => void) | undefined;

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      unobserve() {}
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

function box(content: number, height: number, overflow = 'auto') {
  const node = document.createElement('div');
  node.style.overflowY = overflow;
  const size = { content, height };
  Object.defineProperty(node, 'scrollHeight', { get: () => size.content });
  Object.defineProperty(node, 'clientHeight', { get: () => size.height });
  document.body.append(node);
  detach = scrollStop(node);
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

  it('keeps the attribute while the box has focus and drops it on the way out', () => {
    const { node, size } = box(900, 300);
    node.focus();
    size.content = 300;
    resized();
    expect(document.activeElement).toBe(node);

    node.blur();
    expect(node.hasAttribute('tabindex')).toBe(false);
  });
});
