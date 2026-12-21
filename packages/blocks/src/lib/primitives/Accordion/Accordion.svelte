<script lang="ts">
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import { setAccordionContext } from './accordion.context';
  import { type AccordionVariants, accordionVariants } from './accordion.variants';
  import type { AccordionContext, AccordionProps } from './index';

  const theme = useThemeProps('Accordion', () => preset);

  let {
    preset,
    type = 'single',
    variant = theme.variant ?? 'default',
    size = theme.size ?? 'md',
    transitionDuration,
    transitionEasing,
    value = $bindable(),
    defaultValue,
    onValueChange,
    disabled = false,
    collapsible = true,
    children,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    ...restProps
  }: AccordionProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  // Per-instance collapse motion. Set on the root; every item's content + chevron inherit
  // the vars (AccordionItem renders an unstyled Collapsible that leaves them unset). Inline only
  // when a prop is given, so the default keeps the reduced-motion-aware token.
  const collapseDuration = $derived(
    transitionDuration != null ? `${transitionDuration}ms` : undefined
  );

  const variantProps: AccordionVariants = $derived({ variant, size });
  const styles = $derived(accordionVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Accordion',
      preset,
      variantProps,
      slotClassesProp,
      accordionVariants.config
    )
  );

  function normalise(v: string | string[] | undefined): string[] {
    if (v === undefined) return [];
    return Array.isArray(v) ? v : [v];
  }

  // Uncontrolled seed: capture only the initial `defaultValue`; later changes
  // must not clobber user interaction.
  // svelte-ignore state_referenced_locally
  let internalValue = $state.raw<string[]>(normalise(defaultValue));

  const openItems = $derived(value !== undefined ? normalise(value) : internalValue);

  function update(next: string[]) {
    if (value !== undefined) {
      value = type === 'single' ? (next[0] ?? '') : next;
    } else {
      internalValue = next;
    }
    onValueChange?.(type === 'single' ? (next[0] ?? '') : next);
  }

  const ctx: AccordionContext = {
    toggle(itemValue: string) {
      if (disabled) return;

      const isOpen = openItems.includes(itemValue);

      if (isOpen) {
        if (!collapsible && openItems.length <= 1) return;
        update(openItems.filter((v) => v !== itemValue));
      } else if (type === 'single') {
        update([itemValue]);
      } else {
        update([...openItems, itemValue]);
      }
    },
    get slotClasses() {
      return slotClasses;
    },
    isOpen(itemValue: string) {
      return openItems.includes(itemValue);
    },
    get variant() {
      return variant;
    },
    get size() {
      return size;
    },
    get disabled() {
      return disabled;
    }
  };

  setAccordionContext(ctx);
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.base, className)
    : styles.base({ class: [slotClasses?.base, className] })}
  style:--blocks-collapse-duration={collapseDuration}
  style:--blocks-collapse-easing={transitionEasing}
  data-orientation="vertical"
  {...restProps}
>
  {@render children()}
</div>
