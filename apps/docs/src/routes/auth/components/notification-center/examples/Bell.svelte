<!-- src/lib/NotificationBell.svelte -->
<script lang="ts">
  import {
    createNotificationStore,
    NotificationBadge,
    NotificationCenter,
    NotificationListener,
    sanitizeRedirect
  } from '@urbicon-ui/auth';
  import { Alert, BellIcon, Button, Popover } from '@urbicon-ui/blocks';
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';

  const store = createNotificationStore();
  let open = $state(false);
  // Keep trying to reconnect, however long the server is down
  const maxReconnectAttempts = Infinity;

  onMount(() => {
    store.load();
  });

  // For what was sent while the stream was down
  function onOpenChange(isOpen: boolean) {
    if (isOpen) store.load();
  }

  function follow(url: string | null) {
    // Lets paths inside your app through and turns the rest into ''
    const path = sanitizeRedirect(url, '');
    if (!path) return;
    open = false;
    // The cast is only for TypeScript, which expects a known route
    goto(resolve(path as '/'));
  }
</script>

<NotificationListener onNotification={store.add} {maxReconnectAttempts} />

<Popover bind:open placement="bottom-end" {onOpenChange}>
  {#snippet trigger()}
    <div class="relative">
      <Button variant="ghost" intent="neutral" aria-label="Notifications">
        <BellIcon />
      </Button>
      <NotificationBadge
        count={store.unreadCount}
        class="pointer-events-none absolute -top-1 -right-1"
      />
    </div>
  {/snippet}

  <div class="w-80">
    {#if store.lastError}
      <Alert intent="danger">That did not work. Please try again.</Alert>
    {/if}
    <NotificationCenter
      notifications={store.notifications}
      onMarkAsRead={store.markAsRead}
      onMarkAllAsRead={store.markAllAsRead}
      onDelete={store.delete}
      onNotificationClick={(notification) => follow(notification.url)}
    />
  </div>
</Popover>
