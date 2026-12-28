<script lang="ts">
  import { untrack } from 'svelte';
  import { mintAttachment, useBlocksI18n } from '#lib';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { useFormReset } from '#lib/utils/form-reset.svelte.js';
  import { getTierContext, useFormField } from '#lib/utils/index.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { isRevisited, markMounted, servedElement } from '#lib/utils/served-element.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { ToggleProps } from './index';
  import { type ToggleVariants, toggleVariants } from './toggle.variants';

  const bt = useBlocksI18n();

  const theme = useThemeProps('Toggle', () => preset);

  let {
    preset,
    checked = $bindable(false),
    label,
    helper,
    error: errorProp,
    tier,
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'primary',
    variant = theme.variant ?? 'default',
    disabled = false,
    required = false,
    name: nameProp,
    field,
    value: valueProp = 'on',
    id: idProp,
    mint = 'none',
    onCheckedChange,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    withBorder = theme.withBorder ?? false,
    'aria-describedby': ariaDescribedby,
    'aria-label': ariaLabel,
    onchange: onchangeProp,
    ...restProps
  }: ToggleProps = $props();

  // Kit's `b:` prefix reads a checked box as `true` only when it posts `on`.
  const remote = useRemoteField(
    'Toggle',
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

  // Tier precedence (closest wins): own prop → TierContext (Toolbar / ButtonGroup)
  // → the theme → 'commit' default. A bare Toggle is a Pill switch; a Toolbar tier="modify"
  // re-frames it as a compact rectangular switch.
  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'commit');

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the toggle's active variants.
  const variantProps: ToggleVariants = $derived({
    tier: effectiveTier,
    size,
    intent,
    variant,
    checked,
    disabled,
    error: !!error,
    withBorder
  });

  const styles = $derived(toggleVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Toggle',
      preset,
      variantProps,
      slotClassesProp,
      toggleVariants.config
    )
  );

  const dataState = $derived(checked ? 'checked' : 'unchecked');

  // Mint targets the directional switch track, not the enclosing <label> that
  // also wraps the text — a hover/scale effect belongs to the control surface,
  // mirroring SegmentItem/Button.
  // `defaultChecked` follows `checked`, so a form reset (Kit's after a
  // successful remote form submit) restores the switch to the state it holds
  // and keeps it, as the other form blocks keep their value. Svelte's binding
  // then writes that default back here. A write while the reset is in flight
  // is the reset's and is dropped: when the form's `onreset` has set
  // `checked`, the default Svelte reads back can still be the old one, and
  // taking it would undo that write.
  let box: HTMLInputElement | undefined;
  const holdBox = (node: HTMLInputElement) => {
    box = node;
    return () => {
      box = undefined;
    };
  };
  const formReset = useFormReset(() => box);
  function acceptChecked(next: boolean) {
    if (formReset.resetting()) return;
    checked = next;
  }

  function handleChange(event: Event & { currentTarget: EventTarget & HTMLInputElement }) {
    if (disabled) return;
    // From the input, as in Checkbox: the binding's setter can drop a write.
    checked = event.currentTarget.checked;
    onCheckedChange?.(checked);
  }
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
>
  <label
    class={unstyled
      ? (slotClasses?.control ?? '')
      : styles.control({ class: slotClasses?.control })}
    for={ff.fieldId}
  >
    <!-- aria-label: a visible `label` wins (stays undefined); with no label a
         consumer-supplied aria-label is preferred over the generic i18n fallback
         so external labelling survives the restProps-first spread. -->
    <input
      {...restProps}
      id={ff.fieldId}
      type="checkbox"
      role="switch"
      {name}
      {value}
      bind:checked={() => checked, acceptChecked}
      defaultChecked={checked}
      {@attach holdBox}
      {@attach markMounted}
      {disabled}
      {required}
      class="peer sr-only"
      aria-checked={checked}
      aria-label={label ? undefined : (ariaLabel ?? (bt('accessibility.toggle') || 'Toggle'))}
      aria-describedby={describedBy}
      aria-invalid={ff.invalid ? 'true' : undefined}
      onchange={composeHandlers(handleChange, onchangeProp)}
    />

    <span
      class={unstyled ? (slotClasses?.track ?? '') : styles.track({ class: slotClasses?.track })}
      {@attach mintAttachment(mint, { enabled: !disabled })}
      aria-hidden="true"
      data-state={dataState}
    >
      <span
        class={unstyled ? (slotClasses?.thumb ?? '') : styles.thumb({ class: slotClasses?.thumb })}
        data-state={dataState}
      ></span>
    </span>

    {#if label}
      <span
        class={unstyled ? (slotClasses?.label ?? '') : styles.label({ class: slotClasses?.label })}
        >{label}</span
      >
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
