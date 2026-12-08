// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import { overlayStack } from './overlay-stack.svelte';

// The stack the way the overlays use it: `register` in an effect, its result as
// the cleanup, and several of them changing in one flush.

let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  for (const id of ['a', 'b']) overlayStack.unregister(id);
});

/** One effect per id, created in the order given; `open` names the open ones. */
function overlays(...ids: string[]) {
  let open = $state.raw<readonly string[]>([]);
  stop = $effect.root(() => {
    for (const id of ids) {
      const registered = $derived(open.includes(id));
      $effect.pre(() => {
        if (registered) return overlayStack.register(id, () => {});
      });
    }
  });
  return (...next: string[]) => {
    open = next;
    flushSync();
    return { depth: overlayStack.depth, topId: overlayStack.topId };
  };
}

describe('OverlayStack (changes within one flush)', () => {
  it('keeps an overlay that opens as another one closes, whichever was created first', () => {
    const show = overlays('a', 'b');
    expect(show('a')).toEqual({ depth: 1, topId: 'a' });
    expect(show('b')).toEqual({ depth: 1, topId: 'b' });
    expect(show('a')).toEqual({ depth: 1, topId: 'a' });
  });
});
