<script lang="ts" generics="T extends string | number | boolean = string">
  import { tick, untrack } from 'svelte';
  import { SvelteMap } from 'svelte/reactivity';
  import { mintAttachment, useBlocksI18n } from '#lib';
  import CheckIconDefault from '#lib/icons/CheckIcon.svelte';
  import ChevronDownIconDefault from '#lib/icons/ChevronDownIcon.svelte';
  import CloseIconDefault from '#lib/icons/CloseIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { isComposing } from '#lib/internal/composition.js';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { keepFocus, onceFocusLeft, pointerMoved } from '#lib/internal/list-focus.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import {
    floatingPanelHidden,
    getTierContext,
    useFloatingPanel,
    useFormField
  } from '#lib/utils/index.js';
  import { type RemoteField, useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import { type ComboboxVariants, comboboxVariants } from './combobox.variants';
  import type { ComboboxOption, ComboboxProps } from './index';

  const bt = useBlocksI18n();

  const CloseIcon = resolveIcon('close', CloseIconDefault);
  const ChevronDownIcon = resolveIcon('chevronDown', ChevronDownIconDefault);
  const CheckMarkIcon = resolveIcon('check', CheckIconDefault);

  const theme = useThemeProps('Combobox', () => preset);

  let {
    preset,
    options = [],
    groups,
    value = $bindable(null),
    query = $bindable(''),
    multiple = false,
    maxItems,
    onRemoveTag,
    customTag,
    placeholder: placeholderProp,
    label,
    helper,
    error: errorProp,
    required = false,
    filter,
    allowCustom,
    queryFn,
    debounceMs = 250,
    loadingText: loadingTextProp,
    onError,
    seedOptions = [],
    tier,
    variant = theme.variant ?? 'outlined',
    size = theme.size ?? 'md',
    clearable = false,
    disabled = false,
    autofocus = false,
    name: nameProp,
    field,
    noResultsText: noResultsTextProp,
    onValueChange,
    open = $bindable(false),
    onOpenChange,
    customOption,
    closeOnEscape = true,
    closeOnClickOutside = true,
    onEscape,
    onClickOutside,
    mint = 'none',
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    id: idProp,
    'aria-describedby': ariaDescribedby,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    ...restProps
  }: ComboboxProps<T> = $props();

  const placeholder = $derived(placeholderProp ?? bt('combobox.placeholder'));
  const loadingText = $derived(loadingTextProp ?? bt('combobox.loading'));
  const noResultsText = $derived(noResultsTextProp ?? bt('combobox.noResults'));

  // The exported `ComboboxProps<T>` is a discriminated union over `multiple`, so
  // externally `<Combobox multiple bind:value={x: T[]}>` and the single form
  // narrow correctly. Internally we dispatch through a loose alias so the
  // component can hand either shape into `onValueChange` without per-branch
  // casts at every call site (mirrors Select).
  function reportValue(next: unknown) {
    (onValueChange as ((v: unknown) => void) | undefined)?.(next);
    remote.edited();
  }

  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'modify');

  // The arms type `field` by `multiple`; one binding serves both.
  const remote = useRemoteField(
    'Combobox',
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

  // ARIA wiring is shared with every form primitive — see `useFormField`.
  const propsId = $props.id();
  const id = $derived(idProp ?? `combobox-${propsId}`);
  const ff = useFormField(() => ({
    fieldId: id,
    helper,
    error,
    required,
    disabled
  }));

  // Consumer-supplied `aria-describedby` (e.g. an external hint) merges with the
  // internal error/helper chain instead of being dropped — restProps land on the
  // wrapper div, so without this the description would never reach the focusable
  // input. Internal descriptions first, the consumer's supplemental one last
  // (mirrors Select + Input).
  const describedBy = $derived(
    [ff.describedBy, ariaDescribedby].filter(Boolean).join(' ') || undefined
  );

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  let inputEl = $state<HTMLInputElement>();
  let wrapperEl = $state<HTMLElement>();
  let listboxEl = $state<HTMLElement>();
  let activeIndex = $state(-1);

  const defaultFilter = (opt: ComboboxOption<T>, q: string) =>
    opt.label.toLowerCase().includes(q.toLowerCase());

  const filterFn = $derived(filter ?? defaultFilter);

  // ── Async / server-side search (queryFn) ──────────────────────────────
  // Options resolved by the last settled `queryFn` call, and whether one is in
  // flight. In async mode these replace `options`/`groups` entirely.
  let asyncOptions = $state.raw<ComboboxOption<T>[]>([]);
  let loading = $state(false);

  // `groups` takes precedence over `options` (mirrors Select); in async mode the
  // server-resolved list wins over both. Flattened for value lookup + keyboard nav.
  const allOptions = $derived(
    queryFn ? asyncOptions : groups ? groups.flatMap((g) => g.options) : options
  );

  // Selected values in multi mode, normalized to an array regardless of what
  // `value` holds (a stray `null`/non-array default binds to an empty selection).
  const selectedValues = $derived<T[]>(multiple && Array.isArray(value) ? value : []);

  const liveOption = (v: T) => allOptions.find((o) => o.value === v);

  // The option last seen behind each value that was ever selected, so a label
  // survives a list that no longer contains it: every search replaces the list
  // under `queryFn`, and the parent may go back to a value it held before. What
  // a list used to contain is history no derived can read, hence the effect.
  // Search results nobody selected are not kept, so it grows with the values
  // selected, not with the searches.
  const seenOptions = new SvelteMap<T, ComboboxOption<T>>();
  $effect(() => {
    for (const v of multiple ? selectedValues : [value as T]) {
      const live = liveOption(v);
      if (live) seenOptions.set(v, live);
    }
  });

  // The option behind a selected value. Lookup order: live options → the one
  // last seen → the consumer's `seedOptions` (labels for values pre-bound before
  // any options exist, e.g. async mode on mount) — the seed is last so it can
  // never shadow a live option.
  const optionOf = (v: T): ComboboxOption<T> | undefined =>
    liveOption(v) ?? seenOptions.get(v) ?? seedOptions.find((o) => o.value === v);

  // Single-mode selected option. `undefined` in multi mode, which makes the
  // single-only paths keyed on it (the field's text, the shortcut in
  // `matchesQuery`) inert there.
  //
  // Last of all, under `allowCustom` a string value is its own label (the same
  // fallback `selectedTags` gives a tag), so a free-text value bound on a later
  // mount shows in the input instead of leaving it blank.
  //
  // Not in `queryFn` mode: there a bound value is an id whose label is still on
  // its way, so self-labelling would show the raw id until it arrives, and
  // search for it. Async keeps its own rule, `seedOptions`.
  const selectedOption = $derived.by((): ComboboxOption<T> | undefined => {
    if (multiple || value == null) return undefined;
    const found = optionOf(value as T);
    if (found) return found;
    return allowCustom && !queryFn && typeof value === 'string'
      ? { label: value, value: value as T }
      : undefined;
  });

  // ── The field's text ──────────────────────────────────────────────────
  // One field holds two texts: the label of the value, and what somebody types
  // to find another. The label is derived, so it cannot name anything but the
  // value the form posts; typed text covers it only while it is being typed.
  //
  // One object per value the field has held, so text can be tied to that stretch
  // of time: comparing values would call it current again once an old one is back.
  // `heldValue` stops a parent update that hands in the same value: reading the
  // prop itself would make that a new stretch.
  const heldValue = $derived(value);
  const heldSince = $derived.by(() => {
    void heldValue;
    return {};
  });
  // `'now'` from an edit until focus leaves. Text left behind without a value
  // stays, tied to that absence of one: the next value ends it for good.
  let typing = $state.raw<'now' | object | null>(null);
  // What this component last wrote to `query`. With the value it belonged to
  // gone it is no text to show; anything else in `query` is the consumer's.
  let ownQuery = $state<string>();

  const showsQuery = $derived(multiple || typing === heldSince || typing === 'now');
  // What the field shows where no label covers it.
  const queryText = $derived(showsQuery || query !== ownQuery ? query : '');
  const text = $derived(showsQuery ? query : (selectedOption?.label ?? queryText));

  function writeQuery(next: string) {
    query = next;
    ownQuery = next;
  }

  // A form reset keeps the value, and with it the label, which is the input's
  // default text. Typed text goes, as a native input's does, unless the
  // consumer's `onreset` wrote a `query`.
  const formReset = useFormReset(
    () => inputEl,
    () => {
      const before = query;
      return () => {
        if (query !== before) return;
        if (showsQuery) writeQuery('');
        typing = null;
      };
    }
  );

  // The native `required` looks at the text, and text without a value posts
  // nothing. In multi mode the text is only ever a search.
  function reportNoValue(node: HTMLInputElement) {
    const missing = !multiple && ff.required && value == null && text !== '';
    node.setCustomValidity(missing ? bt('combobox.pickOption') : '');
  }

  // Text left behind without a value stays; where there is one, its label shows.
  function endTyping() {
    typing = value == null ? heldSince : null;
  }

  // Every write to the input: a keystroke, a paste, a cut, and Svelte's own
  // write of the input's default text on a form reset.
  function acceptText(next: string) {
    if (formReset.resetting()) return;
    if (!multiple) {
      // Not bound yet, so the text was in the input before hydration: typed, or
      // put back by the browser on a history visit. Too little to drop a value.
      if (!inputEl && value != null) return;
      typing = 'now';
    }
    writeQuery(next);
    // Single mode: editing the text away from the selected label clears the
    // selection. Multi mode leaves the array alone, since the query is search text
    // independent of the tags.
    if (!multiple && value != null && next !== selectedOption?.label) {
      value = null;
      reportValue(null);
    }
    // Text can arrive without focus: typed before hydration in a field left
    // since, or written by a browser extension. No `focusout` follows then.
    if (!multiple && !wrapperEl?.matches(':focus-within')) endTyping();
  }

  // ── Multi-select state (multiple) ─────────────────────────────────────────
  // Resolved options for the selected values, in selection order, with a bare
  // `{ label: String(value) }` for a true orphan (bound but in no source of
  // `optionOf`) so the tag still renders and stays removable rather than
  // silently vanishing from the array.
  //
  // The dev-warn covers BOTH modes since `seedOptions` exists: an orphan is a
  // consumer gap in async mode too — the warn names the API that closes it.
  // (Before the seed there was no way to supply async labels, so warning there
  // would have cried wolf.)
  //
  // Warn dedup: `selectedTags` recomputes on every fresh `options` array a
  // parent re-render passes in (the common `options={items.map(…)}` idiom), so
  // an unguarded warn would re-fire per recompute. A plain Set — deliberately
  // outside the reactive graph, so adding to it never invalidates the derived —
  // makes it one warn per orphan value for the instance's lifetime (mirrors
  // Select).
  // biome-ignore lint/nursery/useSvelteReactiveClasses: plain on purpose, see "Warn dedup" above
  const warnedOrphanValues = new Set<T>();
  const selectedTags = $derived.by<ComboboxOption<T>[]>(() =>
    selectedValues.map((v) => {
      const found = optionOf(v);
      if (found) return found;
      // Under `allowCustom` a string value IS its own label, so a value with no
      // option behind it is the documented outcome rather than a consumer gap.
      const selfLabelling = allowCustom && typeof v === 'string';
      if (import.meta.env?.DEV && !warnedOrphanValues.has(v) && !selfLabelling) {
        warnedOrphanValues.add(v);
        console.warn(
          `[Combobox] value ${JSON.stringify(v)} has no matching option — tag falls back to its raw value. ` +
            'For pre-selected values (e.g. async mode on mount), supply its label via `seedOptions`.'
        );
      }
      return { label: String(v), value: v } satisfies ComboboxOption<T>;
    })
  );

  // What the hidden inputs post and the remote field's `set()` receives.
  const posted = $derived(
    multiple
      ? selectedTags.map((opt) => String(opt.value))
      : value === null || value === undefined
        ? ''
        : String(value)
  );

  const isSelected = (opt: ComboboxOption<T>): boolean =>
    multiple ? selectedValues.includes(opt.value) : opt.value === value;

  // At the max-items cap, options that aren't already selected can't be added.
  const atCap = $derived(multiple && maxItems != null && selectedValues.length >= maxItems);

  // An option is effectively disabled when it declares `disabled`, or when the
  // cap is reached and it isn't already selected (so it can't be added, but a
  // selected one can still be toggled off). Drives both keyboard-nav skipping
  // and the rendered `disabled`/`aria-disabled`.
  const isOptionDisabled = (opt: ComboboxOption<T> | undefined): boolean =>
    !!opt && (!!opt.disabled || (atCap && !isSelected(opt)));

  // Whether the clear affordance is shown (and what it resets). Single mode uses
  // `value != null` (not a truthy check) so a legitimately-selected falsy value
  // — `0`, `''`, `false` under `T extends string | number | boolean` — is still
  // clearable rather than stranding the field with no way to reset it.
  const hasValue = $derived(multiple ? selectedValues.length > 0 : value != null);

  // In multi mode the placeholder is suppressed once there are tags — sitting a
  // "Search…" hint next to chips reads as clutter. Single mode always shows it.
  const effectivePlaceholder = $derived(multiple && selectedValues.length > 0 ? '' : placeholder);

  // Does an option survive the current query? In async mode the server already
  // filtered, so everything shows. Otherwise the same rules the flat list always
  // used: an empty field and one still showing the selected label both show
  // everything; else the (custom) filter decides.
  const matchesQuery = (opt: ComboboxOption<T>): boolean => {
    if (queryFn) return true;
    if (selectedOption && text === selectedOption.label) return true;
    if (!text.trim()) return true;
    return filterFn(opt, text.trim());
  };

  // Grouped view for rendering: each group's surviving options, empty groups
  // dropped. `null` for a flat `options` list or async mode (server results are flat).
  const filteredGroups = $derived.by(() => {
    if (!groups || queryFn) return null;
    return groups
      .map((g) => ({ label: g.label, options: g.options.filter(matchesQuery) }))
      .filter((g) => g.options.length > 0);
  });

  // The labels a free-text value would duplicate: the live options plus the
  // sources a selected value's label is resolved from. Typing one of them names
  // something that already exists, so `allowCustom` offers nothing.
  //
  // A `disabled` option is not one of them — its label names nothing the user
  // can pick, so withholding the row would leave the query with no way out. An
  // option the consumer's `filter` hides IS one: it stays selectable under
  // another query, and a custom value carrying its label would shadow it.
  const knownLabels = $derived.by(() => {
    const set = new Set<string>();
    const add = (o: ComboboxOption<T>) => set.add(o.label.toLowerCase());
    for (const o of allOptions) if (!o.disabled) add(o);
    for (const o of seedOptions) add(o);
    for (const o of selectedTags) add(o);
    if (selectedOption) add(selectedOption);
    return set;
  });

  // The synthetic row `allowCustom` offers for a query that names no option.
  // Its `label` is a prompt the reader acts on, NOT the label of the value —
  // `asPicked` below is what a selection stores.
  //
  // Nothing while a `queryFn` request is in flight: the listbox renders only
  // the loading row then, and the keyboard cursor addresses `filtered` by
  // index — a row in that array but not in the DOM is an
  // `aria-activedescendant` pointing at nothing and an Enter committing a value
  // the reader never saw.
  const customRow = $derived.by((): ComboboxOption<T> | null => {
    if (!allowCustom || loading) return null;
    const q = text.trim();
    if (!q || knownLabels.has(q.toLowerCase())) return null;
    const row = { label: bt('combobox.useQuery', { query: q }), value: q as T };
    // The query can be the *value* of an option. Of a tag, picking the row would
    // take the tag away; of a disabled option, it would pick that option.
    const taken =
      (multiple && isSelected(row)) || allOptions.some((o) => o.disabled && o.value === q);
    return taken ? null : row;
  });

  // Identity, not a marker field: `customRow` is one object per recompute, and
  // a real option can carry the same `value` (its label just differs).
  const isCustomRow = (opt: ComboboxOption<T>) => opt === customRow;

  // What a pick stores. Selecting the synthetic row must put the typed text
  // into the input, `seenOptions` and the tag — its prompt label never leaves
  // the listbox.
  const asPicked = (opt: ComboboxOption<T>): ComboboxOption<T> =>
    isCustomRow(opt) ? { label: String(opt.value), value: opt.value } : opt;

  // Flat list backing keyboard nav + aria-activedescendant. Kept in lockstep
  // with `filteredGroups` (same predicate, same option refs) so the virtual
  // cursor index always addresses a rendered option. The custom row is APPENDED
  // here rather than rendered beside the list, so cursor bounds, hover, click,
  // Enter and `aria-activedescendant` keep to the one option path.
  const filteredOptions = $derived(
    filteredGroups ? filteredGroups.flatMap((g) => g.options) : allOptions.filter(matchesQuery)
  );
  const filtered = $derived(customRow ? [...filteredOptions, customRow] : filteredOptions);

  // The rows on screen. While a request is in flight that is none: `filtered`
  // still holds the last answer then, and the cursor, Enter and
  // `aria-activedescendant` must not reach an option nobody sees.
  const rows = $derived(open && !loading ? filtered : []);

  // Flat index of each option within `filtered`, precomputed so the grouped
  // render path reads an option's keyboard-cursor index in O(1) instead of
  // `filtered.indexOf(opt)` per option (O(n²) per keystroke on a large grouped
  // list). Same first-occurrence semantics as `indexOf`.
  const filteredIndexByOption = $derived.by(() => {
    const map = new Map<ComboboxOption<T>, number>();
    filtered.forEach((opt, i) => {
      if (!map.has(opt)) map.set(opt, i);
    });
    return map;
  });

  // Debounced query runner. The effect tracks the search text (+ debounceMs);
  // each change resets the timer, and the fetch runs a tick later so bursty
  // typing collapses into one request. A per-run AbortController lets a newer
  // query cancel an older in-flight one, so a slow stale response can't
  // overwrite a fresh result.
  let inFlight: AbortController | undefined;
  $effect(() => {
    // Gated on `open` so no request fires in the background before the user
    // engages the field; opening (focus) searches with the current query.
    if (!queryFn || !open) {
      loading = false;
      return;
    }
    // The search is for `text`, but a selected value's label is read untracked:
    // an answer can rename the option (a stock count in its label), and searching
    // for the new name would bring the next answer, without end. Another value is
    // another search only where its label is the text: with `multiple` the value
    // is an array, which a pick or a parent's render replaces.
    if (!showsQuery) void heldValue;
    const valueLabel = showsQuery ? undefined : untrack(() => selectedOption?.label);
    const q = valueLabel ?? queryText;
    // Mark loading *synchronously*: a search is pending the moment the query
    // changes, not only once the debounced fetch starts. Otherwise the empty
    // `asyncOptions` would render the "no results" row for the whole debounce
    // window before "loading" appears — the opposite of the truth.
    loading = true;
    const timer = setTimeout(() => {
      inFlight?.abort();
      const controller = new AbortController();
      inFlight = controller;
      queryFn(q, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          asyncOptions = result;
          activeIndex = -1;
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || (err as { name?: string })?.name === 'AbortError')
            return;
          // Failure contract: the loading state ends (`finally`) and the
          // previous — now stale — options stay in place (no result-set
          // clobber; a UI error slot remains an open debt). The rejection is
          // handed to `onError`; without one it is surfaced DEV-only instead
          // of vanishing silently (ConfirmDialog onConfirm precedent). A
          // throwing `onError` is a consumer bug and deliberately escapes
          // (fail-loud, mirrors createCronRunner).
          if (onError) {
            onError(err);
          } else if (import.meta.env?.DEV) {
            console.warn('[Combobox] queryFn rejected:', err);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) loading = false;
        });
    }, debounceMs);
    // Abort the in-flight request as well as clearing the timer, so a
    // superseded / closed / unmounted search doesn't run to completion in the
    // background — the whole point of threading the AbortSignal through.
    return () => {
      clearTimeout(timer);
      inFlight?.abort();
    };
  });

  // `error` is the same signal that drives `aria-invalid` (`ff.invalid`), so
  // the visible frame and the announced state can never disagree. It also
  // reaches `resolveSlotClasses`, so a consumer `overrides` entry can target
  // the invalid state.
  const variantProps: ComboboxVariants = $derived({
    variant,
    tier: effectiveTier,
    size,
    open,
    disabled,
    // `|| undefined` rather than a plain `false`, matching Input: these props
    // are also matched against `BlocksProvider` `overrides`, where an entry
    // keyed `{ error: false }` must not fire on a valid field.
    error: ff.invalid,
    required: ff.required
  });
  const styles = $derived(comboboxVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Combobox',
      preset,
      variantProps,
      slotClassesProp,
      comboboxVariants.config
    )
  );

  // Focus stays on the `<input>` while the list is open — the active option is
  // surfaced via `aria-activedescendant`, not by moving DOM focus into the
  // listbox. After a selection, a clear or a removed tag it is put back there.
  //
  // Focus opens the list only where a Tab brought it. Focus from code does not:
  // the one put back here, the one a closing dialog or a window coming to the
  // front hands back, a consumer's `focus()`. A press is not told apart from
  // those by the `focus` event, so it opens through the input's `click`.
  //
  // Whether a Tab is held down right now. Plain `let`: read in `handleFocus`,
  // which the browser runs between the keydown and the keyup.
  let tabbing = false;

  // Single mutation point for internally-driven open changes, so
  // `onOpenChange` fires exactly once per transition (and never when the
  // consumer writes `bind:open` directly). The no-change guard also keeps
  // repeat opens quiet — e.g. typing while already open (`handleInput`) or
  // a click into a field that Tab has opened.
  function setOpen(next: boolean) {
    if (open === next) return;
    open = next;
    if (!next) activeIndex = -1;
    onOpenChange?.(next);
  }

  // Closes the list because the user has left the field, by whatever way. Multi
  // mode drops the search text, or a leftover filter would sit next to the tags.
  function leave() {
    setOpen(false);
    if (multiple) query = '';
  }

  function select(opt: ComboboxOption<T>) {
    if (opt.disabled) return;
    const picked = asPicked(opt);
    value = picked.value;
    writeQuery(picked.label);
    typing = null;
    seenOptions.set(picked.value, picked);
    setOpen(false);
    // Dispatch through the loose alias — the union's `onValueChange` param type
    // is the contravariant intersection `(T | null) & T[]`, which nothing is
    // assignable to; the alias erases the mode split (mirrors Select).
    reportValue(picked.value);
    inputEl?.focus();
  }

  function clear() {
    if (multiple) {
      // Clear all tags. `onRemoveTag` is reserved for single-value removals
      // (× / Backspace / toggle-off); a bulk clear signals through
      // `onValueChange([])` only. The listbox open state is left untouched.
      value = [] as T[];
      query = '';
      activeIndex = -1;
      reportValue([]);
      inputEl?.focus();
      return;
    }
    value = null;
    writeQuery('');
    typing = null;
    setOpen(false);
    reportValue(null);
    inputEl?.focus();
  }

  // Add or remove a value in multi mode. Selecting keeps the listbox open (so
  // several picks flow without re-opening) and clears the query to search the
  // next one; toggling an already-selected option off removes its tag.
  function toggleValue(opt: ComboboxOption<T>) {
    if (opt.disabled) return;
    const picked = asPicked(opt);
    const values = [...selectedValues];
    const idx = values.indexOf(picked.value);
    if (idx === -1) {
      // Adding — respect the cap. (A selected option is never blocked here.)
      if (maxItems != null && values.length >= maxItems) return;
      values.push(picked.value);
      seenOptions.set(picked.value, picked);
      value = values;
      reportValue(values);
    } else {
      values.splice(idx, 1);
      value = values;
      onRemoveTag?.(picked.value);
      reportValue(values);
    }
    query = '';
    activeIndex = -1;
    inputEl?.focus();
  }

  // Remove a single tag (× button or Backspace). Does not change the open state.
  function removeTag(v: T) {
    if (disabled) return;
    const values = selectedValues.filter((x) => x !== v);
    value = values;
    onRemoveTag?.(v);
    reportValue(values);
    inputEl?.focus();
  }

  function handleInput() {
    setOpen(true);
    activeIndex = -1;
  }

  function handleFocus() {
    // A value set by code leaves `query` as it was. From here on a consumer that
    // filters by it lists options for the text the field shows.
    if (query !== text) writeQuery(text);
    if (tabbing) setOpen(true);
  }

  // Typing ends as focus leaves the input, its buttons and the listbox. A value
  // the consumer kept or set meanwhile shows its label again.
  //
  // The list closes too where the focus went to another element: an on-screen
  // keyboard's "next" and a dialog that opens over the field send neither the
  // Tab nor the press the other two ways out are read from. Not where it went
  // nowhere, as when the window loses it.
  function handleFocusOut(event: FocusEvent) {
    const to = event.relatedTarget as Node | null;
    if (wrapperEl?.contains(to)) return;
    if (typing === 'now') endTyping();
    if (!to || !open) return;
    onceFocusLeft(
      () => wrapperEl,
      () => {
        if (open && closeOnClickOutside) leave();
      }
    );
  }

  // Chevron toggle: a click into the input only ever opens, so the chevron
  // button is the explicit way to close by pointer. Focus stays on the input
  // throughout (the chevron's onmousedown calls preventDefault).
  function toggleOpen() {
    if (disabled) return;
    if (open) {
      leave();
    } else {
      setOpen(true);
      inputEl?.focus();
    }
  }

  function scrollToActive() {
    tick().then(() => {
      if (!listboxEl) return;
      const el = listboxEl.querySelector('[data-active="true"]');
      if (el) el.scrollIntoView({ block: 'nearest' });
    });
  }

  function dismissByEscape(event: KeyboardEvent) {
    if (!open || !closeOnEscape) return;
    event.preventDefault();
    setOpen(false);
    onEscape?.();
    inputEl?.focus();
  }

  // An option takes the focus from assistive technology only (a press and Tab
  // leave it on the input). Escape has to close the list from there as well,
  // or it closes the surface around the field.
  function handleListKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') dismissByEscape(event);
  }

  // What Enter takes under `allowCustom` with no row highlighted: the text's own
  // row, or the option it names. Not a selected one, which it would take away.
  function typedRow() {
    const named = text.trim().toLowerCase();
    if (!allowCustom || !named) return undefined;
    return rows.find(
      (opt) =>
        isCustomRow(opt) ||
        (opt.label.toLowerCase() === named && !isOptionDisabled(opt) && !isSelected(opt))
    );
  }

  function handleKeydown(event: KeyboardEvent) {
    if (disabled || isComposing(event)) return;

    switch (event.key) {
      case 'ArrowDown': {
        event.preventDefault();
        if (!open) {
          setOpen(true);
          return;
        }
        const next = activeIndex + 1;
        if (next < rows.length) {
          activeIndex = next;
          // Skip disabled / at-cap options (see isOptionDisabled).
          while (activeIndex < rows.length && isOptionDisabled(rows[activeIndex])) activeIndex++;
          if (activeIndex >= rows.length) activeIndex = rows.length - 1;
        }
        scrollToActive();
        break;
      }
      case 'ArrowUp': {
        event.preventDefault();
        if (!open) {
          setOpen(true);
          return;
        }
        const prev = activeIndex - 1;
        if (prev >= 0) {
          activeIndex = prev;
          while (activeIndex >= 0 && isOptionDisabled(rows[activeIndex])) activeIndex--;
          if (activeIndex < 0) activeIndex = 0;
        }
        scrollToActive();
        break;
      }
      case 'Enter': {
        event.preventDefault();
        const opt = rows[activeIndex] ?? typedRow();
        if (opt && !isOptionDisabled(opt)) {
          if (multiple) toggleValue(opt);
          else select(opt);
        }
        break;
      }
      case 'Backspace': {
        // Multi: Backspace on an empty query removes the last tag (standard
        // tokenizer UX). Only when the query is empty, so it never eats a real
        // character delete.
        if (multiple && query === '' && selectedValues.length > 0) {
          event.preventDefault();
          removeTag(selectedValues[selectedValues.length - 1]);
        }
        break;
      }
      case 'Escape': {
        dismissByEscape(event);
        break;
      }
      case 'Tab': {
        // On to the next field, without picking the highlighted option. The
        // options are no tab stops, so nothing of the list is on the way.
        if (open) leave();
        break;
      }
      case 'Home': {
        if (open) {
          event.preventDefault();
          // First *activatable* option, not merely index 0 — same disabled /
          // at-cap skip the arrow keys apply (see isOptionDisabled). If every
          // option is disabled, stay at the start (mirrors ArrowUp's clamp).
          activeIndex = 0;
          while (activeIndex < rows.length && isOptionDisabled(rows[activeIndex])) activeIndex++;
          if (activeIndex >= rows.length) activeIndex = 0;
          scrollToActive();
        }
        break;
      }
      case 'End': {
        if (open) {
          event.preventDefault();
          // Last activatable option, scanning backwards past disabled ones;
          // all-disabled clamps to the end (mirrors ArrowDown's clamp).
          activeIndex = rows.length - 1;
          while (activeIndex >= 0 && isOptionDisabled(rows[activeIndex])) activeIndex--;
          if (activeIndex < 0) activeIndex = rows.length - 1;
          scrollToActive();
        }
        break;
      }
    }
  }

  function handleClickOutside(event: PointerEvent) {
    const target = event.target as Element;
    // Exclude the whole input wrapper (input + chevron toggle + clear button),
    // so clicking the chevron to close doesn't race this handler into a
    // close-then-reopen — and the label, whose click arrives at the input and
    // opens it. The listbox lives in the top layer (separate subtree).
    if (wrapperEl?.contains(target) || listboxEl?.contains(target)) return;
    if (target.closest?.('label')?.control === inputEl || !closeOnClickOutside) return;
    leave();
    onClickOutside?.();
  }

  $effect(() => {
    if (open) {
      // `pointerdown` (not `mousedown`) for reliable outside-dismiss on touch:
      // iOS fires `pointerdown` immediately on tap, whereas a synthetic
      // `mousedown` can be delayed or dropped when the tapped element is the
      // moving top-layer popover. Mirrors Popover's manual-mode dismiss.
      document.addEventListener('pointerdown', handleClickOutside);
      return () => document.removeEventListener('pointerdown', handleClickOutside);
    }
  });

  const panel = useFloatingPanel({
    reference: () => inputEl,
    floating: () => listboxEl,
    open: () => open,
    // The listbox always tracks the input width exactly; the generic panel
    // helper defaults to no width-sync, so the listbox pattern opts in.
    syncWidth: () => true
  });

  const listboxId = $derived(`${id}-listbox`);
  // The synthetic row's id drops the `-option-` segment every real id carries,
  // so no option value can produce it — two rows answering to one id would send
  // `aria-activedescendant` to whichever the DOM holds first.
  const optionId = (opt: ComboboxOption<T>) =>
    isCustomRow(opt) ? `${listboxId}-custom` : `${listboxId}-option-${opt.value}`;
  const activeDescendant = $derived(rows[activeIndex] ? optionId(rows[activeIndex]) : undefined);

  // Said by the status region at the end of the markup.
  const announcement = $derived.by(() => {
    if (!open) return '';
    if (loading) return loadingText;
    return rows.length === 0 ? noResultsText : '';
  });
</script>

<svelte:window
  onkeydowncapture={(event) => {
    tabbing = event.key === 'Tab';
  }}
  onkeyupcapture={() => {
    tabbing = false;
  }}
  onblur={() => {
    tabbing = false;
  }}
/>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.base, className)
    : styles.base({ class: [slotClasses?.base, className] })}
  {...restProps}
>
  {#if label}
    <label
      for={ff.fieldId}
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
    bind:this={wrapperEl}
    {@attach remote.block}
    onfocusout={handleFocusOut}
    class={unstyled
      ? (slotClasses?.inputWrapper ?? '')
      : styles.inputWrapper({ class: slotClasses?.inputWrapper })}
  >
    {#if multiple}
      <!--
        Multi-select tokenizer frame. The visible border/background/focus-ring
        lives on this `control` div (not the borderless search input inside it),
        so selected tags and the search field share one bordered box that grows
        as tags wrap. Single mode keeps the input-as-frame layout untouched.
      -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <!-- biome-ignore lint/a11y/noStaticElementInteractions: a mousedown on the frame focuses the input, which keyboard users reach directly -->
      <div
        class={unstyled
          ? (slotClasses?.control ?? '')
          : styles.control({ class: slotClasses?.control })}
        onmousedown={(e) => {
          // Clicking the empty frame area (not a tag or the input) focuses the
          // input; `preventDefault` keeps focus from leaving on the mousedown.
          if (e.target === e.currentTarget) {
            e.preventDefault();
            inputEl?.focus();
            if (!disabled) setOpen(true);
          }
        }}
      >
        <!--
          Keyed with a positional suffix (matching the hidden inputs below), not
          the bare value: a malformed bound array with a repeated value would
          otherwise throw `each_key_duplicate`. Internal mutations never create
          duplicates (toggleValue guards on indexOf), so for valid input this is
          a stable per-position key.
        -->
        {#each selectedTags as opt, i (`${String(opt.value)}-${i}`)}
          {#if customTag}
            {@render customTag(opt, () => removeTag(opt.value))}
          {:else}
            <span
              class={unstyled ? (slotClasses?.tag ?? '') : styles.tag({ class: slotClasses?.tag })}
            >
              <span
                class={unstyled
                  ? (slotClasses?.tagLabel ?? '')
                  : styles.tagLabel({ class: slotClasses?.tagLabel })}>{opt.label}</span
              >
              <button
                type="button"
                {disabled}
                class={unstyled
                  ? (slotClasses?.tagRemove ?? '')
                  : styles.tagRemove({ class: slotClasses?.tagRemove })}
                onclick={() => removeTag(opt.value)}
                aria-label={bt('accessibility.removeTag', { label: opt.label })}
              >
                <CloseIcon />
              </button>
            </span>
          {/if}
        {/each}
        {@render searchField(
          unstyled ? (slotClasses?.search ?? '') : styles.search({ class: slotClasses?.search })
        )}
      </div>
    {:else}
      {@render searchField(
        unstyled ? (slotClasses?.input ?? '') : styles.input({ class: slotClasses?.input })
      )}
    {/if}

    {#if clearable && hasValue}
      <button
        type="button"
        {disabled}
        class={unstyled ? (slotClasses?.clear ?? '') : styles.clear({ class: slotClasses?.clear })}
        onclick={clear}
        aria-label={bt('accessibility.clearSelection')}
      >
        <CloseIcon class="h-3.5 w-3.5" />
      </button>
    {:else}
      <button
        type="button"
        tabindex={-1}
        {disabled}
        aria-label={bt('accessibility.toggleOptions')}
        aria-controls={listboxId}
        aria-expanded={open}
        onmousedown={(e) => e.preventDefault()}
        onclick={toggleOpen}
        class={unstyled
          ? (slotClasses?.chevronButton ?? '')
          : styles.chevronButton({ class: slotClasses?.chevronButton })}
      >
        <ChevronDownIcon
          class={unstyled
            ? (slotClasses?.chevron ?? '')
            : styles.chevron({ class: slotClasses?.chevron })}
        />
      </button>
    {/if}

    {#if name}
      {#if typeof posted !== 'string'}
        <!-- One hidden input per selected value, so the form payload shape is
             consistent (zero-or-more) regardless of how many tags are picked. -->
        {#each posted as v, i (`${v}-${i}`)}
          <input type="hidden" {@attach remote.control} {name} {disabled} value={v} />
        {/each}
      {:else}
        <input type="hidden" {@attach remote.control} {name} {disabled} value={posted} />
      {/if}
    {/if}

    <!--
      Listbox stays mounted so `bind:this` and `aria-controls` are stable across
      open/close cycles. In top-layer mode the `popover="manual"` UA-rule
      `[popover]:not(:popover-open)` hides it until `showPopover()` runs; inside a
      modal dialog (`panel.topLayer === false`) the popover attribute is dropped
      and `display` drives visibility instead, so the listbox renders in the
      dialog's own top-layer subtree (Codeberg #23).

      The positioning frame is applied with per-property `style:` directives, NOT
      a single `style={…}` string: a dynamic `style={…}` compiles to
      `setAttribute('style')`, replacing the whole attribute and wiping the
      `left`/`top` Floating UI writes imperatively (the iOS `inset: auto` clobber
      behind Codeberg #23). `style:` directives and Floating UI's writes are both
      per-property and never overwrite one another.
    -->
    <div
      bind:this={listboxEl}
      id={listboxId}
      role="listbox"
      aria-multiselectable={multiple || undefined}
      popover={panel.topLayer ? 'manual' : null}
      tabindex={-1}
      class={unstyled
        ? (slotClasses?.listbox ?? '')
        : styles.listbox({ class: slotClasses?.listbox })}
      style:position={panel.strategy}
      style:inset="auto"
      style:margin="0"
      style:overflow-y="auto"
      style:display={floatingPanelHidden(panel, open) ? 'none' : null}
      onpointerdown={keepFocus}
      onkeydown={handleListKeydown}
    >
      {#if open}
        <!-- A listbox owns options only, so its two texts are hidden from the
             accessibility tree here; the status region below says them. -->
        {#if loading}
          <div
            class={unstyled
              ? (slotClasses?.loading ?? '')
              : styles.loading({ class: slotClasses?.loading })}
            aria-hidden="true"
          >
            {loadingText}
          </div>
        {:else if filtered.length === 0}
          <div
            class={unstyled
              ? (slotClasses?.noResults ?? '')
              : styles.noResults({ class: slotClasses?.noResults })}
            aria-hidden="true"
          >
            {noResultsText}
          </div>
        {:else if filteredGroups}
          {#each filteredGroups as group, i (`${group.label}-${i}`)}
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
              {#each group.options as opt (opt.value)}
                {@render optionButton(opt, filteredIndexByOption.get(opt) ?? -1)}
              {/each}
            </div>
          {/each}
          <!-- The synthetic row belongs to no section, so it follows the groups. -->
          {#if customRow}
            {@render optionButton(customRow, filteredIndexByOption.get(customRow) ?? -1)}
          {/if}
        {:else}
          <!-- Keyed by the object for the synthetic row: its `value` is the typed
               text, which a real option is free to carry as its own. -->
          {#each filtered as opt, i (isCustomRow(opt) ? opt : opt.value)}
            {@render optionButton(opt, i)}
          {/each}
        {/if}
      {/if}
    </div>

    <!-- In the DOM before its text, which is what gets a change announced. The
         text stays the same from key to key over `options`, so typing on is not
         commented. With `queryFn` a key says `loadingText` again whenever the
         search before it has been answered. -->
    <div class="sr-only" role="status">{announcement}</div>
  </div>

  <!-- Combobox is the one field whose helper has a slot of its own: the two
       tones are slot constants here, not a `messageType` axis, so the helper
       arm keeps reading quiet while the field is invalid. -->
  <CoreFieldMessage
    {error}
    {helper}
    errorId={ff.errorId}
    helperId={ff.helperId}
    class={unstyled
      ? (slotClasses?.message ?? '')
      : styles.message({ class: slotClasses?.message })}
    helperClass={unstyled
      ? (slotClasses?.helper ?? '')
      : styles.helper({ class: slotClasses?.helper })}
  />
</div>

<!--
  Single option renderer, shared by the flat and grouped listbox paths. `i` is
  the option's index in the flattened `filtered` array — the same index the
  keyboard cursor (`activeIndex`) and `aria-activedescendant` address, so a
  grouped option highlights and selects identically to a flat one.
-->
{#snippet optionButton(opt: ComboboxOption<T>, i: number)}
  {const isActive = $derived(i === activeIndex)}
  {const selected = $derived(isSelected(opt))}
  {const optDisabled = $derived(isOptionDisabled(opt))}
  <button
    id={optionId(opt)}
    type="button"
    tabindex={-1}
    role="option"
    aria-selected={selected}
    aria-disabled={optDisabled || undefined}
    data-active={isActive}
    disabled={optDisabled}
    class={unstyled
      ? resolveClassChain(
          slotClasses?.option,
          isActive ? slotClasses?.optionActive : undefined,
          selected ? slotClasses?.optionSelected : undefined
        )
      : styles.option({
          // Four explicit sources rather than two folded pairs: the library's
          // state slots first, the consumer's entries after them, so a
          // `slotClasses.option` wins the bucket against `optionActive`'s own
          // `bg-*` the way it wins against the base slot's. Chaining the two
          // resolved pairs put the library last and inverted that.
          class: [
            isActive ? styles.optionActive() : undefined,
            selected ? styles.optionSelected() : undefined,
            slotClasses?.option,
            isActive ? slotClasses?.optionActive : undefined,
            selected ? slotClasses?.optionSelected : undefined
          ]
        })}
    onclick={() => (multiple ? toggleValue(opt) : select(opt))}
    onmousemove={(event) => {
      if (!optDisabled && pointerMoved(event)) activeIndex = i;
    }}
  >
    <!-- The synthetic row is in none of the consumer's arrays and its label is
         a prompt, so their renderer is never handed it. -->
    {#if customOption && !isCustomRow(opt)}
      {@render customOption(opt, selected)}
    {:else}
      <span class="flex-1 truncate">{opt.label}</span>
      {#if opt.hint}
        <!-- No aria-hidden: the hint is part of the option's accessible name. -->
        <span
          class={unstyled
            ? (slotClasses?.optionHint ?? '')
            : styles.optionHint({ class: slotClasses?.optionHint })}>{opt.hint}</span
        >
      {/if}
      <!--
        Always rendered (reserved space) and faded in via opacity — parity
        with Select's optionCheck mechanic, so selecting never shifts layout.
      -->
      <CheckMarkIcon
        class={unstyled
          ? (slotClasses?.optionCheck ?? '')
          : styles.optionCheck({
              class: [selected ? 'opacity-100' : undefined, slotClasses?.optionCheck]
            })}
      />
    {/if}
  </button>
{/snippet}

<!--
  The single search input, shared by both modes. Single mode styles it as the
  full bordered frame (`input` slot); multi mode renders it borderless (`search`
  slot) inside the tokenizer `control`. Factored into a snippet so the ARIA
  wiring lives in one place. `required` is single-mode only — in multi the input
  is transient search text (cleared after each pick), so a native `required` on
  it would wrongly block submit even with tags selected.

  A consumer `aria-label` or `aria-labelledby` is forwarded onto the input
  (destructured out of restProps so it never lands on the role-less wrapper `<div>` —
  axe aria-prohibited-attr), the first ONLY when no visible `label` renders. Unlike Select —
  which names its trigger via `aria-labelledby` (HIGHER ARIA precedence than
  aria-label) — Combobox names the input via a native `<label for>` (LOWER
  precedence than aria-label), so an unconditional aria-label would override a
  visible label. Gating on `label` keeps the visible label authoritative.
-->
{#snippet searchField(cls: string)}
  <!-- svelte-ignore a11y_autofocus -->
  <!-- biome-ignore-start lint/a11y/noAutofocus: false unless the consumer asks for it -->
  <input
    bind:this={inputEl}
    {@attach mintAttachment(mint, { enabled: !disabled })}
    {@attach reportNoValue}
    id={ff.fieldId}
    type="text"
    role="combobox"
    aria-expanded={open}
    aria-controls={listboxId}
    aria-activedescendant={activeDescendant}
    aria-autocomplete="list"
    aria-invalid={ff.invalid ? 'true' : undefined}
    aria-describedby={describedBy}
    aria-label={label ? undefined : ariaLabel}
    aria-labelledby={ariaLabelledby}
    autocomplete="off"
    class={cls}
    placeholder={effectivePlaceholder}
    {disabled}
    {autofocus}
    required={(!multiple && ff.required) || undefined}
    bind:value={() => text, acceptText}
    defaultValue={selectedOption?.label ?? ''}
    oninput={handleInput}
    onfocus={handleFocus}
    onclick={() => setOpen(true)}
    onkeydown={handleKeydown}
  />
  <!-- biome-ignore-end lint/a11y/noAutofocus: false unless the consumer asks for it -->
{/snippet}
