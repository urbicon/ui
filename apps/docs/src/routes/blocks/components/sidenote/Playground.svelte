<script lang="ts">
  import { Sidenote } from '@urbicon-ui/blocks';
  import {
    defaultValuesOf,
    deriveControls,
    extractPlaygroundDocs,
    PlaygroundConfigurator
  } from '@urbicon-ui/docs';
  import type { PlaygroundHostProps } from '#lib/playground-host.js';
  import { componentData } from './api';

  let { size, showHeader = false, slotClasses, class: className }: PlaygroundHostProps = $props();

  const { propDocs, variantKeys } = extractPlaygroundDocs(componentData?.props ?? []);

  const controls = deriveControls(componentData, {
    pick: ['index', 'term', 'children'],
    overrides: {
      index: { defaultValue: 1, min: 1, max: 99, step: 1 },
      term: { type: 'text', defaultValue: '' },
      children: { type: 'text', label: 'Note', defaultValue: 'Power is cheaper then.' }
    }
  });
</script>

<PlaygroundConfigurator
  componentName="Sidenote"
  {propDocs}
  {variantKeys}
  {size}
  {showHeader}
  {slotClasses}
  class={className}
  {controls}
  values={defaultValuesOf(controls)}
>
  {#snippet children(values)}
    {const { children: note, term, ...rest } = $derived(values)}
    <p class="max-w-[50ch]">
      The pump runs at {term ? '' : 'night'}<Sidenote {...rest} term={term || undefined}
        >{note}</Sidenote
      >, when demand is low.
    </p>
  {/snippet}
</PlaygroundConfigurator>
