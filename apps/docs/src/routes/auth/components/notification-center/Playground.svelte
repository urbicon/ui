<!-- Knobless auth playground — see docs/DocsPageGuide.md → "Auth playgrounds
     carry no knobs". Stage: BasicDemo (no backend here), snippet: Basic.svelte. -->
<script lang="ts">
  import { PlaygroundConfigurator } from '@urbicon-ui/docs';
  import type { PlaygroundHostProps } from '#lib/playground-host.js';
  import basicCode from './examples/Basic.svelte?raw';
  import BasicDemo from './examples/BasicDemo.svelte';

  let { size, showHeader = false, slotClasses, class: className }: PlaygroundHostProps = $props();
</script>

<PlaygroundConfigurator
  componentName="NotificationCenter"
  {size}
  {showHeader}
  {slotClasses}
  class={className}
  codeGenerator={() => basicCode}
>
  {#snippet children()}
    <div class="mx-auto w-full max-w-2xl">
      <BasicDemo headingLevel={3} />
    </div>
  {/snippet}
</PlaygroundConfigurator>
