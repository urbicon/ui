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
    narrow = false,
    ...props
  }: {
    kind:
      | 'button'
      | 'own-toggle'
      | 'with-clear'
      | 'with-info'
      | 'around-info'
      | 'with-remove'
      | 'text'
      | 'input'
      | 'library-button'
      | 'swap'
      | 'two-widths';
    options: SelectOption<string>[];
    active?: boolean;
    /** Which of the two controls of `two-widths` shows. */
    narrow?: boolean;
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
    {:else if kind === 'with-info'}
      <button type="button">Tags {selected.length}</button>
      <button type="button">About</button>
    {:else if kind === 'around-info'}
      <!-- biome-ignore lint/a11y/useSemanticElements: a real button can hold no other -->
      <div role="button" tabindex="0">
        Tags {selected.length}
        <button type="button">About</button>
      </div>
    {:else if kind === 'with-remove'}
      <button type="button" onclick={(e) => (e.target as Element).id === 'x' && value.pop()}>
        Tags {selected.length} <span id="x">x</span>
      </button>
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
    {:else if kind === 'two-widths'}
      <button type="button" id="wide" aria-describedby="tip" hidden={narrow}>Wide</button>
      <button type="button" hidden={!narrow}>Narrow</button>
    {:else}
      <Button {active} aria-label="Tags">Tags</Button>
    {/if}
  {/snippet}
</Select>
