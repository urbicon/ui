<script lang="ts">
  import Sidenote from '../Sidenote.svelte';

  let { index, snippetTerm = false }: { index?: number; snippetTerm?: boolean } = $props();
</script>

{#snippet term()}the <em>curve</em>{/snippet}

<p>
  The pump runs at night<Sidenote {index} term={snippetTerm ? term : undefined}
    >Power is <strong>cheaper</strong> then.</Sidenote
  >, when demand is low.
</p>
