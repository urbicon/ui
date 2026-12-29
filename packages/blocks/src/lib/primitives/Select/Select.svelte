<script lang="ts" generics="T extends string | number | boolean = string">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { untrack } from 'svelte';
  import { mintAttachment, useBlocksI18n } from '#lib';
  import CheckIconDefault from '#lib/icons/CheckIcon.svelte';
  import ChevronDownIconDefault from '#lib/icons/ChevronDownIcon.svelte';
  import CloseIconDefault from '#lib/icons/CloseIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { borrowControl, controlAt } from '#lib/internal/borrowed-control.svelte.js';
  import { asksToClose } from '#lib/internal/composition.js';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { eachKeys } from '#lib/internal/each-keys.js';
  import { isField, keepFocus, onceFocusLeft, pointerMoved } from '#lib/internal/list-focus.js';
  import { createTypeahead, typesCharacter } from '#lib/internal/typeahead.js';
  import { warnSharedIds } from '#lib/internal/warn-shared-ids.svelte.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { consumeWrapperCascade } from '#lib/provider/wrapper-cascade.js';
  import {
    floatingPanelHidden,
    getTierContext,
    useFloatingPanel,
    useFormField
  } from '#lib/utils/index.js';
  import { type RemoteField, useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { SelectOption, SelectProps } from './index';
  import { type SelectVariants, selectVariants } from './select.variants';

  const bt = useBlocksI18n();
  const i18n = useI18n();

  const ChevronIcon = resolveIcon('chevronDown', ChevronDownIconDefault);
  const CheckIcon = resolveIcon('check', CheckIconDefault);
  const CloseIcon = resolveIcon('close', CloseIconDefault);

  const theme = useThemeProps('Select', () => preset);

  let {
    preset,
    options = [],
    groups,
    value = $bindable(null),
    multiple = false,
    selectionIndicator,
    closeOnSelect,
    multiPlaceholder,
    placeholder: placeholderProp,
    label,
    error: errorProp,
    helper,
    clearable = false,
    nullOption,
    tier,
    variant = theme.variant ?? 'outlined',
    size = theme.size ?? 'md',
    disabled = false,
    autofocus = false,
    required = false,
    name: nameProp,
    field,
    mint = 'none',
    onValueChange,
    open = $bindable(false),
    onOpenChange,
    usePortal = true,
    syncWidth = true,
    customTrigger,
    customTriggerContent,
    customItem,
    closeOnEscape = true,
    closeOnClickOutside = true,
    onEscape,
    onClickOutside,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    id: idProp,
    'aria-describedby': ariaDescribedby,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    ...restProps
  }: SelectProps<T> = $props();

  const placeholder = $derived(placeholderProp ?? bt('select.placeholder'));

  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'modify');

  // The exported `SelectProps<T>` is a discriminated union over `multiple`.
  // Externally this lets `<Select multiple bind:value={x: T[]}>` and
  // `<Select bind:value={x: T | null}>` narrow correctly. Internally we
  // dispatch through a loose alias so the component code can hand either
  // shape into `onValueChange` without per-branch casts at every call site.
  function reportValue(next: unknown) {
    (onValueChange as ((v: unknown) => void) | undefined)?.(next);
    remote.edited();
  }

  /** Resolved null option config — `null` when prop is unset or `groups` is in use. */
  const nullOptionConfig = $derived.by(() => {
    if (!nullOption || groups || multiple) return null;
    const nullLabel = typeof nullOption === 'string' ? nullOption : nullOption.label;
    const disabledOpt = typeof nullOption === 'string' ? false : (nullOption.disabled ?? false);
    return { label: nullLabel, disabled: disabledOpt };
  });

  /**
   * Pseudo-option representing the null choice. We cast `null` to `T` for
   * structural compatibility — the actual null is preserved at the boundary
   * (selectOption / selectedOption / value), so consumers always see `T | null`.
   */
  const nullOptionAsOption = $derived(
    nullOptionConfig
      ? ({
          label: nullOptionConfig.label,
          value: null as unknown as T,
          disabled: nullOptionConfig.disabled
        } satisfies SelectOption<T>)
      : null
  );

  // The arms type `field` by `multiple`; one binding serves both.
  const remote = useRemoteField(
    'Select',
    () => ({
      field: field as
        RemoteField<string | string[] | undefined, 'select' | 'select multiple'> | undefined,
      type: multiple ? 'select multiple' : 'select',
      name: nameProp
    }),
    () => posted
  );
  const name = $derived(remote.name);
  const error = $derived(errorProp ?? remote.issue);

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  // ARIA wiring is shared with every form primitive — see `useFormField`.
  // All IDs are `$derived` so they react if the consumer changes `idProp`
  // or `label` after mount (e.g. dynamic form labels).
  const propsId = $props.id();
  const uid = $derived(idProp || `select-${propsId}`);
  const triggerId = $derived(`${uid}-trigger`);
  const listboxId = $derived(`${uid}-listbox`);
  const labelId = $derived(label ? `${uid}-label` : undefined);
  // A consumer `aria-labelledby` names the trigger and the listbox over the
  // visible label, the order accessible-name computation gives a native control
  // and its `<label>`. Destructured for the same reason as `aria-describedby`
  // below: restProps land on the role-less wrapper div.
  const nameRef = $derived(ariaLabelledby ?? labelId);
  const ff = useFormField(() => ({
    fieldId: uid,
    helper,
    error,
    required,
    disabled
  }));

  // Consumer-supplied `aria-describedby` (e.g. an external hint rendered
  // outside the component) merges with the internal error/helper chain —
  // restProps land on the wrapper div, so without this the description
  // would never reach the focusable trigger.
  const describedBy = $derived(
    [ff.describedBy, ariaDescribedby].filter(Boolean).join(' ') || undefined
  );

  let activeIndex = $state(-1);
  // Tracks whether the most recent open was keyboard-driven, so the initial
  // active-option highlight only defaults to the first row for keyboard users.
  // Plain `let`: read in the open effect, intentionally not a reactive dep.
  let openedViaKeyboard = false;
  // Whether the last cursor move came from a hover. Plain `let`: read in the
  // scroll effect, which must not re-run when it flips. Any key, and the cursor
  // an open places, reset it.
  let cursorFromPointer = false;
  // What the list is anchored to: the default button, or the wrapper around a
  // `customTrigger`.
  let triggerRef = $state<HTMLElement>();
  let listboxRef = $state<HTMLDivElement>();
  let customControl = $state<HTMLElement>();
  // What holds the focus while the list is open, and carries the ARIA for it.
  const triggerControl = $derived(customTrigger ? customControl : triggerRef);

  function focusTrigger() {
    triggerControl?.focus();
  }

  const typeahead = createTypeahead();

  // Effective close-on-select default: single closes, multi keeps open so
  // users can tick multiple options without re-opening — matches established
  // multi-select listbox UX.
  const effectiveCloseOnSelect = $derived(closeOnSelect ?? !multiple);

  // Default selection indicator: checkmark for single, checkbox for multi.
  // Consumers using customItem typically want 'none' so their snippet owns
  // the indicator placement.
  const effectiveIndicator = $derived<'checkmark' | 'checkbox' | 'none'>(
    selectionIndicator ?? (multiple ? 'checkbox' : 'checkmark')
  );

  const allOptions = $derived.by((): SelectOption<T>[] => {
    if (groups) return groups.flatMap((g) => g.options);
    if (nullOptionAsOption) return [nullOptionAsOption, ...options];
    return options;
  });

  // One entry per rendered row, in render order. A row, not an option object,
  // owns an id and a cursor slot, because one object may sit in two groups (a
  // "Recent" and an "All" list). `position` counts every row, disabled ones
  // included, and is the id; `cursor` counts enabled rows only and is -1 on a
  // disabled one.
  const rows = $derived.by(() => {
    let cursor = 0;
    return allOptions.map((option, position) => ({
      option,
      position,
      cursor: option.disabled ? -1 : cursor++
    }));
  });

  // What the keyboard cursor (`activeIndex`) indexes.
  const enabledRows = $derived(rows.filter((row) => row.cursor >= 0));
  const enabledOptions = $derived(enabledRows.map((row) => row.option));

  // `rows` cut back into the groups they render in.
  const groupRows = $derived.by(() => {
    let start = 0;
    return (groups ?? []).map((group) => {
      const slice = rows.slice(start, start + group.options.length);
      start += group.options.length;
      return slice;
    });
  });

  // The `{#each}` key of every row, per group; a flat list is one group. Counted
  // within the group, so that also listing an option under "Recent" leaves its
  // row under "All" alone.
  const rowKeys = $derived(
    (groups ? groupRows : [rows]).map((list) =>
      eachKeys(list, ({ option }) => `${typeof option.value}:${option.value}`)
    )
  );

  // Options with one value are one choice, and the trigger names the first. That
  // is harmless where they also share the label, as in "Recent" and "All".
  warnSharedIds(() => {
    const labels = new Map<T, string>();
    return allOptions
      .filter(({ value: v, label: text }) => {
        if (!labels.has(v)) labels.set(v, text);
        return labels.get(v) !== text;
      })
      .map((option) => option.value);
  }, '[Select] options with different labels share a value. They are one choice, shown under the label of the first; give each option a value of its own');

  /**
   * Currently selected option(s), normalized to an array regardless of mode.
   *
   * Stale-value detection: when a bound `value` references an id that has no
   * matching option (typically because options loaded later than the value,
   * or an option was removed mid-session), we surface a `console.warn` in
   * dev so the consumer notices the orphan. The orphan is also filtered out
   * of the hidden form input, so the submitted form stays consistent with
   * what the trigger shows.
   *
   * Warn dedup: `selectedOptions` recomputes on every fresh `options` array a
   * parent re-render passes in (the common `options={items.map(…)}` idiom), so
   * an unguarded warn would re-fire per recompute. A plain Set — deliberately
   * outside the reactive graph, so adding to it never invalidates the derived —
   * makes it one warn per orphan value for the instance's lifetime (mirrors
   * Combobox).
   */
  // biome-ignore lint/nursery/useSvelteReactiveClasses: plain on purpose, see "Warn dedup" above
  const warnedOrphanValues = new Set<unknown>();
  const selectedOptions = $derived.by((): SelectOption<T>[] => {
    if (multiple) {
      const values = Array.isArray(value) ? value : [];
      return values
        .map((v) => {
          const found = allOptions.find((o) => o.value === v);
          if (!found && import.meta.env?.DEV && !warnedOrphanValues.has(v)) {
            warnedOrphanValues.add(v);
            console.warn(
              `[Select] value ${JSON.stringify(v)} has no matching option — dropped from selection.`
            );
          }
          return found;
        })
        .filter((o): o is SelectOption<T> => o !== undefined);
    }
    if (value === null || value === undefined) return [];
    const found = allOptions.find((o) => o.value === value);
    if (!found && import.meta.env?.DEV && !warnedOrphanValues.has(value)) {
      warnedOrphanValues.add(value);
      console.warn(
        `[Select] value ${JSON.stringify(value)} has no matching option — trigger will fall back to placeholder.`
      );
    }
    return found ? [found] : [];
  });

  // What the hidden inputs post and the remote field's `set()` receives.
  const posted = $derived(
    multiple
      ? selectedOptions.map((opt) => String(opt.value))
      : selectedOptions[0]
        ? String(selectedOptions[0].value)
        : ''
  );

  /** Backward-compatible single-mode accessor. */
  const selectedOption = $derived(multiple ? null : (selectedOptions[0] ?? null));

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the select's active variants.
  const variantProps: SelectVariants = $derived({
    tier: effectiveTier,
    variant,
    size,
    open: open || undefined,
    disabled: disabled,
    error: !!error,
    required: required || undefined,
    clearable: clearable || undefined,
    messageType: error ? 'error' : 'helper'
  });

  const styles = $derived(selectVariants(variantProps));

  // A wrapper (LocaleSwitcher) hands its name down instead of resolving a
  // cascade of its own, so its `overrides` rules are matched against the object
  // above — including `open`, which is this component's own runtime state and
  // legible nowhere else.
  const wrapperCascade = consumeWrapperCascade(() => wrapperSlotClasses ?? {});
  const wrapperSlotClasses = $derived(
    wrapperCascade &&
      resolveSlotClasses(
        blocksConfig,
        wrapperCascade.component,
        wrapperCascade.preset,
        variantProps,
        wrapperCascade.slotClasses,
        selectVariants.config
      )
  );

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Select',
      preset,
      variantProps,
      wrapperSlotClasses ?? slotClassesProp,
      selectVariants.config
    )
  );

  // Initial active-option highlight when the listbox opens. Where the virtual
  // cursor starts:
  //   • the selected option, if any — shows the user where they are
  //   • else the first option ONLY on keyboard-open — gives arrows a starting
  //     point and matches the keyboard expectation of a focused first row
  //   • else nothing (-1) on pointer-open — avoids the "first element always
  //     marked" phantom highlight; the first ArrowDown then moves to row 0.
  // The `activeIndex >= 0` guard preserves an in-progress cursor so multi-
  // select (listbox stays open across picks) doesn't reset on every toggle.
  $effect(() => {
    if (!open || !listboxRef) return;
    if (activeIndex >= 0) return;
    let next = -1;
    const selectedIdx = multiple ? -1 : enabledOptions.findIndex((o) => o.value === value);
    if (selectedIdx >= 0) next = selectedIdx;
    else if (openedViaKeyboard) next = 0;
    cursorFromPointer = false;
    activeIndex = next;
  });

  const panel = useFloatingPanel({
    reference: () => triggerRef,
    floating: () => listboxRef,
    open: () => open,
    portal: () => usePortal,
    syncWidth: () => syncWidth
  });

  // Single mutation point for internally-driven open changes, so
  // `onOpenChange` fires exactly once per transition (and never when the
  // consumer writes `bind:open` directly).
  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    if (!next) forgetCursor();
    onOpenChange?.(next);
  }

  function forgetCursor() {
    activeIndex = -1;
    typeahead.reset();
  }

  function toggle() {
    if (disabled) return;
    // Pointer-driven open (trigger onclick). Mark modality so the open effect
    // doesn't pre-highlight the first row for a mouse/touch user.
    if (!open) openedViaKeyboard = false;
    setOpen(!open);
    // Safari does not focus a button on click, and the keys are handled there.
    focusTrigger();
  }

  // Safari also takes the focus off a button that has it and is pressed, and
  // toggle() would bring it back: a blur in the middle of using the field.
  function handleTriggerPress(event: PointerEvent) {
    if (triggerControl?.matches(':focus') && triggerControl.contains(event.target as Node)) {
      keepFocus(event);
    }
  }

  // A click on a custom trigger opens and closes the list, unless it did
  // something to the Select already: a consumer that wires `bind:open` to its
  // own button has toggled by the time the click arrives here, and a "×" drawn
  // in the trigger has taken a value away. Written out rather than kept, since
  // `value` may be an array the consumer changes in place.
  const clickState = () => ({ open, value: JSON.stringify(value) });
  let beforeClick = clickState();

  function handleCustomTriggerClick(event: MouseEvent) {
    const now = clickState();
    if (now.open !== beforeClick.open) {
      if (open) {
        openedViaKeyboard = false;
        focusTrigger();
      } else {
        forgetCursor();
      }
      return;
    }
    // Any other control in the snippet has a click of its own.
    if (controlAt(event.target) !== triggerControl) return;
    if (now.value === beforeClick.value) toggle();
  }

  function isOptionSelected(option: SelectOption<T>): boolean {
    if (multiple) {
      const values = Array.isArray(value) ? value : [];
      return values.includes(option.value);
    }
    return option.value === value;
  }

  function selectOption(option: SelectOption<T>) {
    if (option.disabled) return;
    typeahead.reset();
    if (multiple) {
      const values = Array.isArray(value) ? [...value] : [];
      const idx = values.indexOf(option.value);
      if (idx === -1) {
        values.push(option.value);
      } else {
        values.splice(idx, 1);
      }
      value = values as T[];
      reportValue(values);
    } else {
      // Null option carries `null as T`; preserve real `null` at the boundary.
      const nextValue = option.value === (null as unknown as T) ? null : option.value;
      value = nextValue;
      reportValue(nextValue);
    }
    if (effectiveCloseOnSelect) {
      setOpen(false);
      focusTrigger();
    }
  }

  function clear(event?: MouseEvent) {
    event?.stopPropagation();
    if (multiple) {
      value = [] as T[];
      reportValue([]);
    } else {
      value = null;
      reportValue(null);
    }
    focusTrigger();
  }

  // Focus-restoration policy follows the ARIA Listbox/Button pattern:
  //   • selection → focus returns to the trigger button (`selectOption`)
  //   • Escape    → focus returns to the trigger button (handleTriggerKeydown)
  //   • Tab       → focus moves naturally to the next tab stop (no restore)
  //   • outside   → focus stays where the user clicked (no restore — user
  //                  explicitly intent to focus elsewhere)
  function dismissByEscape(event: KeyboardEvent) {
    if (!closeOnEscape) return;
    event.preventDefault();
    setOpen(false);
    onEscape?.();
    focusTrigger();
  }

  function openFromKey() {
    openedViaKeyboard = true;
    setOpen(true);
    // The key may come from a second control of a custom trigger.
    focusTrigger();
  }

  function moveCursor(to: number) {
    typeahead.reset();
    activeIndex = to;
  }

  function highlightFromPointer(cursor: number) {
    if (cursor < 0) return;
    cursorFromPointer = true;
    activeIndex = cursor;
  }

  // The keys go on from the row that was clicked, also when the pointer has
  // rested on it all along, and with a finger.
  function clickOption(option: SelectOption<T>, cursor: number) {
    highlightFromPointer(cursor);
    selectOption(option);
  }

  function searchByLetter(letter: string) {
    const selected = multiple ? -1 : enabledOptions.findIndex((o) => o.value === value);
    const found = typeahead.find(
      letter,
      enabledOptions.map((option) => option.label),
      open ? activeIndex : selected,
      resolveDateLocale(undefined, i18n.locale)
    );
    if (found < 0) return;
    if (!open) openFromKey();
    // Still closed when the consumer vetoed the opening.
    if (open) activeIndex = found;
  }

  // The keyboard model sits on the trigger. The ARIA listbox pattern keeps DOM
  // focus there and moves a virtual cursor via `aria-activedescendant`, so the
  // listbox itself receives no key events, except from a field that
  // `customItem` draws (`handleListKeydown`).
  function handleTriggerKeydown(event: KeyboardEvent) {
    if (disabled) return;
    cursorFromPointer = false;

    if (typesCharacter(event)) {
      // A custom trigger may hold a text field, which keeps what is typed in it.
      if (isField(event.target)) return;
      if (event.key !== ' ' || typeahead.running) {
        event.preventDefault();
        searchByLetter(event.key);
        return;
      }
    }

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (!open) openFromKey();
        else moveCursor(activeIndex < enabledOptions.length - 1 ? activeIndex + 1 : 0);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (!open) openFromKey();
        else moveCursor(activeIndex > 0 ? activeIndex - 1 : enabledOptions.length - 1);
        break;
      case 'Enter':
      case ' ':
        // A second control of a custom trigger answers with its own click.
        if (!open && event.target !== triggerControl) return;
        event.preventDefault();
        if (!open) openFromKey();
        else if (activeIndex >= 0 && activeIndex < enabledOptions.length) {
          selectOption(enabledOptions[activeIndex]);
        }
        break;
      case 'Escape':
        if (open) dismissByEscape(event);
        break;
      case 'Tab':
        // Tab leaves the widget — close (focus moves on via the default tab),
        // independent of closeOnEscape/closeOnClickOutside. The highlighted
        // option is not picked.
        setOpen(false);
        break;
      case 'Home':
        if (open) {
          event.preventDefault();
          moveCursor(0);
        }
        break;
      case 'End':
        if (open) {
          event.preventDefault();
          moveCursor(enabledOptions.length - 1);
        }
        break;
    }
  }

  // The focus is inside the list only while it is in a field that `customItem`
  // draws. That field keeps its keys but Escape, which would otherwise close the
  // surface around the Select, and the list does not outlast the focus.
  function handleListKeydown(event: KeyboardEvent) {
    if (asksToClose(event)) dismissByEscape(event);
  }

  function handleListFocusOut(event: FocusEvent) {
    const to = event.relatedTarget as Node | null;
    if (!to || listboxRef?.contains(to) || triggerRef?.contains(to)) return;
    onceFocusLeft(
      () => listboxRef,
      () => {
        if (closeOnClickOutside) setOpen(false);
      }
    );
  }

  function handleClickOutside(event: PointerEvent) {
    const target = event.target as Node;
    if (
      open &&
      triggerRef &&
      listboxRef &&
      !triggerRef.contains(target) &&
      !listboxRef.contains(target)
    ) {
      if (!closeOnClickOutside) return;
      setOpen(false);
      onClickOutside?.();
    }
  }

  function getOptionId(position: number) {
    return `${uid}-option-${position}`;
  }

  // Names the row the cursor is on, never the cursor's own number. Undefined
  // while closed: the rows only render while open, and a consumer's
  // `bind:open = false` leaves the cursor where it was.
  const activeDescendant = $derived.by(() => {
    const row = open && activeIndex >= 0 ? enabledRows[activeIndex] : undefined;
    return row ? getOptionId(row.position) : undefined;
  });

  // One object for both kinds of trigger, so the two cannot drift apart.
  const triggerAria = $derived({
    role: 'combobox',
    'aria-expanded': open,
    'aria-haspopup': 'listbox',
    'aria-controls': listboxId,
    'aria-labelledby': nameRef,
    'aria-label': nameRef ? undefined : ariaLabel,
    'aria-describedby': describedBy,
    'aria-invalid': ff.invalid ? 'true' : undefined,
    'aria-required': ff.required ? 'true' : undefined,
    'aria-activedescendant': activeDescendant,
    autofocus: autofocus || undefined
  } as const);

  const customTriggerAria = borrowControl(
    ({ isWrapper, own, text }) => {
      const named = nameRef || own('aria-label') || own('aria-labelledby');
      return {
        ...triggerAria,
        id: own('id') || triggerId,
        // A button is named by its text, a combobox is not.
        'aria-label': named ? undefined : ariaLabel || text() || undefined,
        'aria-disabled': disabled || undefined,
        // `aria-disabled` does not keep the focus away, so a disabled control
        // goes without.
        autofocus: (autofocus && !disabled) || undefined,
        // Not a state of a combobox. A Button that is `active` sets it.
        'aria-pressed': null,
        tabindex: isWrapper && !disabled ? 0 : undefined
      };
    },
    (element) => {
      const takesFocus = untrack(() => !customControl && autofocus && !disabled);
      customControl = element;
      if (!takesFocus) return;
      // What Svelte does for an `autofocus` in the markup. As a Dialog or a
      // Popover opens, the browser does it.
      queueMicrotask(() => {
        if (document.activeElement === document.body) element.focus();
      });
    }
  );

  // Keeps the row the cursor is on visible inside the scrolling listbox — after
  // a key moves the cursor, and when the listbox opens on a selected row. A
  // hover puts the cursor on a row the pointer is already over and does not
  // scroll, as in Combobox.
  $effect(() => {
    if (!activeDescendant || cursorFromPointer) return;
    const root = listboxRef?.getRootNode() as Document | ShadowRoot | undefined;
    root?.getElementById(activeDescendant)?.scrollIntoView({ block: 'nearest' });
  });

  /**
   * Trigger label text for single + multi modes.
   *
   * Where a `nullOption` is set, `null` is that option's own value, so the
   * trigger names it. `value` defaults to `null`, so this covers an omitted
   * `value` too — with a null row there is no such thing as "nothing chosen",
   * and `placeholder` is therefore never shown in single mode. The placeholder
   * is for a Select with no null row to name.
   *
   * Resolved here rather than through `selectedOption`, because that accessor
   * answers "is a value selected" — the question `required` and `clearable`
   * ask, whose answer is still no. `groups` owns its option list and renders
   * no null row, so none is named here either.
   */
  const triggerText = $derived.by(() => {
    if (multiple) {
      if (selectedOptions.length === 0) return null;
      if (typeof multiPlaceholder === 'function') return multiPlaceholder(selectedOptions);
      if (typeof multiPlaceholder === 'string') return multiPlaceholder;
      return selectedOptions.map((o) => o.label).join(', ');
    }
    if (value === null && !groups && nullOptionAsOption) return nullOptionAsOption.label;
    return selectedOption?.label ?? null;
  });

  const hasSelection = $derived(multiple ? selectedOptions.length > 0 : selectedOption !== null);
</script>

<svelte:window onpointerdown={handleClickOutside} />

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
  {@attach remote.block}
>
  {#if label}
    <label
      id={labelId}
      for={triggerId}
      class={unstyled ? (slotClasses?.label ?? '') : styles.label({ class: slotClasses?.label })}
    >
      {label}{#if ff.required}<span
          class={unstyled
            ? (slotClasses?.requiredMark ?? '')
            : styles.requiredMark({ class: slotClasses?.requiredMark })}
          aria-hidden="true"
        ></span>{/if}
    </label>
  {/if}

  <div
    class={unstyled ? (slotClasses?.base ?? '') : styles.base({ class: slotClasses?.base })}
    {...restProps}
  >
    {#if customTrigger}
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <!-- biome-ignore lint/a11y/noStaticElementInteractions: catches clicks and keys bubbling from the custom trigger inside -->
      <span
        bind:this={triggerRef}
        {@attach mintAttachment(mint, { enabled: !disabled })}
        {@attach customTriggerAria}
        class="inline-flex"
        onpointerdown={handleTriggerPress}
        onclickcapture={() => (beforeClick = clickState())}
        onclick={handleCustomTriggerClick}
        onkeydown={handleTriggerKeydown}
      >
        {@render customTrigger(selectedOptions, open, clear)}
      </span>
    {:else}
      <button
        bind:this={triggerRef}
        {@attach mintAttachment(mint, { enabled: !disabled })}
        id={triggerId}
        type="button"
        class={unstyled
          ? (slotClasses?.trigger ?? '')
          : styles.trigger({ class: slotClasses?.trigger })}
        {disabled}
        {...triggerAria}
        onpointerdown={handleTriggerPress}
        onclick={toggle}
        onkeydown={handleTriggerKeydown}
      >
        {#if customTriggerContent}
          <span
            class={unstyled
              ? (slotClasses?.triggerText ?? '')
              : styles.triggerText({ class: slotClasses?.triggerText })}
          >
            {@render customTriggerContent(selectedOptions)}
          </span>
        {:else if triggerText !== null}
          <span
            class={unstyled
              ? (slotClasses?.triggerText ?? '')
              : styles.triggerText({ class: slotClasses?.triggerText })}
          >
            {triggerText}
          </span>
        {:else}
          <span
            class={unstyled
              ? (slotClasses?.placeholder ?? '')
              : styles.placeholder({ class: slotClasses?.placeholder })}
          >
            {placeholder}
          </span>
        {/if}

        {#if !(clearable && hasSelection)}
          <ChevronIcon
            class={unstyled
              ? (slotClasses?.chevron ?? '')
              : styles.chevron({ class: slotClasses?.chevron })}
          />
        {/if}
      </button>

      {#if clearable && hasSelection}
        <button
          type="button"
          class={unstyled
            ? (slotClasses?.clear ?? '')
            : styles.clear({ class: slotClasses?.clear })}
          onclick={clear}
          aria-label={bt('accessibility.clearSelection')}
          tabindex={disabled ? -1 : 0}
          {disabled}
        >
          <CloseIcon />
        </button>
      {/if}
    {/if}

    <!--
      Listbox stays mounted so `bind:this` and `aria-controls` are stable across
      open/close cycles. Top-layer mode uses `popover="manual"` + the UA
      `[popover]:not(:popover-open)` display rule until `showPopover()` runs; the
      in-place modes (nested in a modal dialog → Codeberg #23, or the explicit
      `usePortal=false`) drop the popover attribute and drive visibility via
      `display`. The positioning frame uses per-property `style:` directives, not
      a `style={…}` string, so Svelte's `setAttribute('style')` can never wipe the
      `left`/`top` Floating UI writes imperatively (iOS `inset: auto` clobber,
      Codeberg #23).

      `tabindex={-1}` keeps the listbox programmatically focusable without
      adding it to the tab order — the ARIA Listbox / `aria-activedescendant`
      pattern keeps DOM focus on the trigger button while the visually
      highlighted option moves with arrow keys.

      `aria-multiselectable` is set in multi-mode so screenreaders announce
      "listbox, multiselectable" — distinguishes it from single-select.
    -->
    <div
      bind:this={listboxRef}
      id={listboxId}
      role="listbox"
      popover={panel.topLayer ? 'manual' : null}
      aria-multiselectable={multiple || undefined}
      tabindex={-1}
      class={unstyled
        ? (slotClasses?.listbox ?? '')
        : styles.listbox({ class: slotClasses?.listbox })}
      style:position={panel.strategy}
      style:inset="auto"
      style:margin="0"
      style:overflow-y="auto"
      style:display={floatingPanelHidden(panel, open) ? 'none' : null}
      aria-labelledby={nameRef}
      onpointerdown={keepFocus}
      onkeydown={handleListKeydown}
      onfocusout={handleListFocusOut}
    >
      {#if open}
        {#if groups}
          {#each groups as group, i (`${group.label}-${i}`)}
            <!-- biome-ignore lint/a11y/useSemanticElements: a fieldset would add its UA border, padding and min-inline-size for the same group role and name -->
            <div
              class={unstyled
                ? (slotClasses?.group ?? '')
                : styles.group({ class: slotClasses?.group })}
              role="group"
              aria-label={group.label}
            >
              <div
                class={unstyled
                  ? (slotClasses?.groupLabel ?? '')
                  : styles.groupLabel({ class: slotClasses?.groupLabel })}
              >
                {group.label}
              </div>
              {#each groupRows[i] as { option, position, cursor }, r (rowKeys[i][r])}
                {const isActive = $derived(cursor >= 0 && cursor === activeIndex)}
                {const isSel = $derived(isOptionSelected(option))}
                <!--
                  ARIA Listbox pattern: options are explicitly NOT in the
                  tab order. Activation happens through the trigger
                  button's keydown handler via `aria-activedescendant`,
                  not by moving DOM focus into the option. The two svelte
                  a11y rules are intentionally silenced here.
                -->
                <!-- svelte-ignore a11y_interactive_supports_focus -->
                <!-- svelte-ignore a11y_click_events_have_key_events -->
                <!-- biome-ignore lint/a11y/useFocusableInteractive lint/a11y/useKeyWithClickEvents: an option under aria-activedescendant: focus and keys stay on the listbox (APG listbox) -->
                <div
                  id={getOptionId(position)}
                  role="option"
                  aria-selected={isSel}
                  aria-disabled={option.disabled || undefined}
                  class={unstyled
                    ? (slotClasses?.option ?? '')
                    : selectVariants({
                        size,
                        selected: isSel || undefined
                      }).option({
                        class: [
                          isActive ? 'bg-surface-hover' : '',
                          option.disabled ? 'cursor-not-allowed opacity-50' : '',
                          slotClasses?.option
                        ]
                      })}
                  onclick={() => clickOption(option, cursor)}
                  onmousemove={(event) => pointerMoved(event) && highlightFromPointer(cursor)}
                >
                  {@render optionBody(option, isSel)}
                </div>
              {/each}
            </div>
          {/each}
        {:else}
          {#each rows as { option, position, cursor }, r (rowKeys[0][r])}
            {const isActive = $derived(cursor >= 0 && cursor === activeIndex)}
            {const isSel = $derived(isOptionSelected(option))}
            <!-- Options stay out of the tab order — see ARIA Listbox note above. -->
            <!-- svelte-ignore a11y_interactive_supports_focus -->
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <!-- biome-ignore lint/a11y/useFocusableInteractive lint/a11y/useKeyWithClickEvents: an option under aria-activedescendant: focus and keys stay on the listbox (APG listbox) -->
            <div
              id={getOptionId(position)}
              role="option"
              aria-selected={isSel}
              aria-disabled={option.disabled || undefined}
              class={unstyled
                ? (slotClasses?.option ?? '')
                : selectVariants({
                    size,
                    selected: isSel || undefined
                  }).option({
                    class: [
                      isActive ? 'bg-surface-hover' : '',
                      option.disabled ? 'cursor-not-allowed opacity-50' : '',
                      slotClasses?.option
                    ]
                  })}
              onclick={() => clickOption(option, cursor)}
              onmousemove={(event) => pointerMoved(event) && highlightFromPointer(cursor)}
            >
              {@render optionBody(option, isSel)}
            </div>
          {/each}
        {/if}
      {/if}
    </div>

    {#if name && required && !disabled && !hasSelection}
      <!--
        Constraint-validation sentinel. The form-bridge inputs below are
        `type="hidden"` and therefore barred from constraint validation, so a
        required Select would let an empty form submit straight through. This
        invisible input participates instead: it renders only while the field
        is empty (and required, enabled, form-associated via `name`), so an
        empty submit is blocked exactly like a native required `<select>`. It
        carries no `name` of its own — it never contributes an entry to the
        form payload. It covers the `base` box (`inset-0`) so it shares the
        trigger's geometry, with `pointer-events-none` keeping clicks going
        through to it.

        On a blocked submit the browser focuses this input and we forward focus
        to the trigger, so keyboard and screen-reader users land on the visible,
        labelled control instead of an invisible `aria-hidden` one. That trade
        is deliberate and it costs the native bubble: measured in Chromium
        2026-08-18, the submit is blocked either way, but the bubble is anchored
        on whatever holds focus, so forwarding dismisses it. Feedback a reader
        can see is the `error` prop's job — the same channel every other field
        in this library uses, wired to the trigger through `aria-describedby`.
      -->
      <input
        type="text"
        required
        tabindex="-1"
        aria-hidden="true"
        autocomplete="off"
        class="pointer-events-none absolute inset-0 opacity-0"
        onfocus={() => focusTrigger()}
      />
    {/if}
  </div>

  {#if name}
    {#if typeof posted !== 'string'}
      <!--
        Multi-mode always emits zero-or-more inputs (one per *resolved*
        value), never a single fallback input — that way the form payload
        shape is consistent regardless of whether the user has touched the
        field. Orphan values (no matching option) are filtered out via
        `selectedOptions`, keeping the submitted form aligned with what
        the trigger displays.
      -->
      {#each posted as v, i (`${v}-${i}`)}
        <input type="hidden" {@attach remote.control} {name} {disabled} value={v} />
      {/each}
    {:else}
      <input type="hidden" {@attach remote.control} {name} {disabled} value={posted} />
    {/if}
  {/if}

  <CoreFieldMessage
    {error}
    {helper}
    errorId={ff.errorId}
    helperId={ff.helperId}
    class={unstyled
      ? (slotClasses?.message ?? '')
      : styles.message({ class: slotClasses?.message })}
  />
</div>

<!--
  The visible contents of one option row, shared by the flat and the grouped
  listbox path. The `role="option"` container itself stays with each path — it
  owns the ARIA wiring and the keyboard-cursor index.
-->
{#snippet optionBody(option: SelectOption<T>, isSel: boolean)}
  {#if customItem}
    {@render customItem(option, isSel, () => selectOption(option))}
  {:else}
    {#if effectiveIndicator === 'checkbox'}
      <span
        class={unstyled
          ? (slotClasses?.optionCheckbox ?? '')
          : selectVariants({ size, selected: isSel || undefined }).optionCheckbox({
              class: slotClasses?.optionCheckbox
            })}
        aria-hidden="true"
      >
        <CheckIcon />
      </span>
    {/if}
    <span
      class={unstyled
        ? (slotClasses?.optionLabel ?? '')
        : styles.optionLabel({ class: slotClasses?.optionLabel })}>{option.label}</span
    >
    {#if option.hint}
      <!-- No aria-hidden: the hint is part of the option's accessible name. -->
      <span
        class={unstyled
          ? (slotClasses?.optionHint ?? '')
          : styles.optionHint({ class: slotClasses?.optionHint })}>{option.hint}</span
      >
    {/if}
    {#if effectiveIndicator === 'checkmark'}
      <CheckIcon
        class={unstyled
          ? (slotClasses?.optionCheck ?? '')
          : selectVariants({ size, selected: isSel || undefined }).optionCheck({
              class: slotClasses?.optionCheck
            })}
      />
    {/if}
  {/if}
{/snippet}
