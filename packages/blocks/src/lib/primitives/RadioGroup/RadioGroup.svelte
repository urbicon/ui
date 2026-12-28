<script lang="ts">
  import { untrack } from 'svelte';
  import CoreFieldMessage from '#lib/internal/core/CoreFieldMessage.svelte';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { getTierContext, useFormField } from '#lib/utils/index.js';
  import { useRemoteField } from '#lib/utils/remote-field.svelte.js';
  import { isRevisited, markMounted, servedElement } from '#lib/utils/served-element.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { RadioGroupProps } from './index';
  import { setRadioGroupContext } from './radioGroup.context';
  import { type RadioGroupVariants, radioGroupVariants } from './radioGroup.variants';

  const theme = useThemeProps('RadioGroup', () => preset);

  let {
    preset,
    children,
    value = $bindable(),
    name: nameProp,
    field,
    orientation = 'vertical',
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'primary',
    variant = theme.variant ?? 'outlined',
    tier,
    disabled = false,
    required = false,
    error: errorProp,
    helper,
    label,
    onValueChange,
    mint = 'none',
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    id,
    'aria-describedby': ariaDescribedby,
    'aria-labelledby': ariaLabelledby,
    ...restProps
  }: RadioGroupProps = $props();

  // Tier precedence (closest wins): own prop → TierContext (Toolbar /
  // ButtonGroup) → the theme → 'commit' default. Propagated through RadioGroupContext
  // so every RadioItem indicator shares the same radius family.
  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'commit');

  // Kit's `as('radio', option)` names one option; `as('select')` gives the
  // same name, for the group, without one. Nothing checked posts nothing, so
  // `undefined` is what the field receives then.
  const remote = useRemoteField(
    'RadioGroup',
    () => ({ field, type: 'select', name: nameProp }),
    () => value
  );
  const error = $derived(errorProp ?? remote.issue);

  const propsId = $props.id();
  const name = $derived(remote.name ?? `radio-${propsId}`);

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const groupId = $derived(id || `radiogroup-${propsId}`);
  // A consumer-supplied `aria-labelledby` names the group over the rendered
  // `label`, the order accessible-name computation gives a native control and
  // its `<label>`; the label stays visible either way (see the group element).
  const labelId = $derived(label ? `${groupId}-label` : undefined);
  // ARIA wiring is shared with every form primitive — see `useFormField`.
  const ff = useFormField(() => ({
    fieldId: groupId,
    helper,
    error,
    required,
    disabled
  }));

  // Consumer-supplied `aria-describedby` (e.g. an external hint rendered
  // outside the component) merges with the internal error/helper chain instead
  // of replacing it — internal descriptions first, the consumer's supplemental
  // one last (mirrors the Input role model). Applied to the group element.
  const describedBy = $derived(
    [ff.describedBy, ariaDescribedby].filter(Boolean).join(' ') || undefined
  );

  // Variant props feed both the tv() style computation and the slot-class
  // cascade — extracted into one derived so `resolveSlotClasses` can match
  // conditional `overrides` against the group's active variants.
  const variantProps: RadioGroupVariants = $derived({
    orientation,
    required: required || undefined,
    error: !!error,
    disabled: disabled
  });

  const styles = $derived(radioGroupVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'RadioGroup',
      preset,
      variantProps,
      slotClassesProp,
      radioGroupVariants.config
    )
  );

  // `served` is the group in the server's page while this instance hydrates it.
  // A page rendered again after a refused submit shows the choice that was
  // sent. A radio picked before hydration outranks that, and is read here
  // because each radio's own hydration checks it by `value`.
  const served = untrack(() => servedElement(groupId));
  const start = untrack(() => value);
  const sent = remote.sent(served !== undefined);
  if (sent !== undefined) value = String(sent);
  if (served) {
    const radios = [...served.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    const changed = radios.some((radio) => radio.checked !== radio.defaultChecked);
    const picked = changed ? radios.find((radio) => radio.checked)?.value : value;
    const quiet = changed && isRevisited();
    $effect(() => {
      if (picked === undefined || picked === start) return;
      untrack(() => {
        if (quiet) value = picked;
        else select(picked);
      });
    });
  }

  function select(itemValue: string) {
    if (disabled) return;
    value = itemValue;
    onValueChange?.(itemValue);
    // The browser has checked the radio by now, and a parent that wrote another
    // value back leaves every `checked` as it was before the click, so nothing
    // re-renders and the refused radio would be the one that posts. Kit's form
    // has read it off the `input` event too.
    if (value === itemValue) return;
    for (const radio of groupElement?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ??
      []) {
      if (radio.name === name) radio.checked = radio.value === value;
    }
    remote.push();
  }

  let groupElement = $state<HTMLDivElement>();

  function handleKeydown(event: KeyboardEvent) {
    if (!groupElement) return;
    const isVertical = orientation === 'vertical';
    const nextKey = isVertical ? 'ArrowDown' : 'ArrowRight';
    const prevKey = isVertical ? 'ArrowUp' : 'ArrowLeft';

    if (event.key !== nextKey && event.key !== prevKey) return;

    event.preventDefault();
    const radios = Array.from(
      groupElement.querySelectorAll<HTMLInputElement>('input[type="radio"]:not(:disabled)')
    );
    if (radios.length === 0) return;

    const currentIndex = radios.indexOf(document.activeElement as HTMLInputElement);
    let nextIndex: number;

    if (event.key === nextKey) {
      nextIndex = currentIndex < radios.length - 1 ? currentIndex + 1 : 0;
    } else {
      nextIndex = currentIndex > 0 ? currentIndex - 1 : radios.length - 1;
    }

    radios[nextIndex].focus();
    radios[nextIndex].click();
  }

  setRadioGroupContext({
    get name() {
      return name;
    },
    get size() {
      return size;
    },
    get intent() {
      return intent;
    },
    get variant() {
      return variant;
    },
    get tier() {
      return effectiveTier;
    },
    get disabled() {
      return disabled;
    },
    get error() {
      return !!error;
    },
    get value() {
      return value;
    },
    get mint() {
      return mint;
    },
    get required() {
      return required;
    },
    select
  });
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.root, className)
    : styles.root({ class: [slotClasses?.root, className] })}
>
  {#if label}
    <span
      id={labelId}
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

  <div
    {...restProps}
    bind:this={groupElement}
    {@attach markMounted}
    role="radiogroup"
    id={groupId}
    class={unstyled ? (slotClasses?.group ?? '') : styles.group({ class: slotClasses?.group })}
    aria-labelledby={ariaLabelledby ?? labelId}
    aria-describedby={describedBy}
    aria-required={required || undefined}
    aria-invalid={ff.invalid ? 'true' : undefined}
    onkeydown={handleKeydown}
  >
    {@render children()}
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
</div>
