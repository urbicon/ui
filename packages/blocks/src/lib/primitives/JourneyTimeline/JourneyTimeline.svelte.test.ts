// @vitest-environment jsdom
/**
 * Clicks, keys and focus on the timeline, with an id per node and with nodes that
 * share one: a parcel is scanned twice at the same depot, and the feed names the
 * depot. What the ids may not change is the same list of cases for both.
 */

import { createRawSnippet, flushSync, mount, settled, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JourneyNode, JourneyTimelineProps } from './index';
import JourneyTimeline from './JourneyTimeline.svelte';

let dispose: (() => void) | undefined;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const detail = createRawSnippet<[JourneyNode]>((item) => ({
  render: () => `<p data-testid="detail">${item().title}</p>`,
  setup: (el) => {
    $effect(() => {
      el.textContent = item().title;
    });
  }
}));

function render(props: JourneyTimelineProps) {
  const instance = mount(JourneyTimeline, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

const triggers = () => [...document.querySelectorAll<HTMLElement>('[data-journey-trigger]')];
const trigger = (title: string) => {
  const found = triggers().filter((el) => el.textContent?.includes(title));
  expect(found, `triggers of ${title}`).toHaveLength(1);
  return found[0];
};
const titleOf = (el: Element | null) =>
  ['Alpha', 'Beta', 'Gamma', 'Extra'].find((title) => el?.textContent?.includes(title));
const click = (title: string) => {
  trigger(title).click();
  flushSync();
};
const press = (key: string) => {
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  flushSync();
};
/** What is open: the detail, the one expanded trigger, the one tab stop. */
const state = () => ({
  details: [...document.querySelectorAll('[data-testid="detail"]')].map((el) => el.textContent),
  expanded: triggers()
    .filter((el) => el.ariaExpanded === 'true' || el.getAttribute('aria-expanded') === 'true')
    .map(titleOf),
  tabStop: triggers()
    .filter((el) => el.tabIndex === 0)
    .map(titleOf)
});
const allOn = (title: string) => ({ details: [title], expanded: [title], tabStop: [title] });

describe.each([
  ['an id each', ['a', 'b', 'c', 'd']],
  ['one id', ['x', 'x', 'x', 'x']]
])('nodes with %s', (_ids, ids) => {
  const [alpha, beta, gamma, extra] = ['Alpha', 'Beta', 'Gamma', 'Extra'].map(
    (title, i): JourneyNode => ({ id: ids[i], title, status: 'complete' })
  );
  const items = [alpha, beta, gamma];

  it.each<Partial<JourneyTimelineProps>>([
    { orientation: 'vertical' },
    { orientation: 'vertical', detail: 'panel' },
    { orientation: 'horizontal' }
  ])('open one at a time: %o', (layout) => {
    const onFocusChange = vi.fn();
    render({ ...layout, items, node: detail, onFocusChange });
    expect(state()).toEqual(allOn('Alpha'));
    for (const { id, title } of [gamma, beta, alpha]) {
      click(title);
      expect(state()).toEqual(allOn(title));
      expect(onFocusChange.mock.lastCall).toEqual([id]);
    }
    click('Alpha');
    expect(onFocusChange).toHaveBeenCalledTimes(3);
  });

  it('take the arrow keys, Home and End in order, one tab stop at a time', () => {
    render({ items, node: detail });
    trigger('Alpha').focus();
    for (const [key, title] of [
      ['ArrowDown', 'Beta'],
      ['ArrowDown', 'Gamma'],
      ['ArrowDown', 'Alpha'],
      ['ArrowUp', 'Gamma'],
      ['ArrowUp', 'Beta'],
      ['Home', 'Alpha'],
      ['End', 'Gamma']
    ]) {
      press(key);
      expect(titleOf(document.activeElement), key).toBe(title);
      expect(state(), key).toEqual({ ...allOn('Alpha'), tabStop: [title] });
    }
  });

  it('take the arrow keys from the one that has the focus', () => {
    render({ items, node: detail });
    trigger('Gamma').focus();
    press('ArrowUp');
    expect(titleOf(document.activeElement)).toBe('Beta');
  });

  it('open one at a time under a bound focusId too, which gets its id', () => {
    let focusId = $state<string | undefined>(beta.id);
    render({
      items: [alpha, beta, gamma],
      node: detail,
      get focusId() {
        return focusId;
      },
      set focusId(id) {
        focusId = id;
      }
    });
    // `focusId` names the first node that has it.
    expect(state()).toEqual(allOn(beta.id === alpha.id ? 'Alpha' : 'Beta'));
    for (const { id, title } of [gamma, beta]) {
      click(title);
      expect(state()).toEqual(allOn(title));
      expect(focusId).toBe(id);
    }
  });

  it('hold the header clicked in place while the detail above it closes', async () => {
    render({ items, node: detail });
    // A page of headers 100 px tall, with 300 px for the detail that is open.
    let scrolled = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      const index = triggers().indexOf(this);
      const open = triggers().findIndex((el) => el.getAttribute('aria-expanded') === 'true');
      return { top: index * 100 + (open < index ? 300 : 0) - scrolled } as DOMRect;
    });
    vi.spyOn(window, 'scrollBy').mockImplementation((...args: unknown[]) => {
      scrolled += args[1] as number;
    });
    const top = () => trigger('Gamma').getBoundingClientRect().top;
    const before = top();
    click('Gamma');
    expect(top()).toBe(before - 300);
    await vi.waitFor(() => expect(top()).toBe(before));
  });

  // The browser drops the focus of an element that is moved, which only the
  // reversed order does.
  it.each<[string, JourneyNode[], boolean]>([
    ['reversed', [gamma, beta, alpha], false],
    ['with one more in front', [extra, alpha, beta, gamma], true],
    ['without the first', [beta, gamma], true],
    [
      'as new objects with one more in front',
      [extra, alpha, beta, gamma].map((item) => ({ ...item })),
      true
    ]
  ])('keep what is open, the elements and the focus: %s', (_change, next, staysPut) => {
    let current = $state.raw(items);
    render({
      node: detail,
      get items() {
        return current;
      }
    });
    const elements = { Beta: trigger('Beta'), Gamma: trigger('Gamma') };
    click('Beta');
    elements.Beta.focus();
    press('ArrowDown');
    expect(document.activeElement).toBe(elements.Gamma);

    flushSync(() => {
      current = next;
    });
    expect(trigger('Beta')).toBe(elements.Beta);
    expect(trigger('Gamma')).toBe(elements.Gamma);
    if (staysPut) expect(document.activeElement).toBe(elements.Gamma);
    expect(state()).toEqual({ ...allOn('Beta'), tabStop: ['Gamma'] });
  });
});

describe('a repeated id that something names', () => {
  const nodes: JourneyNode[] = [
    { id: 'depot', title: 'Alpha', status: 'complete', focusable: false },
    { id: 'depot', title: 'Beta', status: 'complete' },
    { id: 'depot', title: 'Gamma', status: 'active' },
    { id: 'door', title: 'Extra', status: 'pending' }
  ];

  it.each<[string, Partial<JourneyTimelineProps>, string]>([
    ['focusId: the first that can open', { focusId: 'depot' }, 'Beta'],
    ['defaultFocusId: the first that can open', { defaultFocusId: 'depot' }, 'Beta'],
    ['neither: the active one', {}, 'Gamma']
  ])('%s', (_name, props, title) => {
    render({ items: nodes, node: detail, ...props });
    expect(state()).toEqual(allOn(title));
  });

  it('follows a focusId set from outside, away and back', () => {
    let focusId = $state('depot');
    render({
      items: nodes,
      node: detail,
      get focusId() {
        return focusId;
      },
      set focusId(id) {
        focusId = id;
      }
    });
    click('Gamma');
    expect(state().details).toEqual(['Gamma']);
    flushSync(() => {
      focusId = 'door';
    });
    expect(state().details).toEqual(['Extra']);
    flushSync(() => {
      focusId = 'depot';
    });
    // The one opened by hand, which is what the id stood for before.
    expect(state().details).toEqual(['Gamma']);
  });

  // Where nothing binds `focusId`, the parent answers a click, or does not.
  it.each<[string, (id: string) => string | undefined, string]>([
    ['takes the id over', (id) => id, 'Gamma'],
    ['ignores it', () => undefined, 'Gamma'],
    ['names another node', () => 'door', 'Extra']
  ])('stands for the first one clicked, too, when the parent %s', (_answer, answer, opens) => {
    let focusId = $state<string | undefined>();
    render({
      items: nodes.map((item) => ({ ...item, status: 'complete' as const })),
      node: detail,
      get focusId() {
        return focusId;
      },
      onFocusChange: (id) => {
        focusId = answer(id);
      }
    });
    expect(state()).toEqual(allOn('Beta'));
    click('Gamma');
    expect(state().details).toEqual([opens]);
    flushSync(() => {
      focusId = 'depot';
    });
    expect(state().details).toEqual(['Gamma']);
  });

  it('warns once and names it', () => {
    render({ items: nodes, node: detail });
    const warnings = vi
      .mocked(console.warn)
      .mock.calls.filter(([text]) => String(text).includes('share an id'));
    expect(warnings).toHaveLength(1);
    expect(warnings[0][0]).toContain('["depot"]');
  });
});

describe.each([
  ['free', false],
  ['with a bound focusId', true]
])('a node that shares its id and is gone, %s', (_mode, bound) => {
  const [alpha, beta, gamma] = ['Alpha', 'Beta', 'Gamma'].map(
    (title): JourneyNode => ({ id: 'x', title, status: 'complete' })
  );
  /** Alpha and Beta are there, and Beta is the one opened. */
  function openBeta() {
    let items = $state.raw([alpha, beta]);
    let focusId = $state<string | undefined>('x');
    render({
      node: detail,
      get items() {
        return items;
      },
      ...(bound && {
        get focusId() {
          return focusId;
        },
        set focusId(id) {
          focusId = id;
        }
      })
    });
    click('Beta');
    expect(state()).toEqual(allOn('Beta'));
    return (next: JourneyNode[]) =>
      flushSync(() => {
        items = next;
      });
  }

  it('leaves what is open to the others when a new one arrives', () => {
    const setItems = openBeta();
    setItems([alpha]);
    expect(state()).toEqual(allOn('Alpha'));
    setItems([alpha, gamma]);
    expect(state()).toEqual(allOn('Alpha'));
  });

  it('is the open one again when the list was empty for a while', () => {
    const setItems = openBeta();
    setItems([]);
    setItems([gamma, alpha, beta].map((item) => ({ ...item })));
    expect(state()).toEqual(allOn('Beta'));
  });

  it('is not followed by a new one in its place when the list was empty for a while', () => {
    const setItems = openBeta();
    setItems([]);
    setItems([alpha, gamma].map((item) => ({ ...item })));
    expect(state()).toEqual(allOn('Alpha'));
  });
});

// Only `experimental.async` has a state in which `items` is ahead of the DOM.
describe.runIf(process.env.SVELTE_ASYNC === '1')('while an update waits for an await', () => {
  /** Mounts a component that awaits `value`. Compiled here, because the sync mode refuses the file. */
  async function awaiting(props: { value: unknown }) {
    const { compile } = await import('svelte/compiler');
    const { code } = compile('<script>let { value } = $props();</script>{await value}', {
      name: 'Awaiting',
      experimental: { async: true }
    }).js;
    const body = code.replace(/^import .*$/gm, '').replace('export default ', '');
    // @ts-expect-error Svelte ships no types for what its compiled output imports.
    const internals = await import('svelte/internal/client');
    const component = new Function('$', `${body}; return Awaiting;`)(internals);
    return mount(component, {
      target: document.body.appendChild(document.createElement('i')),
      props
    });
  }

  const nodes = ['Alpha', 'Beta', 'Gamma', 'Extra'].map(
    (title): JourneyNode => ({ id: title, title, status: 'complete' })
  );

  const [cut, reversed] = [nodes.slice(0, 1), nodes.toReversed()];
  const arrow = () => press('ArrowDown');
  const clickBeta = () => trigger('Beta').click();
  it.each<[string, JourneyNode[], () => void, ReturnType<typeof state>]>([
    ['an arrow key, the list is cut', cut, arrow, allOn('Alpha')],
    ['an arrow key, it is reversed', reversed, arrow, { ...allOn('Extra'), tabStop: ['Beta'] }],
    ['a click, the list is cut', cut, clickBeta, allOn('Alpha')],
    ['a click, it is reversed', reversed, clickBeta, allOn('Beta')]
  ])('goes by the nodes on screen: %s', async (_case, next, act, after) => {
    let items = $state.raw(nodes);
    let value = $state.raw<unknown>('');
    render({
      node: detail,
      get items() {
        return items;
      }
    });
    const timeline = dispose;
    const gate = await awaiting({
      get value() {
        return value;
      }
    });
    dispose = () => {
      unmount(gate);
      timeline?.();
    };
    await settled();
    const errors = vi.fn((event: ErrorEvent) => event.preventDefault());
    window.addEventListener('error', errors);

    trigger('Alpha').focus();
    let open = () => {};
    items = next;
    value = new Promise<string>((resolve) => {
      open = () => resolve('');
    });
    await tick();
    expect(triggers().map(titleOf)).toEqual(nodes.map(({ title }) => title));
    act();
    if (act === arrow) expect(titleOf(document.activeElement)).toBe('Beta');

    open();
    // The click's own changes are applied first, the new list a turn after them.
    await settled();
    await tick();
    window.removeEventListener('error', errors);
    expect(errors).not.toHaveBeenCalled();
    expect(triggers()).toHaveLength(next.length);
    expect(state()).toEqual(after);
  });
});

it('opens a node whose id holds quotes and brackets', () => {
  const id = 'a"]b\\';
  render({
    items: [
      { id: 'first', title: 'Alpha', status: 'complete' },
      { id, title: 'Beta', status: 'complete' }
    ],
    node: detail
  });
  const errors = vi.fn((event: ErrorEvent) => event.preventDefault());
  window.addEventListener('error', errors);
  click('Beta');
  window.removeEventListener('error', errors);
  expect(errors).not.toHaveBeenCalled();
  expect(state()).toEqual(allOn('Beta'));
});

it('leaves the keys to a timeline inside a detail', () => {
  const inner = createRawSnippet<[JourneyNode]>(() => ({
    render: () => '<div data-testid="inner"></div>',
    setup: (target) => {
      const nested = mount(JourneyTimeline, {
        target,
        props: {
          items: ['Beta', 'Gamma'].map((title) => ({
            id: title,
            title,
            status: 'complete' as const
          }))
        }
      });
      return () => unmount(nested);
    }
  }));
  render({
    items: [
      { id: 'outer', title: 'Alpha', status: 'active' },
      { id: 'next', title: 'Extra', status: 'pending' }
    ],
    node: inner
  });
  const [outer, first, second, next] = triggers();
  first.focus();
  press('ArrowDown');
  expect(document.activeElement).toBe(second);
  outer.focus();
  press('ArrowDown');
  expect(document.activeElement).toBe(next);
});
