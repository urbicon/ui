<script lang="ts">
  import type { SpecTableProps } from '../index';
  import SpecTable from '../SpecTable.svelte';

  let props: Partial<SpecTableProps> = $props();
</script>

{#snippet rich()}Keys of the <em>panel</em>{/snippet}

<SpecTable caption={rich} {...props}>
  <thead>
    <tr><th>Key</th><th>What it does</th></tr>
  </thead>
  <tbody>
    <tr><th>Esc</th><td class="text-end">Closes it</td></tr>
  </tbody>
</SpecTable>
