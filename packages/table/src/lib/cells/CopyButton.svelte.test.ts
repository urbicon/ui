// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import CopyButton from './CopyButton.svelte';

type Row = { id: number; email: string };

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const intents = () =>
  [...(document.querySelector('button')?.classList ?? [])].filter((name) =>
    name.startsWith('blocks-intent-')
  );

it.each([
  ['success', () => Promise.resolve()],
  ['danger', () => Promise.reject(new Error('denied'))]
])('is neutral until a press ends in %s', async (outcome, writeText) => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  const instance = mount(CopyButton<Row>, {
    target: document.body,
    props: { item: { id: 1, email: 'a@example.com' }, valueKey: 'email' }
  });
  dispose = () => unmount(instance);
  flushSync();
  expect(intents()).toEqual(['blocks-intent-neutral']);

  document.querySelector('button')?.click();
  await vi.waitFor(() => {
    flushSync();
    expect(intents()).toEqual([`blocks-intent-${outcome}`]);
  });
});
