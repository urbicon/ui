// @vitest-environment jsdom
import { screen, within } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import type { TableContext } from '#lib/core/table/index.js';
import type { Column } from '#lib/types/tableTypes.js';
import ToolSurfacesHarness from './__fixtures__/ToolSurfacesHarness.svelte';

/**
 * The add form keeps one record per section, and the template writes into it
 * field by field: `bind:value` on the operator and the value, the Enter handler
 * clearing the value it committed, the quick-value toggle. Each of those writes
 * has to reach the screen, whatever the compiler makes of the `$state` that
 * holds the record — the quick-value list and the cleared input are the two a
 * reader sees.
 */

const ROWS = [
  { id: 1, name: 'Ada', city: 'Berlin' },
  { id: 2, name: 'Grace', city: 'Vienna' }
];

const COLUMNS = [
  { accessor: 'name', title: 'Name' },
  { accessor: 'city', title: 'Location' }
] as unknown as Column[];

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function renderPanel() {
  let ctx: TableContext | undefined;
  const instance = mount(ToolSurfacesHarness, {
    target: document.body,
    props: { items: ROWS, columns: COLUMNS, onReady: (c: TableContext) => (ctx = c) }
  });
  dispose = () => unmount(instance);
  flushSync();
  return {
    panel: within(screen.getByTestId('sheet-filter')),
    ctx: () => {
      if (!ctx) throw new Error('onReady never fired');
      return ctx;
    }
  };
}

describe('FilterPanel — the add form', () => {
  it('clears the value it committed on Enter', async () => {
    const user = userEvent.setup();
    const { panel, ctx } = renderPanel();
    const input = panel.getByRole('textbox', {
      name: 'Filter value for Location'
    }) as HTMLInputElement;

    await user.type(input, 'Ber{Enter}');
    flushSync();

    expect(ctx().view.filters).toEqual([{ column: 'city', operator: 'contains', value: 'Ber' }]);
    expect(input.value).toBe('');
  });

  it('opens and closes the quick-value list from its toggle', async () => {
    const user = userEvent.setup();
    const { panel } = renderPanel();
    const section = within(
      panel.getByRole('heading', { name: 'Location' }).closest('div')?.parentElement as HTMLElement
    );
    const toggle = section.getByRole('button', { name: 'Quick values (2)' });

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(section.queryByRole('button', { name: 'Vienna' })).toBeNull();

    await user.click(toggle);
    flushSync();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(section.getByRole('button', { name: 'Vienna' })).toBeTruthy();

    await user.click(toggle);
    flushSync();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(section.queryByRole('button', { name: 'Vienna' })).toBeNull();
  });
});
