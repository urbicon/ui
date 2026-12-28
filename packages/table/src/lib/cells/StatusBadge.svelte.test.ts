// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StatusBadge from './StatusBadge.svelte';

let comp: Record<string, unknown> | undefined;
afterEach(() => {
  if (comp) unmount(comp);
  comp = undefined;
  document.body.replaceChildren();
});

function mountBadge(props: Record<string, unknown>) {
  const item = { id: 1, status: 'active' };
  comp = mount(StatusBadge as never, {
    target: document.body,
    props: { item, ...props } as never
  }) as Record<string, unknown>;
  flushSync();
  return document.querySelector('[data-testid="status-badge-1"]') as HTMLElement;
}

describe('StatusBadge', () => {
  it('is a button as soon as it has an `onClick`', () => {
    const onClick = vi.fn();
    const badge = mountBadge({ onClick });
    expect([badge.getAttribute('role'), badge.tabIndex]).toEqual(['button', 0]);
    badge.click();
    badge.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onClick.mock.calls).toEqual([
      [{ id: 1, status: 'active' }, 'active'],
      [{ id: 1, status: 'active' }, 'active']
    ]);
  });

  it.each([
    ['without an `onClick`', {}],
    ['with `interactive={false}`', { interactive: false, onClick: vi.fn() }]
  ])('is plain text %s, and its click goes to the row', (_, props) => {
    const onRow = vi.fn();
    document.body.addEventListener('click', onRow, { once: true });
    const badge = mountBadge(props);
    expect(badge.hasAttribute('role')).toBe(false);
    badge.click();
    expect(onRow).toHaveBeenCalledOnce();
    if ('onClick' in props) expect(props.onClick).not.toHaveBeenCalled();
  });
});
