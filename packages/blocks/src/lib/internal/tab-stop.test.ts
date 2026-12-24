// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isTabStop } from './tab-stop';

describe('isTabStop', () => {
  it.each([
    ['<button></button>', true],
    ['<a href="#x"></a>', true],
    ['<div></div>', false],
    ['<div tabindex="0"></div>', true],
    ['<button tabindex="-1"></button>', false],
    // An editing host reports `tabIndex` -1, and Tab stops there all the same.
    ['<div contenteditable></div>', true],
    ['<div contenteditable="plaintext-only"></div>', true],
    ['<div contenteditable="false"></div>', false]
  ])('%s: %s', (html, expected) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    expect(isTabStop(host.firstElementChild as HTMLElement)).toBe(expected);
  });
});
