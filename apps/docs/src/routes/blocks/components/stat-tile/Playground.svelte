<script lang="ts">
  import { StatTile } from '@urbicon-ui/blocks';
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
    pick: ['label', 'value', 'sublabel', 'intent', 'size', 'variant', 'padding'],
    overrides: {
      label: { type: 'text', defaultValue: 'Meters read' },
      value: { type: 'text', defaultValue: '31 of 38' },
      sublabel: { type: 'text', defaultValue: 'due on 15 January' }
    }
  });
</script>

<PlaygroundConfigurator
  componentName="StatTile"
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
    {const { label, value, ...rest } = $derived(values)}
    <div class="w-full max-w-64">
      <StatTile {label} {value} {...rest} />
    </div>
  {/snippet}
</PlaygroundConfigurator>
