<!-- src/lib/NotificationBell.svelte -->
<script lang="ts">
  import {
    createNotificationStore,
    NotificationBadge,
    NotificationListener
  } from '@urbicon-ui/auth';
  import { BellIcon } from '@urbicon-ui/blocks';
  import { onMount } from 'svelte';

  // The page with your list, for example /notifications
  let { href }: { href: string } = $props();

  const store = createNotificationStore();

  onMount(() => {
    store.load();
  });
</script>

<NotificationListener onNotification={store.add} />

<div class="relative inline-block">
  <a {href} aria-label="Notifications" class="block p-2">
    <BellIcon />
  </a>
  <NotificationBadge
    count={store.unreadCount}
    class="pointer-events-none absolute -top-1 -right-1"
  />
</div>
