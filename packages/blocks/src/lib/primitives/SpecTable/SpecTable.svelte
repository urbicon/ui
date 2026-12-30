<script lang="ts">
  import { scrollStop } from '#lib/internal/scroll-stop.js';
  import { getBlocksConfig, resolveSlotClasses } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { SpecTableProps } from './index';
  import { type SpecTableSlots, specTableVariants } from './spec-table.variants';

  const propsId = $props.id();
  const captionId = `spec-table-${propsId}`;

  let {
    preset,
    caption,
    captionHidden = false,
    children,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    ...rest
  }: SpecTableProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const styles = $derived(unstyled ? undefined : specTableVariants());

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'SpecTable',
      preset,
      { captionHidden },
      slotClassesProp,
      specTableVariants.config
    )
  );

  function slot(name: SpecTableSlots, extra?: string) {
    const overrides = resolveClassChain(slotClasses?.[name], extra);
    return styles?.[name]({ class: overrides }) ?? overrides;
  }
</script>

<!-- biome-ignore lint/a11y/useSemanticElements: the role announces the Tab stop that scrollStop adds; a fieldset is for form controls -->
<div
  role="group"
  {...rest}
  class={slot('base', className)}
  {@attach (node) => scrollStop(node, captionId)}
>
  <table class={slot('table')}>
    <caption id={captionId} class={captionHidden ? 'sr-only' : slot('caption')}>
      {#if typeof caption === 'string'}{caption}{:else}{@render caption()}{/if}
    </caption>
    {@render children()}
  </table>
</div>
