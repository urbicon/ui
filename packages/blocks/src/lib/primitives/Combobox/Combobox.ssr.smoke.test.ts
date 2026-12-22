import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Combobox from './Combobox.svelte';

const FRUIT = [
  { value: 'apple', label: 'Apple' },
  { value: 'banana', label: 'Banana' }
];

describe('Combobox on the server', () => {
  it('renders the label of the value into the field that posts it', () => {
    // `Component<any>`: `render` cannot represent the union of a generic component's props.
    const { body } = render(Combobox as Component<any>, {
      props: { options: FRUIT, value: 'banana', name: 'fruit' }
    });
    const field = body.match(/<input[^>]*role="combobox"[^>]*>/)?.[0];
    expect(field).toContain('value="Banana"');
    expect(body.match(/<input[^>]*type="hidden"[^>]*>/)?.[0]).toContain('value="banana"');
  });
});
