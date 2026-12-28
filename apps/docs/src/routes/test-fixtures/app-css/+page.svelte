<script lang="ts">
  import { Button } from '@urbicon-ui/blocks';
  import { onMount } from 'svelte';

  let hydrated = $state(false);
  onMount(() => {
    hydrated = true;
  });
</script>

<div class="p-6" data-hydrated={hydrated || undefined}>
  <a
    id="own-skip-link"
    href="#content"
    class="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:p-4"
    >Skip to the content</a
  >
  <!-- Its classes are what the test puts on the `<body>`; here they make Tailwind emit them. -->
  <p id="content" class="bg-primary text-text-on-primary">Utilities for the body</p>
  <Button>A button, whose styles are loaded with it</Button>
</div>
