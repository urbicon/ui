<script lang="ts">
  import { untrack } from 'svelte';
  import { createPersistentState, mintAttachment, useBlocksI18n } from '#lib';
  import CloseIconDefault from '#lib/icons/CloseIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { consumeWrapperCascade } from '#lib/provider/wrapper-cascade.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { getTierContext, useFormField } from '#lib/utils/index.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { markMounted, servedElement } from '#lib/utils/served-element.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { InputProps } from '.';
  import { type InputVariants, inputVariants } from './input.variants';

  const bt = useBlocksI18n();

  const CloseIcon = resolveIcon('close', CloseIconDefault);

  const theme = useThemeProps('Input', () => preset);

  let {
    preset,
    children,
    label,
    error: errorProp,
    helper,
    leftIcon,
    rightIcon,
    onLeftIconClick,
    onRightIconClick,
    leftIconAriaLabel,
    rightIconAriaLabel,
    clearable = false,
    onClear,
    tier,
    variant = theme.variant ?? 'outlined',
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'default',
    mint = 'none',
    disabled = false,
    required = false,
    readonly = false,
    value = $bindable(),
    name: nameProp,
    field,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    persistKey,
    persistStorage = 'localStorage',
    persistDebounceMs = 300,
    persistVersion = 1,
    persistNamespace,
    onkeydown: userOnKeydown,
    id: idProp,
    'aria-describedby': ariaDescribedby,
    ...restProps
  }: InputProps = $props();

  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'modify');

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  let inputRef = $state<HTMLInputElement>();

  // A new instance whenever a persist prop changes. Effects created while a
  // `$derived` evaluates are owned by it: Svelte destroys them before it
  // re-evaluates and with the component, so the replaced instance's auto-save
  // ends (and flushes) instead of running on beside the new one.
  const persisted = $derived(
    persistKey
      ? createPersistentState<string>({
          key: [persistKey, persistNamespace].filter(Boolean).join(':'),
          defaultValue: '',
          storage: persistStorage,
          debounceMs: persistDebounceMs,
          version: persistVersion,
          // Throws on anything but a string or a number: an entry that fails to
          // load reads as absent, so junk never wins over `value` the way a
          // stored value does. A number is what a `type="number"` field stored
          // up to 8.31; it reads as its text, and the first save after the
          // load writes that text back.
          deserialize: (s) => {
            const parsed: unknown = JSON.parse(s);
            if (typeof parsed === 'number') return String(parsed);
            if (typeof parsed !== 'string') throw new TypeError('neither a string nor a number');
            return parsed;
          }
        })
      : null
  );

  // The instance the field has been reconciled with. On an instance's first
  // run the stored value wins whenever one exists — `''` too, a field the user
  // cleared. With nothing stored, the text is written only for the field's
  // first instance (at mount, or when `persistKey` first arrives), where it is
  // the field's own text; on a switch from one entry to another it is what the
  // previous entry left on screen (another user's, under `persistNamespace`),
  // so the new entry waits for an edit. Every later run writes the field
  // through. `persisted` is read first and on every run: a derived nothing
  // reads freezes the effects it owns.
  let reconciled: typeof persisted = null;

  const toText = (held: unknown) => (held == null ? '' : String(held));

  // What Svelte's own `bind:value` hands the binding of a number-like input —
  // a number, `null` for an empty field — decided off the element's `type`, as
  // Svelte decides it. A string here would reach `bind:value={age}` as "7".
  function fromText(text: string): unknown {
    const type = inputRef?.type ?? restProps.type;
    if (type !== 'number' && type !== 'range') return text;
    return text === '' ? null : +text;
  }

  $effect(() => {
    const store = persisted;
    // `value` is read past the guard only, so a field without `persistKey` does not depend on it.
    if (!store) return;
    // `type="number"` binds a number; the entry holds its text, and
    // `fromText` turns it back.
    const text = toText(value);
    if (store !== reconciled) {
      const first = reconciled === null;
      reconciled = store;
      // The text of a refused submit is newer than the entry.
      if (store.hasStoredValue && !(first && sent !== undefined)) {
        value = fromText(store.value);
        return;
      }
      // An entry for '' would read as a cleared field and beat the consumer's
      // `value` on every later mount.
      if (!first || text === '') return;
    }
    store.value = text;
  });

  function postedText() {
    const text = toText(value);
    // The text of a number-like input can spell its number another way: "007".
    const shown = typeof value === 'number' ? inputRef?.value : undefined;
    return shown && Number(shown) === value ? shown : text;
  }

  // After the entry above has been restored: what a field mounts with is not
  // handed to its form.
  const remote = useRemoteField(
    'Input',
    () => ({ field, type: 'text', name: nameProp ?? undefined }),
    postedText
  );
  const error = $derived(errorProp ?? remote.issue);

  // A consumer-supplied `id` wins over the generated one: pairing an Input
  // with an external `<label for>` is only possible if the id we are handed
  // actually reaches the `<input>`. `$props.id()` may only appear as a
  // top-level initializer, hence the two-step derive.
  const propsId = $props.id();
  const fieldId = $derived(idProp ?? `input-${propsId}`);

  // A page rendered again after a refused submit shows the text that was sent.
  const sent = remote.sent(untrack(() => servedElement(fieldId)) !== undefined);
  if (sent !== undefined) value = fromText(String(sent));

  // A form reset (Kit's after a successful submit) keeps the text of an input
  // with a `field`, as every block with a field does. Not a password: kept, it
  // would stand in the `value` attribute for any script that records the page.
  // One that a button shows by switching `type` to "text" is still a password.
  let secret = false;
  $effect(() => {
    if (restProps.type === 'password') secret = true;
  });
  const formReset = useFormReset(
    () => (field ? inputRef : undefined),
    () => {
      if (inputRef && !secret) inputRef.defaultValue = postedText();
    }
  );
  function acceptValue(next: unknown) {
    const resetting = !!field && formReset.resetting();
    if (resetting && !secret) return;
    value = next;
    // Kit has read the form for this reset, and a `set()` now would mark the
    // emptied password as edited.
    if (resetting) remote.adopt();
  }

  const shouldShowClear = $derived(clearable && !!value && !disabled && !readonly);
  const effectiveRightIcon = $derived(shouldShowClear ? undefined : rightIcon);
  const hasLeftIcon = $derived(!!leftIcon);
  const hasRightIcon = $derived(!!(effectiveRightIcon || shouldShowClear));

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the input's active variants.
  const variantProps: InputVariants = $derived({
    tier: effectiveTier,
    variant,
    size,
    intent,
    disabled: disabled,
    readonly: readonly,
    error: !!error,
    required: required || undefined,
    hasLeftIcon: hasLeftIcon || undefined,
    hasRightIcon: hasRightIcon || undefined,
    messageType: error ? 'error' : 'helper'
  });

  const styles = $derived(inputVariants(variantProps));

  // A wrapper (NumberInput, CurrencyInput) hands its name down instead of
  // resolving a cascade of its own, so its `overrides` rules are matched
  // against the object above: the tier this field reads off a context, the
  // `messageType` it computes, the `error` boolean its axis is.
  const wrapperCascade = consumeWrapperCascade(() => wrapperSlotClasses ?? {});
  const wrapperSlotClasses = $derived(
    wrapperCascade &&
      resolveSlotClasses(
        blocksConfig,
        wrapperCascade.component,
        wrapperCascade.preset,
        variantProps,
        wrapperCascade.slotClasses,
        inputVariants.config
      )
  );

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Input',
      preset,
      variantProps,
      wrapperSlotClasses ?? slotClassesProp,
      inputVariants.config
    )
  );

  // ARIA wiring is shared with every form primitive — see `useFormField`.
  const ff = useFormField(() => ({
    fieldId,
    helper,
    error,
    required,
    disabled
  }));

  // Consumer-supplied `aria-describedby` (e.g. an external hint rendered
  // outside the component) merges with the internal error/helper chain
  // instead of being clobbered by it — internal descriptions first, the
  // consumer's supplemental one last.
  const describedBy = $derived(
    [ff.describedBy, ariaDescribedby].filter(Boolean).join(' ') || undefined
  );

  function handleClear() {
    if (disabled || readonly) return;
    if (field && inputRef) {
      // As an edit of the input itself, which is what the form listens to.
      inputRef.value = '';
      for (const type of ['input', 'change']) {
        inputRef.dispatchEvent(new Event(type, { bubbles: true }));
      }
    } else {
      value = '';
    }
    onClear?.();
    inputRef?.focus();
  }

  function handleLeftIconClick() {
    if (!disabled && onLeftIconClick) onLeftIconClick();
  }

  function handleRightIconClick() {
    if (!disabled && onRightIconClick) onRightIconClick();
  }

  function handleKeydown(event: KeyboardEvent & { currentTarget: EventTarget & HTMLInputElement }) {
    if (event.key === 'Escape' && shouldShowClear) {
      event.preventDefault();
      handleClear();
    }
    // Forward the consumer's onkeydown (NumberInput's Arrow-step, etc.) — Input's
    // own handler is hardcoded on the element, so without this it would swallow it.
    userOnKeydown?.(event);
  }
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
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
    class={unstyled
      ? (slotClasses?.container ?? '')
      : styles.container({ class: slotClasses?.container })}
  >
    {#if leftIcon}
      <div
        class={unstyled
          ? (slotClasses?.iconContainer ?? '')
          : styles.iconContainer({ iconPosition: 'left', class: slotClasses?.iconContainer })}
      >
        {#if onLeftIconClick}
          <button
            type="button"
            class={unstyled
              ? (slotClasses?.iconButton ?? '')
              : styles.iconButton({ class: slotClasses?.iconButton })}
            onclick={handleLeftIconClick}
            {disabled}
            aria-label={leftIconAriaLabel}
          >
            {@render leftIcon()}
          </button>
        {:else}
          <span
            class={unstyled
              ? (slotClasses?.iconDecoration ?? '')
              : styles.iconDecoration({ class: slotClasses?.iconDecoration })}
          >
            {@render leftIcon()}
          </span>
        {/if}
      </div>
    {/if}

    <input
      {...restProps}
      bind:this={inputRef}
      {@attach mintAttachment(mint, { enabled: !disabled })}
      {@attach markMounted}
      {@attach field && remote.native}
      bind:value={() => value, acceptValue}
      name={remote.name}
      id={ff.fieldId}
      class={unstyled ? (slotClasses?.base ?? '') : styles.base({ class: slotClasses?.base })}
      {disabled}
      {readonly}
      {required}
      aria-invalid={ff.invalid ? 'true' : undefined}
      aria-describedby={describedBy}
      onkeydown={handleKeydown}
    />

    {#if shouldShowClear}
      <div
        class={unstyled
          ? (slotClasses?.iconContainer ?? '')
          : styles.iconContainer({ iconPosition: 'right', class: slotClasses?.iconContainer })}
      >
        <button
          type="button"
          class={unstyled
            ? (slotClasses?.iconButton ?? '')
            : styles.iconButton({ class: slotClasses?.iconButton })}
          onclick={handleClear}
          aria-label={bt('accessibility.clearInput')}
        >
          <CloseIcon />
        </button>
      </div>
    {:else if effectiveRightIcon}
      <div
        class={unstyled
          ? (slotClasses?.iconContainer ?? '')
          : styles.iconContainer({ iconPosition: 'right', class: slotClasses?.iconContainer })}
      >
        {#if onRightIconClick}
          <button
            type="button"
            class={unstyled
              ? (slotClasses?.iconButton ?? '')
              : styles.iconButton({ class: slotClasses?.iconButton })}
            onclick={handleRightIconClick}
            {disabled}
            aria-label={rightIconAriaLabel}
          >
            {@render effectiveRightIcon()}
          </button>
        {:else}
          <span
            class={unstyled
              ? (slotClasses?.iconDecoration ?? '')
              : styles.iconDecoration({ class: slotClasses?.iconDecoration })}
          >
            {@render effectiveRightIcon()}
          </span>
        {/if}
      </div>
    {/if}
  </div>

  <CoreFieldMessage
    {error}
    {helper}
    errorId={ff.errorId}
    helperId={ff.helperId}
    class={unstyled
      ? (slotClasses?.message ?? '')
      : styles.message({ class: slotClasses?.message })}
  />

  {#if children}
    <div class="mt-1.5">
      {@render children()}
    </div>
  {/if}
</div>
