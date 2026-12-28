<script lang="ts">
  import { bindViewToUrl } from '@urbicon-ui/sveltekit-utils/url.svelte';
  import { createTableView } from '@urbicon-ui/table';

  const view = createTableView();
  bindViewToUrl(view, { prefix: 'late_' });
</script>

<input aria-label="Late search" bind:value={view.search} />
