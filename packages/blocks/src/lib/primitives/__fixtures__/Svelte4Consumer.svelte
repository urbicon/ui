<!--
  A consumer that still writes Svelte 4: an `on:` directive and named slots on
  library components, next to the current form of each.
-->
<script lang="ts">
  // @ts-nocheck: the types reject what this file is here to do.
  import Button from '../Button/Button.svelte';
  import Card from '../Card/Card.svelte';

  let { onhear }: { onhear: (what: string) => void } = $props();
</script>

<!-- svelte-ignore event_directive_deprecated -->
<Button on:click={() => onhear('directive')}>directive</Button>
<Button onclick={() => onhear('prop')}>prop</Button>

<Card>
  <!-- svelte-ignore slot_attribute_deprecated -->
  <p slot="header">named slot</p>
  body
</Card>
<!-- svelte-ignore svelte_component_deprecated, slot_attribute_deprecated -->
<svelte:component this={Card}>
  <p slot="header">dynamic slot</p>
  body
</svelte:component>
<Card>
  <!-- svelte-ignore svelte_fragment_deprecated -->
  <svelte:fragment slot="footer">fragment slot</svelte:fragment>
  body
</Card>
<!-- svelte-ignore slot_attribute_deprecated -->
<Card>
  <p slot="default">default slot</p>
</Card>
<Card>
  {#snippet header()}snippet{/snippet}
  body
</Card>
