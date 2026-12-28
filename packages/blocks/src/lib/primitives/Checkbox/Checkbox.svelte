<script lang="ts">
  import { untrack } from 'svelte';
  import { mintAttachment } from '#lib';
  import CheckIconDefault from '#lib/icons/CheckIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import MinusIconDefault from '#lib/icons/MinusIcon.svelte';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { type CheckboxVariants, checkboxVariants } from '#lib/primitives/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { getTierContext, useFormField } from '#lib/utils/index.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { isRevisited, markMounted, servedElement } from '#lib/utils/served-element.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { CheckboxProps } from './index';

  const CheckMarkIcon = resolveIcon('check', CheckIconDefault);
  const IndeterminateIcon = resolveIcon('minus', MinusIconDefault);

  const theme = useThemeProps('Checkbox', () => preset);

  let {
    preset,
    checked = $bindable(false),
    indeterminate = $bindable(false),
    label,
    helper,
    error: errorProp,
    tier,
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'primary',
    variant = theme.variant ?? 'outlined',
    disabled = false,
    required = false,
    name: nameProp,
    field,
    value: valueProp = 'on',
    id: idProp,
    mint = 'none',
    onCheckedChange,
    onchange: userOnChange,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    'aria-describedby': ariaDescribedby,
    ...restProps
  }: CheckboxProps = $props();

  // Tier precedence (closest wins): own prop → TierContext (Toolbar /
  // ButtonGroup) → the theme → 'modify' default (checkbox is an input-tap surface).
  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'modify');

  // Kit's `b:` prefix reads a checked box as `true` only when it posts `on`.
  const remote = useRemoteField(
    'Checkbox',
    () => ({ field, type: 'checkbox', name: nameProp }),
    () => checked
  );
  const name = $derived(remote.name);
  const value = $derived(field ? 'on' : valueProp);
  const error = $derived(errorProp ?? remote.issue);

  // ARIA wiring is shared with every form primitive — see `useFormField`.
  const propsId = $props.id();
  const id = $derived(idProp ?? propsId);

  // `served` is the box in the server's page while this instance hydrates it.
  // A page rendered again after a refused submit shows the box as it was sent,
  // which Kit hands back raw: `true` would be from a `set()` in the app's code. A
  // box clicked before hydration keeps the click through Svelte's binding.
  // Neither has a `change` event to report it.
  const served = untrack(() => servedElement(id));
  const start = !!untrack(() => checked);
  const sent = remote.sent(served !== undefined);
  if (sent === 'on') checked = true;
  if (served && (sent === 'on' || !isRevisited())) {
    $effect(() => {
      untrack(() => {
        if (checked !== start) onCheckedChange?.(checked);
      });
    });
  }
  const ff = useFormField(() => ({
    fieldId: id,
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

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  let inputRef = $state<HTMLInputElement>();

  const dataState = $derived(indeterminate ? 'indeterminate' : checked ? 'checked' : 'unchecked');

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the checkbox's active variants.
  const variantProps: CheckboxVariants = $derived({
    tier: effectiveTier,
    size,
    intent,
    variant,
    checked,
    indeterminate,
    disabled,
    error: !!error,
    required
  });

  const styles = $derived(checkboxVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Checkbox',
      preset,
      variantProps,
      slotClassesProp,
      checkboxVariants.config
    )
  );

  $effect(() => {
    if (inputRef) {
      inputRef.indeterminate = !!indeterminate;
    }
  });

  // Mint targets the directional box (the visual checkbox), not the enclosing
  // <label> that also wraps the text — a hover/scale effect belongs to the
  // control surface, mirroring SegmentItem/Button.
  // `defaultChecked` follows `checked`, so a form reset (Kit's after a
  // successful remote form submit) restores the box to the state it holds and
  // keeps it, as the other form blocks keep their value. Svelte's binding then
  // writes that default back here. A write while the reset is in flight is the
  // reset's and is dropped: when the form's `onreset` has set `checked`, the
  // default Svelte reads back can still be the old one, and taking it would
  // undo that write.
  const formReset = useFormReset(() => inputRef);
  function acceptChecked(next: boolean) {
    if (formReset.resetting()) return;
    checked = next;
  }

  function handleChange(event: Event & { currentTarget: EventTarget & HTMLInputElement }) {
    if (disabled) return;
    if (indeterminate) indeterminate = false;
    // Read the new value directly from the input — `bind:checked`
    // propagation may not have run yet when this handler executes.
    const next = (event.target as HTMLInputElement).checked;
    checked = next;
    onCheckedChange?.(next);
    // Forward the consumer's native onchange — Checkbox's own handler sits
    // after `{...restProps}` on the <input>, so without this it would be
    // silently swallowed (the exact failure that broke Table's selection
    // wiring, d7b4dfe; Textarea's oninput forward is the precedent).
    // `onCheckedChange(checked)` stays the canonical callback; the forward
    // runs after the internal state write so the consumer observes the
    // committed value.
    userOnChange?.(event);
  }
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
>
  <!-- biome-ignore lint/a11y/noLabelWithoutControl: the input is nested; the text is `{label}` inside an {#if}, which the rule does not read -->
  <label
    class={unstyled
      ? (slotClasses?.control ?? '')
      : styles.control({ class: slotClasses?.control })}
    for={id}
  >
    <input
      {...restProps}
      bind:this={inputRef}
      {@attach markMounted}
      {id}
      type="checkbox"
      {name}
      {value}
      bind:checked={() => checked, acceptChecked}
      defaultChecked={checked}
      {disabled}
      {required}
      class="peer sr-only"
      aria-checked={indeterminate ? 'mixed' : undefined}
      aria-invalid={ff.invalid ? 'true' : undefined}
      aria-describedby={describedBy}
      onchange={handleChange}
    />

    <span
      class={unstyled ? (slotClasses?.box ?? '') : styles.box({ class: slotClasses?.box })}
      {@attach mintAttachment(mint, { enabled: !disabled })}
      aria-hidden="true"
      data-state={dataState}
    >
      {#if unstyled}
        <!-- Unstyled keeps the mount-on-state contract: consumers style via
             `data-state` on the box and rely on the icon only existing while
             checked/indeterminate. -->
        {#if indeterminate}
          <IndeterminateIcon class={slotClasses?.icon ?? ''} />
        {:else if checked}
          <CheckMarkIcon class={slotClasses?.icon ?? ''} strokeWidth={3} />
        {/if}
      {:else if indeterminate}
        <IndeterminateIcon class={styles.icon({ class: slotClasses?.icon })} strokeWidth={3} />
      {:else}
        <!-- Styled mode keeps the icon mounted even while unchecked (hidden by
             `opacity-0` + full stroke-dash offset) — a conditional mount would
             insert the element already at its resolved classes and the draw-in
             transition could never run. strokeWidth 3 matches the check and
             the minus so both states carry the same stroke weight. -->
        <CheckMarkIcon class={styles.icon({ class: slotClasses?.icon })} strokeWidth={3} />
      {/if}
    </span>

    {#if label}
      <span
        class={unstyled ? (slotClasses?.label ?? '') : styles.label({ class: slotClasses?.label })}
      >
        {label}{#if required}<span
            class={unstyled
              ? (slotClasses?.requiredMark ?? '')
              : styles.requiredMark({ class: slotClasses?.requiredMark })}
            aria-hidden="true"
          ></span>{/if}
      </span>
    {/if}
  </label>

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
