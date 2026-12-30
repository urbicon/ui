<script lang="ts">
  import { Kbd, SpecTable } from '@urbicon-ui/blocks';
  import {
    defaultValuesOf,
    deriveControls,
    extractPlaygroundDocs,
    PlaygroundConfigurator
  } from '@urbicon-ui/docs';
  import type { PlaygroundHostProps } from '#lib/playground-host.js';
  import { componentData } from './api';
  import playgroundSource from './Playground.svelte?raw';

  let { size, showHeader = false, slotClasses, class: className }: PlaygroundHostProps = $props();

  const { propDocs, variantKeys } = extractPlaygroundDocs(componentData?.props ?? []);

  const controls = deriveControls(componentData, {
    pick: ['caption', 'captionHidden'],
    overrides: { caption: { type: 'text', defaultValue: 'In the list of messages' } }
  });
</script>

<PlaygroundConfigurator
  componentName="SpecTable"
  source={playgroundSource}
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
    {const { caption, ...rest } = $derived(values)}
    <SpecTable {caption} {...rest} class="w-full max-w-md">
      <thead>
        <tr><th>Key</th><th>What it does</th></tr>
      </thead>
      <tbody>
        <tr><th><Kbd keys="J" /></th><td>Goes to the next message</td></tr>
        <tr><th><Kbd keys="E" /></th><td>Archives the message and goes on</td></tr>
      </tbody>
    </SpecTable>
  {/snippet}
</PlaygroundConfigurator>
