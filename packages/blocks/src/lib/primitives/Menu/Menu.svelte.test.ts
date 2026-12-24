// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mintRegistry } from '../../mint/registry';
import type { MenuItemType, MenuProps } from './index';
import Menu from './Menu.svelte';

// Interaction layer for Menu — the W3C *menu* pattern (roving tabindex, real DOM
// focus moving between `role="menuitem"` buttons, Escape restoring focus to the
// trigger). Unlike Select's listbox (virtual cursor on the trigger), Menu moves
// focus into the panel, which only a mounted-in-a-DOM test exercises.
//
// Menu renders its panel through Popover in manual mode (autoTrigger=false).
// Absence checks pass `{ hidden: true }`, so they also catch an item left
// rendered but hidden. Same stack as the Combobox pilot: Svelte's own
// `mount`/`unmount`, @testing-library/dom + user-event, native vitest matchers.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

function renderMenu(props: MenuProps) {
  const instance = mount(Menu, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

const trigger = () => screen.getByRole('button', { name: /Actions/ });
const item = (name: string) => screen.getByRole('menuitem', { name });
const radioItem = (name: string) => screen.getByRole('menuitemradio', { name });
const expanded = () => trigger().getAttribute('aria-expanded');

describe('Menu (component interaction)', () => {
  it('opens on trigger click and lists the menu items', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items: [{ label: 'Edit' }, { label: 'Delete' }] });

    expect(expanded()).toBe('false');
    expect(screen.queryByRole('menuitem', { hidden: true })).toBeNull();

    await user.click(trigger());

    expect(expanded()).toBe('true');
    expect(item('Edit')).toBeTruthy();
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
  });

  it('activates an item on click: fires onSelect once and closes the menu', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Edit', onSelect: onEdit }, { label: 'Delete' }]
    });

    await user.click(trigger());
    const panel = document.querySelector('[popover]') as HTMLElement;
    await user.click(item('Edit'));

    expect(onEdit).toHaveBeenCalledOnce();
    // Default activation closes the menu (keepOpen unset).
    expect(expanded()).toBe('false');
    expect(screen.queryByRole('menuitem', { hidden: true })).toBeNull();
    // The popover element outlives the close, so it has to leave the top layer as well.
    expect(panel.matches(':popover-open'), ':popover-open after close').toBe(false);
  });

  it('keeps the menu open after activating a keepOpen item', async () => {
    const user = userEvent.setup();
    const onAdd = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Add tag', onSelect: onAdd, keepOpen: true }, { label: 'Delete' }]
    });

    await user.click(trigger());
    await user.click(item('Add tag'));

    expect(onAdd).toHaveBeenCalledOnce();
    expect(expanded()).toBe('true');
    // Panel stays mounted for a follow-up pick.
    expect(item('Add tag')).toBeTruthy();
  });

  it('reports every interaction-driven open transition through onOpenChange exactly once', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Edit' }, { label: 'Delete' }],
      onOpenChange
    });

    await user.click(trigger());
    expect(onOpenChange).toHaveBeenNthCalledWith(1, true);

    // Escape goes through Menu's own panel handler (dismiss → setOpen); its
    // preventDefault() stops Popover's document-level Escape listener from
    // double-reporting through the forwarded Popover onOpenChange.
    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);

    // Item activation closes via dismiss().
    await user.click(trigger());
    await user.click(item('Edit'));
    expect(onOpenChange).toHaveBeenNthCalledWith(3, true);
    expect(onOpenChange).toHaveBeenNthCalledWith(4, false);
    expect(onOpenChange).toHaveBeenCalledTimes(4);
  });

  it('fires onOpenChange(false) when an outside click dismisses the menu (Popover-owned path)', async () => {
    // Outside click is the one dismiss path Menu does not own — Popover's
    // manual-mode pointerdown listener mutates `open` via bind:open, and the
    // transition reaches consumers through the forwarded Popover onOpenChange.
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Edit' }, { label: 'Delete' }],
      onOpenChange
    });

    await user.click(trigger());
    await user.click(document.body);

    expect(expanded()).toBe('false');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it('closes on Escape and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items: [{ label: 'Edit' }, { label: 'Delete' }] });

    const el = trigger();
    await user.click(el);
    expect(expanded()).toBe('true');

    await user.keyboard('{Escape}');

    expect(expanded()).toBe('false');
    // W3C menu pattern: Escape returns focus to the trigger button.
    expect(document.activeElement).toBe(el);
  });

  it('keyboard: ArrowDown focuses the first item, Enter activates it', async () => {
    const user = userEvent.setup();
    const onEdit = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Edit', onSelect: onEdit }, { label: 'Delete' }]
    });

    await user.click(trigger());
    // Pointer-open parks focus on the panel; the first ArrowDown moves it onto
    // item 0 (roving tabindex), then Enter activates the focused item.
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Edit'));
    await user.keyboard('{Enter}');

    expect(onEdit).toHaveBeenCalledOnce();
    expect(expanded()).toBe('false');
  });

  it('skips a disabled item in roving keyboard navigation', async () => {
    const user = userEvent.setup();
    const onDelete = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { label: 'Edit' },
        { label: 'Delete', onSelect: onDelete, disabled: true },
        { label: 'Share' }
      ]
    });

    await user.click(trigger());
    expect(item('Delete').getAttribute('aria-disabled')).toBe('true');

    // Roving focus (getFocusableItems filters `:not([disabled])`) walks Edit →
    // Share and never lands on Delete. This exercises the component's own guard:
    // a native `<button disabled>` can't receive a click at all, so a click-based
    // test would pass regardless of whether the menu skips disabled items.
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Edit'));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Share'));

    expect(onDelete).not.toHaveBeenCalled();
  });
});

// Selectable items (#240 wave 1). An item given `checked` renders as
// `role="menuitemradio"` with `aria-checked` — Menu displays consumer-owned
// state, it stores none. The keyboard positive control below exists because
// the roving-nav role set is a DOM query: a role it misses drops out of arrow
// navigation with everything else green.
describe('Menu (selectable items)', () => {
  it('renders checked items as menuitemradio with aria-checked; plain items stay menuitem', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { label: 'Name', checked: true },
        { label: 'Date', checked: false },
        { label: 'Refresh' }
      ]
    });

    await user.click(trigger());

    expect(radioItem('Name').getAttribute('aria-checked')).toBe('true');
    expect(radioItem('Name').getAttribute('data-state')).toBe('checked');
    expect(radioItem('Date').getAttribute('aria-checked')).toBe('false');
    expect(radioItem('Date').getAttribute('data-state')).toBe('unchecked');
    // An item without checked keeps role=menuitem and no aria-checked — but
    // since its scope holds checked items, it still reserves the (invisible)
    // check gutter so verb and radio labels align (platform-menu behaviour).
    expect(item('Refresh').hasAttribute('aria-checked')).toBe(false);
    expect(item('Refresh').querySelector('svg')?.classList.contains('invisible')).toBe(true);
  });

  it('paints the checkmark on the checked row and reserves an invisible gutter on the unchecked', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { label: 'Name', checked: true },
        { label: 'Date', checked: false }
      ]
    });

    await user.click(trigger());

    // Both rows carry the check svg (IconWrapper puts the class on <svg>) so
    // labels align; only the unchecked one hides it via `invisible`.
    const checkedSvg = radioItem('Name').querySelector('svg');
    const uncheckedSvg = radioItem('Date').querySelector('svg');
    expect(checkedSvg).toBeTruthy();
    expect(checkedSvg?.classList.contains('invisible')).toBe(false);
    expect(uncheckedSvg?.classList.contains('invisible')).toBe(true);
  });

  it('keyboard: arrow navigation reaches a menuitemradio item (role-set positive control)', async () => {
    // THE regression this wave guards against: getFocusableItems and
    // handlePanelKeydown share one role set — if `menuitemradio` fell out of
    // it, focus would skip radio items silently while every other test stays
    // green (the helpers above query per-role).
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Refresh' }, { label: 'Name', checked: true }]
    });

    await user.click(trigger());
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Refresh'));
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(radioItem('Name'));
    // And onward from the radio item too — its own keydown handler routes
    // through the same list, wrapping back to the first item.
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(item('Refresh'));
  });

  it('activating a checked radio item closes the menu like any item (no keepOpen default)', async () => {
    const user = userEvent.setup();
    const onPick = vi.fn();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Name', checked: false, onSelect: onPick }]
    });

    await user.click(trigger());
    await user.click(radioItem('Name'));

    expect(onPick).toHaveBeenCalledOnce();
    expect(expanded()).toBe('false');
  });

  it('wraps a section\'s items in role="group" labelled by the header (array mode)', async () => {
    // ARIA 1.2 wants a menuitemradio set scoped by a group boundary — the
    // section header itself is role="presentation" and provides none.
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { label: 'Refresh' },
        { type: 'section', label: 'Sort by' },
        { label: 'Name', checked: true },
        { label: 'Date', checked: false }
      ]
    });

    await user.click(trigger());

    const group = screen.getByRole('group');
    const labelId = group.getAttribute('aria-labelledby');
    expect(labelId).toBeTruthy();
    expect(document.getElementById(labelId as string)?.textContent?.trim()).toBe('Sort by');
    // The radio set lives inside the group; the leading verb item stays bare.
    expect(group.contains(radioItem('Name'))).toBe(true);
    expect(group.contains(radioItem('Date'))).toBe(true);
    expect(group.contains(item('Refresh'))).toBe(false);
  });

  it('reserves the check gutter for a verb row inside a radio section, none in a checked-free menu', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { type: 'section', label: 'Sort by' },
        { label: 'Name', checked: true },
        { label: 'Reset to default' }
      ]
    });

    await user.click(trigger());
    // The verb row shares the section group with a radio — it carries the
    // invisible gutter so its label aligns with 'Name'.
    expect(item('Reset to default').querySelector('svg')?.classList.contains('invisible')).toBe(
      true
    );
  });

  it('reserves no gutter in a menu without any checked item', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items: [{ label: 'Edit' }, { label: 'Delete' }] });

    await user.click(trigger());
    expect(item('Edit').querySelector('svg')).toBeNull();
    expect(item('Delete').querySelector('svg')).toBeNull();
  });
});

// Per-item styling (#240 wave 1). `class` on a MenuObjectOption must reach the
// row at every render site: the top-level array pipeline, the submenu child
// pipeline, and the submenu parent row (which used to bypass the item styling
// entirely — no slotClasses.item, no unstyled).
describe('Menu (per-item styling)', () => {
  const nested = () => screen.getByRole('menuitem', { name: 'Nested' });

  it('applies the per-item class in array mode, on the submenu parent row, and inside the submenu', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { label: 'Edit', class: 'top-mark' },
        {
          label: 'More',
          class: 'parent-mark',
          children: [{ label: 'Nested', class: 'child-mark' }]
        }
      ]
    });

    await user.click(trigger());
    expect(item('Edit').classList.contains('top-mark')).toBe(true);
    expect(item('More').classList.contains('parent-mark')).toBe(true);

    await user.click(item('More'));
    expect(nested().classList.contains('child-mark')).toBe(true);
  });

  it('slotClasses.item reaches the submenu parent row', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      slotClasses: { item: 'slot-mark' },
      items: [{ label: 'More', children: [{ label: 'Nested' }] }]
    });

    await user.click(trigger());
    expect(item('More').classList.contains('slot-mark')).toBe(true);
  });

  it('unstyled strips the variant classes from the submenu parent row, keeping slotClasses.item + per-item class', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      unstyled: true,
      slotClasses: { item: 'slot-mark' },
      items: [{ label: 'More', class: 'parent-mark', children: [{ label: 'Nested' }] }]
    });

    await user.click(trigger());
    expect(item('More').className).toBe('slot-mark parent-mark');
  });
});

describe('Menu (submenu lifecycle & detail readout)', () => {
  it('reopens with all sub-menus collapsed after a dismiss', async () => {
    // The reset runs on the OPENING edge (a close-edge reset would visibly
    // collapse submenus during Popover's exit transition) — observable
    // contract either way: after any dismiss, the next open starts collapsed.
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'More', children: [{ label: 'Nested' }] }]
    });

    await user.click(trigger());
    await user.click(item('More'));
    expect(screen.getByRole('menuitem', { name: 'Nested' })).toBeTruthy();

    await user.keyboard('{Escape}');
    await user.click(trigger());

    expect(item('More')).toBeTruthy();
    expect(screen.queryByRole('menuitem', { name: 'Nested', hidden: true })).toBeNull();
  });

  it('announces detail as a description: names stay exact, aria-describedby chains to the readout', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        { label: 'Sort by', detail: 'Name', children: [{ label: 'Name', checked: true }] },
        { label: 'Zoom', detail: '100%' }
      ]
    });

    await user.click(trigger());

    // Exact-name queries work: the detail span is aria-hidden, so it never
    // leaks into the accessible name (parent "Sort by" and child "Name"
    // keep distinct, stable names).
    const parentRow = item('Sort by');
    const leafRow = item('Zoom');

    // The describedby chain still carries the value to assistive tech.
    const parentDetailId = parentRow.getAttribute('aria-describedby');
    expect(parentDetailId).toBeTruthy();
    expect(document.getElementById(parentDetailId as string)?.textContent?.trim()).toBe('Name');

    const leafDetailId = leafRow.getAttribute('aria-describedby');
    expect(leafDetailId).toBeTruthy();
    expect(document.getElementById(leafDetailId as string)?.textContent?.trim()).toBe('100%');

    // A row without detail carries no describedby.
    await user.click(parentRow);
    expect(radioItem('Name').hasAttribute('aria-describedby')).toBe(false);
  });
});

// An item's id — its `id`, the string itself, or what `getItemId` returns —
// comes from the consumer, and nothing makes it unique. The `{#each}` keys, the
// submenu open state and the detail ids must hold when ids repeat; the DOM id
// carries the consumer's id, so only that one repeats with it.
describe('Menu (repeated item ids)', () => {
  afterEach(() => vi.restoreAllMocks());

  const rowNames = () => screen.getAllByRole('menuitem').map((row) => row.textContent?.trim());
  const describedAs = (row: HTMLElement) =>
    document.getElementById(row.getAttribute('aria-describedby') ?? '')?.textContent?.trim();

  it.each<[string, Partial<MenuProps>, string[]]>([
    ['two strings', { items: ['Copy', 'Copy'] }, ['Copy', 'Copy']],
    [
      'two objects with one id',
      {
        items: [
          { id: 'copy', label: 'Copy' },
          { id: 'copy', label: 'Copy link' }
        ]
      },
      ['Copy', 'Copy link']
    ],
    [
      'a getItemId that gives two items one id',
      { items: [{ label: 'Copy' }, { label: 'Paste' }], getItemId: () => 'same' },
      ['Copy', 'Paste']
    ],
    [
      'two strings in one section',
      { items: [{ type: 'section', label: 'Edit' }, 'Copy', 'Copy'] },
      ['Copy', 'Copy']
    ],
    [
      'an id that spells the position of an item without one',
      { items: [{ id: 'item-1', label: 'Copy' }, { label: 'Paste' }] },
      ['Copy', 'Paste']
    ],
    [
      'an id that spells the position of a divider',
      { items: [{ id: 'divider-1', label: 'Copy' }, { type: 'divider' }, 'Paste'] },
      ['Copy', 'Paste']
    ]
  ])('renders every row of %s', async (_, props, names) => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', ...props });

    await user.click(trigger());

    expect(rowNames()).toEqual(names);
  });

  it('renders every row of a submenu whose children repeat', async () => {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [
        {
          label: 'More',
          children: ['Copy', 'Copy', { type: 'section', label: 'Clipboard' }, 'Paste', 'Paste']
        }
      ]
    });

    await user.click(trigger());
    await user.click(item('More'));

    expect(rowNames()).toEqual(['More', 'Copy', 'Copy', 'Paste', 'Paste']);
  });

  it('keeps the row of an item with its own id across a reorder, beside two that share one', async () => {
    const user = userEvent.setup();
    const copy = { id: 'copy', label: 'Copy' };
    const copyLink = { id: 'copy', label: 'Copy link' };
    const paste = { id: 'paste', label: 'Paste' };
    const props = $state<MenuProps>({ placeholder: 'Actions', items: [copy, copyLink, paste] });
    const instance = mount(Menu, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
    await user.click(trigger());
    const [copyRow, copyLinkRow, pasteRow] = screen.getAllByRole('menuitem');

    props.items = [paste, copy, copyLink];
    flushSync();

    expect(rowNames()).toEqual(['Paste', 'Copy', 'Copy link']);
    // `toBe`, not `toEqual`: `toEqual` on DOM nodes compares structure, so a
    // rebuilt row would pass it.
    const rows = screen.getAllByRole('menuitem');
    expect(rows[0]).toBe(pasteRow);
    expect(rows[1]).toBe(copyRow);
    expect(rows[2]).toBe(copyLinkRow);
  });

  it('keeps an open submenu in a section open when an item before the section comes and goes', async () => {
    const user = userEvent.setup();
    const state = $state({ lead: false });
    const build = (): MenuItemType[] => [
      ...(state.lead ? [{ id: 'undo', label: 'Undo' }] : []),
      { type: 'section' as const, label: 'View' },
      { id: 'sort', label: 'Sort by', children: [{ id: 'sort-date', label: 'Date' }] },
      { id: 'refresh', label: 'Refresh' }
    ];
    const props = $state<MenuProps>({ placeholder: 'Actions', items: build() });
    const instance = mount(Menu, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
    await user.click(trigger());
    const sortRow = () => screen.getByRole('menuitem', { name: /Sort by/ });
    await user.click(sortRow());
    const before = sortRow();
    expect(before.getAttribute('aria-expanded')).toBe('true');

    for (const lead of [true, false]) {
      state.lead = lead;
      props.items = build();
      flushSync();
      expect(sortRow().getAttribute('aria-expanded'), `lead ${lead}`).toBe('true');
      expect(sortRow(), `lead ${lead}`).toBe(before);
    }
  });

  it('walks two rows that share an id one at a time with the arrow keys', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items: ['Copy', 'Copy', 'Paste'] });

    await user.click(trigger());
    const rows = screen.getAllByRole('menuitem');

    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(rows[0]);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(rows[1]);
    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toBe(rows[2]);
  });

  it.each<[string, MenuItemType[]]>([
    [
      'side by side',
      [
        { id: 'more', label: 'More A', children: ['A1'] },
        { id: 'more', label: 'More B', children: ['B1'] }
      ]
    ],
    [
      'in two sections',
      [
        { type: 'section', label: 'First' },
        { id: 'more', label: 'More A', children: ['A1'] },
        { type: 'section', label: 'Second' },
        { id: 'more', label: 'More B', children: ['B1'] }
      ]
    ]
  ])('opens one of two submenus that share an id, %s', async (_, items) => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items });

    await user.click(trigger());
    await user.click(item('More A'));

    expect(item('More A').getAttribute('aria-expanded')).toBe('true');
    expect(item('More B').getAttribute('aria-expanded')).toBe('false');
    expect(rowNames()).toEqual(['More A', 'A1', 'More B']);
  });

  it.each<[string, MenuItemType[], [string, string][]]>([
    [
      'side by side',
      [
        { id: 'zoom', label: 'Zoom in', detail: '⌘+' },
        { id: 'zoom', label: 'Zoom out', detail: '⌘−' }
      ],
      [
        ['Zoom in', '⌘+'],
        ['Zoom out', '⌘−']
      ]
    ],
    [
      'in two sections',
      [
        { type: 'section', label: 'Tab' },
        { id: 'close', label: 'Close tab', detail: '⌘W' },
        { type: 'section', label: 'Window' },
        { id: 'close', label: 'Close window', detail: '⇧⌘W' }
      ],
      [
        ['Close tab', '⌘W'],
        ['Close window', '⇧⌘W']
      ]
    ],
    [
      'on submenu rows',
      [
        { id: 'sort', label: 'Sort by', detail: 'Name', children: ['Name'] },
        { id: 'sort', label: 'Group by', detail: 'Date', children: ['Date'] }
      ],
      [
        ['Sort by', 'Name'],
        ['Group by', 'Date']
      ]
    ]
  ])(
    'describes each of two rows that share an id by its own detail, %s',
    async (_, items, rows) => {
      const user = userEvent.setup();
      renderMenu({ placeholder: 'Actions', items });

      await user.click(trigger());

      expect(rows.map(([name]) => [name, describedAs(item(name))])).toEqual(rows);
    }
  );

  it('gives rows without an id DOM ids unique across levels; a row with one keeps it', async () => {
    // Positions restart at 0 inside a submenu: 'Date' and 'Refresh', both
    // without an id, share position 1.
    const user = userEvent.setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    renderMenu({
      placeholder: 'Actions',
      id: 'view',
      items: [
        {
          label: 'Sort by',
          children: [
            { label: 'Name', checked: true },
            { label: 'Date', checked: false, detail: 'Newest first' }
          ]
        },
        { label: 'Refresh', detail: 'F5' },
        { id: 'zoom', label: 'Zoom' }
      ]
    });

    await user.click(trigger());
    await user.click(item('Sort by'));

    const ids = Array.from(document.querySelectorAll('[role="menu"] [id]'), (el) => el.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
    expect(describedAs(item('Refresh'))).toBe('F5');
    expect(item('Zoom').id).toBe('view-item-zoom');
    expect(warn).not.toHaveBeenCalled();
  });
});

// Context-menu mode (fr/major). A `contextTrigger` snippet becomes a right-click
// target; contextmenu opens the menu at the cursor and suppresses the native
// menu. No trigger button renders. jsdom has no layout, so these assert the
// open/preventDefault/selection contract, not the cursor position.
describe('Menu (controls beside the rows)', () => {
  const html = (render: string) => createRawSnippet(() => ({ render: () => render }));
  const focused = () => document.activeElement as HTMLElement;

  async function openWith(header: string, props: MenuProps = {}) {
    const user = userEvent.setup();
    renderMenu({
      placeholder: 'Actions',
      items: [{ label: 'Edit' }, { label: 'Delete' }],
      customHeader: html(`<div>${header}</div>`),
      customFooter: html('<div><button disabled>Upgrade</button><button>Sign out</button></div>'),
      ...props
    });
    trigger().focus();
    await user.keyboard('{Enter}');
    return user;
  }

  it('the arrows, Home and End reach what a header and a footer hold, in document order', async () => {
    const user = await openWith('<a href="#profile">Profile</a>');
    const names = [focused().textContent?.trim()];
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Home', 'End']) {
      await user.keyboard(`{${key}}`);
      names.push(focused().textContent?.trim());
    }
    expect(names).toEqual([
      'Edit',
      'Delete',
      'Sign out',
      'Profile',
      'Sign out',
      'Profile',
      'Sign out'
    ]);
  });

  it('a textarea keeps Up and Down until its caret is at the end', async () => {
    const user = await openWith('<textarea>one\ntwo</textarea>');
    await user.keyboard('{ArrowUp}');
    const field = focused() as HTMLTextAreaElement;
    expect(field.tagName).toBe('TEXTAREA');

    field.setSelectionRange(0, 0);
    await user.keyboard('{ArrowDown}');
    expect(focused(), 'a line to go to').toBe(field);
    field.setSelectionRange(7, 7);
    await user.keyboard('{ArrowDown}');
    expect(focused()).toBe(item('Edit'));
  });

  it.each<[string, KeyboardEventInit]>([
    ['selects text', { key: 'ArrowDown', shiftKey: true }],
    ['goes to an end of the line', { key: 'Home' }],
    ['walks the candidates of an input method', { key: 'ArrowDown', isComposing: true }],
    ['closes the candidates of an input method', { key: 'Escape', isComposing: true }]
  ])('leaves a field the key that %s', async (_, init) => {
    const user = await openWith('<input aria-label="Search">');
    await user.keyboard('{Home}');
    const field = focused();
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    field.dispatchEvent(event);
    flushSync();

    expect(event.defaultPrevented).toBe(false);
    expect(focused()).toBe(field);
    expect(expanded()).toBe('true');
    // The same keys without the reason to leave them are the menu's.
    await user.keyboard('{ArrowDown}');
    expect(focused()).toBe(item('Edit'));
  });

  it('leaves a key alone that a widget in the header has used', async () => {
    const user = await openWith('<input aria-label="Amount">');
    await user.keyboard('{Home}');
    const field = focused();
    field.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
    await user.keyboard('{ArrowDown}');
    expect(focused()).toBe(field);
    await user.keyboard('{ArrowDown}');
    expect(focused()).toBe(item('Edit'));
  });

  it('leaves a key alone in a layer opened from the panel, and in an open native select', async () => {
    const user = await openWith(
      '<div popover="manual"><input aria-label="Layer"></div><select aria-label="Sort"><option>A</option></select>'
    );
    document.querySelector<HTMLElement>('[data-menu-panel] [popover]')?.showPopover();
    const layered = screen.getByRole('textbox', { name: 'Layer' });
    layered.focus();
    expect(focused()).toBe(layered);
    await user.keyboard('{ArrowDown}');
    expect(focused(), 'a layer').toBe(layered);

    // jsdom does not know `:open`, so the answer is given here.
    const select = screen.getByRole('combobox');
    const matches = select.matches.bind(select);
    let listOpen = true;
    vi.spyOn(select, 'matches').mockImplementation((selector: string) =>
      selector === 'select:open' ? listOpen : matches(selector)
    );
    select.focus();
    await user.keyboard('{ArrowDown}');
    expect(focused(), 'an open list').toBe(select);
    listOpen = false;
    await user.keyboard('{ArrowDown}');
    expect(focused()).toBe(item('Edit'));
  });

  it('keeps the controls out of role="menu", which has no role without rows', async () => {
    await openWith('<input aria-label="Search">');
    expect(screen.getByRole('menu').querySelector('input, button:not([role])')).toBeNull();
    dispose?.();
    await openWith('<input aria-label="Search">', { items: [] });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(focused().getAttribute('aria-label')).toBe('Search');
  });
});

describe('Menu (submenu keys)', () => {
  const items: MenuItemType[] = [
    { label: 'Edit' },
    { label: 'Share', children: [{ label: 'Mail' }, { label: 'Link' }] },
    { label: 'Locked', children: [{ label: 'None', disabled: true }] }
  ];

  it.each(['ArrowRight', 'Enter', ' '])('%s on the row opens it and goes in', async (key) => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items });
    trigger().focus();
    await user.keyboard('{Enter}{ArrowDown}');
    await user.keyboard(`{${key}}`);
    expect(document.activeElement).toBe(item('Mail'));
    expect(screen.getByRole('menu', { name: 'Share' })).toBeTruthy();
  });

  it.each(['ArrowLeft', 'Escape'])('%s in it closes it and nothing else', async (key) => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderMenu({ placeholder: 'Actions', items, onOpenChange });
    trigger().focus();
    await user.keyboard('{Enter}{ArrowDown}{ArrowRight}{ArrowDown}');
    expect(document.activeElement).toBe(item('Link'));
    await user.keyboard(`{${key}}`);
    expect(document.activeElement).toBe(item('Share'));
    expect(item('Share').getAttribute('aria-expanded')).toBe('false');
    expect(onOpenChange).toHaveBeenCalledTimes(1);
  });

  it('leaves ArrowLeft to a field in it, and takes Escape', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items });
    trigger().focus();
    await user.keyboard('{Enter}{ArrowDown}{ArrowRight}');
    const field = document.createElement('input');
    screen.getByRole('menu', { name: 'Share' }).append(field);
    field.focus();
    await user.keyboard('{ArrowLeft}');
    expect(document.activeElement).toBe(field);
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(item('Share'));
  });

  describe('when its row changes while it is open', () => {
    const names = () => screen.getAllByRole('menuitem').map((row) => row.textContent?.trim());

    async function openShare(others: MenuItemType[] = ['First', 'Edit']) {
      const user = userEvent.setup();
      const share = { label: 'Share', children: [{ label: 'Mail' }, { label: 'Link' }] };
      const props = $state<MenuProps>({
        placeholder: 'Actions',
        items: [...others, share, { label: 'Delete' }]
      });
      renderMenu(props);
      trigger().focus();
      await user.keyboard('{Enter}');
      item('Share').focus();
      await user.keyboard('{ArrowRight}{ArrowDown}');
      expect(document.activeElement).toBe(item('Link'));
      const change = (rows: MenuItemType[]) => {
        props.items = [...others, ...rows, { label: 'Delete' }];
        flushSync();
      };
      return { user, share, change };
    }

    it.each(['ArrowLeft', 'Escape'])('%s goes next to a disabled row', async (key) => {
      const { user, share, change } = await openShare();
      change([{ ...share, disabled: true }]);
      await user.keyboard(`{${key}}`);
      expect(names()).toEqual(['First', 'Edit', 'Share', 'Delete']);
      expect(document.activeElement).toBe(item('Edit'));
      await user.keyboard('{Escape}');
      expect(expanded()).toBe('false');
      expect(document.activeElement).toBe(trigger());
    });

    it('goes past it when nothing stands before', async () => {
      const { user, share, change } = await openShare([]);
      change([{ ...share, disabled: true }]);
      await user.keyboard('{Escape}');
      expect(document.activeElement).toBe(item('Delete'));
    });

    it('keeps the keys working when the row is removed', async () => {
      const { user, change } = await openShare();
      change([]);
      await Promise.resolve();
      expect(document.activeElement).toBe(screen.getByRole('menu'));
      await user.keyboard('{ArrowDown}');
      expect(document.activeElement).toBe(item('First'));
    });
  });

  it('stays on the row when nothing in the submenu takes the focus', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items });
    trigger().focus();
    await user.keyboard('{Enter}{End}{ArrowRight}');
    expect(document.activeElement).toBe(item('Locked'));
    expect(item('Locked').getAttribute('aria-expanded')).toBe('true');
  });
});

describe('Menu (where the focus goes on close)', () => {
  async function openOwned() {
    const user = userEvent.setup();
    const props = $state<MenuProps>({
      placeholder: 'Actions',
      items: ['Edit'],
      open: false,
      customFooter: createRawSnippet(() => ({ render: () => '<button>Done</button>' }))
    });
    renderMenu(props);
    await user.click(trigger());
    const done = screen.getByRole('button', { name: 'Done' });
    const close = () => {
      props.open = false;
    };
    return { user, done, close };
  }

  it('back to the trigger when the consumer closes it from inside', async () => {
    const { user, done, close } = await openOwned();
    done.addEventListener('click', close);
    await user.click(done);
    flushSync();
    expect(expanded()).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  it('nowhere when it has left the panel, by the consumer or by a press outside', async () => {
    const { user, done, close } = await openOwned();
    const outside = document.body.appendChild(document.createElement('input'));
    done.addEventListener('click', () => {
      close();
      outside.focus();
    });
    await user.click(done);
    flushSync();
    expect(expanded()).toBe('false');
    expect(document.activeElement).toBe(outside);

    await user.click(trigger());
    const onFocus = vi.fn();
    trigger().addEventListener('focus', onFocus);
    fireEvent.pointerDown(document.body);
    flushSync();
    expect(expanded()).toBe('false');
    // Not even until the press moves it: that scrolls to a trigger out of sight.
    expect(onFocus).not.toHaveBeenCalled();
  });

  it('nowhere when it was on nothing, or when something else takes it in the same update', async () => {
    const { user, done, close } = await openOwned();
    (document.activeElement as HTMLElement).blur();
    await Promise.resolve();
    close();
    flushSync();
    expect(document.activeElement).toBe(document.body);

    await user.click(trigger());
    done.focus();
    const field = document.body.appendChild(document.createElement('input'));
    // Moves it while the panel closes, as another panel that opens does.
    const panel = document.querySelector('[popover]') as HTMLElement;
    const hide = panel.hidePopover.bind(panel);
    panel.hidePopover = () => {
      hide();
      field.focus();
    };
    close();
    flushSync();
    expect(document.activeElement).toBe(field);
  });

  // Firefox takes the next Tab stop by the styles as of the last `focus()`, and
  // the panel stands right behind the trigger. Which way Tab then goes is
  // asserted in e2e/composite-keyboard.spec.ts, and only Firefox can fail there.
  it('on Tab to the trigger, once the panel is inert', async () => {
    const { done } = await openOwned();
    const panel = document.querySelector('[popover]') as HTMLElement;
    done.focus();
    const inert: boolean[] = [];
    trigger().addEventListener('focus', () => inert.push(panel.hasAttribute('inert')));
    done.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(inert).toEqual([true]);
  });

  // `click()` moves no focus, as a press in Safari does not to a button. There
  // the box around the button gets it.
  function renderInBox(props: MenuProps) {
    const box = document.createElement('div');
    box.tabIndex = 0;
    document.body.append(box);
    const instance = mount(Menu, { target: box, props });
    dispose = () => unmount(instance);
    flushSync();
    box.focus();
    return box;
  }

  it('to the trigger that was pressed, not to the box around it', async () => {
    const user = userEvent.setup();
    renderInBox({ placeholder: 'Actions', items: ['Edit'] });
    trigger().click();
    flushSync();
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(trigger());
  });

  it('to the box when a key on it or a context menu in it opened the menu', async () => {
    const user = userEvent.setup();
    const props = $state<MenuProps>({ placeholder: 'Actions', items: ['Edit'], open: false });
    const row = renderInBox(props);
    await user.keyboard('m');
    props.open = true;
    flushSync();
    await user.keyboard('{Escape}');
    expect(expanded()).toBe('false');
    expect(document.activeElement).toBe(row);
    dispose?.();

    const area = renderInBox({
      items: ['Edit'],
      contextTrigger: createRawSnippet(() => ({ render: () => '<p>Here</p>' }))
    });
    // The press that opens it has focused the box.
    const matches = area.matches.bind(area);
    vi.spyOn(area, 'matches').mockImplementation(
      (selector: string) => selector !== ':focus-visible' && matches(selector)
    );
    screen.getByText('Here').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true }));
    flushSync();
    expect(item('Edit')).toBeTruthy();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menuitem')).toBeNull();
    expect(document.activeElement).toBe(area);
  });

  it('to the trigger, not to what opened it the time before', async () => {
    const user = userEvent.setup();
    const props = $state<MenuProps>({ placeholder: 'Actions', items: ['Edit'], open: false });
    renderMenu(props);
    const field = document.body.appendChild(document.createElement('input'));
    field.focus();
    props.open = true;
    flushSync();
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(field);
    field.blur();
    trigger().click();
    flushSync();
    await user.keyboard('{Escape}');
    expect(document.activeElement).toBe(trigger());
  });
});

describe('Menu (accessible name)', () => {
  it('reads as its trigger, and no dialog is around it', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: 'Actions', items: ['Edit'] });
    await user.click(trigger());
    expect(screen.getByRole('menu', { name: 'Actions' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('takes the name from a customTrigger', async () => {
    const user = userEvent.setup();
    renderMenu({
      items: ['Edit'],
      customTrigger: createRawSnippet((toggle: () => () => void) => ({
        render: () => '<button>Row actions</button>',
        setup: (el) => el.addEventListener('click', () => toggle()())
      }))
    });
    await user.click(screen.getByRole('button', { name: 'Row actions' }));
    expect(screen.getByRole('menu', { name: 'Row actions' })).toBeTruthy();
  });

  it('aria-label names the default trigger and the menu', async () => {
    const user = userEvent.setup();
    renderMenu({ placeholder: '…', items: ['Edit'], 'aria-label': 'Row actions' });
    await user.click(screen.getByRole('button', { name: 'Row actions' }));
    expect(screen.getByRole('menu', { name: 'Row actions' })).toBeTruthy();
  });
});

describe('Menu (context menu)', () => {
  const contextTrigger = createRawSnippet(() => ({
    render: () => '<div data-testid="ctx-target">Right-click me</div>'
  }));

  const rightClick = (el: Element, x = 120, y = 80) => {
    const ev = new MouseEvent('contextmenu', {
      clientX: x,
      clientY: y,
      bubbles: true,
      cancelable: true
    });
    el.dispatchEvent(ev);
    flushSync();
    return ev;
  };

  it('opens at the cursor on right-click and suppresses the native menu', () => {
    renderMenu({ items: [{ label: 'Cut' }, { label: 'Copy' }], contextTrigger });

    expect(screen.queryByRole('menuitem', { hidden: true })).toBeNull();

    const ev = rightClick(screen.getByTestId('ctx-target'));

    expect(ev.defaultPrevented).toBe(true);
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
  });

  it('does not open (nor preventDefault) when disabled', () => {
    renderMenu({ items: [{ label: 'Cut' }], contextTrigger, disabled: true });
    const ev = rightClick(screen.getByTestId('ctx-target'));
    expect(ev.defaultPrevented).toBe(false);
    expect(screen.queryByRole('menuitem', { hidden: true })).toBeNull();
  });

  it('activates an item and closes on selection', async () => {
    const user = userEvent.setup();
    const onCut = vi.fn();
    renderMenu({ items: [{ label: 'Cut', onSelect: onCut }], contextTrigger });

    rightClick(screen.getByTestId('ctx-target'));
    await user.click(screen.getByRole('menuitem', { name: 'Cut' }));

    expect(onCut).toHaveBeenCalledOnce();
    expect(screen.queryByRole('menuitem', { hidden: true })).toBeNull();
  });
});

describe('Menu (mint propagation)', () => {
  // The positive control for the item-level mint: `mint` used to end up as a
  // dead `data-mint` attribute on the items — no CSS rule, no reader, no
  // effect. Only a mounted item can prove the context mint is now applied.
  it('applies the context mint to the menu items', async () => {
    const user = userEvent.setup();
    mintRegistry.register('probe', () => ({
      init(el) {
        (el as HTMLElement).dataset.probeApplied = 'yes';
      }
    }));
    renderMenu({
      placeholder: 'Actions',
      mint: 'probe',
      items: [{ label: 'Edit' }, { label: 'More', children: [{ label: 'Nested' }] }]
    });

    await user.click(trigger());

    expect((item('Edit') as HTMLElement).dataset.probeApplied).toBe('yes');
    expect(item('Edit').hasAttribute('data-mint')).toBe(false);

    // The submenu row is the second wiring site (MenuSubmenu) — same contract.
    expect((item('More') as HTMLElement).dataset.probeApplied).toBe('yes');
    expect(item('More').hasAttribute('data-mint')).toBe(false);
  });
});
