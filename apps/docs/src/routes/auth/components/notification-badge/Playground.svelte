<!-- Knobless auth playground — see docs/DocsPageGuide.md → "Auth playgrounds
     carry no knobs". Stage and snippet: Basic.svelte, which needs no server. -->
<script lang="ts">
  import { PlaygroundConfigurator } from '@urbicon-ui/docs';
  import type { PlaygroundHostProps } from '#lib/playground-host.js';
  import Basic from './examples/Basic.svelte';
  import basicCode from './examples/Basic.svelte?raw';

  let { size, showHeader = false, slotClasses, class: className }: PlaygroundHostProps = $props();
</script>

<PlaygroundConfigurator
  componentName="NotificationBadge"
  {size}
  {showHeader}
  {slotClasses}
  class={className}
  codeGenerator={() => basicCode}
>
  {#snippet children()}
    <div class="mx-auto w-full max-w-xl">
      <Basic />
    </div>
  {/snippet}
</PlaygroundConfigurator>
