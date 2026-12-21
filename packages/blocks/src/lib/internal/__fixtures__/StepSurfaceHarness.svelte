<script lang="ts">
  // Test-only wizard: one `open` bound to the surface of each step, and step
  // 1's `onClosed` moves on and reopens, so the closing instance is unmounted
  // in the same flush that reopens it. Without a second step the same
  // callback reopens the surface and then removes it.
  import Dialog from '../../primitives/Dialog/Dialog.svelte';
  import Drawer from '../../primitives/Drawer/Drawer.svelte';

  let {
    surface,
    secondStep = true,
    transitionDuration
  }: {
    surface: 'Dialog' | 'Drawer';
    secondStep?: boolean;
    transitionDuration?: number;
  } = $props();

  let open = $state(true);
  let step = $state(1);

  function nextStep() {
    step = 2;
    open = true;
  }
</script>

{#snippet body()}
  <button type="button">Step {step}</button>
{/snippet}

{#snippet stepSurface(title: string, onClosed?: () => void)}
  {#if surface === 'Dialog'}
    <Dialog bind:open {title} {transitionDuration} {onClosed} children={body} />
  {:else}
    <Drawer bind:open {title} {transitionDuration} {onClosed} children={body} />
  {/if}
{/snippet}

{#if step === 1}
  {@render stepSurface('Step 1', nextStep)}
{:else if secondStep}
  {@render stepSurface('Step 2')}
{/if}
