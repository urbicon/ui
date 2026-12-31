<!-- Knobless auth playground — see docs/DocsPageGuide.md → "Auth playgrounds
     carry no knobs". Stage: BasicDemo (no backend here), snippet: Basic.svelte. -->
<script lang="ts">
  import { PlaygroundConfigurator } from '@urbicon-ui/docs';
  import type { PlaygroundHostProps } from '#lib/playground-host.js';
  import BasicDemo from './examples/BasicDemo.svelte';
  import promptCode from './examples/PushPrompt.svelte?raw';

  let { size, showHeader = false, slotClasses, class: className }: PlaygroundHostProps = $props();
</script>

<PlaygroundConfigurator
  componentName="PushPermissionPrompt"
  {size}
  {showHeader}
  {slotClasses}
  class={className}
  codeGenerator={() => promptCode}
>
  {#snippet children()}
    <div class="mx-auto w-full max-w-xl">
      <BasicDemo />
    </div>
  {/snippet}
</PlaygroundConfigurator>
