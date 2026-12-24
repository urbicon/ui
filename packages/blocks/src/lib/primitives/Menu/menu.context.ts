import { createContext } from 'svelte';
import { createOptionalContext } from '#lib/utils/optional-context.js';
import type { ButtonVariants } from '../Button/button.variants';
import type { MenuDividerItem, MenuItemType, MenuSectionHeader } from './index';
import type { MenuSlots, MenuVariants } from './menu.variants';

/**
 * Registration entry for a declarative MenuItem.
 * Used internally to support sub-menu nesting bookkeeping.
 */
export type MenuRegistryItem = {
  id: string;
  label?: string;
  disabled?: boolean;
  parentId?: string | null;
  /**
   * The item's checked state at registration (`undefined` = plain action
   * item). Feeds the menu-wide check-gutter decision (`showCheckGutter`)
   * for declarative items, which Menu cannot inspect ahead of render.
   */
  checked?: boolean;
};

/**
 * Item-field resolvers, honoring the consumer's `getItem*` mappers. Exposed
 * on the context so MenuSubmenu's child pipeline resolves through the same
 * functions as Menu's top level — before this, the mappers silently ended at
 * the submenu boundary (children were read as plain `MenuObjectOption` casts).
 */
export type MenuItemResolvers = {
  label: (item: MenuItemType) => string;
  /** The item's own id; `undefined` without one. */
  id: (item: MenuItemType) => string | undefined;
  disabled: (item: MenuItemType) => boolean;
  icon: (item: MenuItemType) => unknown;
  class: (item: MenuItemType) => string | undefined;
  checked: (item: MenuItemType) => boolean | undefined;
  detail: (item: MenuItemType) => string | undefined;
  isSection: (item: MenuItemType) => item is MenuSectionHeader;
  isDivider: (item: MenuItemType) => item is MenuDividerItem;
  sectionLabel: (item: MenuSectionHeader) => string;
};

export type MenuContext = {
  /** Stable root id used to derive per-item DOM ids. */
  rootId: string;
  size: MenuVariants['itemSize'];
  intent: ButtonVariants['intent'];
  mint: import('#lib/mint/index.js').MintProp | undefined;
  disabled: boolean;
  unstyled?: boolean;
  // Keyed by the tv() config's own slot names so a new slot (e.g. `detail`)
  // cannot silently miss the context — the hand-copied union this replaced
  // could drift from menu.variants.ts without any error.
  slotClasses?: Partial<Record<MenuSlots, string>>;
  styles: ReturnType<typeof import('./menu.variants').menuVariants>;

  /**
   * Called by an item after its `onSelect` callback has fired. Closes the
   * menu and restores focus to the trigger unless `keepOpen` is true.
   *
   * The item's own `onSelect` callback is invoked by the item itself —
   * the context does not re-dispatch it. This avoids the double-dispatch
   * trap that an items-lookup pattern is prone to.
   */
  onItemActivated: (keepOpen?: boolean) => void;

  /** Moves focus to the first row or control inside `container` that takes it. */
  focusInto: (container: HTMLElement) => void;
  /** Moves focus from a submenu back to its row, or next to it if the row takes none. */
  focusOutOf: (submenu: HTMLElement, row: HTMLElement) => void;
  /** Called by an open submenu that is removed, with or without the focus in it. */
  submenuRemoved: () => void;
  /**
   * Whether a key pressed inside the panel is for the menu to act on: nothing
   * nearer has used it, and it was not typed into an input method, a layer
   * opened from inside the panel, or the open list of a native `<select>`.
   */
  takesKey: (event: KeyboardEvent) => boolean;

  /** Keyed per MenuSubmenu instance, not by its `id`, which may repeat. */
  isSubMenuOpen: (key: string) => boolean;
  toggleSubMenu: (key: string) => void;

  registerItem: (item: MenuRegistryItem) => void;
  unregisterItem: (id: string) => void;
  itemSizeForDepth: (depth: number) => 'sm' | 'md' | 'lg';

  /**
   * Menu-wide check-gutter signal: true while any registered item carries a
   * `checked` state. Declarative rows (and rows without an explicit
   * `checkGutter` prop) reserve the checkmark gutter from this, so verb rows
   * align with radio rows (platform menus reserve the gutter across rows).
   */
  showCheckGutter: boolean;

  /** Mapper-honoring field resolvers — see {@link MenuItemResolvers}. */
  resolvers: MenuItemResolvers;
};

const [getMenuContext, setMenuContext] = createContext<MenuContext>();

export { getMenuContext, setMenuContext };

// MenuParentId is *optional* — only MenuSubmenu sets it. Top-level
// MenuItems read it to determine nesting depth and parent for the
// registry. Using `createContext` (which throws `missing_context` when no
// provider is found) would crash every top-level MenuItem; use the
// optional variant so the getter returns `undefined` instead.
const [getMenuParentId, setMenuParentId] = createOptionalContext<string | null>();

export { getMenuParentId, setMenuParentId };
