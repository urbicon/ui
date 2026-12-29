import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PinInput from '#lib/components/PinInput/PinInput.svelte';
import TimeInput from '#lib/components/TimeInput/TimeInput.svelte';
import Checkbox from '#lib/primitives/Checkbox/Checkbox.svelte';
import Input from '#lib/primitives/Input/Input.svelte';
import RadioHarness from '#lib/primitives/RadioGroup/__fixtures__/RadioHarness.svelte';
import Textarea from '#lib/primitives/Textarea/Textarea.svelte';
import Toggle from '#lib/primitives/Toggle/Toggle.svelte';

// A form submitted without the page's JavaScript is answered with the page
// again. Kit's field then returns what was posted, as the strings that were
// posted: `on` for a checked box, nothing for an unchecked one.
const field = (value: unknown) => ({
  as: () => ({ name: 'f' }),
  issues: () => undefined,
  set: () => undefined,
  value: () => value
});

const inputs = (component: Component<any>, props: Record<string, unknown>) =>
  render(component, { props }).body.match(/<input[^>]*>/g) ?? [];
const checked = (tags: string[]) =>
  tags.filter((tag) => /\schecked/.test(tag)).map((tag) => tag.match(/value="([^"]*)"/)?.[1]);

describe('the page answering a refused submit', () => {
  it.each([
    { title: 'Checkbox', component: Checkbox },
    { title: 'Toggle', component: Toggle }
  ])('shows $title as it was sent', ({ component }) => {
    const count = (props: Record<string, unknown>) =>
      checked(inputs(component, { label: 'Agree', ...props })).length;
    expect(count({ field: field('on') })).toBe(1);
    expect(count({ field: field(undefined) })).toBe(0);
    // `set(true)` in the app's code, which reaches no box that is mounted later.
    expect(count({ field: field(true) })).toBe(0);
    // Nothing was sent: the value the page gives is the one shown.
    expect(count({ field: field(undefined), checked: true })).toBe(1);
  });

  it('shows the radio that was sent, over the one the page starts with', () => {
    const shown = (sent: unknown) =>
      checked(inputs(RadioHarness, { label: 'Size', value: 'small', field: field(sent) }));
    expect(shown('large')).toEqual(['large']);
    expect(shown(undefined)).toEqual(['small']);
  });

  const texts: { title: string; component: Component<any>; shown: RegExp }[] = [
    { title: 'Input', component: Input, shown: /\svalue="([^"]*)"/ },
    { title: 'Textarea', component: Textarea, shown: /<textarea[^>]*>([^<]*)</ }
  ];
  it.each(texts)(
    'shows the text sent in $title, over the one the page starts with',
    ({ component, shown }) => {
      const text = (sent: unknown) =>
        render(component, { props: { value: 'Berlin', field: field(sent) } }).body.match(
          shown
        )?.[1];
      expect(text('Bonn')).toBe('Bonn');
      expect(text('')).toBe('');
      expect(text(undefined)).toBe('Berlin');
    }
  );

  it.each(texts)('is served $title with its text once', ({ component }) => {
    const { body } = render(component, { props: { value: 'Berlin', field: field(undefined) } });
    expect(body.split('Berlin')).toHaveLength(2);
  });
});

describe('PinInput on the server', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('renders where the runtime keeps no navigation entries', () => {
    vi.stubGlobal('performance', { now: () => 0 });
    expect(inputs(PinInput, { label: 'Code', name: 'pin', length: 4 })).toHaveLength(5);
  });
});

describe('TimeInput on the server', () => {
  it('shows the time it posts', () => {
    const tags = inputs(TimeInput, { label: 'Start', name: 'start', value: '09:30' });
    const values = tags.map((tag) => tag.match(/\svalue="([^"]*)"/)?.[1]);
    expect(values).toEqual(['09', '30', '09:30']);
  });
});
