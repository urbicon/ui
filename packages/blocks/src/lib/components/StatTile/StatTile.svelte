<script lang="ts">
  import { Card } from '#lib/primitives/Card/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { StatTileProps } from './index';
  import {
    type StatTileSlots,
    type StatTileVariants,
    statTileVariants
  } from './stat-tile.variants';

  const theme = useThemeProps('StatTile', () => preset);

  let {
    preset,
    label,
    value,
    sublabel,
    icon,
    trend,
    children,
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'neutral',
    variant = theme.variant ?? 'quiet',
    tier = theme.tier ?? 'bridge',
    padding = theme.padding ?? 'sm',
    disabled = false,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    ...rest
  }: StatTileProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const variantProps: StatTileVariants = $derived({ size, intent });
  const styles = $derived(unstyled ? undefined : statTileVariants(variantProps));

  // The card's own axes are named here too, so a rule for `StatTile` can ask for them.
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'StatTile',
      preset,
      { ...variantProps, tier, variant, padding, disabled },
      slotClassesProp,
      statTileVariants.config
    )
  );

  function slot(name: StatTileSlots, extra?: string) {
    const overrides = resolveClassChain(slotClasses?.[name], extra);
    return styles?.[name]({ class: overrides }) ?? overrides;
  }
</script>

<Card
  {...rest}
  {variant}
  {tier}
  {padding}
  {disabled}
  {unstyled}
  class={slot('base', className)}
  slotClasses={{ content: slot('content') }}
>
  <div class={slot('figures')}>
    <p class={slot('label')}>{label}</p>
    <p class={slot('value')}>{value}</p>
    {#if trend || sublabel}
      <div class={slot('meta')}>
        {#if trend}<div class={slot('trend')}>{@render trend()}</div>{/if}
        {#if sublabel}<p class={slot('sublabel')}>{sublabel}</p>{/if}
      </div>
    {/if}
  </div>
  {#if icon}
    <div class={slot('icon')} aria-hidden="true">{@render icon()}</div>
  {/if}
  {#if children}
    <div class={slot('children')}>{@render children()}</div>
  {/if}
</Card>
