<!-- src/routes/notifications/+page.svelte -->
<script lang="ts">
  import { createNotificationStore, NotificationCenter } from '@urbicon-ui/auth';
  import { onMount } from 'svelte';

  const store = createNotificationStore();

  onMount(() => {
    store.load();
  });
</script>

<NotificationCenter
  notifications={store.notifications}
  onMarkAsRead={store.markAsRead}
  onMarkAllAsRead={store.markAllAsRead}
  onDelete={store.delete}
/>
