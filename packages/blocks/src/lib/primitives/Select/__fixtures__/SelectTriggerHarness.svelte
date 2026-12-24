<script lang="ts">
  // Test-only consumer of Select's `customTrigger`, one branch per kind of
  // trigger a consumer draws: a snippet built with `createRawSnippet` could
  // neither toggle through `bind:open` nor render a library Button.
  import Button from '#lib/primitives/Button/Button.svelte';
  import type { SelectOption } from '../index';
  import Select from '../Select.svelte';

  let {
    kind,
    options,
    active = false,
    ...props
  }: {
    kind: 'button' | 'own-toggle' | 'with-clear' | 'text' | 'input' | 'library-button' | 'swap';
    options: SelectOption<string>[];
    active?: boolean;
    [prop: string]: unknown;
  } = $props();

  let open = $state(false);
  let value = $state<string[]>([]);
</script>

<Select {options} multiple bind:open bind:value {...props}>
  {#snippet customTrigger(selected, isOpen, clear)}
    {#if kind === 'button'}
      <button type="button" aria-describedby="tip">Tags {selected.length}</button>
    {:else if kind === 'own-toggle'}
      <button type="button" onclick={() => (open = !open)}>Tags {selected.length}</button>
    {:else if kind === 'with-clear'}
      <button type="button">Tags {selected.length}</button>
      <button type="button" onclick={clear}>Clear</button>
    {:else if kind === 'text'}
      <span>Tags {selected.length}</span>
    {:else if kind === 'input'}
      <input type="text" />
    {:else if kind === 'swap'}
      {#if isOpen}
        <button type="button" aria-label="Close tags">x</button>
      {:else}
        <button type="button" aria-label="Open tags">v</button>
      {/if}
    {:else}
      <Button {active} aria-label="Tags">Tags</Button>
    {/if}
  {/snippet}
</Select>
