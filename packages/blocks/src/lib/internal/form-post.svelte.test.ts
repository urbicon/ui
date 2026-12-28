// @vitest-environment jsdom
import { type Component, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import {
  Combobox,
  CurrencyInput,
  DatePicker,
  DateRangePicker,
  NumberInput,
  PinInput,
  Select,
  Slider,
  TimeInput
} from '#lib/index.js';

// What the components that post through hidden inputs hand to a form, held
// against what a native control in the same state does. A hidden input knows
// nothing of the visible field: `disabled` and `form` reach it only if passed.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function entriesOf(component: unknown, props: Record<string, unknown>): [string, unknown][] {
  const form = document.createElement('form');
  document.body.append(form);
  const instance = mount(component as Component<Record<string, unknown>>, { target: form, props });
  dispose = () => unmount(instance);
  flushSync();
  return [...new FormData(form)];
}

const options = [
  { value: 'de', label: 'Germany' },
  { value: 'fr', label: 'France' }
];
const day = new Date(2026, 2, 10);

const fields: [string, unknown, Record<string, unknown>, [string, unknown][]][] = [
  ['NumberInput', NumberInput, { value: 5 }, [['x', '5']]],
  ['CurrencyInput', CurrencyInput, { value: 500 }, [['x', '500']]],
  ['DatePicker', DatePicker, { value: day }, [['x', '2026-03-10']]],
  [
    'DateRangePicker',
    DateRangePicker,
    { value: { start: day, end: new Date(2026, 2, 12) } },
    [
      ['x_start', '2026-03-10'],
      ['x_end', '2026-03-12']
    ]
  ],
  ['TimeInput', TimeInput, { value: '10:30' }, [['x', '10:30']]],
  ['PinInput', PinInput, { value: '1234', length: 4 }, [['x', '1234']]],
  ['Select', Select, { value: 'de', options }, [['x', 'de']]],
  [
    'Select multiple',
    Select,
    { value: ['de', 'fr'], options, multiple: true },
    [
      ['x', 'de'],
      ['x', 'fr']
    ]
  ],
  ['Combobox', Combobox, { value: 'de', options }, [['x', 'de']]],
  ['Combobox multiple', Combobox, { value: ['de'], options, multiple: true }, [['x', 'de']]],
  ['Slider', Slider, { value: 30 }, [['x', '30']]],
  [
    'Slider range',
    Slider,
    { value: [20, 30], range: true },
    [
      ['x_min', '20'],
      ['x_max', '30']
    ]
  ]
];

describe('a disabled field posts nothing', () => {
  it.each(fields)('%s', (_, component, props, posted) => {
    // The control: enabled, the same field posts what it shows.
    expect(entriesOf(component, { ...props, name: 'x' })).toEqual(posted);
    dispose?.();
    document.body.replaceChildren();
    expect(entriesOf(component, { ...props, name: 'x', disabled: true })).toEqual([]);
  });
});

describe('`form` posts a field that stands outside its form', () => {
  it.each([
    ['NumberInput', NumberInput, { value: 5 }, '5'],
    ['CurrencyInput', CurrencyInput, { value: 500 }, '500']
  ])('%s', (_, component, props, posted) => {
    const form = document.createElement('form');
    form.id = 'elsewhere';
    document.body.append(form);
    const instance = mount(component as unknown as Component<Record<string, unknown>>, {
      target: document.body,
      props: { ...props, name: 'x', form: 'elsewhere' }
    });
    dispose = () => unmount(instance);
    flushSync();
    expect([...new FormData(form)]).toEqual([['x', posted]]);
    // The visible input belongs to it too, so it is validated with it.
    expect(document.querySelector<HTMLInputElement>('input[type="text"]')?.form).toBe(form);
  });
});
