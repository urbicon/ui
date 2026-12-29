<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { flushSync, untrack } from 'svelte';
  import { useBlocksI18n } from '#lib';
  import type { CalendarSelection, DateRange } from '#lib/components/Calendar/index.js';
  import { Calendar } from '#lib/components/Calendar/index.js';
  import { isSameDay } from '#lib/date/index.js';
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
  import {
    formatDateRangeInput,
    isDateAllowed,
    parseDateRangeInput,
    type RefusedText
  } from './datepicker.engine';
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
    // The text field is what takes focus; restProps land on the role-less root.
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    'aria-describedby': ariaDescribedby,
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

  const heldTimes = $derived(value && `${value.start.getTime()} ${value.end.getTime()}`);
  const formattedValue = $derived(
    value ? formatDateRangeInput(value.start, value.end, resolvedLocale, displayFormat) : ''
  );

  // Text somebody typed and has not committed yet. `null` while the field shows
  // the range's own text, so leaving it has nothing to commit.
  let typed = $state<string | null>(null);
  // Committed text that was no range to take. It goes with the range it was typed over.
  let refused = $derived.by<RefusedText<DateRange> | null>(() => {
    void heldTimes;
    return null;
  });
  const parseError = $derived(refused ? bt(`datepicker.${refused.reason}`) : undefined);

  const inputValue = $derived(typed ?? refused?.text ?? formattedValue);

  function serialize(d: Date): string {
    if (Number.isNaN(d.getTime())) {
      console.warn('[DateRangePicker] cannot serialize Invalid Date', { d });
      return '';
    }
    return valueFormat === 'iso' ? d.toISOString() : toDateInputValue(d);
  }
  // Text that was refused as a range posts as none, the way a native date input
  // with `badInput` does: not the range it replaced on screen.
  const posted = $derived(parseError ? undefined : value);
  const hiddenStart = $derived(posted ? serialize(posted.start) : '');
  const hiddenEnd = $derived(posted ? serialize(posted.end) : '');

  const remoteStart = useRemoteField(
    'DateRangePicker',
    () => ({ field: startField, type: 'text', name: name && `${name}_start` }),
    () => hiddenStart,
    { change: 'leave' }
  );
  const remoteEnd = useRemoteField(
    'DateRangePicker',
    () => ({ field: endField, type: 'text', name: name && `${name}_end` }),
    () => hiddenEnd,
    { change: 'leave' }
  );
  // `change` waits for focus to leave: the first click in the calendar already
  // writes a range, of one day.
  function edited() {
    remoteStart.edited();
    remoteEnd.edited();
  }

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

  function rangesEqual(a: DateRange, b: DateRange): boolean {
    return isSameDay(a.start, b.start) && isSameDay(a.end, b.end);
  }

  function takeRange(range: DateRange) {
    if (!value || !rangesEqual(value, range)) {
      value = range;
      onValueChange?.(range);
    }
  }

  const isAllowed = (range: DateRange) =>
    [range.start, range.end].every((day) =>
      isDateAllowed(day, { minDate, maxDate, isDateDisabled })
    );

  function commitDraft() {
    const text = typed ?? refused?.text;
    if (text === undefined) return;
    discardDraft();
    if (text.trim() === '') {
      if (value !== undefined) {
        value = undefined;
        onValueChange?.(undefined);
        edited();
      }
      return;
    }
    const parsed = parseDateRangeInput(text, resolvedLocale, displayFormat, value);
    if (!parsed) {
      refused = { text, reason: 'invalidRange' };
    } else if (!isAllowed(parsed)) {
      refused = { text, reason: 'outOfRange', parsed };
    } else {
      takeRange(parsed);
    }
    edited();
  }

  // Another field often sets the limits, so they can come to allow a range they
  // had refused. It is taken then, as if committed now: left refused, a valid
  // range on screen would hold the form back and post nothing. An effect, because
  // taking it writes the consumer's `value` and calls `onValueChange`; it cannot
  // repeat, since what is taken is no longer refused.
  $effect(() => {
    if (refused?.reason !== 'outOfRange' || disabled || !isAllowed(refused.parsed)) return;
    // A reset can lift the limit itself (a native checkbox behind it, the form's
    // `onreset`) before it discards the text.
    if (formReset.resetting()) return;
    const { parsed } = refused;
    untrack(() => {
      discardDraft();
      takeRange(parsed);
    });
  });

  function handleInput(e: Event) {
    const text = (e.currentTarget as HTMLInputElement).value;
    typed = text === formattedValue ? null : text;
    refused = null;
    edited();
  }

  // The text is derived from the draft and the range, and keystrokes reach the
  // draft through `handleInput`. A write before the root is bound is text typed
  // before hydration, a draft too. Any other (a form reset restoring the
  // input's default text) is dropped, and the binding's read-back puts the
  // derived text back into the input. `handleInput` listens in the capture
  // phase, ahead of the binding's listener: a browser runs microtasks between
  // a keystroke's listeners, so the read-back, one `tick()` after the binding's
  // listener, can come before a bubbling handler and type the old text over
  // the keystroke.
  function acceptText(next: string) {
    if (!triggerEl && next !== formattedValue) typed = next;
  }

  // No `focusout` commits such a draft if focus has moved on since.
  $effect(() => {
    untrack(() => {
      if (!triggerEl?.contains(document.activeElement)) commitDraft();
    });
  });

  function discardDraft() {
    typed = null;
    refused = null;
  }

  // The visible field is a text input, which accepts any text, so a refused one
  // has to say itself what a native date input reports as `badInput`. A disabled
  // field is exempt from validation in the browser.
  function reportRefusal(node: HTMLInputElement) {
    node.setCustomValidity(parseError ?? '');
  }

  // A form reset keeps the range: a hidden input's value is its `value`
  // attribute, which a reset leaves alone, so the hidden inputs keep posting
  // it. The typed draft and its parse error go, as a native input's typed text
  // does, and the text shows the range again.
  const formReset = useFormReset(
    () => triggerEl,
    () => discardDraft
  );

  // Listens on the root and on the calendar panel, which the Popover renders
  // outside the root. Focus moving between the field, its two buttons and the
  // calendar is still editing; focus leaving all of them commits the draft —
  // the field shows the draft, so the form must not submit the old value.
  function handleFocusOut(e: FocusEvent) {
    const next = e.relatedTarget;
    if (next instanceof Node && (triggerEl?.contains(next) || calendarPanelEl?.contains(next))) {
      return;
    }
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
        // Enter on the clear or calendar button is that button's own.
        if (!(e.target instanceof HTMLInputElement)) break;
        e.preventDefault();
        commitDraft();
        setOpen(false);
        // A handler further up may submit the form in this very event
        // (Cmd+Enter), before Svelte would write the date into it.
        flushSync();
        break;
      case 'Escape':
        if (open) {
          e.preventDefault();
          setOpen(false);
          onEscape?.();
        } else if (typed !== null || refused) {
          e.preventDefault();
          discardDraft();
          edited();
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
    discardDraft();
    edited();

    if (closeOnSelect && isComplete) {
      setOpen(false);
      refocusFromPanel();
    }
  }

  function handleClear() {
    value = undefined;
    onValueChange?.(undefined);
    discardDraft();
    edited();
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
  {@attach remoteStart.block}
  {@attach remoteEnd.block}
  class={slot('base', className)}
  onkeydown={composeHandlers(handleKeydown, onkeydownProp)}
  onfocusout={composeHandlers(handleFocusOut, onfocusoutProp)}
>
  <Input
    {unstyled}
    bind:value={() => inputValue, acceptText}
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
    {@attach reportRefusal}
    aria-label={label ? undefined : ariaLabel}
    aria-labelledby={ariaLabelledby}
    aria-describedby={ariaDescribedby}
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
    <input
      type="hidden"
      {@attach remoteStart.control}
      name={remoteStart.name}
      {disabled}
      value={hiddenStart}
    />
  {/if}
  {#if remoteEnd.name}
    <input
      type="hidden"
      {@attach remoteEnd.control}
      name={remoteEnd.name}
      {disabled}
      value={hiddenEnd}
    />
  {/if}
</div>

{#if triggerEl}
  <Popover
    {unstyled}
    id={popoverId}
    aria-label={bt('datepicker.openCalendar')}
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
    <div
      bind:this={calendarPanelEl}
      {@attach remoteStart.block}
      {@attach remoteEnd.block}
      class="p-2"
      onfocusout={handleFocusOut}
    >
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
