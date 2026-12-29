<script lang="ts">
  import { untrack } from 'svelte';
  import { mintAttachment } from '#lib';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { getTierContext, useFormField } from '#lib/utils/index.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { markMounted, servedElement } from '#lib/utils/served-element.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { TextareaProps } from './index';
  import { autoResizeHeight, readAutosizeMetrics } from './textarea.autosize';
  import { type TextareaVariants, textareaVariants } from './textarea.variants';

  const theme = useThemeProps('Textarea', () => preset);

  let {
    preset,
    label,
    error: errorProp,
    helper,
    showCounter = false,
    counterWarningThreshold = 0.9,
    autoResize = false,
    minRows = 3,
    maxRows,
    tier,
    variant = theme.variant ?? 'outlined',
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'default',
    mint = 'none',
    disabled = false,
    required = false,
    readonly = false,
    value = $bindable(''),
    name: nameProp,
    field,
    maxlength,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    oninput: userOnInput,
    id: idProp,
    'aria-describedby': ariaDescribedby,
    ...restProps
  }: TextareaProps = $props();

  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'modify');

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  let textareaRef = $state<HTMLTextAreaElement>();

  // ARIA wiring is shared with every form primitive — see `useFormField`.
  // A consumer-supplied `id` wins over the generated one, so an external
  // `<label for>` can address the `<textarea>` (mirrors the Input role model).
  const propsId = $props.id();
  const fieldId = $derived(idProp ?? `textarea-${propsId}`);

  const text = $derived(value == null ? '' : String(value));
  const remote = useRemoteField(
    'Textarea',
    () => ({ field, type: 'text', name: nameProp ?? undefined }),
    () => text
  );
  const error = $derived(errorProp ?? remote.issue);

  // A page rendered again after a refused submit shows the text that was sent.
  const sent = remote.sent(untrack(() => servedElement(fieldId)) !== undefined);
  if (sent !== undefined) value = String(sent);

  // A form reset (Kit's after a successful submit) keeps the text of a textarea
  // with a `field`, as every block with a field does: it is the default from the
  // moment the reset begins. One that followed each key would cut the undo into
  // single letters.
  const formReset = useFormReset(
    () => (field ? textareaRef : undefined),
    () => {
      if (textareaRef) textareaRef.defaultValue = text;
    }
  );
  function acceptValue(next: typeof value) {
    if (field && formReset.resetting()) return;
    value = next;
  }

  const ff = useFormField(() => ({
    fieldId,
    helper,
    error,
    required,
    disabled
  }));

  // Consumer-supplied `aria-describedby` (e.g. an external hint rendered
  // outside the component) merges with the internal error/helper chain instead
  // of replacing it — internal descriptions first, the consumer's supplemental
  // one last (mirrors the Input role model).
  const describedBy = $derived(
    [ff.describedBy, ariaDescribedby].filter(Boolean).join(' ') || undefined
  );

  const charCount = $derived(typeof value === 'string' ? value.length : 0);
  const counterState = $derived.by(() => {
    if (!maxlength) return 'normal' as const;
    if (charCount > maxlength) return 'over' as const;
    if (charCount >= maxlength * counterWarningThreshold) return 'warning' as const;
    return 'normal' as const;
  });

  const showFooter = $derived(!!error || !!helper || (showCounter && maxlength));

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the textarea's active variants.
  const variantProps: TextareaVariants = $derived({
    tier: effectiveTier,
    variant,
    size,
    intent,
    autoResize: autoResize || undefined,
    disabled: disabled,
    readonly: readonly,
    error: !!error,
    required: required || undefined,
    messageType: error ? 'error' : 'helper',
    counterState
  });

  const styles = $derived(textareaVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Textarea',
      preset,
      variantProps,
      slotClassesProp,
      textareaVariants.config
    )
  );

  // Rows are counted in the line height the textarea computes, read at measure
  // time: the size ladder and the coarse-pointer font floor both change it.
  function adjustHeight() {
    if (!autoResize || !textareaRef) return;
    textareaRef.style.height = 'auto';

    const sized = autoResizeHeight(readAutosizeMetrics(textareaRef), minRows, maxRows);
    if (!sized) return;
    textareaRef.style.height = `${sized.height}px`;
    textareaRef.style.overflowY = sized.overflow ? 'auto' : 'hidden';
  }

  $effect(() => {
    if (autoResize && textareaRef) {
      // The computed style is not reactive; `size` is what swaps the line height.
      void value;
      void size;
      adjustHeight();
    }
  });

  function handleInput(event: Event & { currentTarget: EventTarget & HTMLTextAreaElement }) {
    if (autoResize) adjustHeight();
    // Forward the consumer's oninput — Textarea's own handler sits after
    // `{...restProps}` on the element, so without this it would swallow it
    // (same class as Input's onkeydown forward).
    userOnInput?.(event);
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

  <textarea
    {...restProps}
    bind:this={textareaRef}
    {@attach mintAttachment(mint, { enabled: !disabled })}
    {@attach markMounted}
    {@attach field && remote.native}
    bind:value={() => value, acceptValue}
    name={remote.name}
    id={ff.fieldId}
    class={unstyled ? (slotClasses?.base ?? '') : styles.base({ class: slotClasses?.base })}
    rows={autoResize ? minRows : (restProps.rows ?? minRows)}
    {maxlength}
    {disabled}
    {readonly}
    {required}
    aria-invalid={ff.invalid ? 'true' : undefined}
    aria-describedby={describedBy}
    oninput={handleInput}></textarea>

  {#if showFooter}
    <div
      class={unstyled ? (slotClasses?.footer ?? '') : styles.footer({ class: slotClasses?.footer })}
    >
      {#if error || helper}
        <CoreFieldMessage
          {error}
          {helper}
          errorId={ff.errorId}
          helperId={ff.helperId}
          class={unstyled
            ? (slotClasses?.message ?? '')
            : styles.message({ class: slotClasses?.message })}
        />
      {:else}
        <!-- The footer is `justify-between`: without a first child the counter
             would slide to the left edge. Unlike every other field, Textarea's
             message shares a row, so the empty slot has to stay here. -->
        <span></span>
      {/if}

      {#if showCounter && maxlength}
        <span
          class={unstyled
            ? (slotClasses?.counter ?? '')
            : styles.counter({ class: slotClasses?.counter })}
          aria-live="polite"
        >
          {charCount}/{maxlength}
        </span>
      {/if}
    </div>
  {/if}
</div>
