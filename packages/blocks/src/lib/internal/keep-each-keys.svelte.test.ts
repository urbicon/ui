// @vitest-environment jsdom
import { flushSync, fork } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
// A compiled component turns `experimental.async` on, which `fork` asks for; a `.ts` file does not.
import '#lib/icons/CheckIcon.svelte';
import { keepEachKeys } from './keep-each-keys.svelte.js';

interface Item {
  id: string;
  text: string;
}
const item = (id: string, text: string): Item => ({ id, text });
const again = (items: Item[]) => items.map((one) => ({ ...one }));

let stop: (() => void) | undefined;
afterEach(() => stop?.());

/** A list on screen. `show` puts another one there and returns its keys. */
function list(initial: Item[], contentOf = (one: Item) => one.text) {
  let items = $state.raw(initial);
  let keys = () => [] as string[];
  stop = $effect.root(() => {
    keys = keepEachKeys(
      () => items,
      (one) => one.id,
      contentOf
    );
  });
  flushSync();
  const put = (next: Item[]) => {
    items = next;
  };
  return {
    put,
    keys: () => keys(),
    show(next: Item[]) {
      put(next);
      flushSync();
      return keys();
    }
  };
}

describe('items that share an id', () => {
  const [a, b, c] = [item('x', 'a'), item('x', 'b'), item('x', 'c')];

  it('have a key each, and keep it where one arrives in front', () => {
    const { keys, show } = list([a]);
    const [keyA] = keys();
    const [keyB, stillA] = show([b, a]);
    expect(stillA).toBe(keyA);
    expect(keyB).not.toBe(keyA);
  });

  it.each([
    ['the same objects', (items: Item[]) => items],
    ['new objects', again]
  ])('keep it through a reorder, a removal and an arrival, as %s', (_, next) => {
    const { keys, show } = list([a, b, c]);
    const [keyA, keyB, keyC] = keys();
    expect(show(next([c, a, b]))).toEqual([keyC, keyA, keyB]);
    expect(show(next([c, b]))).toEqual([keyC, keyB]);
    const [keyNew, ...rest] = show(next([item('x', 'new'), c, b]));
    expect(rest).toEqual([keyC, keyB]);
    expect([keyC, keyB]).not.toContain(keyNew);
  });

  it('are recognised by the object before the content', () => {
    // `b` now reads like `a` did, and a new object reads like `b` did.
    const first = item('x', 'a');
    const second = item('x', 'b');
    const { keys, show } = list([first, second]);
    const [keyFirst, keySecond] = keys();
    expect(show([item('x', 'a'), second, first]).slice(1)).toEqual([keySecond, keyFirst]);
  });

  it('go by their order where the content changed too', () => {
    const { keys, show } = list([a, b]);
    const before = keys();
    expect(show([item('x', 'a…'), item('x', 'b…')])).toEqual(before);
  });

  it('can be the same object, or equal in everything', () => {
    const { keys, show } = list([a]);
    const [keyA] = keys();
    const twice = show([a, a]);
    expect(twice[0]).toBe(keyA);
    expect(new Set(twice).size).toBe(2);
    expect(show(again([a, a]))).toEqual(twice);
    expect(show([a])).toEqual([keyA]);
  });

  it('get no key that one of them still has', () => {
    const { show } = list([a, b, c]);
    show([c]);
    const keys = show([a, b, c, item('x', 'd')]);
    expect(new Set(keys).size).toBe(4);
  });
});

describe('an item that is gone', () => {
  const [a, b, c] = [item('x', 'a'), item('x', 'b'), item('x', 'c')];

  it('leaves its key to nobody while the id is in the list', () => {
    const { keys, show } = list([a, b]);
    const [, keyB] = keys();
    show([a]);
    expect(show([a, c])).not.toContain(keyB);
    show([a]);
    expect(new Set([keyB, ...show([a, c]), ...show([a, c, b])]).size).toBe(4);
  });

  it('has its key again when all with its id were gone for a while', () => {
    const { keys, show } = list([a, b]);
    const [keyA, keyB] = keys();
    show([]);
    show([item('other', '')]);
    const [keyC, ...rest] = show(again([c, a, b]));
    expect(rest).toEqual([keyA, keyB]);
    expect(rest).not.toContain(keyC);
    show([b]);
    show([]);
    expect(show(again([b]))).toEqual([keyB]);
    show([]);
    expect(show([item('x', 'new')])).not.toEqual([keyB]);
  });
});

describe('an item whose id nobody shares', () => {
  it('keeps its key wherever it goes and whatever becomes of its object', () => {
    const contentOf = vi.fn(() => '');
    const { keys, show } = list([item('a', '1'), item('b', '2')], contentOf);
    const [keyA, keyB] = keys();
    expect(show([item('b', '3'), item('new', '4'), item('a', '5')])).toEqual([
      keyB,
      expect.any(String),
      keyA
    ]);
    show([]);
    expect(show([item('a', '6'), item('b', '7')])).toEqual([keyA, keyB]);
    expect(contentOf).not.toHaveBeenCalled();
  });

  it('is told from one whose id reads like its key', () => {
    const { keys } = list([item('x', ''), item('x', ''), item('0:x', ''), item('1:x', '')]);
    expect(new Set(keys()).size).toBe(4);
  });

  it('can have a number for an id', () => {
    const { keys } = list([item('1', 'a'), item(1 as unknown as string, 'b')]);
    expect(new Set(keys()).size).toBe(2);
  });
});

describe('a list that never reaches the screen', () => {
  const [a, b] = [item('x', 'a'), item('x', 'b')];

  it('leaves the keys alone when it is read and replaced', () => {
    const { keys, put, show } = list([a, b]);
    const before = keys();
    put([b]);
    keys();
    expect(show([a, b])).toEqual(before);
  });

  it.runIf(process.env.SVELTE_ASYNC === '1')('leaves them alone in a discarded fork', () => {
    const { keys, put, show } = list([a, b]);
    const before = keys();
    const speculative = fork(() => {
      put(again([b]));
      keys();
    });
    speculative.discard();
    expect(show([a, b, item('y', 'c')]).slice(0, 2)).toEqual(before);
  });
});

it('asks for the keys again when an id changes, not when a text does', () => {
  const items = $state([item('x', 'a'), item('x', 'b')]);
  const { keys } = list(items);
  // Replaced, so that its text is what it is recognised by.
  items[1] = item('x', 'b');
  flushSync();
  const before = keys();
  items[1].text = 'b, streaming';
  flushSync();
  expect(keys()).toBe(before);
  items[1].id = 'y';
  flushSync();
  expect(new Set(keys()).size).toBe(2);
  expect(keys()).not.toEqual(before);
});
