// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, createRawSnippet, flushSync, mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SelectTriggerHarness from './__fixtures__/SelectTriggerHarness.svelte';
import type { SelectMultipleProps, SelectOption, SelectProps } from './index';
import Select from './Select.svelte';
import { selectVariants } from './select.variants';

// Interaction layer for Select — the focus / keyboard / open-close timing the
// variant tests deliberately can't reach. Select is the ARIA *Listbox* case:
// DOM focus stays on the `role="combobox"` trigger and a virtual cursor moves
// via `aria-activedescendant`; the listbox element never receives key events.
// That is the exact pattern most likely to regress silently (arrows that
// preventDefault but don't advance the cursor), so it earns a mounted test.
//
// Conventions match Combobox.svelte.test.ts: Svelte's own `mount`/`unmount`
// (never @testing-library/svelte — a second svelte instance breaks svelte-check),
// @testing-library/dom + user-event for queries/interaction, and vitest's native
// matchers (no jest-dom). Absence checks pass `{ hidden: true }`, so they also
// catch an option left rendered but hidden.

const OPTIONS = [
  { label: 'Germany', value: 'de' },
  { label: 'France', value: 'fr' },
  { label: 'Spain', value: 'es' }
];

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

// `mount(Select, …)` widens the value type to Select's `T extends string | number
// | boolean` constraint (not the `= string` default), so the props are typed at
// that width — same reason as Combobox. Our string-valued OPTIONS assign to it.
function renderSelect(props: SelectProps<string | number | boolean>) {
  const instance = mount(Select, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
}

type HarnessProps = ComponentProps<typeof SelectTriggerHarness>;

/** A Select whose trigger the consumer draws, of the given kind. */
function renderTrigger(kind: HarnessProps['kind'], rest: Record<string, unknown> = {}) {
  const onOpenChange = vi.fn();
  const props = $state<HarnessProps>({ kind, options: OPTIONS, onOpenChange, ...rest });
  const instance = mount(SelectTriggerHarness, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
  return { onOpenChange, props };
}

const trigger = () => screen.getByRole('combobox');
const option = (name: string) => screen.getByRole('option', { name });
const expanded = () => trigger().getAttribute('aria-expanded');

describe('Select (component interaction)', () => {
  it('opens the listbox on trigger click and lists the options', async () => {
    const user = userEvent.setup();
    renderSelect({ options: OPTIONS });

    expect(expanded()).toBe('false');
    // Options only render while open — nothing in the DOM yet.
    expect(screen.queryByRole('option', { hidden: true })).toBeNull();

    await user.click(trigger());

    expect(expanded()).toBe('true');
    expect(option('Germany')).toBeTruthy();
    expect(screen.getAllByRole('option')).toHaveLength(3);
  });

  it('selects an option, fires onValueChange, closes, and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ options: OPTIONS, onValueChange });

    await user.click(trigger());
    await user.click(option('France'));

    expect(onValueChange).toHaveBeenCalledWith('fr');
    // Single-select closes on pick (effectiveCloseOnSelect defaults to !multiple).
    expect(expanded()).toBe('false');
    // ARIA Button/Listbox pattern: focus returns to the trigger after selection.
    expect(document.activeElement).toBe(trigger());
    expect(screen.queryByRole('option', { hidden: true })).toBeNull();
  });

  it('closes on Escape, fires onEscape, and restores focus to the trigger', async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    renderSelect({ options: OPTIONS, onEscape });

    await user.click(trigger());
    expect(expanded()).toBe('true');

    await user.keyboard('{Escape}');

    expect(onEscape).toHaveBeenCalledOnce();
    expect(expanded()).toBe('false');
    expect(document.activeElement).toBe(trigger());
  });

  it('reports every interaction-driven open transition through onOpenChange exactly once', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderSelect({ options: OPTIONS, onOpenChange });

    await user.click(trigger());
    expect(onOpenChange).toHaveBeenNthCalledWith(1, true);

    // Selection closes single-select — the second transition.
    await user.click(option('France'));
    expect(onOpenChange).toHaveBeenNthCalledWith(2, false);

    await user.click(trigger());
    expect(onOpenChange).toHaveBeenNthCalledWith(3, true);

    await user.keyboard('{Escape}');
    expect(onOpenChange).toHaveBeenNthCalledWith(4, false);
    expect(onOpenChange).toHaveBeenCalledTimes(4);
  });

  it('fires onOpenChange(false) when an outside click dismisses the listbox', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderSelect({ options: OPTIONS, onOpenChange });

    await user.click(trigger());
    await user.click(document.body);

    expect(expanded()).toBe('false');
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it('keyboard: ArrowDown moves the active descendant and Enter selects it', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ options: OPTIONS, onValueChange });

    const el = trigger();
    await user.click(el);
    // Pointer-open leaves the virtual cursor unset (-1) so no phantom highlight;
    // the first ArrowDown moves it to row 0, the second to row 1 (France).
    expect(el.hasAttribute('aria-activedescendant')).toBe(false);
    await user.keyboard('{ArrowDown}');
    expect(el.getAttribute('aria-activedescendant')).toBe(
      `${el.id.replace('-trigger', '')}-option-0`
    );
    await user.keyboard('{ArrowDown}');
    await user.keyboard('{Enter}');

    expect(onValueChange).toHaveBeenCalledWith('fr');
    expect(expanded()).toBe('false');
  });

  it('multi-select keeps the listbox open and accumulates values', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ multiple: true, options: OPTIONS, onValueChange });

    await user.click(trigger());
    await user.click(option('Germany'));
    // Multi-select keeps the listbox open (closeOnSelect defaults to false).
    expect(expanded()).toBe('true');
    await user.click(option('Spain'));

    expect(onValueChange).toHaveBeenNthCalledWith(1, ['de']);
    expect(onValueChange).toHaveBeenNthCalledWith(2, ['de', 'es']);
    expect(option('Germany').getAttribute('aria-selected')).toBe('true');
    expect(option('Spain').getAttribute('aria-selected')).toBe('true');
    expect(option('France').getAttribute('aria-selected')).toBe('false');
  });

  it('inline mode (usePortal=false) opens in place with the dropdown z-index so later siblings cannot paint over it', async () => {
    const user = userEvent.setup();
    renderSelect({ options: OPTIONS, usePortal: false });

    // Closed: hidden via display, and no z-index yet — the hook stamps it on
    // the show path only, so these assertions also prove the panel opened.
    const listbox = screen.getByRole('listbox', { hidden: true });
    expect(listbox.style.display).toBe('none');
    expect(listbox.style.zIndex).toBe('');

    await user.click(trigger());

    // In-place panel (e.g. a Select inside a Popover): `position: absolute`
    // without the popover top layer. Button/Input/Select roots are all
    // `position: relative`, so any positioned sibling AFTER the select in the
    // DOM paints over the open panel unless it carries an explicit z-index —
    // the table FilterMenu overdraw bug. The fallback keeps the panel stacked
    // when a consumer's Tailwind build prunes the unused @theme token.
    expect(listbox.style.display).not.toBe('none');
    expect(listbox.style.position).toBe('absolute');
    expect(listbox.style.zIndex).toBe('var(--z-dropdown, 1150)');
  });

  it('top-layer mode (default) needs no inline z-index — the top layer owns stacking', async () => {
    const user = userEvent.setup();
    renderSelect({ options: OPTIONS });

    // Taken while still closed, so `hidden: true`.
    const listbox = screen.getByRole('listbox', { hidden: true });
    await user.click(trigger());

    expect(listbox.style.position).toBe('fixed');
    expect(listbox.style.zIndex).toBe('');
  });

  it('in-dialog mode (anchor in an open modal <dialog>) renders fixed WITH the dropdown z-index', async () => {
    // jsdom's selector engine does not know `:modal`, so reflect the
    // vitest-setup showModal stub (which sets the `open` attribute) into the
    // pseudo-class — this is what lets isAnchoredInModalDialog see the modal
    // state and pick the in-place fixed mode (Codeberg #23, the WebKit path).
    const origMatches = Element.prototype.matches;
    const matchesSpy = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
      this: Element,
      selector: string
    ) {
      if (selector === ':modal') return this.tagName === 'DIALOG' && this.hasAttribute('open');
      return origMatches.call(this, selector);
    });
    try {
      const user = userEvent.setup();
      const dialog = document.createElement('dialog');
      document.body.appendChild(dialog);
      dialog.showModal();
      const instance = mount(Select, {
        target: dialog,
        props: { options: OPTIONS } as SelectProps<string | number | boolean>
      });
      dispose = () => unmount(instance);
      flushSync();

      // Taken while still closed, so `hidden: true`.
      const listbox = screen.getByRole('listbox', { hidden: true });
      await user.click(trigger());

      // Not top-layer (a second top-layer panel over a modal dialog is
      // invisible on iOS/WebKit), but fixed so it escapes the dialog body's
      // overflow clipping — and it still needs the z-index against later
      // positioned siblings inside the dialog.
      expect(listbox.style.position).toBe('fixed');
      expect(listbox.style.display).not.toBe('none');
      expect(listbox.style.zIndex).toBe('var(--z-dropdown, 1150)');
    } finally {
      matchesSpy.mockRestore();
    }
  });

  it('does not select a disabled option', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({
      options: [
        { label: 'Germany', value: 'de' },
        { label: 'France', value: 'fr', disabled: true }
      ],
      onValueChange
    });

    await user.click(trigger());
    await user.click(option('France'));

    expect(onValueChange).not.toHaveBeenCalled();
    // Disabled pick is a no-op — the listbox stays open.
    expect(expanded()).toBe('true');
  });
});

// ── Accessible naming: aria-label forwarding + aria-labelledby guard ───────────
// restProps land on the role-less base <div>, so a consumer `aria-label` used to
// become an axe `aria-prohibited-attr` there while the trigger went unnamed
// (axe `button-name`). The trigger must resolve to an accessible name in EVERY
// case: a consumer `aria-labelledby` names it; else a visible `label`, via
// aria-labelledby; else a consumer `aria-label` is forwarded onto the trigger
// button (not the wrapper); else the button's own text (value/placeholder).
// LocaleSwitcher relies on the aria-label
// branch (it passes `aria-label` with no visible `label`), so this guards that
// inherited behaviour at the Select level.
describe('Select (accessible naming)', () => {
  it('forwards a consumer aria-label onto the trigger button, never the role-less wrapper', () => {
    renderSelect({ options: OPTIONS, 'aria-label': 'Pick a country' });

    const t = trigger();
    expect(t.getAttribute('aria-label')).toBe('Pick a country');
    // No visible label → aria-labelledby must be absent, not dangling to a
    // nonexistent `${uid}-label` id.
    expect(t.hasAttribute('aria-labelledby')).toBe(false);
    // The forwarded label lives on the trigger ALONE — the wrapper/base divs the
    // restProps used to catch it on stay clean (kills the aria-prohibited-attr).
    const labelled = Array.from(document.querySelectorAll('[aria-label="Pick a country"]'));
    expect(labelled).toHaveLength(1);
    expect(labelled[0]).toBe(t);
  });

  it('names the trigger via aria-labelledby when a visible label renders, suppressing aria-label', () => {
    renderSelect({ options: OPTIONS, label: 'Country', 'aria-label': 'ignored' });

    const t = trigger();
    const labelledby = t.getAttribute('aria-labelledby');
    expect(labelledby).toBeTruthy();
    // The referenced id actually exists and holds the visible label text — not a
    // dangling reference.
    expect(document.getElementById(labelledby as string)?.textContent).toContain('Country');
    // Visible label wins (aria-labelledby > aria-label), so the redundant
    // aria-label is not emitted alongside it.
    expect(t.hasAttribute('aria-label')).toBe(false);
  });

  it('leaves the trigger named by its own content when neither label nor aria-label is set', () => {
    renderSelect({ options: OPTIONS });

    const t = trigger();
    expect(t.hasAttribute('aria-labelledby')).toBe(false);
    expect(t.hasAttribute('aria-label')).toBe(false);
    // Falls back to the button's text content (the placeholder here).
    expect(t.textContent).toContain('Select...');
  });

  // The order accessible-name computation gives a native control and its <label>.
  it('names the trigger and the listbox from a consumer aria-labelledby, over the visible label', () => {
    const heading = document.createElement('h2');
    heading.id = 'ext-heading';
    heading.textContent = 'Shipping country';
    document.body.append(heading);
    renderSelect({ options: OPTIONS, label: 'Country', 'aria-labelledby': 'ext-heading' });

    expect(screen.getByRole('combobox', { name: 'Shipping country' })).toBeTruthy();
    expect(screen.getByRole('listbox', { hidden: true }).getAttribute('aria-labelledby')).toBe(
      'ext-heading'
    );
    expect(screen.getByText('Country')).toBeTruthy();
    // Not on the role-less wrapper, where restProps land.
    expect(document.querySelectorAll('[aria-labelledby="ext-heading"]')).toHaveLength(2);
  });
});

// The trigger is a <button>, whose UA stylesheet centres text. Value and
// placeholder render in different spans, so the placeholder has to carry the
// value's alignment — or a row of Selects re-aligns on every first choice.
describe('Select (trigger text alignment)', () => {
  const triggerSpan = () => trigger().querySelector('span') as HTMLSpanElement;
  const classes = (el: Element) => el.className.split(/\s+/).filter(Boolean);

  it('aligns the placeholder and a selected value on the same edge', () => {
    renderSelect({ options: OPTIONS, placeholder: 'Pick a country' });
    const placeholder = triggerSpan();
    expect(placeholder.textContent?.trim()).toBe('Pick a country');
    const placeholderClasses = classes(placeholder);

    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();

    renderSelect({ options: OPTIONS, value: 'fr' });
    const value = triggerSpan();
    expect(value.textContent?.trim()).toBe('France');
    const valueClasses = classes(value);

    expect(valueClasses).toContain('text-left');
    expect(placeholderClasses).toContain('text-left');
    // The placeholder is the value's class list plus its tone, nothing less.
    expect(placeholderClasses).toEqual(expect.arrayContaining(valueClasses));
  });
});

// ── Grouped options: cross-boundary keyboard nav + stable {#each} key ──────────
// groups flatten into one keyboard-navigable list; the virtual cursor crosses
// group boundaries seamlessly, each row reading its cursor slot from the `rows`
// derived once per option list rather than an `indexOf` per row. Two groups
// sharing a label must not collide on the {#each} key (was keyed on
// `group.label` → `each_key_duplicate` dev crash).
const SELECT_GROUPS = [
  {
    label: 'Europe',
    options: [
      { label: 'Germany', value: 'de' },
      { label: 'France', value: 'fr' }
    ]
  },
  {
    label: 'Americas',
    options: [
      { label: 'Brazil', value: 'br' },
      { label: 'Canada', value: 'ca' }
    ]
  }
];

describe('Select (groups)', () => {
  const group = (name: string) => screen.getByRole('group', { name });

  it('renders section headers and every grouped option', async () => {
    const user = userEvent.setup();
    renderSelect({ groups: SELECT_GROUPS });

    await user.click(trigger());
    expect(group('Europe')).toBeTruthy();
    expect(group('Americas')).toBeTruthy();
    expect(screen.getAllByRole('option')).toHaveLength(4);
  });

  it('flows keyboard navigation across group boundaries and selects the crossed option', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ groups: SELECT_GROUPS, onValueChange });

    const el = trigger();
    await user.click(el);
    // -1 → Germany(0) → France(1) → Brazil(2): the cursor crosses from Europe
    // into Americas. The active-descendant names the row the cursor is on, by
    // its position in the flattened list.
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(el.getAttribute('aria-activedescendant')).toBe(
      `${el.id.replace('-trigger', '')}-option-2`
    );
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('br');
  });

  it('renders both groups when two share the same label (stable {#each} key)', () => {
    // With the old `group.label` key this mount throws `each_key_duplicate` in the
    // initial flush; the positional key renders both. open:true forces the keyed
    // group list to render synchronously inside renderSelect's flushSync.
    renderSelect({
      open: true,
      groups: [
        { label: 'Team', options: [{ label: 'Alice', value: 'a' }] },
        { label: 'Team', options: [{ label: 'Bob', value: 'b' }] }
      ]
    });
    expect(screen.getAllByRole('group', { name: 'Team' })).toHaveLength(2);
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});

// ── Active highlight: no phantom highlight on a disabled option (unset cursor) ─
// A disabled row has no cursor slot, so its `cursor` is -1. On pointer-open with
// no selection the cursor is also unset (activeIndex === -1), so
// `cursor === activeIndex` would be true and wrongly paint the disabled row
// with the active-highlight token. The `cursor >= 0` guard keeps -1 (unset) from
// matching -1 (disabled) — nothing is highlighted until the cursor actually lands.
describe('Select (active highlight)', () => {
  it('does not highlight a disabled option when the cursor is unset (pointer-open, no selection)', async () => {
    const user = userEvent.setup();
    renderSelect({
      options: [
        { label: 'Germany', value: 'de', disabled: true },
        { label: 'France', value: 'fr' }
      ]
    });

    await user.click(trigger());
    // Pointer-open leaves the virtual cursor unset — no active descendant, so no
    // option should carry the highlight.
    expect(trigger().hasAttribute('aria-activedescendant')).toBe(false);
    expect(option('Germany').classList.contains('bg-surface-hover')).toBe(false);
    expect(option('France').classList.contains('bg-surface-hover')).toBe(false);
  });
});

// ── Option ids per rendered row ──────────────────────────────────────────────
// The keyboard cursor counts enabled rows only; the ids it points at must still
// be one per rendered row, numbered by position, or `aria-activedescendant` and
// `getElementById` resolve to whichever duplicate comes first.
describe('Select (option ids)', () => {
  const ids = () => screen.getAllByRole('option').map((o) => o.id);
  const optionId = (position: number) =>
    `${trigger().id.replace('-trigger', '')}-option-${position}`;
  const activeDescendant = () => trigger().getAttribute('aria-activedescendant');
  const activeOption = () => document.getElementById(activeDescendant() ?? '');
  // Select marks the cursor's row with the highlight class and nothing else.
  const highlighted = () =>
    screen.getAllByRole('option').filter((o) => o.classList.contains('bg-surface-hover'));
  const WITH_DISABLED = [
    { label: 'Germany', value: 'de', disabled: true },
    { label: 'France', value: 'fr' },
    { label: 'Spain', value: 'es', disabled: true },
    { label: 'Italy', value: 'it' }
  ];

  it('numbers every option by its position, disabled ones included', async () => {
    const user = userEvent.setup();
    renderSelect({ options: WITH_DISABLED });

    await user.click(trigger());
    expect(ids()).toEqual([0, 1, 2, 3].map(optionId));

    // The cursor skips both disabled rows; its descendant and its highlight
    // both name the row it is on.
    await user.keyboard('{ArrowDown}');
    expect(activeDescendant()).toBe(optionId(1));
    expect(activeOption()).toBe(option('France'));
    expect(highlighted()).toEqual([activeOption()]);
    await user.keyboard('{ArrowDown}');
    expect(activeDescendant()).toBe(optionId(3));
    expect(activeOption()).toBe(option('Italy'));
    expect(highlighted()).toEqual([activeOption()]);
    await user.keyboard('{ArrowDown}');
    expect(activeOption()).toBe(option('France'));
    expect(highlighted()).toEqual([activeOption()]);
  });

  it('puts the cursor on the hovered row, so Enter selects what is under the pointer', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ options: WITH_DISABLED, onValueChange });

    await user.click(trigger());
    // Italy sits after two disabled rows: its cursor slot (1) is not its position (3).
    await user.hover(option('Italy'));
    expect(activeOption()).toBe(option('Italy'));
    expect(highlighted()).toEqual([option('Italy')]);

    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('it');
  });

  it('gives one option object listed in two groups an id per row', async () => {
    // A "Recent" + "All" layout hands the same object to both groups.
    const user = userEvent.setup();
    const france = { label: 'France', value: 'fr' };
    renderSelect({
      groups: [
        { label: 'Recent', options: [france] },
        { label: 'All', options: [{ label: 'Germany', value: 'de' }, france] }
      ]
    });

    await user.click(trigger());
    expect(ids()).toEqual([0, 1, 2].map(optionId));

    const [recent, all] = screen.getAllByRole('option', { name: 'France' });
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(activeOption()).toBe(all);
    expect(all.classList.contains('bg-surface-hover')).toBe(true);
    expect(recent.classList.contains('bg-surface-hover')).toBe(false);
  });

  it('drops the active descendant when the listbox is closed through open', async () => {
    const user = userEvent.setup();
    const props = $state<SelectProps<string | number | boolean>>({
      options: OPTIONS,
      open: false
    });
    renderSelect(props);

    props.open = true;
    flushSync();
    trigger().focus();
    await user.keyboard('{ArrowDown}');
    expect(activeDescendant()).toBe(optionId(0));

    props.open = false;
    flushSync();
    expect(expanded()).toBe('false');
    expect(activeDescendant()).toBeNull();
  });

  it('keeps grouped option ids unique across groups, disabled ones included', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({
      groups: [
        {
          label: 'Europe',
          options: [
            { label: 'Germany', value: 'de', disabled: true },
            { label: 'France', value: 'fr' }
          ]
        },
        {
          label: 'Americas',
          options: [
            { label: 'Brazil', value: 'br', disabled: true },
            { label: 'Canada', value: 'ca' }
          ]
        }
      ],
      onValueChange
    });

    await user.click(trigger());
    expect(ids()).toEqual([0, 1, 2, 3].map(optionId));

    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(activeDescendant()).toBe(optionId(3));
    expect(activeOption()).toBe(option('Canada'));
    await user.keyboard('{Enter}');
    expect(onValueChange).toHaveBeenCalledWith('ca');
  });
});

// ── Active row scrolled into view ─────────────────────────────────────────────
// jsdom lays nothing out, so these pin the call — which row, which options, and
// when — not the resulting scroll position.
// Options with one value are one choice, but each is a row of its own: the cursor,
// the ids and the pointer go by row.
describe('Select (options sharing a value)', () => {
  const activeOption = () =>
    document.getElementById(trigger().getAttribute('aria-activedescendant') ?? '');
  const selected = () =>
    screen.getAllByRole('option').map((o) => o.getAttribute('aria-selected') === 'true');
  const texts = () => screen.getAllByRole('option').map((o) => o.textContent?.trim());
  const SHARED = [
    { label: 'Berlin', value: 'de' },
    { label: 'Paris', value: 'fr' },
    { label: 'Hamburg', value: 'de' }
  ];

  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['a flat list', { options: SHARED }],
    ['one group', { groups: [{ label: 'Cities', options: SHARED }] }]
  ])('renders a row for each, and the cursor visits every row: %s', async (_name, lists) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ ...lists, onValueChange });

    await user.click(trigger());
    expect(texts()).toEqual(['Berlin', 'Paris', 'Hamburg']);
    const rows = screen.getAllByRole('option');
    expect(new Set(rows.map((o) => o.id)).size).toBe(3);

    for (const row of [...rows, rows[0]]) {
      await user.keyboard('{ArrowDown}');
      expect(activeOption()).toBe(row);
      expect(rows.filter((o) => o.classList.contains('bg-surface-hover'))).toEqual([row]);
    }

    await user.keyboard('{ArrowUp}{Enter}');
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith('de');
  });

  it('selects them together, opens on the first and names it on the trigger', async () => {
    const user = userEvent.setup();
    renderSelect({ options: SHARED, name: 'city' });

    await user.click(trigger());
    await user.click(option('Hamburg'));
    expect(trigger().textContent).toContain('Berlin');
    expect(document.querySelector<HTMLInputElement>('input[name="city"]')?.value).toBe('de');

    await user.click(trigger());
    expect(selected()).toEqual([true, false, true]);
    expect(activeOption()).toBe(option('Berlin'));
  });

  it('toggles them together under multiple, one entry in the value', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ options: SHARED, multiple: true, onValueChange });

    await user.click(trigger());
    await user.click(option('Berlin'));
    expect(onValueChange).toHaveBeenLastCalledWith(['de']);
    expect(selected()).toEqual([true, false, true]);

    await user.click(option('Hamburg'));
    expect(onValueChange).toHaveBeenLastCalledWith([]);
    expect(selected()).toEqual([false, false, false]);
  });

  it('keeps `1` and `"1"` two choices', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    const options = [
      { label: 'Number', value: 1 },
      { label: 'Text', value: '1' }
    ];
    const props = $state<SelectProps<string | number | boolean>>({ options, onValueChange });
    renderSelect(props);
    await user.click(trigger());
    await user.click(option('Text'));
    expect(onValueChange).toHaveBeenCalledExactlyOnceWith('1');
    await user.click(trigger());
    expect(selected()).toEqual([false, true]);

    const [number, text] = screen.getAllByRole('option');
    props.options = options.toReversed();
    flushSync();
    expect(option('Text')).toBe(text);
    expect(option('Number')).toBe(number);
    expect(warn).not.toHaveBeenCalled();
  });

  it('keeps the rows on screen when the list reorders, repeated values or not', () => {
    const [berlin, paris, hamburg] = SHARED;
    const spain = { label: 'Madrid', value: 'es' };
    const props = $state<SelectProps<string | number | boolean>>({
      options: [berlin, paris, spain, hamburg],
      open: true
    });
    renderSelect(props);
    const before = new Map(screen.getAllByRole('option').map((o) => [o.textContent?.trim(), o]));

    props.options = [spain, berlin, hamburg, paris];
    flushSync();
    expect(texts()).toEqual(['Madrid', 'Berlin', 'Hamburg', 'Paris']);
    for (const [label, row] of before) expect(option(label ?? '')).toBe(row);

    // One of the pair goes; the row that stays says what its option says.
    props.options = [spain, hamburg, paris];
    flushSync();
    expect(texts()).toEqual(['Madrid', 'Hamburg', 'Paris']);
    expect(option('Paris')).toBe(before.get('Paris'));
  });

  it('warns about one value under two labels, once per set of values', () => {
    const props = $state<SelectProps<string | number | boolean>>({ options: SHARED });
    renderSelect(props);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('["de"]');

    props.options = SHARED.map((o) => ({ ...o }));
    flushSync();
    expect(warn).toHaveBeenCalledTimes(1);

    props.options = [...SHARED, { label: 'Lyon', value: 'fr' }];
    flushSync();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(warn.mock.calls[1][0]).toContain('["de","fr"]');
  });

  it('names values that JSON cannot write', () => {
    const twice = (value: unknown) =>
      ['One', 'Uno'].map((label) => ({ label, value: value as number }));
    renderSelect({ options: [...twice(1n), ...twice(Number.NaN)] });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('["1","NaN"]');
  });

  it('keeps the row of an option when another group lists it too', () => {
    const group = (label: string, options: typeof SHARED) => ({ label, options });
    const [berlin, paris] = SHARED;
    const props = $state<SelectProps<string | number | boolean>>({
      groups: [group('Recent', [paris]), group('All', [berlin, paris])],
      open: true
    });
    renderSelect(props);
    const all = screen.getAllByRole('option').slice(1);

    props.groups = [group('Recent', [berlin, paris]), group('All', [berlin, paris])];
    flushSync();
    const [, , ...now] = screen.getAllByRole('option');
    expect(now).toHaveLength(2);
    expect(now[0]).toBe(all[0]);
    expect(now[1]).toBe(all[1]);
  });

  it('does not warn about one option listed in two groups', () => {
    renderSelect({
      groups: [
        { label: 'Recent', options: [{ label: 'France', value: 'fr' }] },
        { label: 'All', options: OPTIONS }
      ]
    });
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('Select (scroll into view)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const spyScroll = () => vi.spyOn(Element.prototype, 'scrollIntoView');

  it('scrolls the row a key moves the cursor to, and nothing while closed', async () => {
    const user = userEvent.setup();
    const scroll = spyScroll();
    renderSelect({ options: OPTIONS });

    trigger().focus();
    await user.keyboard('{End}');
    expect(expanded()).toBe('false');
    // Pointer-open with nothing selected places no cursor, so nothing to scroll to.
    await user.click(trigger());
    expect(scroll).not.toHaveBeenCalled();

    await user.keyboard('{ArrowDown}');
    expect(scroll.mock.contexts.at(-1)).toBe(option('Germany'));
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });

    await user.keyboard('{End}');
    expect(scroll.mock.contexts.at(-1)).toBe(option('Spain'));
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });

    const calls = scroll.mock.calls.length;
    await user.keyboard('{Escape}');
    expect(expanded()).toBe('false');
    expect(scroll).toHaveBeenCalledTimes(calls);
  });

  it('scrolls the selected row into view when the listbox opens on it', async () => {
    const user = userEvent.setup();
    const scroll = spyScroll();
    renderSelect({ options: OPTIONS, value: 'es' });

    await user.click(trigger());
    expect(scroll.mock.contexts.at(-1)).toBe(option('Spain'));
    expect(scroll).toHaveBeenLastCalledWith({ block: 'nearest' });
  });

  it('does not scroll for a hover, and scrolls again for the next key', async () => {
    const user = userEvent.setup();
    const scroll = spyScroll();
    renderSelect({ options: OPTIONS });

    await user.click(trigger());
    await user.hover(option('France'));
    expect(trigger().getAttribute('aria-activedescendant')).toBe(option('France').id);
    expect(scroll).not.toHaveBeenCalled();

    await user.keyboard('{ArrowDown}');
    expect(scroll.mock.contexts.at(-1)).toBe(option('Spain'));
  });
});

// Orphan dev-warn dedup — mirrors Combobox. Both warn sites live in the
// `selectedOptions` $derived.by whose deps include the `options` reference, so
// a parent re-render passing a fresh `options` array (the common
// `options={items.map(…)}` idiom) used to re-fire the warn per recompute. The
// warned-values Set (deliberately outside the reactive graph) makes it exactly
// one warn per orphan value per instance. The `$state` proxy is handed to
// `mount` unspread so prop mutations reach the component (the Collapsible
// controlled-contract pattern).
describe('Select (orphan warn dedup)', () => {
  function mountSelect(props: SelectProps<string | number | boolean>) {
    const instance = mount(Select, { target: document.body, props });
    dispose = () => unmount(instance);
    flushSync();
  }

  it('multi mode: warns once per orphan value, not per re-render with a fresh options array', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // Typed as the multi arm (not the SelectProps union): TS types property
    // WRITES on a union as the intersection of the arms' property types, which
    // for `value` ((T | null) & T[]) nothing satisfies.
    const props = $state<SelectMultipleProps<string | number | boolean>>({
      options: [...OPTIONS],
      multiple: true,
      value: ['ghost']
    });
    mountSelect(props);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('ghost');

    // Fresh array reference (same content) invalidates the derived — the warn
    // must not re-fire for the same orphan.
    props.options = [...OPTIONS];
    flushSync();
    expect(warn).toHaveBeenCalledTimes(1);

    // A different orphan still warns (per-value dedup, not a one-shot latch).
    props.value = ['ghost', 'phantom'];
    flushSync();
    expect(warn).toHaveBeenCalledTimes(2);
    expect(String(warn.mock.calls[1][0])).toContain('phantom');
    warn.mockRestore();
  });

  it('single mode: warns once for an orphan bound value across fresh options arrays', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const props = $state<SelectProps<string | number | boolean>>({
      options: [...OPTIONS],
      value: 'ghost'
    });
    mountSelect(props);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('ghost');

    props.options = [...OPTIONS];
    flushSync();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});

// ── required: aria-required + native constraint validation (#206) ──────────────
// `required` used to draw the label asterisk and nothing else — the trigger
// carried no aria-required, and the `type="hidden"` form bridge is barred from
// constraint validation, so an empty required Select submitted straight
// through. Now the trigger exposes aria-required, and while the field is empty
// an invisible required sentinel input (no `name` — never part of the payload)
// participates in the form's validation in the hidden bridge's place, matching
// a native required <select> in both modes.
describe('Select (required)', () => {
  function renderInForm(props: SelectProps<string | number | boolean>) {
    const form = document.createElement('form');
    document.body.appendChild(form);
    const instance = mount(Select, { target: form, props });
    dispose = () => unmount(instance);
    flushSync();
    return form;
  }

  it('exposes aria-required on the trigger only while required is set', () => {
    renderSelect({ options: OPTIONS, required: true });
    expect(trigger().getAttribute('aria-required')).toBe('true');

    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();

    renderSelect({ options: OPTIONS });
    expect(trigger().hasAttribute('aria-required')).toBe(false);
  });

  it('blocks an empty native submit and passes once a value is selected (single)', async () => {
    const user = userEvent.setup();
    const form = renderInForm({ options: OPTIONS, name: 'country', required: true });

    // Empty: the sentinel participates in constraint validation and fails it.
    const sentinel = form.querySelector<HTMLInputElement>('input[required]');
    expect(sentinel).toBeTruthy();
    // The sentinel must never contribute a payload entry of its own.
    expect(sentinel?.hasAttribute('name')).toBe(false);
    expect(form.checkValidity()).toBe(false);

    await user.click(trigger());
    await user.click(option('Germany'));

    // Selected: sentinel unmounts, the hidden bridge carries the value, form passes.
    expect(form.querySelector('input[required]')).toBeNull();
    expect(form.querySelector<HTMLInputElement>('input[name="country"]')?.value).toBe('de');
    expect(form.checkValidity()).toBe(true);
  });

  it('blocks an empty native submit in multi mode until an option is ticked', async () => {
    const user = userEvent.setup();
    const form = renderInForm({
      options: OPTIONS,
      multiple: true,
      name: 'countries',
      required: true
    });

    expect(form.checkValidity()).toBe(false);

    await user.click(trigger());
    await user.click(option('France'));

    expect(form.checkValidity()).toBe(true);
    expect(form.querySelector<HTMLInputElement>('input[name="countries"]')?.value).toBe('fr');
  });

  it('forwards a validation focus on the sentinel to the trigger, and exempts disabled fields', () => {
    const form = renderInForm({ options: OPTIONS, name: 'country', required: true });

    // The browser focuses the invalid control on a blocked submit — that focus
    // must land on the visible trigger, not on the invisible input.
    form.querySelector<HTMLInputElement>('input[required]')?.focus();
    flushSync();
    expect(document.activeElement).toBe(trigger());

    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();

    // Disabled: barred from constraint validation like any native disabled control.
    const disabledForm = renderInForm({
      options: OPTIONS,
      name: 'country',
      required: true,
      disabled: true
    });
    expect(disabledForm.querySelector('input[required]')).toBeNull();
    expect(disabledForm.checkValidity()).toBe(true);
  });
});

// A facet option carries its count, and the count is the thing that says
// whether the click is worth it — so `hint` renders inside the option's text
// content (accessible name "Noir 24"), never as `aria-hidden` decoration.
describe('Select (option hints)', () => {
  const HINTED = [
    { label: 'Noir', value: 'noir', hint: '24' },
    { label: 'Comedy', value: 'comedy' }
  ];

  // Located by text, not by class, so the class assertions below are the only
  // place this suite couples to the styling.
  const hintIn = (opt: HTMLElement, text: string) =>
    [...opt.querySelectorAll('span')].find((el) => el.textContent === text);
  const flat = (el: HTMLElement) => el.textContent?.replace(/\s+/g, ' ').trim();

  it('puts the hint in the option text content, after the label', async () => {
    const user = userEvent.setup();
    renderSelect({ options: HINTED });

    await user.click(trigger());
    const opt = option('Noir 24');
    expect(flat(opt)).toBe('Noir 24');
    const hint = hintIn(opt, '24');
    expect(hint).toBeTruthy();
    // Inside the accessible name — an aria-hidden hint drops the count.
    expect(hint?.hasAttribute('aria-hidden')).toBe(false);
    const children = [...opt.children];
    expect(children.indexOf(hint as Element)).toBeGreaterThan(
      children.indexOf(hintIn(opt, 'Noir') as Element)
    );
  });

  it('styles the hint from the optionHint slot and merges slotClasses.optionHint', async () => {
    const user = userEvent.setup();
    renderSelect({ options: HINTED });
    await user.click(trigger());
    expect(hintIn(option('Noir 24'), '24')?.getAttribute('class')).toBe(
      selectVariants({}).optionHint()
    );

    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();

    renderSelect({ options: HINTED, slotClasses: { optionHint: 'font-mono' } });
    await user.click(trigger());
    const cls = hintIn(option('Noir 24'), '24')?.getAttribute('class') ?? '';
    expect(cls).toContain('font-mono');
    expect(cls).toContain('tabular-nums');
  });

  it('renders no hint element for an option without one', async () => {
    const user = userEvent.setup();
    renderSelect({ options: HINTED });

    await user.click(trigger());
    const opt = option('Comedy');
    expect(flat(opt)).toBe('Comedy');
    expect(opt.querySelector('.tabular-nums')).toBeNull();
  });

  it('keeps the hint trailing while the checkbox indicator leads (multi)', async () => {
    const user = userEvent.setup();
    renderSelect({ options: HINTED, multiple: true });

    await user.click(trigger());
    const opt = option('Noir 24');
    // The checkbox is aria-hidden, so the name is unchanged; the hint is still last.
    expect(flat(opt)).toBe('Noir 24');
    expect(opt.lastElementChild).toBe(hintIn(opt, '24'));
  });

  it('renders the hint on grouped options too', async () => {
    const user = userEvent.setup();
    renderSelect({ groups: [{ label: 'Genre', options: HINTED }] });

    await user.click(trigger());
    expect(flat(option('Noir 24'))).toBe('Noir 24');
  });

  it('draws no hint when customItem owns the row', async () => {
    const user = userEvent.setup();
    renderSelect({
      options: HINTED,
      customItem: createRawSnippet<[SelectOption<string | number | boolean>, boolean, () => void]>(
        () => ({ render: () => '<span>own row</span>' })
      )
    });

    await user.click(trigger());
    const opt = screen.getAllByRole('option')[0];
    expect(flat(opt)).toBe('own row');
    expect(opt.querySelector('.tabular-nums')).toBeNull();
  });
});

describe('Select · nullOption is a chosen empty value, not an absent one', () => {
  // `nullOption` documents itself as "When `value` is `null`, the trigger
  // displays this label instead of the placeholder" (index.ts). It did not:
  // `selectedOptions` returned `[]` for a null value before ever consulting
  // `allOptions`, where the null option lives, so the trigger fell through to
  // the hardcoded placeholder — on mount and after picking the null row alike.
  const NULL_LABEL = 'All strands';
  const triggerText = () => trigger().textContent?.replace(/\s+/g, ' ').trim();

  it('reads the nullOption label on the trigger when value is null', () => {
    renderSelect({
      options: OPTIONS,
      nullOption: NULL_LABEL,
      value: null,
      placeholder: 'Pick one'
    });

    expect(triggerText()).toBe(NULL_LABEL);
  });

  it('reads the nullOption label after picking the null row from a set value', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({
      options: OPTIONS,
      nullOption: NULL_LABEL,
      value: 'de',
      placeholder: 'Pick one',
      onValueChange
    });

    expect(triggerText()).toBe('Germany');

    await user.click(trigger());
    await user.click(option(NULL_LABEL));
    flushSync();

    expect(onValueChange).toHaveBeenCalledWith(null);
    expect(triggerText()).toBe(NULL_LABEL);
  });

  it('keeps the placeholder for a null value with no nullOption', () => {
    renderSelect({ options: OPTIONS, value: null, placeholder: 'Pick one' });

    expect(triggerText()).toBe('Pick one');
  });

  it('keeps the placeholder where groups own the option list', () => {
    // `nullOption` is documented as ignored under `groups`, and no null row is
    // rendered there — so the trigger must not name one either.
    renderSelect({
      groups: [{ label: 'Europe', options: OPTIONS }],
      nullOption: NULL_LABEL,
      value: null,
      placeholder: 'Pick one'
    });

    expect(triggerText()).toBe('Pick one');
  });

  it('still counts a null value as no selection for required and clearable', async () => {
    // "All strands" is an answer about the filter, not a value: a required
    // field is still empty, and there is nothing for a clear button to clear.
    const user = userEvent.setup();
    renderSelect({
      options: OPTIONS,
      nullOption: NULL_LABEL,
      value: null,
      clearable: true,
      required: true,
      name: 'strand'
    });

    expect(triggerText()).toBe(NULL_LABEL);
    expect(screen.queryByRole('button', { name: /clear/i })).toBeNull();
    // The constraint-validation sentinel, not the hidden value-carrier: the
    // carrier renders whenever `name` is set, so `input[name]` would stay green
    // with `required` dropped from the guard. `input[required]` is the one that
    // blocks an empty submit, and it renders only while the field is empty.
    expect(document.querySelector('input[required]')).toBeTruthy();

    await user.click(trigger());
    await user.click(option('Germany'));
    flushSync();

    expect(triggerText()).toBe('Germany');
    expect(document.querySelector('input[required]')).toBeNull();
  });
});

const activeOption = () => {
  const id = trigger().getAttribute('aria-activedescendant');
  return id === null ? null : (document.getElementById(id)?.textContent?.trim() ?? 'MISSING');
};

describe('Select (focus)', () => {
  // Safari gives a clicked button no focus. jsdom does, so the test takes the
  // click alone, without the press that would move the focus here.
  it('takes the focus on a click, so that the keys work after it', async () => {
    const user = userEvent.setup();
    renderSelect({ options: OPTIONS });
    trigger().click();
    flushSync();
    expect(document.activeElement).toBe(trigger());
    await user.keyboard('{ArrowDown}');
    expect(activeOption()).toBe('Germany');
  });

  // Safari takes the focus off a focused button that is pressed, jsdom does not:
  // what is left to see here is that the press is prevented.
  it.each([
    ['the default trigger', () => renderSelect({ options: OPTIONS })],
    ['a custom one', () => renderTrigger('button')]
  ])('prevents the press on %s that has the focus, and not without', (_, render) => {
    render();
    const press = () => {
      const event = new MouseEvent('pointerdown', { bubbles: true, cancelable: true });
      trigger().dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(press()).toBe(false);
    trigger().focus();
    expect(press()).toBe(true);
  });

  it('keeps the focus on the trigger through picks in multi mode', async () => {
    const user = userEvent.setup();
    const focusout = vi.fn();
    renderSelect({ options: OPTIONS, multiple: true, onfocusout: focusout });
    await user.click(trigger());
    await user.click(option('France'));
    await user.click(option('Spain'));
    expect(document.activeElement).toBe(trigger());
    expect(focusout).not.toHaveBeenCalled();

    await user.keyboard('{Escape}');
    expect(expanded()).toBe('false');
  });

  it('goes on from a row that was clicked under a pointer that had not moved', async () => {
    const user = userEvent.setup();
    renderSelect({ options: OPTIONS, multiple: true });
    trigger().focus();
    await user.keyboard('s');
    expect(activeOption()).toBe('Spain');
    // `user.click()` would move the pointer first.
    option('France').click();
    flushSync();
    expect(activeOption()).toBe('France');
    expect(option('France').getAttribute('aria-selected')).toBe('true');
    await user.keyboard('{Enter}');
    expect(option('France').getAttribute('aria-selected')).toBe('false');
  });

  /** Each row holds a text field, as a list with editable entries would. */
  const withField = createRawSnippet<[SelectOption<string | number | boolean>]>((row) => ({
    render: () => `<span>${row().label}<input aria-label="Note ${row().label}"></span>`
  }));

  it('lets a field in the list take the focus and what is typed', async () => {
    const user = userEvent.setup();
    renderSelect({ options: OPTIONS, closeOnSelect: false, customItem: withField as never });
    await user.click(trigger());
    const field = screen.getByLabelText('Note France') as HTMLInputElement;
    await user.click(field);
    await user.keyboard('g s');
    expect(document.activeElement).toBe(field);
    expect(field.value).toBe('g s');
  });

  it('closes the list alone on Escape in such a field, and once the focus moves on', async () => {
    const user = userEvent.setup();
    const outside = document.createElement('button');
    document.body.append(outside);
    renderSelect({ options: OPTIONS, closeOnSelect: false, customItem: withField as never });
    const reached = vi.fn();
    const listen = (event: KeyboardEvent) => reached(event.key, event.defaultPrevented);
    document.addEventListener('keydown', listen);

    await user.click(trigger());
    await user.click(screen.getByLabelText('Note France'));
    await user.keyboard('{Escape}');
    document.removeEventListener('keydown', listen);
    expect(expanded()).toBe('false');
    expect(document.activeElement).toBe(trigger());
    // How the surfaces around it tell that the key is taken.
    expect(reached.mock.calls).toEqual([['Escape', true]]);

    await user.click(trigger());
    await user.click(screen.getByLabelText('Note France'));
    outside.focus();
    await tick();
    expect(expanded()).toBe('false');
  });
});

describe('Select (typing a label)', () => {
  const CITIES = [
    { label: 'Madrid', value: 'mad' },
    { label: 'Milan', value: 'mil' },
    { label: 'Mostar', value: 'mos', disabled: true },
    { label: 'Munich', value: 'muc' },
    { label: 'New Orleans', value: 'msy' },
    { label: 'Zurich', value: 'zrh' }
  ];

  it('opens a closed list on the match and picks nothing', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ options: CITIES, onValueChange });
    trigger().focus();
    await user.keyboard('z');
    expect(expanded()).toBe('true');
    expect(activeOption()).toBe('Zurich');
    expect(onValueChange).not.toHaveBeenCalled();

    await user.keyboard('{Enter}');
    expect(onValueChange.mock.calls).toEqual([['zrh']]);
  });

  it('goes on from the selected option, skips a disabled one, and wraps', async () => {
    const user = userEvent.setup();
    renderSelect({ options: CITIES, value: 'mad' });
    trigger().focus();
    const landed: (string | null)[] = [];
    for (const key of 'mmm') {
      await user.keyboard(key);
      landed.push(activeOption());
    }
    expect(landed).toEqual(['Milan', 'Munich', 'Madrid']);
  });

  it('takes a space as a letter while a search runs, and as a pick otherwise', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ options: CITIES, onValueChange });
    trigger().focus();
    await user.keyboard('new o');
    expect(activeOption()).toBe('New Orleans');
    expect(onValueChange).not.toHaveBeenCalled();

    // Moving the cursor ends the search.
    await user.keyboard('{ArrowUp} ');
    expect(onValueChange.mock.calls).toEqual([['muc']]);
  });

  it.each<[string, SelectProps<string | number | boolean>]>([
    ['a flat list', { options: CITIES }],
    ['groups', { groups: [{ label: 'Cities', options: CITIES }] }]
  ])('is not undone in %s by a row that comes to lie under the pointer', async (_, props) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderSelect({ ...props, onValueChange } as SelectProps<string | number | boolean>);
    trigger().focus();
    await user.keyboard('z');
    // All that Chromium and Firefox send then.
    option('Milan').dispatchEvent(new MouseEvent('mouseenter'));
    flushSync();
    expect(activeOption()).toBe('Zurich');

    await user.hover(option('Milan'));
    expect(activeOption()).toBe('Milan');
    await user.keyboard('z{Enter}');
    expect(onValueChange.mock.calls).toEqual([['zrh']]);
  });

  it('leaves a closed list closed when nothing matches', async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    renderSelect({ options: CITIES, onOpenChange });
    trigger().focus();
    await user.keyboard('x');
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('stays where it is when nothing matches', async () => {
    const user = userEvent.setup();
    renderSelect({ options: CITIES, value: 'mil' });
    trigger().focus();
    await user.keyboard('{ArrowDown}x');
    expect(activeOption()).toBe('Milan');
  });

  it('leaves shortcuts alone, and a disabled Select closed', async () => {
    const user = userEvent.setup();
    renderSelect({ options: CITIES });
    trigger().focus();
    for (const chord of ['{Control>}m{/Control}', '{Meta>}m{/Meta}', '{Alt>}m{/Alt}']) {
      await user.keyboard(chord);
    }
    expect(expanded()).toBe('false');
  });

  // Next to a grid or a page with single-letter shortcuts of its own.
  it('marks the key as handled', () => {
    renderSelect({ options: CITIES });
    const key = new KeyboardEvent('keydown', { key: 'm', bubbles: true, cancelable: true });
    trigger().dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
  });
});

describe('Select (customTrigger)', () => {
  it('opens and closes by click, and by Enter, Space and the arrows', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderTrigger('button');
    await user.click(trigger());
    expect(expanded()).toBe('true');
    expect(document.activeElement).toBe(trigger());
    await user.click(trigger());
    expect(expanded()).toBe('false');
    for (const key of ['{Enter}', ' ', '{ArrowDown}', '{ArrowUp}']) {
      await user.keyboard(key);
      expect(expanded()).toBe('true');
      expect(activeOption()).toBe('Germany');
      await user.keyboard('{Escape}');
      expect(expanded()).toBe('false');
    }
    expect(onOpenChange.mock.calls.map(([next]) => next)).toEqual(
      Array.from({ length: 10 }, (_, i) => i % 2 === 0)
    );
  });

  it('does not undo the toggle of a trigger that drives `open` itself', async () => {
    const user = userEvent.setup();
    renderTrigger('own-toggle');
    await user.click(trigger());
    expect(expanded()).toBe('true');
    await user.keyboard('{ArrowDown}');
    expect(activeOption()).toBe('Germany');
    await user.click(trigger());
    expect(expanded()).toBe('false');
    await user.keyboard('{Enter}');
    expect(expanded()).toBe('true');
  });

  it('describes the control the consumer drew, and leaves the wrapper alone', async () => {
    const user = userEvent.setup();
    renderTrigger('button', { helper: 'Pick some', error: undefined, required: true });
    const control = screen.getByRole('combobox', { name: 'Tags 0' });
    expect(control.tagName).toBe('BUTTON');
    expect(control.getAttribute('aria-haspopup')).toBe('listbox');
    expect(control.getAttribute('aria-required')).toBe('true');
    expect(control.getAttribute('aria-expanded')).toBe('false');
    // Its own description stays, ahead of the field's.
    const descriptions = control.getAttribute('aria-describedby')?.split(' ') ?? [];
    expect(descriptions[0]).toBe('tip');
    expect(document.getElementById(descriptions[1])?.textContent).toContain('Pick some');
    expect(control.parentElement?.getAttributeNames().sort()).toEqual(['class']);

    await user.click(control);
    const listbox = document.getElementById(control.getAttribute('aria-controls') ?? '');
    expect(listbox?.getAttribute('role')).toBe('listbox');
    await user.click(option('France'));
    // The name follows the text of the control.
    expect(await screen.findByRole('combobox', { name: 'Tags 1' })).toBe(control);
  });

  it('is named by the visible label, else by `aria-label`, else by its own', () => {
    renderTrigger('button', { label: 'Labels' });
    expect(screen.getByRole('combobox', { name: 'Labels' })).toBeTruthy();
    dispose?.();
    renderTrigger('button', { 'aria-label': 'Filter by tag' });
    expect(screen.getByRole('combobox', { name: 'Filter by tag' })).toBeTruthy();
    dispose?.();
    renderTrigger('library-button', { 'aria-label': 'Filter by tag' });
    expect(screen.getByRole('combobox', { name: 'Tags' })).toBeTruthy();
  });

  it('leaves a second control its own click and its own keys', async () => {
    const user = userEvent.setup();
    renderTrigger('with-clear', { closeOnSelect: true });
    const clear = screen.getByRole('button', { name: 'Clear' });
    await user.click(trigger());
    await user.click(option('Germany'));
    expect(trigger().textContent).toBe('Tags 1');

    // The second time there is nothing left to clear.
    for (let i = 0; i < 2; i++) {
      await user.click(clear);
      expect(trigger().textContent).toBe('Tags 0');
      expect(expanded()).toBe('false');
    }

    clear.focus();
    await user.keyboard('{Enter}');
    expect(expanded()).toBe('false');
    clear.focus();
    await user.keyboard('{ArrowDown}');
    expect(expanded()).toBe('true');
    expect(document.activeElement).toBe(trigger());
  });

  // Beside the trigger, and drawn into it.
  it.each(['with-info', 'around-info'] as const)(
    'does not open from another control (%s)',
    async (kind) => {
      const user = userEvent.setup();
      const { onOpenChange } = renderTrigger(kind);
      const info = screen.getByRole('button', { name: 'About' });
      await user.click(info);
      expect(onOpenChange).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(info);

      await user.click(trigger());
      expect(expanded()).toBe('true');
    }
  );

  it('does not open for a click that took a value out of the bound array', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderTrigger('with-remove', { closeOnSelect: true });
    await user.click(trigger());
    await user.click(option('Germany'));
    onOpenChange.mockClear();

    await user.click(screen.getByText('x'));
    expect(trigger().textContent).toContain('Tags 0');
    expect(onOpenChange).not.toHaveBeenCalled();
    // Nothing left to take out, so this is a click on the trigger like any other.
    await user.click(screen.getByText('x'));
    expect(onOpenChange.mock.calls).toEqual([[true]]);
  });

  it('adds each description once, whoever else writes the list on', async () => {
    const { props } = renderTrigger('button', { helper: 'Pick some' });
    const control = trigger();
    const described = async () => {
      await tick();
      flushSync();
      return (control.getAttribute('aria-describedby') ?? '')
        .split(' ')
        .map((id) => document.getElementById(id)?.textContent?.trim() ?? id);
    };
    expect(await described()).toEqual(['tip', 'Pick some']);

    // A tooltip that adds its id to what it finds.
    control.setAttribute('aria-describedby', `${control.getAttribute('aria-describedby')} other`);
    expect(await described()).toEqual(['tip', 'Pick some', 'other']);
    props.error = 'Wrong';
    flushSync();
    expect(await described()).toEqual(['tip', 'other', 'Wrong']);

    // It takes the id back out.
    control.setAttribute(
      'aria-describedby',
      (control.getAttribute('aria-describedby') ?? '').replace('other ', '')
    );
    expect(await described()).toEqual(['tip', 'Wrong']);
    props.error = props.helper = undefined;
    flushSync();
    expect(await described()).toEqual(['tip']);
  });

  it('stands in itself for a trigger without a control', async () => {
    const user = userEvent.setup();
    renderTrigger('text');
    await user.tab();
    expect(document.activeElement).toBe(trigger());
    expect(trigger().textContent?.trim()).toBe('Tags 0');
    await user.click(screen.getByText('Tags 0'));
    expect(expanded()).toBe('true');
  });

  it('leaves the text to a field that is the trigger', async () => {
    const user = userEvent.setup();
    renderTrigger('input');
    trigger().focus();
    await user.keyboard('a b');
    expect((trigger() as HTMLInputElement).value).toBe('a b');
  });

  it('stays closed and out of the tab order while disabled', async () => {
    const user = userEvent.setup();
    renderTrigger('text', { disabled: true });
    await user.tab();
    expect(document.activeElement).toBe(document.body);
    await user.click(screen.getByText('Tags 0'));
    expect(expanded()).toBe('false');
    expect(trigger().getAttribute('aria-disabled')).toBe('true');
  });

  // Button spreads its attributes and sets `role` from them, so it takes the
  // role off again whenever it renders.
  it('keeps its attributes through a render of the control', async () => {
    const { props } = renderTrigger('library-button');
    const control = trigger();
    props.active = true;
    flushSync();
    await tick();
    expect(control.getAttribute('role')).toBe('combobox');
    expect(control.hasAttribute('aria-pressed')).toBe(false);
  });

  it('moves over to a control that replaces another one', async () => {
    const user = userEvent.setup();
    renderTrigger('swap');
    await user.click(screen.getByRole('combobox', { name: 'Open tags' }));
    await tick();
    flushSync();
    const close = screen.getByRole('combobox', { name: 'Close tags' });
    expect(close.getAttribute('aria-expanded')).toBe('true');
    // The keys are handled there, Escape ahead of a dialog around it.
    expect(document.activeElement).toBe(close);

    await user.keyboard('{Escape}');
    await tick();
    flushSync();
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Open tags' }));
  });

  describe('with one control per width', () => {
    // jsdom has no layout to tell which of them shows.
    beforeEach(() => {
      Element.prototype.checkVisibility = function (this: Element) {
        return !this.hasAttribute('hidden');
      };
    });
    afterEach(() => {
      Reflect.deleteProperty(Element.prototype, 'checkVisibility');
    });

    const wide = () => screen.getByText('Wide');
    const narrow = () => screen.getByText('Narrow');

    async function turnNarrow(props: HarnessProps) {
      props.narrow = true;
      flushSync();
      await tick();
      flushSync();
    }

    it('is the one that shows, and leaves the other as the consumer drew it', async () => {
      const { props } = renderTrigger('two-widths', { helper: 'Pick some' });
      expect(trigger()).toBe(wide());
      const drawn = ['aria-describedby', 'hidden', 'id', 'type'];

      await turnNarrow(props);
      expect(trigger()).toBe(narrow());
      expect(wide().getAttributeNames().sort()).toEqual(drawn);
      expect(wide().getAttribute('aria-describedby')).toBe('tip');
      expect(wide().id).toBe('wide');
      expect(narrow().getAttribute('aria-describedby')).not.toContain('tip');
    });

    it('hands the focus on, but only from a control that has it', async () => {
      const first = renderTrigger('two-widths');
      wide().focus();
      await turnNarrow(first.props);
      expect(document.activeElement).toBe(narrow());
      dispose?.();

      const second = renderTrigger('two-widths');
      wide().focus();
      wide().blur();
      await tick();
      await turnNarrow(second.props);
      expect(trigger()).toBe(narrow());
      expect(document.activeElement).toBe(document.body);
    });

    it('hands the focus on from a control that an outro has made inert', async () => {
      const { props } = renderTrigger('two-widths');
      wide().focus();
      // jsdom moves the focus for neither, a browser does.
      wide().setAttribute('inert', '');
      wide().blur();
      await tick();
      await turnNarrow(props);
      expect(document.activeElement).toBe(narrow());
    });

    it('leaves the focus alone once the user has been in another field', async () => {
      const { props } = renderTrigger('two-widths');
      const other = document.body.appendChild(document.createElement('input'));
      wide().focus();
      wide().setAttribute('hidden', '');
      wide().blur();
      await tick();
      other.focus();
      other.blur();
      wide().removeAttribute('hidden');
      await tick();
      await turnNarrow(props);
      other.remove();
      expect(trigger()).toBe(narrow());
      expect(document.activeElement).toBe(document.body);
    });
  });
});

describe('Select (autofocus)', () => {
  it.each([
    ['its trigger', undefined],
    [
      'the control of a customTrigger',
      createRawSnippet(() => ({ render: () => '<button>Pick</button>' }))
    ]
  ])(
    'is on %s, where the browser and a Dialog look for it, and opens no list',
    async (_, customTrigger) => {
      renderSelect({
        options: [{ label: 'Apple', value: 'a' }],
        label: 'Fruit',
        autofocus: true,
        customTrigger
      });
      await tick();
      expect(document.querySelectorAll('[autofocus]')).toHaveLength(1);
      expect(trigger().matches('[autofocus]')).toBe(true);
      expect(document.activeElement).toBe(trigger());
      expect(expanded()).toBe('false');
    }
  );

  it('is not on the control of a customTrigger while disabled, which `aria-disabled` lets focus', async () => {
    const props = $state<SelectProps>({
      options: [{ label: 'Apple', value: 'a' }],
      label: 'Fruit',
      autofocus: true,
      disabled: true,
      customTrigger: createRawSnippet(() => ({ render: () => '<button>Pick</button>' }))
    });
    renderSelect(props as SelectProps<string | number | boolean>);
    await tick();
    expect(document.activeElement).toBe(document.body);
    expect(document.querySelector('[autofocus]')).toBeNull();
    props.disabled = false;
    await tick();
    expect(trigger().matches('[autofocus]')).toBe(true);
    expect(document.activeElement).toBe(document.body);
  });

  // A Popover goes to it in the same flush, by the browser's own steps. That it
  // does is asserted in e2e/composite-keyboard.spec.ts.
  it('is on the control of a customTrigger before the effects around it run', () => {
    const wrapper = document.createElement('div');
    document.body.append(wrapper);
    let marked: boolean | undefined;
    const cleanup = $effect.root(() => {
      const instance = mount(Select, {
        target: wrapper,
        props: {
          options: [{ label: 'Apple', value: 'a' }],
          label: 'Fruit',
          autofocus: true,
          customTrigger: createRawSnippet(() => ({ render: () => '<button>Pick</button>' }))
        }
      });
      $effect(() => {
        marked = wrapper.querySelector('button')?.hasAttribute('autofocus');
      });
      return () => unmount(instance);
    });
    flushSync();
    expect(marked).toBe(true);
    cleanup();
  });
});
