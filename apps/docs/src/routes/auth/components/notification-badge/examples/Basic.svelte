<script lang="ts">
  import { NotificationBadge } from '@urbicon-ui/auth';
  import { BellIcon, Button } from '@urbicon-ui/blocks';

  let count = $state(3);
  const clear = () => (count = 0);
</script>

<div class="relative inline-block">
  <Button variant="ghost" aria-label="Notifications" onclick={clear}>
    <BellIcon />
  </Button>
  <div class="pointer-events-none absolute -top-1 -right-1">
    <NotificationBadge {count} />
  </div>
</div>
