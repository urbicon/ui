// @vitest-environment jsdom
/**
 * The month, quarter and year views as a reader without a mouse gets them: lists of buttons that
 * say their dates, and a header that steps by the period.
 */

import userEvent from '@testing-library/user-event';
import { type ComponentProps, createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toIso } from '#lib/date/index.js';
import type { ResourceTimelineProps } from './index';
import ResourceTimeline from './ResourceTimeline.svelte';

interface Contract {
  unit: string;
  name: string;
  from: string;
  to: string;
}

const contracts: Contract[] = [
  { unit: 'a', name: 'Marlow', from: '2025-05-01', to: '2026-03-31' },
  { unit: 'a', name: 'Handover', from: '2026-04-02', to: '2026-04-02' },
  { unit: 'b', name: 'Osei', from: '2026-05-01', to: '2026-12-31' }
];

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function render(props: Partial<ResourceTimelineProps<Contract>> = {}) {
  const all: ResourceTimelineProps<Contract> = {
    view: 'year',
    value: new Date(2026, 0, 31),
    locale: 'en-US',
    highlightToday: false,
    resources: [
      { id: 'a', label: 'Apartment 1', groupId: 'front' },
      { id: 'b', label: 'Apartment 2', groupId: 'front', disabled: true },
      { id: 'c', label: 'Shop' }
    ],
    groups: [{ id: 'front', label: 'Front house' }],
    items: contracts,
    getResourceId: (c) => c.unit,
    getRange: (c) => ({ start: c.from, end: c.to }),
    getLabel: (c) => c.name,
    ...props
  };
  const instance = mount(ResourceTimeline, {
    target: document.body,
    props: all as unknown as ComponentProps<typeof ResourceTimeline>
  });
  dispose = () => unmount(instance);
  flushSync();
}

const named = (element: Element) =>
  element
    .getAttribute('aria-labelledby')
    ?.split(' ')
    .map((id) => document.getElementById(id)?.textContent?.trim())
    .join(' ');
const button = (name: string) =>
  [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === name)!;
const text = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();

describe('the scale views', () => {
  it('are lists of buttons under the name of their lane, not a grid', () => {
    render({ onItemClick: () => {} });
    expect(document.querySelector('[role="grid"], [role="gridcell"]')).toBeNull();
    const lists = [...document.querySelectorAll('ul')];
    expect(lists.map(named)).toEqual(['Apartment 1', 'Apartment 2']);
    expect(lists.map((list) => list.querySelectorAll('li > button').length)).toEqual([2, 1]);
    expect([...document.querySelectorAll('[role="group"][aria-labelledby]')].map(named)).toEqual([
      'Front house'
    ]);
  });

  it('say the dates of an item, which the axis shows to the eye alone', () => {
    render({ onItemClick: () => {} });
    const names = [...document.querySelectorAll('li button')].map((b) =>
      b.getAttribute('aria-label')?.replace(/\s/g, ' ')
    );
    expect(names).toEqual([
      'Marlow, May 1, 2025 – Mar 31, 2026',
      'Handover, Apr 2, 2026',
      'Osei, May 1 – Dec 31, 2026'
    ]);
  });

  it('say so when a lane has nothing in the period', () => {
    render();
    expect(text(document.body)).toContain('No entries');
    expect(document.querySelectorAll('p.sr-only')).toHaveLength(1);
  });

  it('give every item a tab stop and hand it to onItemClick', async () => {
    const onItemClick = vi.fn();
    render({ onItemClick });
    const item = [...document.querySelectorAll<HTMLElement>('li button')][1];
    item.focus();
    await userEvent.keyboard('{Enter}');
    expect(onItemClick).toHaveBeenCalledExactlyOnceWith(
      contracts[1],
      expect.objectContaining({ id: 'a' })
    );
  });

  it('switch off the items of a disabled lane, and all of them with `disabled`', () => {
    const off = () =>
      [...document.querySelectorAll<HTMLButtonElement>('li button')].map((b) => b.disabled);
    render({ onItemClick: () => {} });
    expect(off()).toEqual([false, false, true]);
    dispose?.();
    render({ onItemClick: () => {}, disabled: true });
    expect(off()).toEqual([true, true, true]);
  });

  it('are plain text without onItemClick, so a snippet can hold a link', () => {
    render({
      span: createRawSnippet((context) => ({
        render: () => `<a href="/contracts">${(context() as { item: Contract }).item.name}</a>`
      }))
    });
    expect(document.querySelector('li button')).toBeNull();
    const [first] = document.querySelectorAll('li');
    expect(first.querySelector('a')?.textContent).toBe('Marlow');
    expect(text(first)).toMatch(/^Marlow May 1, 2025\s–\sMar 31, 2026$/);
  });

  it('list the reference lines with their dates', () => {
    render({
      referenceLines: [
        { date: '2026-09-30', label: 'Notice by' },
        { date: '2027-01-01', label: 'Next year' }
      ]
    });
    const [lines] = document.querySelectorAll('ul');
    expect([...lines.querySelectorAll('li')].map(text)).toEqual(['Notice by, Sep 30, 2026']);
  });

  it('mark today by a line of its own, and leave it out on request', () => {
    vi.useFakeTimers({ now: new Date(2026, 5, 17, 12) });
    try {
      render({ highlightToday: true });
      expect(text(document.querySelector('[aria-current="date"]')!)).toBe('Today, Jun 17, 2026');
      dispose?.();
      render({ highlightToday: false });
      expect(document.querySelector('[aria-current="date"]')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('stepping by the period', () => {
  it.each([
    ['month', 'Next month', '2026-02-28', '2026-02-01', '2026-02-28'],
    ['quarter', 'Next quarter', '2026-04-30', '2026-04-01', '2026-06-30'],
    ['year', 'Previous year', '2025-01-31', '2025-01-01', '2025-12-31']
  ] as const)('%s: "%s" goes to %s', async (view, name, date, start, end) => {
    const onNavigate = vi.fn();
    render({ view, onNavigate });
    await userEvent.click(button(name));
    expect(onNavigate).toHaveBeenCalledOnce();
    const [to, range] = onNavigate.mock.calls[0];
    expect([to, range.start, range.end].map(toIso)).toEqual([date, start, end]);
  });

  it('stops at the period of minDate and maxDate, and reaches the one they lie in', async () => {
    const onNavigate = vi.fn();
    render({
      view: 'month',
      minDate: new Date(2026, 0, 10),
      maxDate: new Date(2026, 1, 10),
      onNavigate
    });
    expect((button('Previous month') as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(button('Next month'));
    expect(toIso(onNavigate.mock.calls[0][0])).toBe('2026-02-10');
    expect((button('Next month') as HTMLButtonElement).disabled).toBe(true);
  });

  it('reports nothing when a header of yours steps against a bound', () => {
    const onNavigate = vi.fn();
    let navigate: (delta: number) => void = () => {};
    render({
      minDate: new Date(2026, 0, 1),
      onNavigate,
      header: createRawSnippet((context) => {
        navigate = (context() as { navigate: typeof navigate }).navigate;
        return { render: () => '<span></span>' };
      })
    });
    navigate(-1);
    expect(onNavigate).not.toHaveBeenCalled();
  });
});
