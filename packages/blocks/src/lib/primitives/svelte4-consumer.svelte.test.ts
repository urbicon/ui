// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import Svelte4Consumer from './__fixtures__/Svelte4Consumer.svelte';

// `urbicon validate` reports an `on:` directive and a named slot on a library component as
// errors, because they do nothing and nobody says so. This is where that is measured.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
});

function render(onhear: (what: string) => void = () => {}): string {
  const instance = mount(Svelte4Consumer, { target: document.body, props: { onhear } });
  dispose = () => unmount(instance);
  flushSync();
  return document.body.textContent ?? '';
}

describe('Svelte 4 syntax on a library component', () => {
  it('never calls an `on:` handler', () => {
    const heard: string[] = [];
    render((what) => heard.push(what));
    for (const button of document.querySelectorAll('button')) button.click();
    expect(heard).toEqual(['prop']);
  });

  it('renders no named slot, only the default one', () => {
    const text = render();
    expect(text).not.toContain('named slot');
    expect(text).not.toContain('dynamic slot');
    expect(text).not.toContain('fragment slot');
    expect(text).toContain('snippet');
    expect(text).toContain('default slot');
  });
});
