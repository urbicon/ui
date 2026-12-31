<!-- src/routes/+layout.svelte -->
<script lang="ts">
  import NotificationBell from '#lib/NotificationBell.svelte';

  let { data, children } = $props();
</script>

<header>
  {#if data.user}
    <!-- Otherwise the next user sees this one's list -->
    {#key data.user.id}
      <NotificationBell />
    {/key}
  {/if}
</header>

{@render children()}
