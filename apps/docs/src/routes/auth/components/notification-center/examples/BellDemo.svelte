<!--
  Preview-only version of Bell.svelte: the store runs against a mocked demo API,
  and a button stands in for the stream NotificationListener would hold open.
-->
<script lang="ts">
  import { createNotificationStore, NotificationBadge, NotificationCenter } from '@urbicon-ui/auth';
  import { BellIcon, Button, Popover } from '@urbicon-ui/blocks';
  import { onMount } from 'svelte';
  import { createNotificationDemo, demoNotification } from '#lib/demo/auth-demo-fetch.js';

  const demo = createNotificationDemo();
  const store = createNotificationStore({ fetcher: demo.fetcher });
  let open = $state(false);
  let order = 1043;

  onMount(() => {
    store.load();
  });

  function ship() {
    const notification = demoNotification({ title: `Order ${order++} has shipped` });
    demo.receive(notification);
    store.add(notification);
  }
</script>

<div class="flex items-center justify-between gap-6">
  <Button size="sm" variant="outlined" intent="neutral" onclick={ship}>Ship an order</Button>

  <Popover bind:open placement="bottom-end" onOpenChange={(isOpen) => isOpen && store.load()}>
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
      <NotificationCenter
        headingLevel={4}
        notifications={store.notifications}
        onMarkAsRead={store.markAsRead}
        onMarkAllAsRead={store.markAllAsRead}
        onDelete={store.delete}
        onNotificationClick={() => (open = false)}
      />
    </div>
  </Popover>
</div>
