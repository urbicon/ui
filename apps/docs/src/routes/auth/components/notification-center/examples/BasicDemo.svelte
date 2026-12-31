<!--
  Preview-only wrapper: the docs site has no auth backend, so the store runs
  against a mocked demo API. The displayed snippet stays Basic.svelte.
  `headingLevel` continues the host's outline: 4 below the doc page's example
  title (h3), 3 from Playground.svelte, which stages it under the landing
  hero's h2.
-->
<script lang="ts">
  import { createNotificationStore, NotificationCenter } from '@urbicon-ui/auth';
  import { onMount } from 'svelte';
  import { createNotificationDemo } from '#lib/demo/auth-demo-fetch.js';

  let { headingLevel = 4 }: { headingLevel?: 1 | 2 | 3 | 4 | 5 | 6 } = $props();

  const store = createNotificationStore({ fetcher: createNotificationDemo().fetcher });

  onMount(() => {
    store.load();
  });
</script>

<NotificationCenter
  {headingLevel}
  notifications={store.notifications}
  onMarkAsRead={store.markAsRead}
  onMarkAllAsRead={store.markAllAsRead}
  onDelete={store.delete}
/>
