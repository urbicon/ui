// @vitest-environment jsdom
import { type Component, createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PromptInput from '#lib/components/Chat/PromptInput/PromptInput.svelte';
import CompositionBar from '#lib/components/CompositionBar/CompositionBar.svelte';
import DatePicker from '#lib/components/DatePicker/DatePicker.svelte';
import DateRangePicker from '#lib/components/DatePicker/DateRangePicker.svelte';
import PinInput from '#lib/components/PinInput/PinInput.svelte';
import Sankey from '#lib/components/Sankey/Sankey.svelte';
import Combobox from '#lib/primitives/Combobox/Combobox.svelte';
import JourneyTimeline from '#lib/primitives/JourneyTimeline/JourneyTimeline.svelte';
import SegmentHarness from '#lib/primitives/SegmentGroup/__fixtures__/SegmentHarness.svelte';
import Slider from '#lib/primitives/Slider/Slider.svelte';
import TabHarness from '#lib/primitives/Tab/__fixtures__/TabHarness.svelte';
import { typeAsBrowser } from '#lib/utils/__fixtures__/browser-input.js';
import BoundFromUndefined, { type Bound } from './__fixtures__/BoundFromUndefined.svelte';
import OwnHandlers from './__fixtures__/OwnHandlers.svelte';

// What an app may expect of any component it binds, names or listens on.

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(component: Component<any>, props: Record<string, unknown> = {}) {
  const instance = mount(component, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

const byText = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('button, label')].find((el) =>
    el.textContent?.trim().startsWith(text)
  ) as HTMLElement;
const click = (text: string) => {
  byText(text).click();
  flushSync();
};
const press = (el: Element, key: string) => {
  el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  flushSync();
};

describe('a variable bound while it is undefined', () => {
  function mountBound() {
    let bound = {} as Bound;
    render(BoundFromUndefined as Component<any>, { read: (state: Bound) => (bound = state) });
    return bound;
  }

  it('stays undefined until the user does something', () => {
    expect(Object.values({ ...mountBound() })).toEqual(Array(9).fill(undefined));
  });

  it.each<[keyof Bound, string, unknown, unknown]>([
    ['tab', 'Tab B', 'b', 'b'],
    ['single', 'Single one', 'one', ''],
    ['multiple', 'Multiple two', ['two'], []],
    ['collapsible', 'Collapsible', true, false],
    ['tool', 'lookup', true, false],
    ['reasoning', 'Reasoning', true, false],
    ['focus', 'Depot', 'depot', 'depot']
  ])('%s hears the first choice and the next', (key, control, first, second) => {
    const bound = mountBound();
    click(control);
    expect(bound[key]).toEqual(first);
    click(control);
    expect(bound[key]).toEqual(second);
  });

  it.each(['planner', 'timeline'] as const)('%s hears each step to the next week', (key) => {
    const bound = mountBound();
    const next = document.querySelector<HTMLElement>(
      `[data-testid="${key}"] button[aria-label^="Next"]`
    );
    next?.click();
    flushSync();
    const first = bound[key];
    expect(first).toBeInstanceOf(Date);
    next?.click();
    flushSync();
    const days = (Number(bound[key]) - Number(first)) / 86_400_000;
    // A week, give or take the hour of a clock change.
    expect(Math.round(days)).toBe(7);
  });

  it('shows the default again once the app sets it back to undefined', () => {
    const bound = mountBound();
    click('Tab B');
    click('Single one');
    click('Depot');
    bound.tab = undefined;
    bound.single = undefined;
    bound.focus = undefined;
    flushSync();
    expect(byText('Tab A').getAttribute('aria-selected')).toBe('true');
    expect(byText('Single two').getAttribute('aria-expanded')).toBe('true');
    expect(byText('Single one').getAttribute('aria-expanded')).toBe('false');
    expect(byText('Door').getAttribute('aria-expanded')).toBe('true');
  });
});

describe('a JourneyTimeline node that is gone', () => {
  const nodes = ['a', 'b', 'c'].map((id) => ({ id, title: id.toUpperCase(), status: 'pending' }));
  const node = createRawSnippet(() => ({ render: () => '<p>detail</p>' }));
  const expanded = () =>
    [...document.querySelectorAll('button[aria-expanded="true"]')].map((el) =>
      el.textContent?.trim().charAt(0)
    );

  it('leaves the focus to the first one after the user opened it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const props = $state({ items: nodes, node, focusId: undefined });
    render(JourneyTimeline as Component<any>, props);
    click('B');
    expect(expanded()).toEqual(['B']);
    props.items = nodes.filter(({ id }) => id !== 'b');
    flushSync();
    expect(expanded()).toEqual(['A']);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('gives way in the variable to the one that shows, once the user clicks that', () => {
    let focusId = $state<string | undefined>('b');
    const onFocusChange = vi.fn();
    const props = $state({ items: nodes, node, onFocusChange });
    const bound = {
      get items() {
        return props.items;
      },
      node,
      onFocusChange,
      get focusId() {
        return focusId;
      },
      set focusId(next) {
        focusId = next;
      }
    };
    render(JourneyTimeline as Component<any>, bound);
    click('C');
    props.items = nodes.filter(({ id }) => id !== 'c');
    flushSync();
    expect(expanded()).toEqual(['A']);
    click('A');
    expect(focusId).toBe('a');
    expect(onFocusChange.mock.calls).toEqual([['c'], ['a']]);
    props.items = nodes;
    flushSync();
    expect(expanded()).toEqual(['A']);
  });

  it('opens none where the app names it, and says so', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(JourneyTimeline as Component<any>, { items: nodes, node, focusId: 'gone' });
    expect(expanded()).toEqual([]);
    expect(warn.mock.calls.flat().join()).toContain('focusId "gone"');
    warn.mockRestore();
  });
});

describe('choosing what is chosen already', () => {
  it.each([
    { title: 'Tab', component: TabHarness, props: { value: 'settings' }, label: 'Settings' },
    { title: 'SegmentGroup', component: SegmentHarness, props: { value: 'week' }, label: 'Week' }
  ])('is no change in $title', ({ component, props, label }) => {
    const onValueChange = vi.fn();
    render(component as Component<any>, { ...props, onValueChange });
    click(label);
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('is one for the tab that shows by default, which the app has not heard of', () => {
    const onValueChange = vi.fn();
    render(TabHarness as Component<any>, { onValueChange });
    const shown = document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    for (let i = 0; i < 2; i++) {
      shown?.click();
      flushSync();
    }
    expect(onValueChange).toHaveBeenCalledOnce();
  });
});

describe("an app's handler on an event the component listens to", () => {
  it.each([
    ['TabItem', () => click('Tab B'), ['tab: value', 'tab: click']],
    ['SegmentItem', () => click('Week'), ['segment: value', 'segment: click']],
    ['RadioItem', () => click('Pro'), ['radio: value', 'radio: change']],
    ['Toggle', () => click('News'), ['toggle: value', 'toggle: change']],
    [
      'RadioGroup',
      () => press(document.querySelector('[role="radiogroup"] input') as Element, 'Tab'),
      ['radio: key']
    ],
    ['Badge', () => press(byRole('Open'), 'Enter'), ['badge: activate', 'badge: key']],
    ['Avatar', () => press(byRole('AB'), 'Enter'), ['avatar: activate', 'avatar: key']]
  ])('runs after its own on %s', (_, act, expected) => {
    const heard: string[] = [];
    render(OwnHandlers as Component<any>, { heard });
    act();
    expect(heard).toEqual(expected);
  });

  it('comes with no way to undo the state a tab or a segment is in', () => {
    render(OwnHandlers as Component<any>, { heard: [] });
    click('Tab B');
    click('Week');
    expect(byText('Tab B').getAttribute('aria-selected')).toBe('true');
    expect(byText('Tab B').tabIndex).toBe(0);
    expect(byText('Week').getAttribute('aria-checked')).toBe('true');
    // Without a TabPanel of its own, the app says which element is the panel.
    expect(byText('Tab C').getAttribute('aria-controls')).toBe('own-panel');
    const panel = document.querySelector('[role="tabpanel"]') as HTMLElement;
    expect(panel.getAttribute('aria-labelledby')).toBe(byText('Tab A').id);
  });

  it('leaves the tab stop of the open panel to the app', () => {
    render(OwnHandlers as Component<any>, { heard: [] });
    const panel = document.querySelector('[role="tabpanel"]') as HTMLElement;
    expect(panel.hidden).toBe(false);
    expect(panel.getAttribute('tabindex')).toBe('-1');
  });
});
const byRole = (text: string) =>
  [...document.querySelectorAll('[role="button"]')].find((el) =>
    el.textContent?.includes(text)
  ) as Element;

describe('aria-label, aria-labelledby and aria-describedby', () => {
  const aria = {
    'aria-label': 'Own name',
    'aria-labelledby': 'own-label',
    'aria-describedby': 'own-hint'
  };
  const slice = { id: 'x', label: 'X', value: 1 };
  it.each<[string, Component<any>, Record<string, unknown>, string]>([
    ['Slider', Slider as Component<any>, {}, '[role="slider"]'],
    ['DatePicker', DatePicker as Component<any>, {}, 'input:not([type="hidden"])'],
    ['DateRangePicker', DateRangePicker as Component<any>, {}, 'input:not([type="hidden"])'],
    ['Combobox', Combobox as Component<any>, {}, '[role="combobox"]'],
    ['PromptInput', PromptInput as Component<any>, { onSubmit: () => {} }, 'textarea'],
    [
      'Sankey',
      Sankey as Component<any>,
      {
        nodes: [
          { id: 'a', label: 'A' },
          { id: 'b', label: 'B' }
        ],
        links: [{ source: 'a', target: 'b', value: 1 }]
      },
      'svg[role="group"]'
    ],
    ['CompositionBar', CompositionBar as Component<any>, { items: [slice] }, '[role="group"]'],
    [
      'JourneyTimeline',
      JourneyTimeline as Component<any>,
      { items: [{ id: 'a', title: 'A', status: 'pending', focusable: false }] },
      'ol'
    ]
  ])('land on the element %s announces, and nowhere else', (_, component, props, target) => {
    for (const [name, value] of Object.entries(aria)) {
      render(component, { ...props, [name]: value });
      const holders = [...document.querySelectorAll(`[${name}]`)].filter((el) =>
        el.getAttribute(name)?.includes(value)
      );
      expect(holders, name).toEqual([document.querySelector(target)]);
      if (name === 'aria-labelledby') {
        // It would win anyway; both at once is a name nobody hears.
        expect(document.querySelector('[role="slider"]')?.hasAttribute('aria-label')).not.toBe(
          true
        );
      }
      dispose?.();
      document.body.replaceChildren();
    }
  });

  it('name the group of a PinInput, and describe each of its cells', () => {
    render(PinInput as Component<any>, { ...aria, length: 2 });
    const group = document.querySelector('[role="group"]');
    expect([...document.querySelectorAll('[aria-labelledby]')]).toEqual([group]);
    expect(group?.getAttribute('aria-labelledby')).toBe('own-label');
    expect(document.querySelectorAll('[aria-describedby="own-hint"]')).toHaveLength(2);
  });

  it.each([
    ['DatePicker', DatePicker as Component<any>],
    ['DateRangePicker', DateRangePicker as Component<any>],
    ['Combobox', Combobox as Component<any>]
  ])('leave the visible label of %s its name', (_, component) => {
    render(component, { label: 'Start', 'aria-label': 'Other' });
    expect(document.querySelectorAll('[aria-label="Other"]')).toHaveLength(0);
    const field = document.querySelector<HTMLInputElement>('input:not([type="hidden"])');
    expect(field?.labels?.[0]?.textContent).toContain('Start');
  });

  it('name each thumb of a range Slider, below a visible label', () => {
    const names = () =>
      [...document.querySelectorAll('[role="slider"]')].map((el) => el.getAttribute('aria-label'));
    render(Slider as Component<any>, { range: true, value: [1, 2], 'aria-label': 'Price' });
    expect(names()).toEqual(['Price minimum', 'Price maximum']);
    dispose?.();
    render(Slider as Component<any>, { label: 'Volume', 'aria-label': 'Price' });
    expect(names()).toEqual(['Volume']);
  });
});

describe('PromptInput', () => {
  it('shows what the app has cut the text to', async () => {
    let value = $state('');
    render(PromptInput as Component<any>, {
      onSubmit: () => {},
      onValueChange: (next: string) => {
        value = next.slice(0, 5);
      },
      get value() {
        return value;
      },
      set value(next) {
        value = next;
      }
    });
    const box = document.querySelector('textarea') as HTMLTextAreaElement;
    for (const text of ['abcdefghij', 'abcdeX']) {
      await typeAsBrowser(box, text);
      flushSync();
      expect(box.value).toBe('abcde');
    }
  });

  it('writes once per change, and keeps the cursor where the app drops a letter', async () => {
    let value = $state('abcd');
    const onValueChange = vi.fn();
    const set = vi.fn((next: string) => {
      value = next.replaceAll('Z', '');
    });
    render(PromptInput as Component<any>, {
      onSubmit: () => {},
      onValueChange,
      get value() {
        return value;
      },
      set value(next) {
        set(next);
      }
    });
    const box = document.querySelector('textarea') as HTMLTextAreaElement;
    box.focus();
    box.value = 'abZcd';
    box.setSelectionRange(3, 3);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.waitFor(() => expect(box.value).toBe('abcd'));
    expect(set).toHaveBeenCalledOnce();
    expect(onValueChange.mock.calls).toEqual([['abcd']]);
    expect(box.selectionStart).toBeLessThan(4);
  });

  it('leaves a drop to the app where it takes no attachments', () => {
    const ondrop = vi.fn();
    render(PromptInput as Component<any>, { onSubmit: () => {}, allowAttachments: false, ondrop });
    document.querySelector('textarea')?.dispatchEvent(new Event('drop', { bubbles: true }));
    expect(ondrop).toHaveBeenCalledOnce();
  });
});
