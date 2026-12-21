<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import { Calendar } from '#lib/components/Calendar/index.js';
  import CalendarIconDefault from '#lib/icons/CalendarIcon.svelte';
  import CloseIconDefault from '#lib/icons/CloseIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import { warnRemovedDisabledDates } from '#lib/internal/date-grid/removed-disabled-dates.js';
  // ⚠ Mirror non-trivial changes to DateRangePicker.svelte (or vice
  // versa) — these two pickers share ~90% of state-machine logic.
  import { Input } from '#lib/primitives/Input/index.js';
  import { Popover } from '#lib/primitives/Popover/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { coerceToDate, toDateInputValue } from '#lib/utils/date.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { DatePickerProps } from '.';
  import { formatDateInput, isDateAllowed, parseDateInput } from './datepicker.engine';
  import {
    type DatePickerSlots,
    datePickerIconButtonClass,
    datePickerVariants
  } from './datepicker.variants';

  const bt = useBlocksI18n();

  const CalendarIcon = resolveIcon('calendar', CalendarIconDefault);
  const CloseIcon = resolveIcon('close', CloseIconDefault);

  const theme = useThemeProps('DatePicker', () => preset);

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
    // A popover is no place for elastic height: paging March → April → May made
    // the overlay jump between 4, 5 and 6 week rows (319–415px measured), and
    // every jump moves the grid out from under the pointer mid-click. An
    // embedded <Calendar> may still breathe — this default is the two pickers'.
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
    name: nameProp,
    field,
    valueFormat = 'date',
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    onkeydown: onkeydownProp,
    onfocusout: onfocusoutProp,
    // The text field is what takes focus; restProps land on the role-less root.
    'aria-labelledby': ariaLabelledby,
    'aria-describedby': ariaDescribedby,
    ...restProps
  }: DatePickerProps = $props();

  // svelte-ignore state_referenced_locally
  if (import.meta.env?.DEV) warnRemovedDisabledDates('DatePicker', restProps);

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
  const popoverId = `datepicker-${propsId}-popover`;

  let open = $state(false);
  let triggerEl: HTMLDivElement | undefined = $state();
  let calendarButtonEl: HTMLButtonElement | undefined = $state();
  let calendarPanelEl: HTMLDivElement | undefined = $state();
  let userDraft = $state<string | null>(null);
  let focused = $state(false);
  let parseError = $state<string | undefined>();

  const dateValue = $derived(coerceToDate(value));
  const formattedValue = $derived(
    dateValue ? formatDateInput(dateValue, resolvedLocale, displayFormat) : ''
  );

  // Single source of truth for what the input renders. The user-typed
  // draft sticks around while the input is focused *or* a parse error
  // is showing — both are signals that the user wants to see what they
  // last typed, not the canonical formatted value.
  const inputValue = $derived(
    userDraft !== null && (focused || parseError) ? userDraft : formattedValue
  );

  const hiddenValue = $derived.by(() => {
    if (!dateValue) return '';
    return valueFormat === 'iso' ? dateValue.toISOString() : toDateInputValue(dateValue);
  });

  const remote = useRemoteField(
    'DatePicker',
    () => ({ field, type: 'text', name: nameProp }),
    () => hiddenValue
  );
  const name = $derived(remote.name);

  // A form reset keeps the value: a hidden input's value is its `value`
  // attribute, which a reset leaves alone, so the hidden input keeps posting
  // it. The typed draft and its parse error go, as a native input's typed text
  // does, and the text shows the value again.
  useFormReset(
    () => triggerEl,
    () => discardDraft
  );

  const effectivePlaceholder = $derived(placeholder ?? bt('datepicker.placeholder'));
  // The parse error outranks the field's issue: it is about what the field
  // shows now, the issue about what was last validated.
  const effectiveError = $derived(error ?? parseError ?? remote.issue);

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
      'DatePicker',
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

  const showClearIcon = $derived(clearable && !!dateValue && !disabled);

  // Size-aware overrides for the Input's right-icon area when we render
  // BOTH the clear and open buttons. Input's default `iconContainer` is
  // sized for one icon (w-7..w-14) — we widen it and bump `base`'s
  // right padding by the same amount so the input text doesn't collide.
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
        : ('md' as const)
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

  function commitDraft() {
    if (userDraft === null) return;
    const trimmed = userDraft.trim();
    if (trimmed === '') {
      if (dateValue !== undefined) {
        value = undefined;
        onValueChange?.(undefined);
      }
      parseError = undefined;
      userDraft = null;
      return;
    }
    const parsed = parseDateInput(trimmed, resolvedLocale, displayFormat);
    if (!parsed) {
      parseError = bt('datepicker.invalidDate');
      return;
    }
    if (!isDateAllowed(parsed, { minDate, maxDate, isDateDisabled })) {
      parseError = bt('datepicker.outOfRange');
      return;
    }
    parseError = undefined;
    if (!dateValue || dateValue.getTime() !== parsed.getTime()) {
      value = parsed;
      onValueChange?.(parsed);
    }
    userDraft = null;
  }

  function handleInput(e: Event) {
    userDraft = (e.currentTarget as HTMLInputElement).value;
    if (parseError) parseError = undefined;
  }

  function discardDraft() {
    userDraft = null;
    parseError = undefined;
  }

  // The text is derived from the draft and the value, and keystrokes reach the
  // draft through `handleInput`. Any other write (a form reset restoring the
  // input's default text) is dropped, and the binding's read-back puts the
  // derived text back into the input. `handleInput` listens in the capture
  // phase, ahead of the binding's listener: a browser runs microtasks between
  // a keystroke's listeners, so the read-back, one `tick()` after the binding's
  // listener, can come before a bubbling handler and type the old text over
  // the keystroke.
  function dropTextWrite() {}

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

  function handleSelect(newValue: Date | Date[] | { start: Date; end: Date } | undefined) {
    // Calendar in `selectionMode="single"` always emits a Date.
    if (!(newValue instanceof Date)) {
      console.warn(
        '[DatePicker] expected Date from Calendar (selectionMode="single") but received',
        { received: newValue }
      );
      return;
    }
    // Picking the date the field holds — the button may just have committed it — is no change.
    if (!dateValue || dateValue.getTime() !== newValue.getTime()) {
      value = newValue;
      onValueChange?.(newValue);
    }
    parseError = undefined;
    userDraft = null;
    if (closeOnSelect) {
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
    aria-labelledby={ariaLabelledby}
    aria-describedby={ariaDescribedby}
    aria-haspopup="dialog"
    autocomplete="off"
    spellcheck={false}
  >
    {#snippet rightIcon()}
      <!-- The calendar button carries the open state — `aria-expanded` is not
           allowed on the textbox — and sits outside the `{#if}`, so it stays
           one node while the clear button comes and goes. -->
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

  {#if name}
    <input type="hidden" {name} value={hiddenValue} />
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
        value={dateValue}
        onValueChange={handleSelect}
        selectionMode="single"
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
