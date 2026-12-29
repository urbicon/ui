<script lang="ts">
  import { TableOfContents, type TableOfContentsHeading } from '@urbicon-ui/blocks';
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

  const HEADINGS: TableOfContentsHeading[] = [
    { id: 'tower', level: 2, text: 'The tower does the work' },
    { id: 'height', level: 3, text: 'Height and pressure' },
    { id: 'reserve', level: 3, text: 'The reserve for a fire' },
    { id: 'pump', level: 2, text: 'What the pump is for' },
    { id: 'night', level: 3, text: 'Filling at night' }
  ];

  const controls = deriveControls(componentData, {
    pick: ['subheadings', 'activeId'],
    overrides: {
      activeId: {
        type: 'select',
        defaultValue: 'height',
        items: HEADINGS.map(({ id }) => ({ value: id, label: id }))
      }
    }
  });
</script>

<PlaygroundConfigurator
  componentName="TableOfContents"
  {propDocs}
  {variantKeys}
  {size}
  {showHeader}
  {slotClasses}
  class={className}
  {controls}
  values={defaultValuesOf(controls)}
  codeSetup={{
    imports: ["import { TableOfContents } from '@urbicon-ui/blocks';"],
    consts: { headings: HEADINGS },
    bind: ['headings']
  }}
>
  {#snippet children(values)}
    <!-- The stage has no such headings, so a click must not change the address. -->
    <TableOfContents
      {...values}
      headings={HEADINGS}
      class="w-full max-w-xs"
      onclick={(event) => event.preventDefault()}
    />
  {/snippet}
</PlaygroundConfigurator>
