<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import type { CalendarSelection, DateRange } from '#lib/components/Calendar/index.js';
  import { Calendar } from '#lib/components/Calendar/index.js';
  import CalendarIconDefault from '#lib/icons/CalendarIcon.svelte';
  import CloseIconDefault from '#lib/icons/CloseIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { warnRemovedDisabledDates } from '#lib/internal/date-grid/removed-disabled-dates.js';
  // ⚠ Mirror non-trivial changes to DatePicker.svelte (or vice versa)
  // — these two pickers share ~90% of state-machine logic.
  import { Input } from '#lib/primitives/Input/index.js';
  import { Popover } from '#lib/primitives/Popover/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { toDateInputValue } from '#lib/utils/date.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { DateRangePickerProps } from '.';
  import { formatDateRangeInput, isDateAllowed, parseDateRangeInput } from './datepicker.engine';
  import {
    type DatePickerSlots,
    datePickerIconButtonClass,
    datePickerVariants
  } from './datepicker.variants';

  const bt = useBlocksI18n();

  const CalendarIcon = resolveIcon('calendar', CalendarIconDefault);
  const CloseIcon = resolveIcon('close', CloseIconDefault);

  const theme = useThemeProps('DateRangePicker', () => preset);

  let {
    preset,
    value = $bindable(undefined),
    label,
    placeholder,
    displayFormat,
    error,
    helper,
    required = false,
    clearable = true,
    closeOnSelect = true,
    closeOnEscape = true,
    closeOnClickOutside = true,
    onEscape,
    onClickOutside,
    locale = 'auto',
    weekStartsOn = 1,
    showWeekNumbers = false,
    showOutsideDays = true,
    fixedWeeks = true,
    minDate,
    maxDate,
    isDateDisabled,
    calendarVariant = theme.calendarVariant ?? 'default',
    inputVariant = theme.inputVariant ?? 'outlined',
    size = theme.size ?? 'md',
    onValueChange,
    onOpenChange,
    disabled = false,
    mint = 'none',
    defaultMonth,
    defaultYear,
    name,
    startField,
    endField,
    valueFormat = 'date',
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    onkeydown: onkeydownProp,
    onfocusout: onfocusoutProp,
    ...restProps
  }: DateRangePickerProps = $props();

  // svelte-ignore state_referenced_locally
  if (import.meta.env?.DEV) warnRemovedDisabledDates('DateRangePicker', restProps);

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const styles = $derived(unstyled ? undefined : datePickerVariants());

  function slot(slotName: DatePickerSlots, extra?: string): string {
    const overrides = resolveClassChain(slotClasses?.[slotName], extra);
    return styles?.[slotName]({ class: overrides }) ?? overrides;
  }

  // --- Locale resolution ---
  // `'auto'` follows the active `<I18nProvider>`, matching CurrencyInput. Reading
  // the locale from context (not `Intl` with `undefined`) keeps SSR and hydration
  // on the same tag; without a provider it is the base locale (`en`). The helper
  // verifies the context value before it reaches `Intl` — see
  // @urbicon-ui/i18n's resolve-date-locale.ts for why the prop is trusted and the context is not.
  const i18nLocale = useI18n();
  const resolvedLocale = $derived(resolveDateLocale(locale, i18nLocale.locale));

  const propsId = $props.id();
  const popoverId = `daterangepicker-${propsId}-popover`;

  let open = $state(false);
  let triggerEl: HTMLDivElement | undefined = $state();
  let calendarButtonEl: HTMLButtonElement | undefined = $state();
  let calendarPanelEl: HTMLDivElement | undefined = $state();
  let userDraft = $state<string | null>(null);
  let focused = $state(false);
  let parseError = $state<string | undefined>();

  const formattedValue = $derived(
    value ? formatDateRangeInput(value.start, value.end, resolvedLocale, displayFormat) : ''
  );

  const inputValue = $derived(
    userDraft !== null && (focused || parseError) ? userDraft : formattedValue
  );

  function serialize(d: Date): string {
    if (Number.isNaN(d.getTime())) {
      console.warn('[DateRangePicker] cannot serialize Invalid Date', { d });
      return '';
    }
    return valueFormat === 'iso' ? d.toISOString() : toDateInputValue(d);
  }
  const hiddenStart = $derived(value ? serialize(value.start) : '');
  const hiddenEnd = $derived(value ? serialize(value.end) : '');

  const remoteStart = useRemoteField(
    'DateRangePicker',
    () => ({ field: startField, type: 'text', name: name && `${name}_start` }),
    () => hiddenStart
  );
  const remoteEnd = useRemoteField(
    'DateRangePicker',
    () => ({ field: endField, type: 'text', name: name && `${name}_end` }),
    () => hiddenEnd
  );

  // Both are read, not short-circuited: Kit warns in development about every
  // issue no `issues()` call returned, and the end's shows once the start's is gone.
  const fieldIssue = $derived([remoteStart.issue, remoteEnd.issue].find((m) => m !== undefined));

  const effectivePlaceholder = $derived(placeholder ?? bt('datepicker.rangePlaceholder'));
  // The parse error outranks the fields' issues: it is about what the field
  // shows now, the issues about what was last validated.
  const effectiveError = $derived(error ?? parseError ?? fieldIssue);

  // `datePickerVariants` has no axes — the root is a positioning context — so
  // this object feeds `resolveSlotClasses` alone, not a tv() call. Its keys are
  // the values the picker hands to the Input and the Calendar it wraps, which
  // is what an `overrides` rule on a picker can meaningfully name. `error` is
  // the state the field is actually in, parse failures included, and boolean,
  // because that is the axis shape on every field a rule may be written against.
  const variantProps = $derived({
    size,
    inputVariant,
    calendarVariant,
    disabled,
    error: !!effectiveError
  });
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'DateRangePicker',
      preset,
      variantProps,
      slotClassesProp,
      datePickerVariants.config
    )
  );

  const iconSize = $derived(
    size === 'xs' ? 12 : size === 'sm' ? 14 : size === 'lg' || size === 'xl' ? 18 : 16
  );

  const iconButtonClass = $derived(
    datePickerIconButtonClass(slotClasses?.iconButton, size ?? 'md', unstyled)
  );

  const showClearIcon = $derived(clearable && !!value && !disabled);

  // See DatePicker.svelte for rationale — Input's default icon area is
  // sized for one icon; we widen it (and the right-padding of the input
  // body) when rendering both clear and open buttons.
  const dualIconClasses = $derived.by(() => {
    if (!showClearIcon) return undefined;
    const sizes = {
      xs: { container: 'w-12', padding: 'pr-12' },
      sm: { container: 'w-14', padding: 'pr-14' },
      md: { container: 'w-[4.5rem]', padding: 'pr-[4.5rem]' },
      lg: { container: 'w-20', padding: 'pr-20' },
      xl: { container: 'w-24', padding: 'pr-24' }
    } as const;
    return sizes[size ?? 'md'];
  });

  const calendarSize = $derived(
    size === 'xs' || size === 'sm'
      ? ('sm' as const)
      : size === 'lg' || size === 'xl'
        ? ('md' as const)
        : ('sm' as const)
  );

  const calendarValue = $derived(
    value ? ({ start: value.start, end: value.end } as CalendarSelection) : undefined
  );

  function setOpen(newOpen: boolean) {
    if (open === newOpen) return;
    open = newOpen;
    onOpenChange?.(newOpen);
  }

  function focusInput() {
    const input = triggerEl?.querySelector<HTMLInputElement>('input:not([type="hidden"])');
    input?.focus();
  }

  function isSameDay(a: Date, b: Date): boolean {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }

  function rangesEqual(a: DateRange, b: DateRange): boolean {
    return isSameDay(a.start, b.start) && isSameDay(a.end, b.end);
  }

  function commitDraft() {
    if (userDraft === null) return;
    const trimmed = userDraft.trim();
    if (trimmed === '') {
      if (value !== undefined) {
        value = undefined;
        onValueChange?.(undefined);
      }
      parseError = undefined;
      userDraft = null;
      return;
    }
    const parsed = parseDateRangeInput(trimmed, resolvedLocale, displayFormat);
    if (!parsed) {
      parseError = bt('datepicker.invalidRange');
      return;
    }
    const constraints = { minDate, maxDate, isDateDisabled };
    if (!isDateAllowed(parsed.start, constraints) || !isDateAllowed(parsed.end, constraints)) {
      parseError = bt('datepicker.outOfRange');
      return;
    }
    parseError = undefined;
    if (!value || !rangesEqual(value, parsed)) {
      value = parsed;
      onValueChange?.(parsed);
    }
    userDraft = null;
  }

  function handleInput(e: Event) {
    userDraft = (e.currentTarget as HTMLInputElement).value;
    if (parseError) parseError = undefined;
  }

  // The text is derived from the draft and the range, and keystrokes reach the
  // draft through `handleInput`. Any other write (a form reset restoring the
  // input's default text) is dropped, and the binding's read-back puts the
  // derived text back into the input. `handleInput` listens in the capture
  // phase, ahead of the binding's listener: a browser runs microtasks between
  // a keystroke's listeners, so the read-back, one `tick()` after the binding's
  // listener, can come before a bubbling handler and type the old text over
  // the keystroke.
  function dropTextWrite() {}

  function discardDraft() {
    userDraft = null;
    parseError = undefined;
  }

  // A form reset keeps the range: a hidden input's value is its `value`
  // attribute, which a reset leaves alone, so the hidden inputs keep posting
  // it. The typed draft and its parse error go, as a native input's typed text
  // does, and the text shows the range again.
  useFormReset(
    () => triggerEl,
    () => discardDraft
  );

  function handleFocus() {
    // A draft held while focus was in the calendar or on a button survives the way back.
    userDraft ??= formattedValue;
    focused = true;
  }

  // Listens on the root and on the calendar panel, which the Popover renders
  // outside the root. Focus moving between the field, its two buttons and the
  // calendar is still editing; focus leaving all of them commits the draft —
  // the field shows the draft, so the form must not submit the old value.
  function handleFocusOut(e: FocusEvent) {
    const next = e.relatedTarget;
    if (next instanceof Node && (triggerEl?.contains(next) || calendarPanelEl?.contains(next))) {
      return;
    }
    focused = false;
    commitDraft();
  }

  // Focus inside the calendar falls to the body when it closes: Popover returns
  // it to `triggerElement`, here the root, which is not focusable. The calendar
  // button is the control that opened it. Only from inside the panel — Escape
  // reaches the Popover wherever focus is.
  function refocusFromPanel() {
    if (calendarPanelEl?.contains(document.activeElement)) calendarButtonEl?.focus();
  }

  function handlePopoverEscape() {
    refocusFromPanel();
    onEscape?.();
  }

  function handleKeydown(e: KeyboardEvent) {
    if (disabled) return;
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!open) setOpen(true);
        break;
      case 'Enter':
        // Enter on the clear or calendar button is that button's own. `focused`
        // cannot tell: it stays true while focus sits on either (see handleFocusOut).
        if (!(e.target instanceof HTMLInputElement)) break;
        if (open) {
          e.preventDefault();
          setOpen(false);
        } else if (focused) {
          e.preventDefault();
          commitDraft();
        }
        break;
      case 'Escape':
        if (open) {
          e.preventDefault();
          setOpen(false);
          onEscape?.();
        } else if (focused && userDraft !== null && userDraft !== formattedValue) {
          e.preventDefault();
          userDraft = null;
          parseError = undefined;
        }
        break;
    }
  }

  function handleSelect(newValue: CalendarSelection | undefined) {
    if (!newValue) return;
    if (newValue instanceof Date || Array.isArray(newValue)) {
      console.warn(
        '[DateRangePicker] expected DateRange from Calendar (selectionMode="range") but received',
        { received: newValue }
      );
      return;
    }
    const range: DateRange = newValue;

    // Calendar emits start === end on the first click and completes on
    // the second. We always update the bound value (so the calendar
    // shows the in-progress selection visually) but only fire
    // `onValueChange` on completion so consumers don't see an
    // intermediate `{start: d, end: d}` as a deliberate change.
    const isComplete = !isSameDay(range.start, range.end);

    value = range;
    // Every completed range is reported, equal or not: the first click already
    // overwrote the range it replaced, and a hand-kept copy of it drifts from a
    // consumer that rewrites `value` one-way, which then misses a real change.
    if (isComplete) onValueChange?.(range);
    parseError = undefined;
    userDraft = null;

    if (closeOnSelect && isComplete) {
      setOpen(false);
      refocusFromPanel();
    }
  }

  function handleClear() {
    value = undefined;
    onValueChange?.(undefined);
    userDraft = null;
    parseError = undefined;
    setOpen(false);
    focusInput();
  }

  function handleIconClick() {
    if (disabled) return;
    if (open) {
      setOpen(false);
      focusInput();
      return;
    }
    // The calendar opens on what the field shows.
    commitDraft();
    setOpen(true);
  }
</script>

<!-- biome-ignore lint/a11y/noStaticElementInteractions: listens for keydown and focusout bubbling from the input inside -->
<div
  {...restProps}
  bind:this={triggerEl}
  class={slot('base', className)}
  onkeydown={composeHandlers(handleKeydown, onkeydownProp)}
  onfocusout={composeHandlers(handleFocusOut, onfocusoutProp)}
>
  <Input
    {unstyled}
    bind:value={() => inputValue, dropTextWrite}
    {label}
    error={effectiveError}
    {helper}
    placeholder={effectivePlaceholder}
    {disabled}
    {required}
    {size}
    {mint}
    variant={inputVariant}
    slotClasses={dualIconClasses
      ? { base: dualIconClasses.padding, iconContainer: dualIconClasses.container }
      : undefined}
    oninputcapture={handleInput}
    onfocus={handleFocus}
    aria-haspopup="dialog"
    autocomplete="off"
    spellcheck={false}
  >
    {#snippet rightIcon()}
      <!-- The calendar button carries the open state — `aria-expanded` is not
           allowed on the textbox — and sits outside the `{#if}`, so it stays
           one node while the clear button comes in: mid-selection, since the
           first calendar click sets a value with the calendar still open. -->
      <span class={unstyled ? undefined : 'inline-flex items-center gap-0.5'}>
        {#if showClearIcon}
          <button
            type="button"
            class={iconButtonClass}
            onclick={handleClear}
            {disabled}
            aria-label={bt('accessibility.clearInput')}
          >
            <CloseIcon size={iconSize} />
          </button>
        {/if}
        <button
          bind:this={calendarButtonEl}
          type="button"
          class={iconButtonClass}
          onclick={handleIconClick}
          {disabled}
          aria-label={bt('datepicker.openCalendar')}
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
        >
          <CalendarIcon size={iconSize} />
        </button>
      </span>
    {/snippet}
  </Input>

  {#if remoteStart.name}
    <input type="hidden" name={remoteStart.name} value={hiddenStart} />
  {/if}
  {#if remoteEnd.name}
    <input type="hidden" name={remoteEnd.name} value={hiddenEnd} />
  {/if}
</div>

{#if triggerEl}
  <Popover
    {unstyled}
    id={popoverId}
    triggerElement={triggerEl}
    bind:open
    autoTrigger={false}
    placement="bottom-start"
    offsetDistance={4}
    {closeOnEscape}
    {closeOnClickOutside}
    onEscape={handlePopoverEscape}
    {onClickOutside}
    {onOpenChange}
  >
    <div bind:this={calendarPanelEl} class="p-2" onfocusout={handleFocusOut}>
      <Calendar
        {unstyled}
        value={calendarValue}
        onValueChange={handleSelect}
        selectionMode="range"
        view="month"
        showViewSwitcher={false}
        showLegend={false}
        showEventList={false}
        animated={false}
        variant={calendarVariant}
        size={calendarSize}
        locale={resolvedLocale}
        {weekStartsOn}
        {showWeekNumbers}
        {showOutsideDays}
        {fixedWeeks}
        {minDate}
        {maxDate}
        {isDateDisabled}
        {defaultMonth}
        {defaultYear}
      />
    </div>
  </Popover>
{/if}
