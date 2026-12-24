// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onceFocusLeft, pointerMoved } from './list-focus';

afterEach(() => document.body.replaceChildren());

// Measured in Chromium, Firefox and WebKit; only the browser can send the real ones.
describe('pointerMoved', () => {
  const move = (init: Partial<MouseEvent>) => pointerMoved(init as MouseEvent);

  it('tells a moved pointer from a list that moved under it', () => {
    expect(move({ isTrusted: true, movementX: 0, movementY: 0 })).toBe(false);
    expect(move({ isTrusted: true, movementX: 0, movementY: -1 })).toBe(true);
    expect(move({ isTrusted: true, movementX: 1, movementY: 0 })).toBe(true);
  });

  it('takes a dispatched event for a move', () => {
    expect(pointerMoved(new MouseEvent('mousemove'))).toBe(true);
  });
});

describe('onceFocusLeft', () => {
  function setup() {
    const field = document.createElement('div');
    const [inside, outside] = [document.createElement('input'), document.createElement('input')];
    field.append(inside);
    document.body.append(field, outside);
    inside.focus();
    const left = vi.fn();
    field.addEventListener('focusout', () => onceFocusLeft(() => field, left));
    return { field, inside, outside, left };
  }
  const settled = () => new Promise<void>(queueMicrotask);

  it('runs once the focus is outside, and not before the running code is done', async () => {
    const { outside, left } = setup();
    outside.focus();
    expect(left).not.toHaveBeenCalled();
    await settled();
    expect(left).toHaveBeenCalledOnce();
  });

  it('does not run where the focus came back in one go', async () => {
    const { inside, outside, left } = setup();
    outside.focus();
    inside.focus();
    await settled();
    expect(left).not.toHaveBeenCalled();
  });

  it('does not run for an element that is gone', async () => {
    const left = vi.fn();
    onceFocusLeft(() => undefined, left);
    await settled();
    expect(left).not.toHaveBeenCalled();
  });
});
