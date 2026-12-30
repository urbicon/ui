<script lang="ts">
  import { useBlocksI18n } from '#lib/i18n/index.js';
  import { Popover } from '#lib/primitives/index.js';
  import { getBlocksConfig, resolveSlotClasses } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { SidenoteProps } from './index';
  import { type SidenoteSlots, type SidenoteVariants, sidenoteVariants } from './sidenote.variants';

  const bt = useBlocksI18n();

  let {
    children,
    index,
    term,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    'aria-label': ariaLabel,
    ...rest
  }: SidenoteProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const variantProps: SidenoteVariants = $derived({ kind: term === undefined ? 'mark' : 'term' });
  const styles = $derived(unstyled ? undefined : sidenoteVariants(variantProps));
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Sidenote',
      preset,
      variantProps,
      slotClassesProp,
      sidenoteVariants.config
    )
  );

  const slot = (name: SidenoteSlots, extra?: string) => {
    const overrides = resolveClassChain(slotClasses?.[name], extra);
    return styles?.[name]({ class: overrides }) ?? overrides;
  };

  // A term reads as itself; a bare number or asterisk needs the word for what it is.
  const label = $derived(
    ariaLabel ??
      (term !== undefined
        ? undefined
        : index === undefined
          ? bt('sidenote.label')
          : bt('sidenote.numbered', { index }))
  );
</script>

{#snippet marker()}
  {#if term === undefined}{index ??
      '*'}{:else if typeof term === 'string'}{term}{:else}{@render term()}{/if}
{/snippet}

<!-- No white space between the parts: it would show in the sentence, in front of a comma. -->
<span class={slot('popover')}
  ><Popover {unstyled} inline placement="bottom-start" aria-label={label}
    >{#snippet trigger()}<button
        type="button"
        {...rest}
        aria-label={label}
        class={slot('trigger', className)}>{@render marker()}</button
      >{/snippet}<span class={slot('panel')}>{@render children()}</span></Popover
  ></span
><span class={slot('mark')}>{@render marker()}</span><span role="note" class={slot('note')}
  ><span class={slot('noteMark')}>{@render marker()}</span>{@render children()}</span
>
