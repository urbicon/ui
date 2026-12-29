// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerBlocksLocale } from '#lib/i18n/index.js';
import deTranslations from '#lib/translations/de.js';
import { typeAsBrowser } from '#lib/utils/__fixtures__/browser-input.js';
import ComboboxI18nHarness from './__fixtures__/ComboboxI18nHarness.svelte';
import ComboboxMultiHarness from './__fixtures__/ComboboxMultiHarness.svelte';
import Combobox from './Combobox.svelte';
import { comboboxVariants } from './combobox.variants';
import type {
  ComboboxMultipleProps,
  ComboboxOption,
  ComboboxProps,
  ComboboxSingleProps
} from './index';

// First DOM/component test in the repo — the interaction layer the variant tests deliberately
// can't reach (focus / keyboard / click timing). Combobox is the reference case because its
// headline bug (Codeberg #19: `focus()` re-opening the listbox after a selection) is exactly the
// class of regression that only a mounted-in-a-DOM test catches.
//
// Mounting uses Svelte's own `mount`/`unmount` rather than @testing-library/svelte: the latter
// pulls in @testing-library/svelte-core, which resolves a *second* svelte instance and makes
// svelte-check see two unrelated `Snippet` types across the whole package. Native mount shares
// blocks' svelte instance, so there is no clash. Queries + interactions still use the svelte-free
// @testing-library/dom (screen) + @testing-library/user-event, so the ergonomics are unchanged.
//
// Assertions use vitest's native matchers (not @testing-library/jest-dom — its expect augmentation
// doesn't compose with vitest 4's Assertion type). `expanded()` reads the DOM directly.
//
// The listbox renders in a native popover (`popover="manual"`). Absence checks pass
// `{ hidden: true }`, so they also catch an option left rendered but hidden, not just a torn-down
// one.

const OPTIONS = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' },
  { value: 'cherry', label: 'Cherry' }
];

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

// `mount(Combobox, …)` infers the value type from Combobox's `T extends string | number | boolean`
// constraint (not the `= string` default), so the props are typed at that width. Our string-valued
// OPTIONS are assignable to it.
function renderCombobox(props: ComboboxProps<string | number | boolean>) {
  const instance = mount(Combobox, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

const option = (name: string) => screen.getByRole('option', { name });
const expanded = (input: HTMLElement) => input.getAttribute('aria-expanded');

describe('Combobox (component interaction)', () => {
  it('opens the listbox on focus and lists the options', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS });

    const input = screen.getByRole('combobox');
    expect(expanded(input)).toBe('false');

    await user.click(input);

    expect(expanded(input)).toBe('true');
    expect(option('Apple')).toBeTruthy();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('reports every interaction-driven open transition through onOpenChange exactly once', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderCombobox({ options: OPTIONS, onOpenChange });

    const input = screen.getByRole('combobox');
    // Focus-open — the focus event and the click-open race is exactly why
    // setOpen guards on no-change: one transition, one callback.
    await user.click(input);
    expect(onOpenChange).toHaveBeenNthCalledWith(1, true);
    expect(onOpenChange).toHaveBeenCalledTimes(1);

    // Typing while already open must stay quiet (handleInput calls setOpen(true) per keystroke).
    await user.keyboard('an');
    expect(onOpenChange).toHaveBeenCalledTimes(1);

    // Selection closes — the focus restore (suppressFocusOpen) must not re-announce an open.
    await user.click(option('Banana'));
    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);

    await user.keyboard('{ArrowDown}');
    expect(onOpenChange).toHaveBeenNthCalledWith(3, true);

    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenNthCalledWith(4, false);
    expect(onOpenChange).toHaveBeenCalledTimes(4);
  });

  it('keeps the listbox closed after selecting an option (Codeberg #19)', async () => {
    // The focus restore in select() re-focuses the input, which fires a synchronous `focus` event.
    // Without the suppressFocusOpen guard, handleFocus flips `open` back to true on that event —
    // leaving the listbox open after every click-selection. This is the regression the whole DOM
    // test layer exists to catch.
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: OPTIONS, onValueChange });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.click(option('Banana'));

    expect(onValueChange).toHaveBeenCalledWith('banana');
    expect(expanded(input)).toBe('false');
    // Focus is restored to the input (ARIA combobox pattern) but the listbox must stay closed.
    expect(document.activeElement).toBe(input);
    // `{ hidden: true }` makes this strict: it would still catch an option left rendered-but-hidden
    // by a wrongly-reopened listbox, not just a fully torn-down one.
    expect(screen.queryByRole('option', { hidden: true })).toBeNull();
  });

  it('closes on Escape without reopening', async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    renderCombobox({ options: OPTIONS, onEscape });

    const input = screen.getByRole('combobox');
    await user.click(input);
    expect(expanded(input)).toBe('true');

    await user.keyboard('{Escape}');

    expect(onEscape).toHaveBeenCalledOnce();
    expect(expanded(input)).toBe('false');
    expect(screen.queryByRole('option', { hidden: true })).toBeNull();
  });

  it('supports keyboard navigation: ArrowDown highlights, Enter selects', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: OPTIONS, onValueChange });

    const input = screen.getByRole('combobox');
    await user.click(input);

    // First ArrowDown moves the active option to index 0; aria-activedescendant tracks it without
    // moving DOM focus off the input (the ARIA combobox pattern).
    await user.keyboard('{ArrowDown}');
    expect(input.hasAttribute('aria-activedescendant')).toBe(true);
    await user.keyboard('{ArrowDown}'); // → Banana (index 1)
    await user.keyboard('{Enter}');

    expect(onValueChange).toHaveBeenCalledWith('banana');
    expect(expanded(input)).toBe('false');
  });

  it('filters the options as the user types', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'ch');

    expect(option('Cherry')).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Apple', hidden: true })).toBeNull();
  });

  it('shows the clear button for a selected falsy value (numeric 0)', () => {
    // `hasValue` uses `value != null`, not a truthy check — so a legitimately
    // selected `0` / `''` / `false` is still clearable, not stranded.
    renderCombobox({
      options: [
        { value: 0, label: 'Zero' },
        { value: 1, label: 'One' }
      ],
      value: 0,
      clearable: true
    });
    expect(screen.getByRole('button', { name: /clear/i })).toBeTruthy();
  });
});

// Group support. Grouped options render under section headers; filtering
// hides empty groups; keyboard nav + selection flow across group boundaries via
// the same flattened `filtered` cursor a flat list uses.
const GROUPS = [
  {
    label: 'Fruit',
    options: [
      { value: 'apple', label: 'Apple' },
      { value: 'banana', label: 'Banana' }
    ]
  },
  { label: 'Veg', options: [{ value: 'carrot', label: 'Carrot' }] }
];

describe('Combobox (groups)', () => {
  const group = (name: string) => screen.getByRole('group', { name });

  it('renders section headers and all grouped options', async () => {
    const user = userEvent.setup();
    renderCombobox({ groups: GROUPS });

    await user.click(screen.getByRole('combobox'));
    expect(group('Fruit')).toBeTruthy();
    expect(group('Veg')).toBeTruthy();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('flows keyboard navigation across group boundaries', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ groups: GROUPS, onValueChange });

    const input = screen.getByRole('combobox');
    await user.click(input);
    // -1 → Apple(0) → Banana(1) → Carrot(2), crossing from Fruit into Veg.
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('carrot');
  });

  it('hides a group once all its options filter out', async () => {
    const user = userEvent.setup();
    renderCombobox({ groups: GROUPS });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'carr');

    expect(group('Veg')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Fruit', hidden: true })).toBeNull();
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('selects a grouped option on click', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ groups: GROUPS, onValueChange });

    await user.click(screen.getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: 'Banana' }));
    expect(onValueChange).toHaveBeenCalledWith('banana');
  });
});

// Async / server-side search. queryFn replaces client filtering: it is
// debounced, its result replaces the option list, a superseded request is
// aborted so a slow stale response can't clobber a fresh one, and the selected
// label survives a later result set that no longer contains it.
type Opt = ComboboxOption<string | number | boolean>;
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}
// Let the debounce timer fire and any resolved queryFn promise settle.
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));

describe('Combobox (async queryFn)', () => {
  it('debounces, then replaces the options with the query result', async () => {
    const user = userEvent.setup();
    const queryFn = vi.fn(
      async (q: string): Promise<Opt[]> => (q ? [{ value: q, label: `Hit: ${q}` }] : [])
    );
    renderCombobox({ queryFn, debounceMs: 5 });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'ab');
    await settle();
    flushSync();

    expect(queryFn).toHaveBeenCalledWith('ab', expect.any(AbortSignal));
    expect(screen.getByRole('option', { name: 'Hit: ab' })).toBeTruthy();
  });

  it('shows the loading row while a request is in flight', async () => {
    const user = userEvent.setup();
    const d = deferred<Opt[]>();
    const queryFn = vi.fn(() => d.promise);
    renderCombobox({ queryFn, debounceMs: 1, loadingText: 'Searching…' });

    await user.click(screen.getByRole('combobox'));
    await settle();
    flushSync();
    expect(screen.getByRole('status').textContent).toContain('Searching…');

    d.resolve([{ value: 'x', label: 'X' }]);
    await settle();
    flushSync();
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.getByRole('option', { name: 'X' })).toBeTruthy();
  });

  it('shows loading immediately on open, not the no-results row, during the debounce window', async () => {
    const user = userEvent.setup();
    const d = deferred<Opt[]>();
    const queryFn = vi.fn(() => d.promise);
    // A long debounce makes the window observable: loading must be true the
    // moment the field opens, before the fetch is even scheduled — not "no
    // results" (asyncOptions is still []).
    renderCombobox({
      queryFn,
      debounceMs: 500,
      loadingText: 'Searching…',
      noResultsText: 'Nothing'
    });

    await user.click(screen.getByRole('combobox'));
    flushSync();

    expect(screen.getByRole('status').textContent).toContain('Searching…');
    expect(screen.queryByText('Nothing')).toBeNull();
  });

  it('aborts a superseded request so the stale result is discarded', async () => {
    const user = userEvent.setup();
    const d1 = deferred<Opt[]>();
    const d2 = deferred<Opt[]>();
    const results = [d1, d2];
    const signals: AbortSignal[] = [];
    let call = 0;
    const queryFn = vi.fn((_q: string, signal: AbortSignal) => {
      signals.push(signal);
      return results[call++]?.promise ?? Promise.resolve([]);
    });
    renderCombobox({ queryFn, debounceMs: 1 });

    const input = screen.getByRole('combobox');
    await user.click(input); // → queryFn('') → d1 / signals[0]
    await settle();
    await user.type(input, 'z'); // → queryFn('z') → d2 / signals[1], aborts signals[0]
    await settle();

    expect(signals[0].aborted).toBe(true);
    d2.resolve([{ value: 'fresh', label: 'Fresh' }]);
    await settle();
    d1.resolve([{ value: 'stale', label: 'Stale' }]); // resolves last, must not overwrite
    await settle();
    flushSync();

    expect(screen.getByRole('option', { name: 'Fresh' })).toBeTruthy();
    expect(screen.queryByRole('option', { name: 'Stale', hidden: true })).toBeNull();
  });

  it('aborts the in-flight request when the component unmounts mid-flight', async () => {
    // Regression for f51eee8: the effect cleanup must abort a pending request on
    // teardown so a late resolve can't write state after unmount. `deferred`
    // keeps the request in flight until we choose to resolve it.
    const user = userEvent.setup();
    const d = deferred<Opt[]>();
    const signals: AbortSignal[] = [];
    const queryFn = vi.fn((_q: string, signal: AbortSignal) => {
      signals.push(signal);
      return d.promise;
    });
    renderCombobox({ queryFn, debounceMs: 1 });

    await user.click(screen.getByRole('combobox'));
    await settle(); // debounce fires → queryFn runs → signals[0], request pending
    expect(signals[0].aborted).toBe(false);

    dispose?.(); // unmount while the request is still in flight
    dispose = undefined;
    flushSync();

    expect(signals[0].aborted).toBe(true);

    // A late resolve after unmount must be a no-op (guarded by signal.aborted),
    // not throw or touch state.
    d.resolve([{ value: 'late', label: 'Late' }]);
    await settle();
  });

  it('keeps the selected label after a later search drops that option', async () => {
    const user = userEvent.setup();
    // Only 'fo…' queries return Foo. After selecting, the query is its label
    // "Foo" (capital F), which does NOT start with 'fo', so re-opening fetches an
    // empty list — `allOptions` can no longer supply the label, only
    // `seenOptions` can. (The earlier version left Foo in `asyncOptions`, so the
    // assertion passed without touching that path at all.)
    const queryFn = vi.fn(
      async (q: string): Promise<Opt[]> =>
        q.startsWith('fo') ? [{ value: 'foo', label: 'Foo' }] : []
    );
    const onValueChange = vi.fn();
    renderCombobox({ queryFn, debounceMs: 1, onValueChange });

    const input = screen.getByRole('combobox') as HTMLInputElement;
    await user.click(input);
    await user.type(input, 'fo');
    await settle();
    flushSync();
    await user.click(screen.getByRole('option', { name: 'Foo' }));
    expect(onValueChange).toHaveBeenCalledWith('foo');
    expect(input.value).toBe('Foo');

    // Re-open via keyboard (re-clicking a focused field is a no-op). The async
    // effect re-runs the query ("Foo") and gets an empty list, so `asyncOptions`
    // drops Foo. `value` stays 'foo' (ArrowDown doesn't reset it), so the selected
    // label is resolved through `seenOptions`, not the option list.
    await user.keyboard('{ArrowDown}');
    await settle();
    flushSync();
    expect(screen.queryByRole('option', { hidden: true })).toBeNull(); // list dropped Foo
    expect(input.value).toBe('Foo'); // selection still held
  });

  // Failure contract (queryFn rejection → onError, ConfirmDialog precedent):
  // a real rejection ends the loading state, keeps the previous — now stale —
  // options in place, and reports through onError exactly once. AbortError
  // (a superseded/closed request) stays silent, and without a handler the
  // rejection falls back to the DEV console.warn instead of escaping.
  it('reports a real queryFn rejection through onError once, ends loading, and keeps stale options', async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const failure = new Error('server said no');
    let call = 0;
    const queryFn = vi.fn((): Promise<Opt[]> => {
      call += 1;
      return call === 1
        ? Promise.resolve([{ value: 'a', label: 'Alpha' }])
        : Promise.reject(failure);
    });
    renderCombobox({ queryFn, debounceMs: 1, onError });

    const input = screen.getByRole('combobox');
    await user.click(input); // call 1 → resolves with Alpha
    await settle();
    flushSync();
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeTruthy();

    await user.type(input, 'x'); // call 2 → rejects
    await settle();
    flushSync();

    expect(onError).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledWith(failure);
    // Loading ended — the row is gone and the status empty, not stuck on "Loading…".
    expect(screen.getByRole('status').textContent).toBe('');
    // Stale-options decision: the previous result set stays in place (no
    // result-set clobber; a UI error slot is deliberately out of scope).
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeTruthy();
  });

  it('stays silent on an AbortError rejection — no onError, no dev warn', async () => {
    const user = userEvent.setup();
    const onError = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const queryFn = vi.fn(
      (): Promise<Opt[]> => Promise.reject(new DOMException('aborted', 'AbortError'))
    );
    renderCombobox({ queryFn, debounceMs: 1, onError });

    await user.click(screen.getByRole('combobox'));
    await settle();
    flushSync();

    expect(queryFn).toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('falls back to the DEV console.warn without onError, and nothing escapes unhandled', async () => {
    const user = userEvent.setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    try {
      const failure = new Error('boom');
      const queryFn = vi.fn((): Promise<Opt[]> => Promise.reject(failure));
      renderCombobox({ queryFn, debounceMs: 1 });

      await user.click(screen.getByRole('combobox'));
      await settle();
      flushSync();
      // Unhandled-rejection detection runs after the microtask queue drains —
      // yield a macrotask before asserting the listener stayed silent.
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(warn).toHaveBeenCalledWith('[Combobox] queryFn rejected:', failure);
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off('unhandledRejection', unhandled);
      warn.mockRestore();
    }
  });
});

// Multi-select with tags. `multiple` binds `value` to an array; picks
// render as removable tag chips below the search input; selecting keeps the
// listbox open; Backspace on an empty query removes the last tag; `maxItems`
// caps additions; a selected option can always be toggled back off.
const removeTagBtn = (label: string) =>
  screen.getByRole('button', { name: new RegExp(`remove ${label}`, 'i') });
const queryRemoveTagBtn = (label: string) =>
  screen.queryByRole('button', { name: new RegExp(`remove ${label}`, 'i') });

describe('Combobox (multiple)', () => {
  it('renders the selected values as removable tags', () => {
    renderCombobox({ options: OPTIONS, multiple: true, value: ['apple', 'banana'] });

    expect(removeTagBtn('Apple')).toBeTruthy();
    expect(removeTagBtn('Banana')).toBeTruthy();
    expect(queryRemoveTagBtn('Cherry')).toBeNull();
    // Multi-mode listbox announces itself as multiselectable — read while closed,
    // so `hidden: true`.
    expect(screen.getByRole('listbox', { hidden: true }).getAttribute('aria-multiselectable')).toBe(
      'true'
    );
  });

  it('adds a tag on select and keeps the listbox open', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: OPTIONS, multiple: true, value: [], onValueChange });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.click(option('Apple'));

    expect(onValueChange).toHaveBeenCalledWith(['apple']);
    expect(removeTagBtn('Apple')).toBeTruthy();
    // Multi keeps the listbox open so several picks flow without re-opening.
    expect(expanded(input)).toBe('true');
    expect(option('Banana')).toBeTruthy();
  });

  it('removes a tag via its × button, firing onRemoveTag then onValueChange', async () => {
    const user = userEvent.setup();
    const onRemoveTag = vi.fn();
    const onValueChange = vi.fn();
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['apple', 'banana'],
      onRemoveTag,
      onValueChange
    });

    await user.click(removeTagBtn('Apple'));

    expect(onRemoveTag).toHaveBeenCalledWith('apple');
    expect(onValueChange).toHaveBeenCalledWith(['banana']);
    expect(queryRemoveTagBtn('Apple')).toBeNull();
    expect(removeTagBtn('Banana')).toBeTruthy();
  });

  it('removes the last tag on Backspace when the query is empty', async () => {
    const user = userEvent.setup();
    const onRemoveTag = vi.fn();
    renderCombobox({ options: OPTIONS, multiple: true, value: ['apple', 'banana'], onRemoveTag });

    const input = screen.getByRole('combobox');
    await user.click(input); // focus, empty query
    await user.keyboard('{Backspace}');

    expect(onRemoveTag).toHaveBeenCalledWith('banana');
  });

  it('does not remove a tag on Backspace while the query is non-empty', async () => {
    const user = userEvent.setup();
    const onRemoveTag = vi.fn();
    renderCombobox({ options: OPTIONS, multiple: true, value: ['apple'], onRemoveTag });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'x'); // query = 'x'
    await user.keyboard('{Backspace}'); // deletes the 'x', must not touch the tag

    expect(onRemoveTag).not.toHaveBeenCalled();
  });

  it('toggles a selected option off from the listbox', async () => {
    const user = userEvent.setup();
    const onRemoveTag = vi.fn();
    const onValueChange = vi.fn();
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['apple'],
      onRemoveTag,
      onValueChange
    });

    await user.click(screen.getByRole('combobox'));
    await user.click(option('Apple')); // already selected → toggles off

    expect(onRemoveTag).toHaveBeenCalledWith('apple');
    expect(onValueChange).toHaveBeenLastCalledWith([]);
  });

  it('caps additions at maxItems but keeps selected options removable', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: OPTIONS, multiple: true, value: [], maxItems: 1, onValueChange });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.click(option('Apple'));
    expect(onValueChange).toHaveBeenCalledWith(['apple']);
    expect(onValueChange).toHaveBeenCalledTimes(1);

    // At the cap, a non-selected option is disabled and cannot be added.
    expect(option('Banana').getAttribute('aria-disabled')).toBe('true');
    await user.click(option('Banana'));
    expect(onValueChange).toHaveBeenCalledTimes(1); // no second call

    // The already-selected option is NOT disabled — it can still be toggled off.
    expect(option('Apple').getAttribute('aria-disabled')).not.toBe('true');
    await user.click(option('Apple'));
    expect(onValueChange).toHaveBeenLastCalledWith([]);
  });

  it('clears every tag via the clear button without firing onRemoveTag per tag', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const onRemoveTag = vi.fn();
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['apple', 'banana'],
      clearable: true,
      onValueChange,
      onRemoveTag
    });

    await user.click(screen.getByRole('button', { name: /clear/i }));

    expect(onValueChange).toHaveBeenCalledWith([]);
    expect(queryRemoveTagBtn('Apple')).toBeNull();
    // A bulk clear signals through onValueChange([]) only — never per-tag.
    expect(onRemoveTag).not.toHaveBeenCalled();
  });

  it('clears the query and restores the full option list after a pick', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS, multiple: true, value: [], placeholder: 'Pick…' });

    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.getAttribute('placeholder')).toBe('Pick…');

    await user.click(input);
    await user.type(input, 'ban'); // filters to Banana
    await user.click(option('Banana'));

    // Query cleared so the next search starts fresh; the full list is back.
    expect(input.value).toBe('');
    expect(screen.getAllByRole('option')).toHaveLength(3);
    // Placeholder is suppressed once a tag exists.
    expect(input.getAttribute('placeholder')).toBe('');
  });

  it('keyboard navigation skips a disabled option', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({
      options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B', disabled: true },
        { value: 'c', label: 'C' }
      ],
      multiple: true,
      value: [],
      onValueChange
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    // -1 → A(0) → skip disabled B → C(2).
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(onValueChange).toHaveBeenCalledWith(['c']);
  });

  it('Home and End land on the first and last activatable option (#198)', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({
      options: [
        { value: 'a', label: 'A', disabled: true },
        { value: 'b', label: 'B' },
        { value: 'c', label: 'C' },
        { value: 'd', label: 'D', disabled: true }
      ],
      multiple: true,
      value: [],
      onValueChange
    });

    const input = screen.getByRole('combobox');
    await user.click(input);

    // End skips the disabled tail D and lands on C — same skip the arrows apply.
    await user.keyboard('{End}');
    expect(input.getAttribute('aria-activedescendant')).toMatch(/-option-c$/);
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenLastCalledWith(['c']);

    // Home skips the disabled head A and lands on B.
    await user.keyboard('{Home}');
    expect(input.getAttribute('aria-activedescendant')).toMatch(/-option-b$/);
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenLastCalledWith(['c', 'b']);
  });

  it('renders a removable fallback tag for an orphan value (bound but not in options)', async () => {
    const user = userEvent.setup();
    const onRemoveTag = vi.fn();
    const onValueChange = vi.fn();
    // The fallback warns in dev (pointing at seedOptions); silence it so the
    // assertion output stays clean — the warn itself is asserted in the
    // seedOptions suite below.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['ghost'],
      onRemoveTag,
      onValueChange
    });

    // The orphan renders as a raw-value tag and is still removable.
    const ghostBtn = removeTagBtn('ghost');
    expect(ghostBtn).toBeTruthy();
    await user.click(ghostBtn);
    expect(onRemoveTag).toHaveBeenCalledWith('ghost');
    expect(onValueChange).toHaveBeenCalledWith([]);
    warn.mockRestore();
  });

  it('does not crash on a bound array with duplicate values', () => {
    // Duplicate values would throw `each_key_duplicate` if the tag list were
    // keyed on the bare value; the positional key keeps it fail-soft.
    expect(() =>
      renderCombobox({
        options: OPTIONS,
        multiple: true,
        value: ['apple', 'apple']
      })
    ).not.toThrow();
  });

  it('selects via keyboard (Enter) without closing the listbox', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: OPTIONS, multiple: true, value: [], onValueChange });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.keyboard('{ArrowDown}{Enter}'); // → Apple

    expect(onValueChange).toHaveBeenCalledWith(['apple']);
    expect(expanded(input)).toBe('true');
  });

  it('emits one hidden input per selected value for native form submission', () => {
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['apple', 'banana'],
      name: 'fruit'
    });

    const hidden = Array.from(
      document.querySelectorAll<HTMLInputElement>('input[type="hidden"][name="fruit"]')
    );
    expect(hidden.map((h) => h.value)).toEqual(['apple', 'banana']);
  });
});

// Label seed for pre-selected values (the async-mount pattern): `seedOptions`
// is the LAST lookup source when a selected value's label resolves — live
// options first, then the pick-cache, then the seed — so it supplies labels
// for values bound before any options exist without ever shadowing a live
// option. One shape for single and multi. Its existence also makes the orphan
// warn meaningful in async mode: a value in none of the three sources is a
// consumer gap the warn can now name an API for.
describe('Combobox (seedOptions label seed)', () => {
  it('resolves a pre-bound multi value through the seed instead of the raw fallback', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['ghost'],
      seedOptions: [{ value: 'ghost', label: 'Ghost Label' }]
    });

    expect(removeTagBtn('Ghost Label')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('never shadows a live option: the current options win over a stale seed', () => {
    renderCombobox({
      options: OPTIONS,
      multiple: true,
      value: ['apple'],
      seedOptions: [{ value: 'apple', label: 'Stale Apple' }]
    });

    expect(removeTagBtn('Apple')).toBeTruthy();
    expect(queryRemoveTagBtn('Stale Apple')).toBeNull();
  });

  it('labels a pre-bound async (queryFn) value before any request has run', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderCombobox({
      queryFn: vi.fn(() => Promise.resolve([])),
      multiple: true,
      value: ['u-42'],
      seedOptions: [{ value: 'u-42', label: 'Ada Lovelace' }]
    });

    // No query has fired (listbox never opened) — the seed alone labels the tag.
    expect(removeTagBtn('Ada Lovelace')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('warns (DEV, once) in async mode when a pre-bound value has no source, naming seedOptions', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderCombobox({
      queryFn: vi.fn(() => Promise.resolve([])),
      multiple: true,
      value: ['u-42']
    });

    // Pre-seedOptions this stayed silent (there was no API to point at);
    // now the raw-value fallback is a closable consumer gap.
    expect(removeTagBtn('u-42')).toBeTruthy();
    expect(warn).toHaveBeenCalledOnce();
    expect(String(warn.mock.calls[0][0])).toContain('seedOptions');
    warn.mockRestore();
  });

  it('restores the seeded label into the single-mode input on mount', () => {
    renderCombobox({
      queryFn: vi.fn(() => Promise.resolve([])),
      value: 'apple',
      seedOptions: [{ value: 'apple', label: 'Apple' }]
    });

    // The label resolves through the seed, so the field is not empty.
    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('Apple');
  });
});

// The `customTag` snippet can't be passed through `mount(Combobox, { props })`
// as plain data, so these mount a real composition from __fixtures__/ (the
// repo's harness pattern). It also gives the parent-side `bind:value`
// assertions a natural home — though an *unspread* `$state` proxy handed to
// `mount` would work too (see the Collapsible controlled-contract tests).
describe('Combobox (multiple — customTag + reactivity)', () => {
  function renderHarness(props: ComponentProps<typeof ComboboxMultiHarness>) {
    const instance = mount(ComboboxMultiHarness, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
  }

  it('renders tags through the customTag snippet and wires its remove callback', async () => {
    const user = userEvent.setup();
    const onRemoveTag = vi.fn();
    renderHarness({ onRemoveTag });

    // Build the selection by picking two options — exercises the real add path.
    await user.click(screen.getByRole('combobox'));
    await user.click(option('Apple'));
    await user.click(option('Banana'));

    const chips = screen.getAllByTestId('custom-tag');
    expect(chips.map((c) => c.getAttribute('data-value'))).toEqual(['apple', 'banana']);

    // The `remove` closure the snippet receives drops the right tag.
    await user.click(screen.getByTestId('custom-remove-apple'));
    expect(onRemoveTag).toHaveBeenCalledWith('apple');
    expect(screen.queryByTestId('custom-remove-apple')).toBeNull();
    expect(screen.getByTestId('custom-remove-banana')).toBeTruthy();
  });

  it('re-renders tags when the bound value is mutated from the parent', async () => {
    const user = userEvent.setup();
    renderHarness({});

    expect(screen.queryAllByTestId('custom-tag')).toHaveLength(0);
    await user.click(screen.getByTestId('harness-add-cherry'));
    const chips = screen.getAllByTestId('custom-tag');
    expect(chips.map((c) => c.getAttribute('data-value'))).toEqual(['cherry']);
  });
});

// The array analogue of the single-mode label test: a picked tag must keep its
// label after an async result set no longer contains it.
describe('Combobox (multiple + async queryFn)', () => {
  it('keeps a selected tag label after a later search drops that option', async () => {
    const user = userEvent.setup();
    const queryFn = vi.fn(
      async (q: string): Promise<Opt[]> =>
        q.startsWith('fo') ? [{ value: 'foo', label: 'Foo' }] : []
    );
    renderCombobox({ queryFn, debounceMs: 1, multiple: true, value: [] });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'fo');
    await settle();
    flushSync();
    await user.click(option('Foo')); // pick → tag 'Foo', query cleared
    expect(removeTagBtn('Foo')).toBeTruthy();

    // A fresh search returns nothing → asyncOptions drops Foo; the tag must keep
    // its cached label, not fall back to the raw value 'foo'.
    await user.type(input, 'x');
    await settle();
    flushSync();
    expect(removeTagBtn('Foo')).toBeTruthy();
  });
});

// aria-describedby merge (parity with Select's d298d2c + Input). restProps land
// on the role-less wrapper <div>, so a consumer `aria-describedby` used to never
// reach the focusable <input>. It must now merge with the internal error/helper
// id chain — internal descriptions first, the consumer's supplemental one last —
// on the input itself.
describe('Combobox (aria-describedby merge)', () => {
  it('merges a consumer aria-describedby with the internal helper id (internal first) on the input', () => {
    renderCombobox({ options: OPTIONS, helper: 'Pick one', 'aria-describedby': 'external-hint' });

    const input = screen.getByRole('combobox');
    const ids = (input.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean);
    // Both the internal (helper) id and the consumer id are present.
    expect(ids).toHaveLength(2);
    expect(ids).toContain('external-hint');
    // Internal first, consumer last.
    expect(ids[ids.length - 1]).toBe('external-hint');
    const internalId = ids[0];
    expect(internalId).not.toBe('external-hint');
    // The internal id resolves to the rendered helper text — a live reference.
    expect(document.getElementById(internalId)?.textContent).toContain('Pick one');
    // The description reaches the input ALONE, not the wrapper it used to land on.
    const described = Array.from(document.querySelectorAll('[aria-describedby]'));
    expect(described).toHaveLength(1);
    expect(described[0]).toBe(input);
  });

  it('uses the consumer aria-describedby verbatim when there is no helper or error', () => {
    renderCombobox({ options: OPTIONS, 'aria-describedby': 'external-hint' });

    expect(screen.getByRole('combobox').getAttribute('aria-describedby')).toBe('external-hint');
  });
});

// Grouped {#each} key stability (mirrors Select). Two groups sharing a label must
// not collide on the key (was keyed on `group.label` → `each_key_duplicate`).
// Cross-boundary keyboard nav through the O(1) flat-index map is already covered
// by "flows keyboard navigation across group boundaries" above.
describe('Combobox (groups — stable key)', () => {
  it('renders both groups when two share the same label', () => {
    // Old `group.label` key throws `each_key_duplicate` on render; the positional
    // key renders both. open:true renders the keyed group list in the mount flush.
    renderCombobox({
      open: true,
      groups: [
        { label: 'Team', options: [{ value: 'a', label: 'Alice' }] },
        { label: 'Team', options: [{ value: 'b', label: 'Bob' }] }
      ]
    });
    expect(screen.getAllByRole('group', { name: 'Team' })).toHaveLength(2);
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});

// aria-label forwarding with a precedence gate (the Combobox analogue of Select's
// Fix 1). restProps land on the role-less wrapper <div>, so a consumer `aria-label`
// used to become an axe `aria-prohibited-attr` there. It must reach the focusable
// <input role="combobox"> — but ONLY when no visible `label` renders: the input is
// named via a native `<label for>` (LOWER ARIA precedence than aria-label), so an
// unconditional aria-label would override a visible label (the opposite of Select,
// which names via the higher-precedence aria-labelledby).
describe('Combobox (aria-label forwarding)', () => {
  it('forwards a consumer aria-label onto the input when no visible label renders, never the wrapper', () => {
    renderCombobox({ options: OPTIONS, 'aria-label': 'Search fruit' });

    const input = screen.getByRole('combobox');
    expect(input.getAttribute('aria-label')).toBe('Search fruit');
    // The forwarded label lives on the input ALONE — the wrapper the restProps
    // used to catch it on stays clean (kills the aria-prohibited-attr).
    const labelled = Array.from(document.querySelectorAll('[aria-label="Search fruit"]'));
    expect(labelled).toHaveLength(1);
    expect(labelled[0]).toBe(input);
  });

  it('suppresses aria-label when a visible label renders, so the native <label for> wins', () => {
    renderCombobox({ options: OPTIONS, label: 'Fruit', 'aria-label': 'ignored' });

    const input = screen.getByRole('combobox');
    // Visible label present → aria-label is NOT emitted (it would override the
    // lower-precedence native association otherwise).
    expect(input.hasAttribute('aria-label')).toBe(false);
    expect(document.querySelector('[aria-label="ignored"]')).toBeNull();
    // The visible <label for> actually names the input.
    const nativeLabel = document.querySelector(`label[for="${input.id}"]`);
    expect(nativeLabel?.textContent).toContain('Fruit');
  });
});

// Orphan dev-warn dedup. The warn lives in the `selectedTags` $derived.by whose
// deps include the `options` reference, so a parent re-render passing a fresh
// `options` array (the common `options={items.map(…)}` idiom) used to re-fire
// it per recompute. The warned-values Set (deliberately outside the reactive
// graph) makes it exactly one warn per orphan value per instance. The `$state`
// proxy is handed to `mount` unspread so prop mutations reach the component
// (the Collapsible controlled-contract pattern).
describe('Combobox (orphan warn dedup)', () => {
  it('warns once per orphan value, not per re-render with a fresh options array', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Typed as the multi arm (not the ComboboxProps union): TS types property
    // WRITES on a union as the intersection of the arms' property types, which
    // for `value` ((T | null) & T[]) nothing satisfies.
    const props = $state<ComboboxMultipleProps<string | number | boolean>>({
      options: [...OPTIONS],
      multiple: true,
      value: ['ghost']
    });
    const instance = mount(Combobox, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('ghost');

    // Parent re-render idiom: a NEW array reference (same content) invalidates
    // the derived — the warn must not re-fire for the same orphan.
    props.options = [...OPTIONS];
    flushSync();
    expect(warn).toHaveBeenCalledTimes(1);

    // A different orphan still warns (per-value dedup, not a one-shot latch).
    props.value = ['ghost', 'phantom'];
    flushSync();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[1][0])).toContain('phantom');
    warn.mockRestore();
  });
});

describe('Combobox (validation frame)', () => {
  // The variant tests prove the frame EXISTS; these prove it is actually wired
  // — before this wave an invalid Combobox announced itself through
  // `aria-invalid` only and looked exactly like a valid one.
  it('paints the error frame on the single-mode input and flags it invalid', () => {
    renderCombobox({ options: OPTIONS, error: 'Pick a fruit' });
    const input = screen.getByRole('combobox');

    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(input.getAttribute('class')).toContain('border-danger');
    expect(input.getAttribute('class')).toContain('focus-visible:border-danger');
  });

  it('paints the error frame on the multi-mode tokenizer control', () => {
    const props = $state<ComboboxMultipleProps<string | number | boolean>>({
      options: [...OPTIONS],
      multiple: true,
      value: [],
      error: 'Pick a fruit'
    });
    const instance = mount(Combobox, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();

    // In multi mode the frame is the control div wrapping the search input.
    const control = screen.getByRole('combobox').parentElement as HTMLElement;
    expect(control.getAttribute('class')).toContain('border-danger');
    expect(control.getAttribute('class')).toContain('focus-within:border-danger');
  });

  it('keeps a helper message quiet and the frame neutral while valid', () => {
    renderCombobox({ options: OPTIONS, helper: 'Start typing to search' });
    const input = screen.getByRole('combobox');
    const helper = screen.getByText('Start typing to search');

    expect(input.getAttribute('aria-invalid')).toBe(null);
    expect(input.getAttribute('class')).not.toContain('border-danger');
    expect(helper.getAttribute('class')).toContain('text-text-tertiary');
    expect(helper.getAttribute('class')).not.toContain('text-danger');
  });

  it('renders the error message in the error tone', () => {
    renderCombobox({ options: OPTIONS, error: 'Pick a fruit' });
    const message = screen.getByRole('alert');

    expect(message.textContent?.trim()).toBe('Pick a fruit');
    expect(message.getAttribute('class')).toContain('text-danger');
  });

  // The option element is the one place in this component where three class
  // sources meet on one element: the `option` slot, and the `optionActive` /
  // `optionSelected` state slots. All three carry a `bg-*`, so the order they
  // reach `tv()` in decides which one paints, and a `slotClasses.option` has to
  // win it — the same rung order every other slot honours.
  it('lets a slotClasses.option beat the active state class it collides with', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS, slotClasses: { option: 'bg-white' } });

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{ArrowDown}');

    const classes = option('Apple').getAttribute('class')?.split(/\s+/) ?? [];
    expect(option('Apple').getAttribute('data-active')).toBe('true');
    expect(classes, 'the consumer entry arrived').toContain('bg-white');
    expect(classes, 'the state class lost its bucket').not.toContain('bg-surface-hover');
  });

  it('lets a slotClasses.optionActive beat slotClasses.option, and both beat the library', async () => {
    const user = userEvent.setup();
    renderCombobox({
      options: OPTIONS,
      slotClasses: { option: 'bg-white', optionActive: 'bg-black' }
    });

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{ArrowDown}');

    const classes = option('Apple').getAttribute('class')?.split(/\s+/) ?? [];
    expect(classes).toContain('bg-black');
    expect(classes).not.toContain('bg-white');
    expect(classes).not.toContain('bg-surface-hover');
  });

  // Both state slots hold at once on a selected option the cursor sits on, and
  // all three of `option` / `optionActive` / `optionSelected` write a `bg-*`.
  // Nothing else measures that: the two tests above enter the active state
  // alone, and the cascade sweep cannot — measured, its open-listbox fixture
  // lands `optionSelected` and never `optionActive`, because no mount it makes
  // enters the active state at all, by keyboard or by pointer, so the pair
  // never meets on one element there.
  it('lets a slotClasses.option beat both state classes when both hold', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS, value: 'apple', slotClasses: { option: 'bg-white' } });

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{ArrowDown}');

    const apple = option('Apple');
    expect(apple.getAttribute('data-active')).toBe('true');
    expect(apple.getAttribute('aria-selected')).toBe('true');
    const classes = apple.getAttribute('class')?.split(/\s+/) ?? [];
    expect(classes, 'the consumer entry arrived').toContain('bg-white');
    expect(classes).not.toContain('bg-surface-hover');
    expect(classes).not.toContain('bg-surface-selected');
  });

  // Which of the two state slots wins is one decision the option row makes
  // twice — once among the library's defaults, once among the consumer's
  // entries — and the two halves are hand-written in one array, so nothing but
  // this pair keeps them agreeing. Neither test separates the four-source shape
  // from the nested one; both are red only for a reordering of the states.
  it('gives selected the bucket over active among the library defaults', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS, value: 'apple' });

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{ArrowDown}');

    const classes = option('Apple').getAttribute('class')?.split(/\s+/) ?? [];
    expect(classes).toContain('bg-surface-selected');
    expect(classes).not.toContain('bg-surface-hover');
  });

  it('gives selected the bucket over active among the consumer entries too', async () => {
    const user = userEvent.setup();
    renderCombobox({
      options: OPTIONS,
      value: 'apple',
      slotClasses: { option: 'bg-white', optionActive: 'bg-black', optionSelected: 'bg-red-500' }
    });

    await user.click(screen.getByRole('combobox'));
    await user.keyboard('{ArrowDown}');

    const classes = option('Apple').getAttribute('class')?.split(/\s+/) ?? [];
    expect(classes).toContain('bg-red-500');
    expect(classes).not.toContain('bg-black');
    expect(classes).not.toContain('bg-white');
  });

  // The check mark sits on its own element, outside the option row's five
  // sources: its `class` array is a pair, and the selected state reaches it as
  // a bare `opacity-100` written in the markup rather than through a slot. A
  // consumer entry has to beat it like any other library class.
  it('lets a slotClasses.optionCheck beat the selected row’s opacity', async () => {
    const user = userEvent.setup();
    renderCombobox({
      options: OPTIONS,
      value: 'apple',
      slotClasses: { optionCheck: 'opacity-50' }
    });

    await user.click(screen.getByRole('combobox'));

    const check = option('Apple').querySelector('svg');
    const classes = check?.getAttribute('class')?.split(/\s+/) ?? [];
    expect(classes).toContain('opacity-50');
    expect(classes).not.toContain('opacity-100');
    expect(classes).not.toContain('opacity-0');
  });
});

// A facet option carries its count, and the count is the thing that says
// whether the click is worth it — so `hint` renders inside the option's text
// content (accessible name "Noir 24"), never as `aria-hidden` decoration.
describe('Combobox (option hints)', () => {
  const HINTED = [
    { label: 'Noir', value: 'noir', hint: '24' },
    { label: 'Comedy', value: 'comedy' }
  ];

  // Located by text, not by class, so the class assertions below are the only
  // place this suite couples to the styling.
  const hintIn = (opt: HTMLElement, text: string) =>
    [...opt.querySelectorAll('span')].find((el) => el.textContent === text);
  const flat = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim();

  it('puts the hint in the option text content, after the label', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: HINTED });

    await user.click(screen.getByRole('combobox'));
    const opt = option('Noir 24');
    expect(flat(opt)).toBe('Noir 24');
    const hint = hintIn(opt, '24');
    expect(hint).toBeTruthy();
    // Inside the accessible name — an aria-hidden hint drops the count.
    expect(hint?.hasAttribute('aria-hidden')).toBe(false);
    const children = [...opt.children];
    expect(children.indexOf(hint as Element)).toBeGreaterThan(
      children.indexOf(hintIn(opt, 'Noir') as Element)
    );
  });

  it('styles the hint from the optionHint slot and merges slotClasses.optionHint', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: HINTED });
    await user.click(screen.getByRole('combobox'));
    expect(hintIn(option('Noir 24'), '24')?.getAttribute('class')).toBe(
      comboboxVariants({}).optionHint()
    );

    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();

    renderCombobox({ options: HINTED, slotClasses: { optionHint: 'font-mono' } });
    await user.click(screen.getByRole('combobox'));
    const cls = hintIn(option('Noir 24'), '24')?.getAttribute('class') ?? '';
    expect(cls).toContain('font-mono');
    expect(cls).toContain('tabular-nums');
  });

  it('renders no hint element for an option without one', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: HINTED });

    await user.click(screen.getByRole('combobox'));
    const opt = option('Comedy');
    expect(flat(opt)).toBe('Comedy');
    expect(opt.querySelector('.tabular-nums')).toBeNull();
  });

  it('renders the hint on grouped options too', async () => {
    const user = userEvent.setup();
    renderCombobox({ groups: [{ label: 'Genre', options: HINTED }] });

    await user.click(screen.getByRole('combobox'));
    expect(flat(option('Noir 24'))).toBe('Noir 24');
  });

  it('draws no hint when customOption owns the row', async () => {
    const user = userEvent.setup();
    renderCombobox({
      options: HINTED,
      customOption: createRawSnippet<[Opt, boolean]>(() => ({
        render: () => '<span>own row</span>'
      }))
    });

    await user.click(screen.getByRole('combobox'));
    const opt = screen.getAllByRole('option')[0];
    expect(flat(opt)).toBe('own row');
    expect(opt.querySelector('.tabular-nums')).toBeNull();
  });
});

// `allowCustom` — "text with suggestions": the option list stays the suggestion
// set, and whatever the user types is selectable as a value of its own. The row
// is a synthetic trailing option appended to `filtered`, so the keyboard cursor,
// aria-activedescendant, hover, click and Enter all run through the one existing
// path. What must never leak is the row's own prompt text ("Use “x”") into the
// input, the tag or the pick cache — the value's label is the raw query.
describe('Combobox (allowCustom)', () => {
  const VENUES = [{ value: 'arsenal', label: 'Arsenal' }];
  const customRow = () => option('Use “Kino 46”');
  const queryCustomRow = () =>
    screen.queryByRole('option', { name: 'Use “Kino 46”', hidden: true });

  it('offers the typed text as a trailing option, and Enter selects the raw query', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: VENUES, allowCustom: true, onValueChange });

    const input = screen.getByRole('combobox') as HTMLInputElement;
    await user.click(input);
    await user.type(input, 'Kino 46');

    const row = customRow();
    expect(screen.getAllByRole('option')).toEqual([row]);

    await user.keyboard('{ArrowDown}');
    expect(input.getAttribute('aria-activedescendant')).toBe(row.id);
    await user.keyboard('{Enter}');

    // The stored label is the raw query, never the row's prompt text.
    expect(onValueChange).toHaveBeenCalledWith('Kino 46');
    expect(input.value).toBe('Kino 46');
  });

  describe('Enter with nothing highlighted', () => {
    const TAGS = [
      { value: 'power', label: 'Strom' },
      { value: 'green', label: 'Ökostrom' }
    ];

    /** Types into a field of its own, presses Enter, and returns what that reported. */
    async function enter(typed: string, props: Record<string, unknown>) {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      renderCombobox({ options: TAGS, allowCustom: true, onValueChange, ...props });
      const input = screen.getByRole('combobox') as HTMLInputElement;
      await user.click(input);
      if (typed) await user.type(input, typed);
      await user.keyboard('{Enter}');
      const text = input.value;
      dispose?.();
      dispose = undefined;
      return { reported: onValueChange.mock.calls.map(([value]) => value), text };
    }

    it.each([
      { what: 'the typed text', typed: ' Nachtrag ', picked: 'Nachtrag', label: 'Nachtrag' },
      { what: 'the option the text names', typed: 'strom', picked: 'power', label: 'Strom' }
    ])('takes $what', async ({ typed, picked, label }) => {
      expect(await enter(typed, {})).toEqual({ reported: [picked], text: label });
      expect(await enter(typed, { multiple: true, value: ['green'] })).toEqual({
        reported: [['green', picked]],
        text: ''
      });
    });

    it('keeps a tag whose name is typed again', async () => {
      const tags = { multiple: true, value: ['power', 'Nachtrag'] };
      expect((await enter('Strom', tags)).reported).toEqual([]);
      expect((await enter('nachtrag', tags)).reported).toEqual([]);
    });

    // Country codes: the text is no label, but the value behind one.
    it('takes no tag away, and no disabled option, whose value is typed', async () => {
      const options = [
        { value: 'DE', label: 'Germany' },
        { value: 'FR', label: 'France', disabled: true }
      ];
      const tags = { options, multiple: true, value: ['DE'] };
      expect((await enter('DE', tags)).reported).toEqual([]);
      expect((await enter('DE', { ...tags, maxItems: 1 })).reported).toEqual([]);
      expect((await enter('FR', tags)).reported).toEqual([]);
      expect((await enter('FR', { options })).reported).toEqual([]);
    });

    it('takes the text as it is where only a disabled option has that label', async () => {
      const options = [{ value: 'power', label: 'Strom', disabled: true }];
      expect((await enter('Strom', { options })).reported).toEqual(['Strom']);
    });

    it('takes nothing without text, at the cap, or without allowCustom', async () => {
      const full = { multiple: true, value: ['green'], maxItems: 1 };
      expect((await enter('', {})).reported).toEqual([]);
      expect((await enter('Nachtrag', full)).reported).toEqual([]);
      expect((await enter('Strom', full)).reported).toEqual([]);
      expect((await enter('Strom', { allowCustom: false })).reported).toEqual([]);
    });
  });

  it('replaces the no-results row rather than sitting beside it', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: VENUES, allowCustom: true, noResultsText: 'Nothing here' });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    expect(customRow()).toBeTruthy();
    expect(screen.queryByText('Nothing here')).toBeNull();
  });

  it('stays away when an option label matches, trimmed and case-folded', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: VENUES, allowCustom: true });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, '  arsenal  ');

    expect(screen.queryByRole('option', { name: /^Use /, hidden: true })).toBeNull();
    expect(option('Arsenal')).toBeTruthy();
  });

  it('appends the row after the last group, outside every group', async () => {
    const user = userEvent.setup();
    renderCombobox({
      allowCustom: true,
      groups: [{ label: 'Berlin', options: [{ value: 'arsenal', label: 'Kino Arsenal' }] }]
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    const row = customRow();
    const options = screen.getAllByRole('option');
    expect(options[options.length - 1]).toBe(row);
    // Outside the group: a synthetic row belongs to no section.
    expect(row.closest('[role="group"]')).toBeNull();
  });

  it('keeps its own id and key when a real option carries the typed text as its value', async () => {
    const user = userEvent.setup();
    // Same string as `value` on a real option whose label differs: the naive
    // `${listboxId}-option-${value}` id and the `opt.value` each-key would both
    // collide (the key collision throws each_key_duplicate on render).
    renderCombobox({
      options: [{ value: 'Kino 46', label: 'Kino 46 Arsenal' }],
      allowCustom: true
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(new Set(options.map((o) => o.id)).size).toBe(2);
    expect(options[1]).toBe(customRow());
  });

  it('puts the raw query in the tag in multi mode', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({
      options: VENUES,
      multiple: true,
      value: [],
      allowCustom: true,
      onValueChange
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');
    await user.keyboard('{ArrowDown}{Enter}');

    expect(onValueChange).toHaveBeenCalledWith(['Kino 46']);
    expect(removeTagBtn('Kino 46')).toBeTruthy();
    expect(queryRemoveTagBtn('Use')).toBeNull();
  });

  it('labels a pre-bound custom value by itself, without warning about a missing source', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderCombobox({ options: VENUES, multiple: true, value: ['Kino 46'], allowCustom: true });

    expect(removeTagBtn('Kino 46')).toBeTruthy();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('labels a pre-bound custom value in single mode, so a remount shows it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The value outlived the session that typed it; nothing seeds its label.
    renderCombobox({ options: VENUES, value: 'Kino 46', allowCustom: true });

    expect((screen.getByRole('combobox') as HTMLInputElement).value).toBe('Kino 46');
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('leaves an async pre-bound value to the server rather than to its own text', async () => {
    const user = userEvent.setup();
    const gate = deferred<Opt[]>();
    renderCombobox({
      queryFn: vi.fn(() => gate.promise),
      debounceMs: 1,
      allowCustom: true,
      value: 'k46'
    });

    // An id, not free text: in async mode its label is still on its way, so
    // self-labelling would show the raw id until then.
    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.value).toBe('');

    await user.click(input);
    gate.resolve([{ value: 'k46', label: 'Kino 46' }]);
    await settle();

    expect(input.value).toBe('Kino 46');
    expect(screen.queryByRole('option', { name: 'Use “k46”', hidden: true })).toBeNull();
  });

  it('keeps an id no option value can produce', async () => {
    const user = userEvent.setup();
    // `value: 'custom'` is what a per-suffix id would collide with.
    renderCombobox({
      options: [{ value: 'custom', label: 'Custom preset' }],
      allowCustom: true
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Custom');

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(new Set(options.map((o) => o.id)).size).toBe(2);

    // The cursor's id must resolve to the row the cursor is on — a shared id
    // sends every consumer of aria-activedescendant to the first match.
    await user.keyboard('{ArrowDown}{ArrowDown}');
    const active = input.getAttribute('aria-activedescendant');
    expect(active).toBe(options[1].id);
    expect(document.getElementById(active ?? '')).toBe(options[1]);
  });

  it('withholds the row while an async request is in flight', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const gate = deferred<Opt[]>();
    renderCombobox({
      queryFn: vi.fn(() => gate.promise),
      debounceMs: 1,
      allowCustom: true,
      onValueChange
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    // Only the loading row renders, so the cursor array must hold nothing:
    // an activedescendant pointing at an absent id, or an Enter committing a
    // row the reader cannot see, are the two failures this pins.
    expect(screen.queryAllByRole('option', { hidden: true })).toHaveLength(0);
    await user.keyboard('{ArrowDown}');
    expect(input.getAttribute('aria-activedescendant')).toBeNull();
    await user.keyboard('{Enter}');
    expect(onValueChange).not.toHaveBeenCalled();

    gate.resolve([]);
    await settle();
    expect(customRow()).toBeTruthy();
  });

  it('draws the built-in row even when customOption is given', async () => {
    const user = userEvent.setup();
    renderCombobox({
      options: VENUES,
      allowCustom: true,
      customOption: createRawSnippet<[Opt, boolean]>(() => ({
        render: () => '<span>own row</span>'
      }))
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    // The snippet is the consumer's renderer for THEIR options; the synthetic
    // row is in none of their arrays and its label is a prompt.
    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(1);
    expect(options[0].textContent?.trim()).toBe('Use “Kino 46”');
  });

  it('offers the row for a disabled option’s label — that label is unpickable', async () => {
    const user = userEvent.setup();
    renderCombobox({
      options: [{ value: 'arsenal', label: 'Arsenal', disabled: true }],
      allowCustom: true
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Arsenal');

    expect(screen.getByRole('option', { name: 'Use “Arsenal”' })).toBeTruthy();
  });

  it('disables the row at maxItems, like every other unselected option', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({
      options: VENUES,
      multiple: true,
      value: ['arsenal'],
      maxItems: 1,
      allowCustom: true,
      onValueChange
    });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    expect(customRow().getAttribute('aria-disabled')).toBe('true');
    await user.keyboard('{ArrowDown}{Enter}');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('is inside the Home/End bounds like any other option', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({
      options: [{ value: 'arsenal', label: 'Kino Arsenal' }],
      allowCustom: true,
      onValueChange
    });

    const input = screen.getByRole('combobox') as HTMLInputElement;
    await user.click(input);
    // "Kino" matches the option's label AND equals none of them, so the list
    // holds a real row and the synthetic one.
    await user.type(input, 'Kino');
    const rows = screen.getAllByRole('option');
    expect(rows.map((r) => r.textContent?.trim())).toEqual(['Kino Arsenal', 'Use “Kino”']);

    // End reaches the last row — the synthetic one — and Home comes back to the
    // first, so the appended row did not move the cursor bounds off the list.
    await user.keyboard('{End}');
    expect(input.getAttribute('aria-activedescendant')).toBe(rows[1].id);
    await user.keyboard('{Home}');
    expect(input.getAttribute('aria-activedescendant')).toBe(rows[0].id);
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('arsenal');
  });

  it('follows the async results in queryFn mode', async () => {
    const user = userEvent.setup();
    const queryFn = vi.fn(async () => [{ value: 'arsenal', label: 'Kino Arsenal' }] as Opt[]);
    renderCombobox({ queryFn, debounceMs: 1, allowCustom: true });

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');
    await settle();

    // Server result first, the synthetic row after it.
    const options = screen.getAllByRole('option');
    expect(options.map((o) => o.textContent?.trim())).toEqual(['Kino Arsenal', 'Use “Kino 46”']);
  });

  it('renders the row in the active locale', async () => {
    registerBlocksLocale('de', deTranslations);
    const user = userEvent.setup();
    const instance = mount(ComboboxI18nHarness, {
      target: document.body,
      props: { locale: 'de', options: VENUES, allowCustom: true }
    });
    dispose = () => unmount(instance);
    flushSync();

    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.type(input, 'Kino 46');

    expect(option('„Kino 46“ übernehmen')).toBeTruthy();
    expect(queryCustomRow()).toBeNull();
  });
});

/**
 * Mounts a single-mode Combobox in a form with `value` and `query` bound, a
 * button after it, and a hidden input to read what it posts.
 */
function renderBound(
  initial: Omit<ComboboxSingleProps<string>, 'onValueChange'> & {
    /** What the parent does with a value the Combobox writes; stores it by default. */
    accept?: (next: string | null, held: string | null) => string | null;
    onValueChange?: (value: string | null) => void;
  }
) {
  const { accept = (next) => next, onValueChange, ...rest } = initial;
  const state = $state({ value: rest.value ?? null, query: rest.query ?? '', updates: 0 });
  const passed = $state<Partial<ComboboxSingleProps<string>>>({ ...rest });
  const changed = vi.fn(onValueChange);
  const form = document.createElement('form');
  const after = document.createElement('button');
  document.body.append(form);
  const props = {
    name: 'fruit',
    onValueChange: changed,
    get value() {
      void state.updates;
      return state.value;
    },
    set value(next) {
      state.value = accept(next, state.value);
    },
    get query() {
      return state.query;
    },
    set query(next) {
      state.query = next;
    }
  } as ComboboxSingleProps<string>;
  for (const key of Object.keys(rest).filter((k) => k !== 'value' && k !== 'query')) {
    Object.defineProperty(props, key, {
      enumerable: true,
      get: () => passed[key as keyof typeof passed]
    });
  }
  const instance = mount(Combobox, {
    target: form,
    props: props as ComboboxProps<string | number | boolean>
  });
  form.append(after);
  dispose = () => unmount(instance);
  flushSync();
  return {
    form,
    after,
    changed,
    state,
    passed,
    input: screen.getByRole('combobox') as HTMLInputElement,
    posted: () => form.querySelector<HTMLInputElement>('input[type="hidden"]')?.value,
    set(next: Partial<typeof state>) {
      Object.assign(state, next);
      flushSync();
    },
    leave() {
      after.focus();
      flushSync();
    }
  };
}

const labelOf = (value: string | null) => OPTIONS.find((o) => o.value === value)?.label ?? '';

// Outside of typing the field shows the label of the value the form posts,
// whoever set that value.
describe('Combobox (the text follows the value)', () => {
  it.each([
    ['another value', 'cherry'],
    ['none', null],
    ['one without an option', 'durian']
  ])('when code sets %s', (_, next) => {
    const host = renderBound({ options: OPTIONS, value: 'apple' });
    expect(host.input.value).toBe('Apple');

    host.set({ value: next });

    expect(host.input.value).toBe(labelOf(next));
    expect(host.posted()).toBe(next ?? '');
    expect(host.changed).not.toHaveBeenCalled();
  });

  it.each([
    ['another value', 'cherry'],
    ['none', null]
  ])('when code sets %s after a pick', async (_, next) => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS });
    await user.click(host.input);
    await user.click(option('Banana'));
    expect(host.input.value).toBe('Banana');
    expect(host.state.query).toBe('Banana');

    host.set({ value: next });

    expect(host.input.value).toBe(labelOf(next));
    expect(host.posted()).toBe(next ?? '');
  });

  it('through a parent that puts another value in place of the pick', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS, value: 'apple', accept: () => 'cherry' });
    await user.click(host.input);
    await user.click(option('Banana'));
    expect(host.input.value).toBe('Cherry');
    expect(host.posted()).toBe('cherry');
  });

  it('through a parent that refuses the pick', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS, accept: () => null });
    await user.click(host.input);
    await user.click(option('Banana'));
    expect(host.input.value).toBe('');
    expect(host.posted()).toBe('');
  });

  it('once the option behind it arrives, under its new label, and after it is gone', () => {
    const host = renderBound({ options: [], value: 'apple' });
    expect(host.input.value).toBe('');

    host.passed.options = OPTIONS;
    flushSync();
    expect(host.input.value).toBe('Apple');

    host.passed.options = [{ value: 'apple', label: 'Apfel' }];
    flushSync();
    expect(host.input.value).toBe('Apfel');

    host.passed.options = [];
    flushSync();
    expect(host.input.value).toBe('Apfel');
    expect(host.posted()).toBe('apple');
  });

  it('through queryFn results', async () => {
    const user = userEvent.setup();
    const host = renderBound({ queryFn: async () => OPTIONS, debounceMs: 1, value: 'banana' });
    expect(host.input.value).toBe('');

    await user.click(host.input);
    await settle();

    expect(host.input.value).toBe('Banana');
  });

  it('after a pick from queryFn results, once code sets another', async () => {
    const user = userEvent.setup();
    const host = renderBound({
      queryFn: async () => OPTIONS,
      debounceMs: 1,
      seedOptions: [{ value: 'elder', label: 'Elderberry' }]
    });
    await user.click(host.input);
    await settle();
    await user.click(option('Banana'));
    expect(host.input.value).toBe('Banana');

    host.set({ value: 'elder' });
    expect(host.input.value).toBe('Elderberry');
    host.set({ value: null });
    expect(host.input.value).toBe('');
  });
});

// A list that no longer contains the option is the normal case under `queryFn`:
// each search replaces it.
describe('Combobox (a value that comes back without its option)', () => {
  const search = async (q: string) =>
    OPTIONS.filter((o) => q !== '' && o.label.toLowerCase().startsWith(q.toLowerCase()));

  async function pick(host: ReturnType<typeof renderBound>, typed: string, label: string) {
    host.input.focus();
    await typeAsBrowser(host.input, typed);
    await settle();
    flushSync();
    option(label).click();
    flushSync();
  }

  it('shows its label when the parent refuses a second pick', async () => {
    const host = renderBound({
      queryFn: search,
      debounceMs: 1,
      onValueChange: (next) => {
        if (next === 'banana') host.state.value = 'apple';
      }
    });
    await pick(host, 'ap', 'Apple');
    await pick(host, 'ba', 'Banana');

    expect(host.input.value).toBe('Apple');
    expect(host.posted()).toBe('apple');

    // The control: a pick the parent takes.
    await pick(host, 'ch', 'Cherry');
    expect(host.input.value).toBe('Cherry');
    expect(host.posted()).toBe('cherry');
  });

  it('shows its label when code goes back to it, however many values later', async () => {
    const host = renderBound({ queryFn: search, debounceMs: 1 });
    await pick(host, 'ap', 'Apple');
    await pick(host, 'ba', 'Banana');
    await pick(host, 'ch', 'Cherry');

    for (const value of ['apple', 'banana', 'cherry']) {
      host.set({ value });
      expect(host.input.value).toBe(labelOf(value));
      expect(host.posted()).toBe(value);
    }
  });

  it('shows the last label of a value code had set, not one of another value', () => {
    const host = renderBound({ options: OPTIONS, value: 'apple' });
    host.passed.options = [{ value: 'apple', label: 'Apfel' }];
    flushSync();
    host.passed.options = [{ value: 'banana', label: 'Banane' }];
    host.set({ value: 'banana' });
    expect(host.input.value).toBe('Banane');

    host.set({ value: 'apple' });
    expect(host.input.value).toBe('Apfel');
    // Never selected, so nothing the field ever showed.
    host.set({ value: 'cherry' });
    expect(host.input.value).toBe('');
  });

  it('shows the label on the tag of a multiple one that code puts back', async () => {
    const state = $state<{ value: string[] }>({ value: [] });
    renderCombobox({
      multiple: true,
      queryFn: search,
      debounceMs: 1,
      get value() {
        return state.value;
      },
      set value(next) {
        state.value = next;
      }
    });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    input.focus();
    await typeAsBrowser(input, 'ap');
    await settle();
    flushSync();
    option('Apple').click();
    flushSync();
    removeTagBtn('Apple').click();
    flushSync();
    expect(state.value).toEqual([]);
    await typeAsBrowser(input, 'x');
    await settle();

    state.value = ['apple'];
    flushSync();
    expect(removeTagBtn('Apple')).toBeTruthy();
  });
});

describe('Combobox (a pick whose option leaves the list at once)', () => {
  it('keeps its label', () => {
    const host = renderBound({
      options: OPTIONS,
      onValueChange: () => {
        host.passed.options = [];
      }
    });
    host.input.click();
    flushSync();
    option('Banana').click();
    flushSync();

    expect(host.input.value).toBe('Banana');
    expect(host.posted()).toBe('banana');
  });
});

describe('Combobox (what queryFn is asked for)', () => {
  const stock = { value: 'apple', label: 'Apple' };

  /** Lets several rounds of debounce, answer and render go by. */
  async function rounds() {
    for (let i = 0; i < 5; i++) {
      await settle();
      flushSync();
    }
  }

  it('is not asked again by answers that rename the selected option', async () => {
    let answers = 0;
    const queryFn = vi.fn(async (_q: string) => [
      { value: 'apple', label: `Apple (${++answers} left)` }
    ]);
    const host = renderBound({ queryFn, debounceMs: 1, value: 'apple', seedOptions: [stock] });
    await userEvent.click(host.input);
    await rounds();

    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['Apple']);
    expect(host.input.value).toBe('Apple (1 left)');
    expect(option('Apple (1 left)')).toBeTruthy();
  });

  it('is asked once when its label differs from the seeded one, and lists the whole answer', async () => {
    const names = ['Apple Inc.', 'Applebee'];
    const queryFn = vi.fn(async (q: string) =>
      names
        .filter((n) => n.includes(q))
        .map((n) => ({ value: n.split(' ')[0].toLowerCase(), label: n }))
    );
    const host = renderBound({ queryFn, debounceMs: 1, value: 'apple', seedOptions: [stock] });
    await userEvent.click(host.input);
    await rounds();

    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['Apple']);
    expect(host.input.value).toBe('Apple Inc.');
    expect(screen.getAllByRole('option').map((el) => el.textContent?.trim())).toEqual(names);
  });

  it('is asked once when the answer brings the label of the value, or lacks it', async () => {
    const queryFn = vi.fn(async (q: string) => (q === '' ? OPTIONS : []));
    const host = renderBound({ queryFn, debounceMs: 1, value: 'banana' });
    await userEvent.click(host.input);
    await rounds();

    expect(host.input.value).toBe('Banana');
    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['']);
  });

  // Without a label the field shows `query`, so that is what it searches for.
  it('is asked for a query the parent writes beside a value without a label', async () => {
    const queryFn = vi.fn(async (q: string) => (q === 'ban' ? OPTIONS : []));
    const host = renderBound({ queryFn, debounceMs: 1, value: 'banana' });
    await userEvent.click(host.input);
    await rounds();
    host.set({ query: 'ban' });
    expect(host.input.value).toBe('ban');
    await rounds();

    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['', 'ban']);
    expect(host.input.value).toBe('Banana');
  });

  it('is not asked for a query that the label covers', async () => {
    const queryFn = vi.fn(async (_q: string) => OPTIONS);
    const host = renderBound({ queryFn, debounceMs: 1, value: 'apple', seedOptions: [stock] });
    await userEvent.click(host.input);
    await rounds();
    host.set({ query: 'ban' });
    await rounds();

    expect(host.input.value).toBe('Apple');
    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['Apple']);
  });

  // The controls: each of these is another search.
  it('is asked for typed text, for a query the parent writes and for another value', async () => {
    const queryFn = vi.fn(async (_q: string) => OPTIONS);
    const host = renderBound({ queryFn, debounceMs: 1 });
    await userEvent.click(host.input);
    await rounds();
    host.set({ query: 'che' });
    await rounds();
    await typeAsBrowser(host.input, 'ba');
    await rounds();
    host.leave();
    host.set({ value: 'cherry' });
    await userEvent.click(host.input);
    await rounds();
    host.set({ value: null });
    await rounds();

    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['', 'che', 'ba', 'Cherry', '']);
  });

  // With `multiple` the text is the search and the value is an array, which a
  // parent may build anew on every render.
  it('is not asked again by picks in multi mode', async () => {
    const user = userEvent.setup();
    const queryFn = vi.fn(async (_q: string) => OPTIONS);
    renderCombobox({ queryFn, debounceMs: 1, multiple: true, value: [] });
    await user.click(screen.getByRole('combobox'));
    await rounds();
    for (const label of ['Apple', 'Banana']) {
      await user.click(option(label));
      await rounds();
    }

    expect(removeTagBtn('Banana')).toBeTruthy();
    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['']);
  });

  it('is not asked again by a new array of the same values', async () => {
    let answers = $state(0);
    const queryFn = vi.fn(async (_q: string) => {
      answers += 1;
      return OPTIONS;
    });
    renderCombobox({
      queryFn,
      debounceMs: 1,
      multiple: true,
      get value() {
        void answers;
        return ['apple'];
      }
    });
    await userEvent.click(screen.getByRole('combobox'));
    await rounds();

    expect(queryFn.mock.calls.map(([q]) => q)).toEqual(['']);
  });
});

describe('Combobox (clearing the text at once)', () => {
  // What select-all and Backspace, Delete or a cut come down to: one `input`
  // event with an empty field.
  it('selects nothing and brings the whole list back', async () => {
    const host = renderBound({ options: OPTIONS, value: 'apple' });
    host.input.focus();
    await typeAsBrowser(host.input, '');

    expect(host.input.value).toBe('');
    expect(host.changed.mock.calls).toEqual([[null]]);
    expect(host.posted()).toBe('');
    expect(screen.getAllByRole('option')).toHaveLength(3);

    host.leave();
    expect(host.input.value).toBe('');
    expect(host.posted()).toBe('');
  });

  it('takes the first keystroke over a selected label', async () => {
    const host = renderBound({ options: OPTIONS, value: 'apple' });
    host.input.focus();
    await typeAsBrowser(host.input, 'b');
    expect(host.input.value).toBe('b');
    expect(host.state).toMatchObject({ value: null, query: 'b' });
    expect(screen.getAllByRole('option').map((el) => el.textContent?.trim())).toEqual(['Banana']);
  });

  it('clears a falsy value too', async () => {
    const onValueChange = vi.fn();
    renderCombobox({
      options: [
        { value: 0, label: 'None' },
        { value: 1, label: 'One' }
      ],
      value: 0,
      onValueChange
    });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    input.focus();
    await typeAsBrowser(input, '');
    expect(input.value).toBe('');
    expect(onValueChange.mock.calls).toEqual([[null]]);
  });
});

describe('Combobox (typing)', () => {
  it('gives the value up at the first edit and shows what is typed', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS, value: 'apple' });
    await user.type(host.input, '{Backspace}x');
    expect(host.input.value).toBe('Applx');
    expect(host.state).toMatchObject({ value: null, query: 'Applx' });
    expect(host.changed.mock.calls).toEqual([[null]]);
    expect(host.posted()).toBe('');
  });

  it('keeps the text through Escape and leaving without a pick', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS });
    await user.type(host.input, 'ap{Escape}');
    expect(host.input.value).toBe('ap');
    host.leave();
    expect(host.input.value).toBe('ap');
    expect(host.posted()).toBe('');
  });

  it('ends for text left behind with the next value, for good', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS });
    await user.type(host.input, 'ch');
    host.leave();

    host.set({ value: 'banana' });
    expect(host.input.value).toBe('Banana');
    host.set({ value: null });
    expect(host.input.value).toBe('');
    await user.click(host.input);
    expect(host.input.value).toBe('');
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('is not disturbed by a value set meanwhile, whose label shows on leaving', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS });
    await user.type(host.input, 'ch');
    host.set({ value: 'banana' });
    expect(host.input.value).toBe('ch');
    host.leave();
    expect(host.input.value).toBe('Banana');
    expect(host.posted()).toBe('banana');
  });

  // A browser extension writing into the field, or text typed before hydration
  // in a field left since: no focus is there whose leaving could end the typing.
  it('is over at once for text that arrives without focus', async () => {
    const host = renderBound({ options: OPTIONS, value: 'apple' });
    await typeAsBrowser(host.input, 'ch');
    expect(document.activeElement).not.toBe(host.input);
    expect(host.input.value).toBe('ch');
    expect(host.changed.mock.calls).toEqual([[null]]);
    expect(host.posted()).toBe('');

    host.set({ value: 'cherry' });
    expect(host.input.value).toBe('Cherry');
    expect(host.posted()).toBe('cherry');
  });

  it('shows the value a parent holds on to over text that arrives without focus', async () => {
    const host = renderBound({
      options: OPTIONS,
      value: 'apple',
      accept: (next, held) => next ?? held
    });
    await typeAsBrowser(host.input, 'ch');
    expect(host.input.value).toBe('Apple');
    expect(host.posted()).toBe('apple');
  });

  it('works under a parent that never lets the value go', async () => {
    const user = userEvent.setup();
    const host = renderBound({
      options: OPTIONS,
      value: 'apple',
      accept: (next, held) => next ?? held
    });
    host.input.focus();
    await typeAsBrowser(host.input, '');
    expect(host.input.value).toBe('');
    await typeAsBrowser(host.input, 'ch');
    expect(host.input.value).toBe('ch');
    expect(host.posted()).toBe('apple');

    host.leave();
    expect(host.input.value).toBe('Apple');

    await user.click(host.input);
    await typeAsBrowser(host.input, 'ch');
    await user.click(option('Cherry'));
    expect(host.input.value).toBe('Cherry');
    expect(host.posted()).toBe('cherry');
  });

  it('outlasts a parent update that hands in the same value', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS });
    await user.type(host.input, 'ch');
    host.leave();
    host.set({ updates: 1 });
    expect(host.input.value).toBe('ch');
  });
});

describe('Combobox (bind:query)', () => {
  it('shows a query the parent writes while nothing is selected', () => {
    const host = renderBound({ options: OPTIONS, query: 'ba' });
    expect(host.input.value).toBe('ba');
    host.set({ query: 'che' });
    expect(host.input.value).toBe('che');
    host.set({ query: '' });
    expect(host.input.value).toBe('');
  });

  it('shows one written as the label of a value whose option is not loaded', () => {
    const host = renderBound({ options: [], value: 'durian', query: 'Durian' });
    expect(host.input.value).toBe('Durian');
  });

  it('is the text of the field again once the user is in it', async () => {
    const user = userEvent.setup();
    const host = renderBound({ options: OPTIONS });
    await user.click(host.input);
    await user.click(option('Banana'));
    host.leave();
    host.set({ value: null });

    await user.click(host.input);

    expect(host.input.value).toBe('');
    expect(host.state.query).toBe('');
  });
});

// Where the focus goes and what that does to the list. The keys work and Escape
// reaches the list only while the focus is on the input.
describe('Combobox (focus)', () => {
  /** The Combobox between two buttons, so that Tab has somewhere to go. */
  function renderBetween(props: ComboboxProps<string | number | boolean>) {
    const [before, after] = ['before', 'after'].map((name) => {
      const button = document.createElement('button');
      button.textContent = name;
      return button;
    });
    const field = document.createElement('div');
    document.body.append(before, field, after);
    const instance = mount(Combobox, { target: field, props });
    dispose = () => unmount(instance);
    flushSync();
    return { before, after, input: screen.getByRole('combobox') as HTMLInputElement };
  }

  it('opens as Tab enters, closes as Tab leaves, and never stops on an option', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const onValueChange = vi.fn();
    const { before, after, input } = renderBetween({
      options: OPTIONS,
      onOpenChange,
      onValueChange
    });
    before.focus();

    await user.tab();
    expect(document.activeElement).toBe(input);
    expect(expanded(input)).toBe('true');

    // The highlighted option is not picked on the way out.
    await user.keyboard('{ArrowDown}');
    await user.tab();
    expect(document.activeElement).toBe(after);
    expect(expanded(input)).toBe('false');

    await user.tab({ shift: true });
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(before);
    expect(expanded(input)).toBe('false');
    expect(onOpenChange.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('closes as Tab leaves even where a click outside must not close it', async () => {
    const user = userEvent.setup();
    const { input } = renderBetween({ options: OPTIONS, closeOnClickOutside: false });
    await user.click(input);
    await user.tab();
    expect(expanded(input)).toBe('false');
  });

  it('drops the search text of multi mode as Tab leaves', async () => {
    const user = userEvent.setup();
    const { input } = renderBetween({ options: OPTIONS, multiple: true });
    await user.type(input, 'ban');
    await user.tab();
    expect(input.value).toBe('');
    expect(expanded(input)).toBe('false');
  });

  it('stays closed under focus from code, and opens for a click on it', async () => {
    const user = userEvent.setup();
    const { input } = renderBetween({ options: OPTIONS });

    input.focus();
    flushSync();
    expect(expanded(input)).toBe('false');

    await user.click(input);
    expect(expanded(input)).toBe('true');
  });

  it('stays closed under focus from code that follows a Tab, whose keyup may never arrive', () => {
    const { before, input } = renderBetween({ options: OPTIONS });
    const key = (type: string) =>
      document.activeElement?.dispatchEvent(new KeyboardEvent(type, { key: 'Tab', bubbles: true }));
    // Switching the window with a shortcut ends the page's keys without one.
    for (const end of [() => key('keyup'), () => window.dispatchEvent(new Event('blur'))]) {
      before.focus();
      key('keydown');
      end();
      input.focus();
      flushSync();
      expect(expanded(input)).toBe('false');
    }
    before.focus();
    key('keydown');
    input.focus();
    flushSync();
    expect(expanded(input)).toBe('true');
  });

  it('highlights the row the pointer moves over, not one that comes to lie under it', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const { input } = renderBetween({ options: OPTIONS, onValueChange });
    await user.type(input, 'an');
    // All that Chromium and Firefox send then.
    option('Banana').dispatchEvent(new MouseEvent('mouseenter'));
    flushSync();
    expect(input.hasAttribute('aria-activedescendant')).toBe(false);
    await user.keyboard('{Enter}');
    expect(onValueChange).not.toHaveBeenCalled();

    await user.hover(option('Banana'));
    expect(input.getAttribute('aria-activedescendant')).toBe(option('Banana').id);
  });

  it('closes when the focus is moved to another element, not when it is only lost', async () => {
    const user = userEvent.setup();
    const { after, input } = renderBetween({ options: OPTIONS });
    await user.click(input);
    input.blur();
    flushSync();
    expect(expanded(input)).toBe('true');

    // Away and back in one go: what a Popover around the field does to it.
    input.focus();
    after.focus();
    input.focus();
    await tick();
    expect(expanded(input)).toBe('true');

    after.focus();
    await tick();
    expect(expanded(input)).toBe('false');
  });

  it('keeps the focus on the input through a press on an option', async () => {
    const user = userEvent.setup();
    const focusout = vi.fn();
    const { input } = renderBetween({ options: OPTIONS, onfocusout: focusout });
    await user.click(input);
    await user.pointer({ keys: '[MouseLeft>]', target: option('Banana') });
    expect(document.activeElement).toBe(input);
    await user.pointer({ keys: '[/MouseLeft]' });
    expect(input.value).toBe('Banana');
    expect(focusout).not.toHaveBeenCalled();
  });

  it('toggles through its label without closing in between', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const { input } = renderBetween({ options: OPTIONS, label: 'Fruit', onOpenChange });
    await user.click(screen.getByText('Fruit'));
    await user.click(screen.getByText('Fruit'));
    expect(expanded(input)).toBe('true');
    expect(onOpenChange.mock.calls).toEqual([[true]]);
  });

  it('closes on Escape with the focus on an option, where assistive technology can put it', async () => {
    const user = userEvent.setup();
    const { input } = renderBetween({ options: OPTIONS });
    await user.click(input);
    option('Banana').focus();
    const event = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true
    });
    option('Banana').dispatchEvent(event);
    flushSync();
    expect(expanded(input)).toBe('false');
    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);
  });
});

describe('Combobox (what assistive technology is told)', () => {
  it('announces that nothing matches, from a region that was there before', async () => {
    const user = userEvent.setup();
    renderCombobox({ options: OPTIONS, noResultsText: 'Nothing' });
    const status = screen.getByRole('status');
    expect(status.textContent).toBe('');

    await user.type(screen.getByRole('combobox'), 'ap');
    expect(status.textContent).toBe('');
    await user.type(screen.getByRole('combobox'), 'x');
    expect(status.textContent).toBe('Nothing');
    expect(status.closest('[role="listbox"]')).toBeNull();

    await user.keyboard('{Escape}');
    expect(status.textContent).toBe('');
  });

  // `aria-activedescendant` naming an element that is not there reads as a list
  // without a highlighted option, or as nothing at all.
  const active = () => {
    const id = screen.getByRole('combobox').getAttribute('aria-activedescendant');
    return id === null ? null : (document.getElementById(id)?.textContent?.trim() ?? 'MISSING');
  };

  it('names no option once the list is closed, however it closes', async () => {
    const user = userEvent.setup();
    const closers: (() => Promise<void>)[] = [
      () => user.keyboard('{Escape}'),
      () => user.tab(),
      () => user.click(document.body)
    ];
    renderCombobox({ options: OPTIONS });
    for (const close of closers) {
      await user.click(screen.getByRole('combobox'));
      await user.keyboard('{ArrowDown}');
      expect(active()).toBe('Apple');
      await close();
      expect(active()).toBeNull();
    }
  });

  it('names no option and picks none while a request is in flight', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    let answer: (options: typeof OPTIONS) => void = () => {};
    const queryFn = vi
      .fn<(q: string) => Promise<typeof OPTIONS>>()
      .mockResolvedValueOnce(OPTIONS)
      .mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    renderCombobox({ queryFn, debounceMs: 1, onValueChange });
    await user.click(screen.getByRole('combobox'));
    await settle();
    flushSync();
    await user.keyboard('{ArrowDown}');
    expect(active()).toBe('Apple');

    await user.keyboard('b');
    for (const key of ['{ArrowDown}', '{End}', '{Home}', '{Enter}']) {
      await user.keyboard(key);
      expect(active()).toBeNull();
    }
    expect(onValueChange).not.toHaveBeenCalled();

    await settle();
    answer(OPTIONS);
    await settle();
    flushSync();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });
});

describe('Combobox (input method editor)', () => {
  it.each([
    ['during the composition', { isComposing: true }],
    ['that ends it in Safari', { keyCode: 229 }]
  ])('leaves an Enter %s to the editor', async (_, init) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderCombobox({ options: OPTIONS, onValueChange });
    const input = screen.getByRole('combobox');
    await user.click(input);
    await user.keyboard('{ArrowDown}');

    const press = (extra: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Enter',
        bubbles: true,
        cancelable: true,
        ...extra
      });
      input.dispatchEvent(event);
      flushSync();
      return event;
    };
    expect(press(init).defaultPrevented).toBe(false);
    expect(onValueChange).not.toHaveBeenCalled();
    expect(expanded(input)).toBe('true');

    press({});
    expect(onValueChange.mock.calls).toEqual([['apple']]);
  });
});

describe('Combobox (autofocus)', () => {
  it('is on the field, where the browser and a Dialog look for it, and opens no list', async () => {
    renderCombobox({ options: [{ label: 'Apple', value: 'a' }], label: 'Fruit', autofocus: true });
    await tick();
    const input = screen.getByRole('combobox');
    expect(document.querySelectorAll('[autofocus]')).toHaveLength(1);
    expect(input.matches('[autofocus]')).toBe(true);
    expect(document.activeElement).toBe(input);
    expect(expanded(input)).toBe('false');
  });
});

// Only a pick gives a value, so text typed out in full posts nothing. The native
// `required` looks at the text and would let that through.
describe('Combobox (required, with text and no value)', () => {
  const options = [
    { value: 'de', label: 'Germany' },
    { value: 'fr', label: 'France' }
  ];

  it('holds the submit back until an option is picked', async () => {
    const user = userEvent.setup();
    renderCombobox({ options, required: true, name: 'x' });
    const input = screen.getByRole('combobox') as HTMLInputElement;
    expect(input.checkValidity()).toBe(false);

    await user.type(input, 'Germany');
    expect(input.validity.valueMissing).toBe(false);
    expect(input.validationMessage).toBe('Pick an option from the list');

    await user.keyboard('{ArrowDown}{Enter}');
    expect(document.querySelector<HTMLInputElement>('input[name="x"]')?.value).toBe('de');
    expect(input.checkValidity()).toBe(true);
  });

  it('asks nothing of an optional field, of a value of 0, or of the search text of tags', async () => {
    const user = userEvent.setup();
    renderCombobox({ options });
    await user.type(screen.getByRole('combobox'), 'xyz');
    expect((screen.getByRole('combobox') as HTMLInputElement).checkValidity()).toBe(true);
    dispose?.();

    renderCombobox({ options: [{ value: 0, label: 'None' }], value: 0, required: true });
    expect((screen.getByRole('combobox') as HTMLInputElement).checkValidity()).toBe(true);
    dispose?.();

    renderCombobox({ options, multiple: true, value: ['de'], required: true });
    await user.type(screen.getByRole('combobox'), 'xyz');
    expect((screen.getByRole('combobox') as HTMLInputElement).checkValidity()).toBe(true);
  });
});
