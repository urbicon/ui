<script lang="ts">
  // Test-only composition: one surface rendered inside the other's content, so
  // the inner `<dialog>` is a DOM descendant of the outer one and an Escape
  // inside the inner surface bubbles on through the outer surface's handler.
  // Two surfaces mounted side by side cannot show that: their keydowns never
  // meet.
  import Dialog from '../../primitives/Dialog/Dialog.svelte';
  import Drawer from '../../primitives/Drawer/Drawer.svelte';

  let {
    outer,
    inner,
    innerCloseOnEscape = true,
    transitionDuration,
    onOuterClose,
    onOuterClosed,
    onInnerClose
  }: {
    outer: 'Dialog' | 'Drawer';
    inner: 'Dialog' | 'Drawer';
    innerCloseOnEscape?: boolean;
    transitionDuration?: number;
    onOuterClose?: () => void;
    onOuterClosed?: () => void;
    onInnerClose?: () => void;
  } = $props();

  let outerOpen = $state(true);
  let innerOpen = $state(true);

  export function closeOuter() {
    outerOpen = false;
  }

  export function getInnerOpen() {
    return innerOpen;
  }
</script>

{#snippet innerBody()}
  <p>Inner body</p>
{/snippet}

{#snippet innerSurface()}
  {#if inner === 'Dialog'}
    <Dialog
      bind:open={innerOpen}
      title="Inner"
      closeOnEscape={innerCloseOnEscape}
      onClose={onInnerClose}
      children={innerBody}
    />
  {:else}
    <Drawer
      bind:open={innerOpen}
      title="Inner"
      closeOnEscape={innerCloseOnEscape}
      onClose={onInnerClose}
      children={innerBody}
    />
  {/if}
{/snippet}

{#if outer === 'Dialog'}
  <Dialog
    bind:open={outerOpen}
    title="Outer"
    {transitionDuration}
    onClose={onOuterClose}
    onClosed={onOuterClosed}
    children={innerSurface}
  />
{:else}
  <Drawer
    bind:open={outerOpen}
    title="Outer"
    {transitionDuration}
    onClose={onOuterClose}
    onClosed={onOuterClosed}
    children={innerSurface}
  />
{/if}
