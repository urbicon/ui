<!-- src/lib/LiveNotifications.svelte -->
<script lang="ts">
  import { NotificationListener } from '@urbicon-ui/auth';
  import { Toaster, toaster } from '@urbicon-ui/blocks';
</script>

<NotificationListener onNotification={(n) => toaster.info(n.title)} />

<!-- Leave this out if your layout already has one -->
<Toaster />
