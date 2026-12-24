// @vitest-environment jsdom
import { mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import ApiReference from './ApiReference.svelte';
import type { ApiProp } from './index';

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.innerHTML = '';
});

function render(props: ApiProp[]): void {
  const instance = mount(ApiReference, { target: document.body, props: { props } });
  dispose = () => unmount(instance);
}

/** The row whose name cell holds `name`, badges included. */
function rowOf(name: string): HTMLElement {
  const code = [...document.body.querySelectorAll('code')].find((c) => c.textContent === name);
  const row = code?.closest('tr');
  if (!row) throw new Error(`no row for ${name}; body had: ${document.body.textContent}`);
  return row as HTMLElement;
}

const PLAIN: ApiProp = { name: 'plain', type: 'string', description: 'A plain one.' };

describe('a prop of a union of props types', () => {
  it('says in its row what the other props make of it, outside the clamped description', () => {
    render([
      PLAIN,
      {
        name: 'nullOption',
        type: 'string',
        description: 'A row that clears the value.',
        condition: 'Not with `multiple`.'
      }
    ]);
    const note = [...rowOf('nullOption').querySelectorAll('span')].find(
      (span) => span.textContent?.trim() === 'Not with multiple.'
    );
    expect(note).toBeDefined();
    expect(note?.closest('.line-clamp-2')).toBeNull();
    // The code in it is set as code, as in a description.
    expect(note?.querySelector('code')?.textContent).toBe('multiple');
    expect(rowOf('plain').textContent).not.toContain('Not with');
  });

  it('says it where the prop has no description, in place of the dash', () => {
    render([{ name: 'max', type: 'number', condition: 'Only with `multiple`.' }]);
    const cells = [...rowOf('max').querySelectorAll('td')].map((td) => td.textContent?.trim());
    expect(cells.at(-1)).toBe('Only with multiple.');
  });
});

describe('a prop that can be bound', () => {
  it('carries a badge, and any other prop does not', () => {
    render([PLAIN, { name: 'open', type: 'boolean', bindable: true }]);
    expect(rowOf('open').textContent).toContain('bindable');
    expect(rowOf('plain').textContent).not.toContain('bindable');
  });
});
