<script lang="ts" generics="TItem extends MenuItemType = MenuItemType">
  import { flushSync, tick, untrack } from 'svelte';
  import { useBlocksI18n } from '#lib';
  import ChevronDownIconDefault from '#lib/icons/ChevronDownIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { isComposing } from '#lib/internal/composition.js';
  import { isField } from '#lib/internal/list-focus.js';
  import { isTabStop } from '#lib/internal/tab-stop.js';
  import { Button, type MenuVariants, menuVariants } from '#lib/primitives/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { enclosingReturnPath, returnFocus } from '#lib/utils/overlay.js';
  import { getTierContext } from '#lib/utils/tier-context.js';
  import { resolveClassChain } from '#lib/utils/variants.js';

  const ChevronDownIcon = resolveIcon('chevronDown', ChevronDownIconDefault);

  import Popover from '../Popover/Popover.svelte';
  import { popoverTriggerId } from '../Popover/popover.ids';
  import { popoverMotion } from '../Popover/popover.variants';
  import type {
    MenuDividerItem,
    MenuItemType,
    MenuObjectOption,
    MenuProps,
    MenuSectionHeader
  } from './index';
  import MenuDivider from './MenuDivider.svelte';
  import MenuItemComp from './MenuItem.svelte';
  import MenuSection from './MenuSection.svelte';
  import MenuSubmenu from './MenuSubmenu.svelte';
  import { type MenuContext, type MenuRegistryItem, setMenuContext } from './menu.context';
  import { groupMenuItems, isMenuDividerItem, type MenuGroupEntry } from './menu.grouping';

  const bt = useBlocksI18n();

  const theme = useThemeProps('Menu', () => preset);

  let {
    preset,
    items = [],
    placeholder = bt('menu.placeholder'),
    getItemLabel,
    getItemId,
    getItemDisabled,
    getItemChildren,
    getItemIcon,
    getItemClass,
    getItemChecked,
    getItemDetail,
    isSection: isSectionMapper,
    isDivider: isDividerMapper,
    getSectionLabel,
    disabled = false,
    loading = false,
    open = $bindable(false),
    onOpenChange,
    id: idProp,
    placement = 'bottom-start',
    syncWidth = true,
    usePortal = true,
    customTrigger,
    contextTrigger,
    customItem,
    customHeader,
    customFooter,
    variant = theme.variant ?? 'outlined',
    size = theme.size ?? 'md',
    itemSize: itemSizeProp = theme.itemSize,
    intent = theme.intent ?? 'neutral',
    tier,
    mint = 'none',
    chevronAnimation = theme.chevronAnimation ?? 'rotate',
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    children,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    ...restProps
  }: MenuProps<TItem> = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const propsId = $props.id();
  const rootId = $derived(idProp ?? `menu-${propsId}`);

  // Tier resolution: explicit prop wins, otherwise inherit from a wrapping
  // <Toolbar tier> / <ButtonGroup tier>, then the theme, otherwise `commit` —
  // Menu is an Action surface, matching `<Button>`'s default tier.
  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'commit');

  let rootRef = $state<HTMLElement>();
  // The element that had focus when the menu opened, normally the trigger.
  let opener: HTMLElement | null = null;
  let panelRef = $state<HTMLElement>();
  let rowsRef = $state<HTMLElement>();
  let openSubMenus = $state<Set<string>>(new Set());
  const childrenMode = $derived(!!children);
  const hasRows = $derived(childrenMode || items.length > 0);

  // The menu reads as its trigger does. A context menu has none.
  const popoverId = $derived(`${rootId}-panel`);
  const nameId = $derived(
    ariaLabelledby ?? (ariaLabel || contextTrigger ? undefined : popoverTriggerId(popoverId))
  );

  // ── Context-menu (right-click) anchoring ───────────────────────────────
  // A context menu has no trigger button — it opens at the cursor. Floating UI
  // anchors to an element, not a point, so a 0×0 fixed-position element is
  // parked at the click coordinates and handed to Popover as the trigger.
  let cursorAnchor = $state<HTMLElement>();
  let contextX = $state(0);
  let contextY = $state(0);

  async function handleContextMenu(event: MouseEvent) {
    if (disabled || loading) return;
    // Suppress the native browser menu and anchor ours at the cursor.
    event.preventDefault();
    contextX = event.clientX;
    contextY = event.clientY;
    // Re-open at the new spot even if it was already open elsewhere: close and
    // let Popover tear down (await tick) before reopening, so it re-reads the
    // moved anchor rect. A synchronous setOpen(false)+setOpen(true) batches into
    // no net change and would strand the menu at the previous cursor position.
    if (open) {
      setOpen(false);
      await tick();
    }
    setOpen(true);
  }

  // Map of declarative MenuItems by id — populated via the context's
  // `registerItem` / `unregisterItem` hooks. Used to debug + (in future)
  // power type-ahead search; the keyboard model itself walks DOM-focusable
  // descendants directly so it works in array-mode too.
  // biome-ignore lint/nursery/useSvelteReactiveClasses: nothing renders from it, and registerItem reads and writes it inside each MenuItem's effect
  const registryBuffer: Map<string, MenuRegistryItem> = new Map();

  // ── Item-shape mappers ─────────────────────────────────────────────────
  function isSectionItem(it: MenuItemType): it is MenuSectionHeader {
    if (isSectionMapper) return isSectionMapper(it);
    return typeof it === 'object' && it !== null && (it as MenuSectionHeader).type === 'section';
  }

  // Symmetric to `isSectionItem`: a consumer's own item type may legitimately
  // carry `type: 'divider'` as domain data, and without a mapper such a row
  // would silently render as a rule — the item and its `onSelect` lost, with
  // no error. The mapper is asked first, exactly like the section predicate.
  function isDividerItem(it: MenuItemType): it is MenuDividerItem {
    if (isDividerMapper) return isDividerMapper(it);
    return isMenuDividerItem(it);
  }

  function resolveSectionLabel(section: MenuSectionHeader): string {
    return getSectionLabel ? getSectionLabel(section) : section.label;
  }

  function resolveLabel(item: TItem): string {
    if (getItemLabel) return getItemLabel(item);
    if (typeof item === 'string') return item;
    if (typeof item === 'object' && item !== null) {
      return ((item as MenuObjectOption).label as string | undefined) ?? '';
    }
    return String(item);
  }

  // `undefined` for an item without an id: its row then generates one, as a
  // declarative <MenuItem> does. A position would repeat across levels — a
  // submenu's children count from 0 again — and two rows would share it.
  function resolveId(item: TItem): string | undefined {
    if (getItemId) return getItemId(item);
    if (typeof item === 'string') return item;
    if (typeof item === 'object' && item !== null) return (item as MenuObjectOption).id;
    return undefined;
  }

  function resolveDisabled(item: TItem): boolean {
    if (getItemDisabled) return getItemDisabled(item);
    if (typeof item === 'object' && item !== null) {
      return Boolean((item as MenuObjectOption).disabled);
    }
    return false;
  }

  function resolveChildren(item: TItem): MenuItemType[] | undefined {
    if (getItemChildren) return getItemChildren(item);
    if (typeof item === 'object' && item !== null) {
      return (item as MenuObjectOption).children;
    }
    return undefined;
  }

  function resolveIconForItem(item: TItem): unknown {
    if (getItemIcon) return getItemIcon(item);
    if (typeof item === 'object' && item !== null) {
      return (item as MenuObjectOption).icon;
    }
    return undefined;
  }

  function resolveClass(item: TItem): string | undefined {
    if (getItemClass) return getItemClass(item);
    if (typeof item === 'object' && item !== null) {
      return (item as MenuObjectOption).class;
    }
    return undefined;
  }

  function resolveChecked(item: TItem): boolean | undefined {
    if (getItemChecked) return getItemChecked(item);
    if (typeof item === 'object' && item !== null) {
      return (item as MenuObjectOption).checked;
    }
    return undefined;
  }

  function resolveDetail(item: TItem): string | undefined {
    if (getItemDetail) return getItemDetail(item);
    if (typeof item === 'object' && item !== null) {
      return (item as MenuObjectOption).detail;
    }
    return undefined;
  }

  // ── Array-mode section grouping ────────────────────────────────────────
  // Segmentation is shared with MenuSubmenu (menu.grouping.ts); the markup
  // around a group is shared with the declarative call form, because all
  // three render the same <MenuSection>. Items before the first header render
  // bare, outside any group.
  const arrayGroups = $derived(
    groupMenuItems<TItem>(items, isSectionItem, isDividerItem, resolveId)
  );

  // ── Check-gutter scope ─────────────────────────────────────────────────
  // The checkmark gutter is reserved for ALL rows of a scope as soon as any
  // item in it carries `checked` — platform menus reserve the gutter across
  // rows, otherwise verb labels sit outdented beside radio labels. Scope: a
  // section group in array mode; the whole top level for items outside any
  // section. Declarative rows resolve menu-wide via `ctx.showCheckGutter`
  // (Menu cannot inspect snippet children ahead of render — they report
  // through item registration instead, see `checkableCount`).
  function entryIsCheckable(entry: MenuGroupEntry<TItem>): boolean {
    if (entry.divider) return false;
    return (
      resolveChecked(entry.item) !== undefined && (resolveChildren(entry.item)?.length ?? 0) === 0
    );
  }
  const anyTopLevelChecked = $derived(
    !childrenMode && arrayGroups.some((group) => group.entries.some(entryIsCheckable))
  );

  // `checked` on a submenu parent is swallowed by design (the parent row is
  // a disclosure, not a radio) — say so once in dev instead of silently.
  $effect(() => {
    if (!import.meta.env?.DEV) return;
    for (const group of arrayGroups) {
      for (const entry of group.entries) {
        if (entry.divider) continue;
        if (
          resolveChecked(entry.item) !== undefined &&
          (resolveChildren(entry.item)?.length ?? 0) > 0
        ) {
          console.warn(
            `[Menu] item "${resolveLabel(entry.item)}" sets both \`checked\` and \`children\` — ` +
              'checked is ignored on a submenu parent row (it is a disclosure, not a radio). ' +
              "Use `detail` to show the submenu's current value."
          );
        }
      }
    }
  });

  // ── Open / close lifecycle ─────────────────────────────────────────────
  // Single mutation point for internally-driven open changes, so
  // `onOpenChange` fires exactly once per transition. Popover-owned dismiss
  // paths (outside click) mutate `open` via `bind:open` instead and report
  // through the forwarded Popover `onOpenChange` — the Escape path can't
  // double-fire because `handlePanelKeydown` calls `preventDefault()`,
  // which Popover's document-level Escape listener honors.
  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    onOpenChange?.(next);
  }

  // What a trigger calls, so a menu it opens was opened from there.
  function toggle() {
    if (disabled || loading) return;
    byTrigger = !open;
    setOpen(!open);
  }

  // Safari focuses no button on click, so there may be no opener: the trigger
  // is what the Popover would go back to.
  function returnPath() {
    const root = rootRef?.getRootNode() as Document | ShadowRoot | undefined;
    const popover = root?.getElementById(popoverId) ?? null;
    return [...(opener ? [opener] : []), ...enclosingReturnPath(popover)];
  }

  const isNowhere = (active: Element | null) => !active || active === document.body;

  function dismiss() {
    const path = returnPath();
    setOpen(false);
    returnFocus(path);
  }

  function onItemActivated(keepOpen?: boolean) {
    if (keepOpen) return;
    dismiss();
  }

  // ── Sub-menu state ─────────────────────────────────────────────────────
  function isSubMenuOpen(key: string) {
    return openSubMenus.has(key);
  }

  function toggleSubMenu(key: string) {
    // Copy + reassign keeps `openSubMenus` reactive.
    const next = new Set(openSubMenus);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    openSubMenus = next;
  }

  // ── Registry (debug + type-ahead hook + gutter census) ────────────────
  // Menu-wide gutter signal for declarative rows: counts mounted items whose
  // registration carries a checked state. register/unregister run inside the
  // MenuItem registration effects, and a compound assignment READS the state
  // it writes — untracked, or every registration effect would adopt
  // `checkableCount` as a dependency and each write would re-run all of them
  // (measured: effect_update_depth_exceeded, the same read+write-in-effect
  // trap as the SvelteMap incident).
  let checkableCount = $state(0);
  function adjustCheckableCount(delta: number) {
    untrack(() => {
      checkableCount += delta;
    });
  }

  function registerItem(item: MenuRegistryItem) {
    const prev = registryBuffer.get(item.id);
    if (prev && import.meta.env?.DEV) {
      console.warn(
        `[Menu] duplicate item id "${item.id}" — the second registration overrides the first.`
      );
    }
    // Keep the census in sync across re-registrations: an id only moves the
    // count when `checked` crosses the defined/undefined boundary.
    const wasCheckable = prev?.checked !== undefined;
    const isCheckable = item.checked !== undefined;
    if (wasCheckable !== isCheckable) adjustCheckableCount(isCheckable ? 1 : -1);
    registryBuffer.set(item.id, item);
  }

  function unregisterItem(id: string) {
    const prev = registryBuffer.get(id);
    if (prev?.checked !== undefined) adjustCheckableCount(-1);
    registryBuffer.delete(id);
  }

  // ── Arrow-key navigation ──────────────────────────────────────────────
  //
  // The arrows walk every row and every other control of the panel in document
  // order: what a header, a footer or declarative children draw next to the
  // rows is out of reach otherwise, because Tab leaves the menu. Read from the
  // DOM, so array rows, declarative ones and open sub-menus are one list.
  //
  // A row rendered with a role this list misses drops out of the walk silently.
  const ROWS = ['menuitem', 'menuitemradio'].map((role) => `[role="${role}"]`).join(', ');

  const rowOf = (el: Element) => el.closest<HTMLElement>(ROWS);

  function navStops(): HTMLElement[] {
    const all = Array.from(panelRef?.querySelectorAll<HTMLElement>('*') ?? []);
    return all.filter((el) => {
      const row = rowOf(el);
      if (row) return row === el && !el.matches('[disabled], [aria-disabled="true"]');
      return isTabStop(el);
    });
  }

  // `from` need not be a stop: it can be the panel, or a part of a widget that
  // keeps its own Tab stop elsewhere. What cannot take focus is passed over,
  // and only `focus()` knows what that is.
  function moveFocus(from: Element, dir: 1 | -1) {
    const stops = dir === 1 ? navStops() : navStops().reverse();
    const ahead = dir === 1 ? Node.DOCUMENT_POSITION_FOLLOWING : Node.DOCUMENT_POSITION_PRECEDING;
    const next = stops.findIndex(
      (el) => !el.contains(from) && from.compareDocumentPosition(el) & ahead
    );
    returnFocus(next > 0 ? [...stops.slice(next), ...stops.slice(0, next)] : stops);
  }

  // Where the keyboard starts: the first row, not the first control. A menu is
  // opened for its rows, and a header can hold a widget that keeps the arrows
  // to itself. A field that should come first says so with `autofocus`.
  function focusStart() {
    const stops = navStops();
    returnFocus([...autofocused(), ...stops.filter(rowOf), ...stops]);
  }

  function autofocused(): HTMLElement[] {
    return Array.from(panelRef?.querySelectorAll<HTMLElement>('[autofocus]') ?? []);
  }

  function focusInto(container: HTMLElement) {
    returnFocus(navStops().filter((el) => container.contains(el)));
  }

  // The row itself, or if it is disabled by now the stop before it, and with
  // none there the one after its submenu.
  function focusOutOf(submenu: HTMLElement, row: HTMLElement) {
    const outside = navStops().filter((el) => !submenu.contains(el));
    const next = outside.findIndex(
      (el) => row.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    const split = next < 0 ? outside.length : next;
    const path = [row, ...outside.slice(0, split).reverse(), ...outside.slice(split)];
    returnFocus(rowsRef ? [...path, rowsRef] : path);
  }

  // A row that goes while its submenu has the focus takes it along, and with the
  // focus nowhere no key would reach the panel any more.
  function submenuRemoved() {
    queueMicrotask(() => {
      if (open && isNowhere(document.activeElement)) rowsRef?.focus({ preventScroll: true });
    });
  }

  function showsNativeList(target: Element) {
    try {
      return target.matches('select:open');
    } catch {
      // An engine without `:open`.
      return false;
    }
  }

  function takesKey(event: KeyboardEvent): boolean {
    if (event.defaultPrevented || isComposing(event)) return false;
    const target = event.target;
    if (!(target instanceof Element) || showsNativeList(target)) return false;
    const layer = target.closest('[popover], dialog');
    return !layer || !panelRef || layer.contains(panelRef);
  }

  // Sub-menu disclosure state resets on the OPENING edge, not on close:
  // Popover keeps the panel mounted through its exit transition, so a reset
  // on close would visibly collapse open submenus in the exit frame. The
  // non-reactive prev tracker (Popover's own exit pattern) keys the effect
  // on real transitions, and `$effect.pre` clears the state in the same
  // flush that renders the reopened panel — every close path (dismiss,
  // outside click, consumer-driven `open = false`) is followed by exactly
  // such an opening edge, so the menu still reopens fully collapsed.
  //
  // The opener is read here too, before the panel is shown: the browser moves
  // focus to an `autofocus` field as part of showing it. Safari gives the focus
  // of a pressed button to the nearest box around it that takes focus, such as
  // the panel of a Dialog or a table row. That box is the opener only if a key
  // on it opened the menu, or a press on it a context menu.
  let prevOpen = false;
  let openedViaKeyboard = false;
  let keyOnTrigger = false;
  let byTrigger = false;
  $effect.pre(() => {
    if (open === prevOpen) return;
    prevOpen = open;
    if (!open) return;
    openSubMenus = new Set();
    const active = document.activeElement as HTMLElement | null;
    openedViaKeyboard = keyOnTrigger || (active?.matches(':focus-visible') ?? false);
    const around = !contextTrigger && active?.contains(rootRef ?? null);
    const pressed = around && (byTrigger || !openedViaKeyboard);
    opener = isNowhere(active) || pressed ? null : active;
    keyOnTrigger = false;
    byTrigger = false;
  });

  // Opening moves focus into the panel, or its keydown handler would never
  // receive a key. Opened by key, it goes to a row. Opened by pointer it goes
  // to the element around the rows, which shows no ring: a row with one would
  // look selected after a tap. The arrows work from there as well.
  //
  // Closing gives back the focus that a consumer's `open = false` leaves in the
  // panel. Only here, where the panel is inert: Firefox goes by the styles as of
  // the last `focus()`, and the panel stands right behind the trigger, so Tab
  // would lead back into it.
  $effect(() => {
    if (!open) {
      if (focusInside) untrack(giveFocusBack);
      focusInside = false;
      return;
    }
    queueMicrotask(() => {
      if (openedViaKeyboard || autofocused().length > 0) focusStart();
      else (hasRows ? rowsRef : panelRef)?.focus({ preventScroll: true });
    });
  });

  // Without scrolling: a page may close the menu because its reader has scrolled away.
  function giveFocusBack() {
    const active = document.activeElement;
    if (isNowhere(active) || panelRef?.contains(active)) {
      returnFocus(returnPath(), { preventScroll: true });
    }
  }

  // Kept as the focus moves, not read on close: without an exit motion the rows
  // are gone by the time an effect runs. Chromium says `focusout` for them too.
  let focusInside = false;
  function onPanelFocusOut(event: FocusEvent) {
    const left = event.target as Element;
    queueMicrotask(() => {
      if (left.isConnected && !panelRef?.contains(document.activeElement)) focusInside = false;
    });
  }

  // A press outside puts the focus where it lands. Given back in between, it
  // would scroll the page to a trigger out of sight, away from under the press.
  function onPressOutside() {
    focusInside = false;
  }

  function itemSizeForDepth(_depth: number): 'sm' | 'md' | 'lg' {
    if (itemSizeProp) return itemSizeProp;
    if (size === 'sm' || size === 'md' || size === 'lg') return size;
    if (size === 'xs' || size === '2xs') return 'sm';
    if (size === 'xl') return 'lg';
    return 'md';
  }

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the menu's active variants.
  const variantProps: MenuVariants = $derived({
    open,
    itemSize: itemSizeForDepth(0),
    syncWidth,
    placement,
    chevronAnimation,
    usePortal,
    // Drives the floating panel's corner radius via the `tier` axis on
    // menuVariants — keeps the panel visually attached to its trigger
    // (e.g. pill trigger → rounded-lg panel instead of near-flat
    // rounded-contain).
    tier: effectiveTier
  });

  const styles = $derived(menuVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Menu',
      preset,
      variantProps,
      slotClassesProp,
      menuVariants.config
    )
  );

  const ctx: MenuContext = {
    get rootId() {
      return rootId;
    },
    get size() {
      return itemSizeForDepth(0);
    },
    get intent() {
      return intent;
    },
    get mint() {
      return mint;
    },
    get disabled() {
      return disabled;
    },
    get unstyled() {
      return unstyled;
    },
    get slotClasses() {
      return slotClasses;
    },
    get styles() {
      return styles;
    },
    onItemActivated,
    focusInto,
    focusOutOf,
    submenuRemoved,
    takesKey,
    isSubMenuOpen,
    toggleSubMenu,
    registerItem,
    unregisterItem,
    itemSizeForDepth,
    get showCheckGutter() {
      return checkableCount > 0;
    },
    // Mapper-honoring field resolvers, so MenuSubmenu's child pipeline runs
    // through the same functions as the top level (the `getItem*` mappers
    // used to end silently at the submenu boundary). The context is typed on
    // MenuItemType while the mappers take TItem — safe here because submenu
    // children come from `resolveChildren` (i.e. `getItemChildren`), which
    // yields the same shape the mappers were written for.
    resolvers: {
      label: (item) => resolveLabel(item as TItem),
      id: (item) => resolveId(item as TItem),
      disabled: (item) => resolveDisabled(item as TItem),
      icon: (item) => resolveIconForItem(item as TItem),
      class: (item) => resolveClass(item as TItem),
      checked: (item) => resolveChecked(item as TItem),
      detail: (item) => resolveDetail(item as TItem),
      isSection: isSectionItem,
      isDivider: isDividerItem,
      sectionLabel: resolveSectionLabel
    }
  };
  setMenuContext(ctx);

  // Panel-level keyboard model: arrow keys, Home/End, Escape and Tab, wherever
  // in the panel the focus is. Enter and Space are the row's own.
  //
  // Every handled key is CONSUMED (`stopPropagation` beside the
  // `preventDefault`): a menu owns its navigation, and because the panel
  // renders in the trigger's DOM (top-layer promotion does not reparent),
  // handled keys would otherwise bubble into whatever hosts the menu.
  // Unhandled keys keep bubbling on purpose. Popover's manual-mode Escape
  // listener explicitly yields to inner widgets that stop or prevent.
  //
  // A field in the panel keeps every key it edits with. Up and Down are the
  // menu's there too, or the arrows would lead into it and not out again. A
  // widget that uses them itself has prevented the event by now.
  function handlePanelKeydown(e: KeyboardEvent) {
    if (!takesKey(e)) return;
    const target = e.target as HTMLElement;
    const inField = isField(target);

    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        if (inField && keepsVerticalArrow(target, e, dir)) return;
        const from = panelRef?.contains(document.activeElement) ? document.activeElement : target;
        if (dir === 1 && (from === panelRef || from === rowsRef)) focusStart();
        else if (from === panelRef || from === rowsRef) returnFocus(navStops().reverse());
        else if (from) moveFocus(from, dir);
        break;
      }
      case 'Home':
      case 'End':
        if (inField) return;
        returnFocus(e.key === 'Home' ? navStops() : navStops().reverse());
        break;
      case 'Escape':
        dismiss();
        break;
      case 'Tab': {
        // W3C menu pattern: Tab moves focus OUT of the menu — close and let
        // the browser take the next tab stop. Deliberately NOT consumed:
        // the browser needs the un-stopped, un-prevented event to move focus,
        // and by then the trigger has it.
        flushSync(() => setOpen(false));
        return;
      }
      default:
        return;
    }
    e.preventDefault();
    e.stopPropagation();
  }

  // With a modifier the arrow selects text or opens a list, and in a textarea
  // it goes to the next line until there is none.
  function keepsVerticalArrow(field: HTMLElement, e: KeyboardEvent, dir: 1 | -1) {
    if (e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return true;
    if (!(field instanceof HTMLTextAreaElement)) return false;
    return field.selectionEnd !== (dir === 1 ? field.value.length : 0);
  }
</script>

<div
  bind:this={rootRef}
  data-menu-root
  data-menu-open={open || undefined}
  class={unstyled
    ? resolveClassChain(slotClasses?.base, className)
    : styles.base({ class: [slotClasses?.base, className] })}
  {...restProps}
>
  {#if contextTrigger}
    <!-- Right-click target. `display: contents` drops the wrapper from layout so
         the consumer's own element controls sizing; the contextmenu event still
         bubbles to the handler. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- biome-ignore lint/a11y/noStaticElementInteractions: the context-menu wrapper; keyboard users open the menu from its trigger -->
    <div class="contents" oncontextmenu={handleContextMenu}>
      {@render contextTrigger()}
    </div>
    <!-- 0×0 anchor parked at the cursor for Popover to position the menu against. -->
    <div
      bind:this={cursorAnchor}
      aria-hidden="true"
      style:position="fixed"
      style:left="{contextX}px"
      style:top="{contextY}px"
      style:width="0"
      style:height="0"
    ></div>
  {/if}

  {#snippet triggerContent()}
    {#if customTrigger}
      {@render customTrigger(toggle, open, dismiss)}
    {:else}
      <Button
        {unstyled}
        {variant}
        {size}
        {intent}
        tier={effectiveTier}
        {disabled}
        {loading}
        {mint}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        aria-haspopup="menu"
        aria-expanded={open}
        onclick={toggle}
        onkeydown={(e: KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
            e.preventDefault();
            // Firefox does not count a trigger as `:focus-visible` that a script
            // focused after a click, as closing the menu does.
            keyOnTrigger = !open;
            toggle();
          }
        }}
        slotClasses={{ content: 'flex-1 w-full justify-between' }}
        class={unstyled
          ? (slotClasses?.trigger ?? '')
          : styles.trigger({ class: slotClasses?.trigger })}
      >
        <span
          class={unstyled
            ? (slotClasses?.triggerText ?? '')
            : styles.triggerText({ class: slotClasses?.triggerText })}
        >
          {placeholder}
        </span>
        <ChevronDownIcon
          class={unstyled
            ? (slotClasses?.chevron ?? '')
            : styles.chevron({ class: slotClasses?.chevron })}
        />
      </Button>
    {/if}
  {/snippet}

  <!--
    `unstyled` here strips Popover's default surface (background, border,
    shadow, padding, min/max-width) so the Menu's own `content` slot is the
    only painted layer. Without this, the panel renders as two stacked
    surfaces (Popover wrapper + Menu content) and shows a near-empty box
    with double borders.

    The stripped default ALSO carried the enter/exit motion, so the exact
    fragment (`popoverMotion`) is re-applied via `class` — it survives
    Popover's `unstyled` by design and animates the transparent wrapper,
    which fades/scales the Menu chrome inside it. A Menu-level `unstyled`
    strips it again; consumers rebuild on the panel's `data-state`.
  -->
  <Popover
    id={popoverId}
    role="none"
    bind:open
    onOpenChange={(o) => onOpenChange?.(o)}
    onClickOutside={onPressOutside}
    placement={placement as import('#lib/utils/floating.js').Placement}
    {usePortal}
    autoTrigger={false}
    unstyled
    class={unstyled ? undefined : popoverMotion}
    syncMinWidth={contextTrigger ? false : syncWidth}
    offsetDistance={effectiveTier === 'commit' ? 8 : 4}
    trigger={contextTrigger ? undefined : triggerContent}
    triggerElement={contextTrigger ? cursorAnchor : undefined}
  >
    <!-- The role is on the element around the rows: `role="menu"` may own
         nothing but rows, groups and separators, and a header or footer holds
         other controls. This one takes focus too, so that a press on the text
         of a header leaves the keys working. Neither shows a ring, focus only
         rests there after a press. -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <!-- biome-ignore lint/a11y/noStaticElementInteractions: the keys of the rows and controls inside are handled here -->
    <div
      bind:this={panelRef}
      data-menu-panel
      tabindex="-1"
      onkeydown={handlePanelKeydown}
      onfocusin={() => (focusInside = true)}
      onfocusout={onPanelFocusOut}
      class={[
        unstyled ? (slotClasses?.content ?? '') : styles.content({ class: slotClasses?.content }),
        'focus:outline-none'
      ]}
    >
      {#if customHeader}
        <div
          class={unstyled
            ? (slotClasses?.header ?? '')
            : styles.header({ class: slotClasses?.header })}
        >
          {@render customHeader()}
        </div>
      {/if}

      <!-- biome-ignore lint/a11y/useAriaPropsSupportedByRole: the role is an expression, which the rule reads as no role; the names come only with it -->
      <div
        bind:this={rowsRef}
        role={hasRows ? 'menu' : undefined}
        tabindex="-1"
        aria-label={hasRows ? ariaLabel : undefined}
        aria-labelledby={hasRows ? nameId : undefined}
        class={[
          unstyled ? (slotClasses?.items ?? '') : styles.items({ class: slotClasses?.items }),
          'focus:outline-none'
        ]}
      >
        {#snippet arrayEntry(entry: MenuGroupEntry<TItem>, checkGutter: boolean)}
          {#if entry.divider}
            <MenuDivider />
          {:else}
            {@render arrayRow(entry.item, checkGutter)}
          {/if}
        {/snippet}

        {#snippet arrayRow(typedItem: TItem, checkGutter: boolean)}
          {const itemId = $derived(resolveId(typedItem))}
          {const itemLabel = $derived(resolveLabel(typedItem))}
          {const itemDisabled = $derived(resolveDisabled(typedItem))}
          {const itemChildren = $derived(resolveChildren(typedItem))}
          {const itemIcon = $derived(resolveIconForItem(typedItem))}
          {const opt = $derived(
            typeof typedItem === 'object' ? (typedItem as MenuObjectOption) : null
          )}

          {#if itemChildren && itemChildren.length > 0}
            <MenuSubmenu
              id={itemId}
              label={itemLabel}
              disabled={itemDisabled}
              icon={itemIcon}
              detail={resolveDetail(typedItem)}
              class={resolveClass(typedItem)}
              items={itemChildren}
              {checkGutter}
            />
          {:else if customItem}
            <MenuItemComp
              id={itemId}
              label={itemLabel}
              disabled={itemDisabled}
              icon={itemIcon}
              checked={resolveChecked(typedItem)}
              detail={resolveDetail(typedItem)}
              class={resolveClass(typedItem)}
              onSelect={opt?.onSelect}
              keepOpen={opt?.keepOpen}
              {checkGutter}
            >
              {@render customItem(typedItem)}
            </MenuItemComp>
          {:else}
            <!-- Without a customItem snippet, render MenuItem *without*
                 a children block — passing `{#if customItem}{/if}` would
                 hand MenuItem a truthy-but-empty snippet, and its
                 `{#if children}` short-circuit would then skip the
                 fallback `{label}` render and the item would appear
                 blank. -->
            <MenuItemComp
              id={itemId}
              label={itemLabel}
              disabled={itemDisabled}
              icon={itemIcon}
              checked={resolveChecked(typedItem)}
              detail={resolveDetail(typedItem)}
              class={resolveClass(typedItem)}
              onSelect={opt?.onSelect}
              keepOpen={opt?.keepOpen}
              {checkGutter}
            />
          {/if}
        {/snippet}

        {#if childrenMode}
          {@render children?.()}
        {:else}
          {#each arrayGroups as group (group.key)}
            {#if group.section}
              {const groupGutter = $derived(group.entries.some(entryIsCheckable))}
              <MenuSection label={resolveSectionLabel(group.section)}>
                {#each group.entries as entry (entry.key)}
                  {@render arrayEntry(entry, groupGutter)}
                {/each}
              </MenuSection>
            {:else}
              {#each group.entries as entry (entry.key)}
                {@render arrayEntry(entry, anyTopLevelChecked)}
              {/each}
            {/if}
          {/each}
        {/if}
      </div>

      {#if customFooter}
        <div
          class={unstyled
            ? (slotClasses?.footer ?? '')
            : styles.footer({ class: slotClasses?.footer })}
        >
          {@render customFooter()}
        </div>
      {/if}
    </div>
  </Popover>
</div>
