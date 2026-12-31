<!-- src/lib/PushPrompt.svelte -->
<script lang="ts">
  import { PushPermissionPrompt } from '@urbicon-ui/auth';
  import { onMount } from 'svelte';
  import { VAPID_PUBLIC_KEY } from '$app/env/public';

  // Ask once per browser, and only where push exists
  let ask = $state(false);
  onMount(() => {
    ask = 'PushManager' in window && !localStorage.getItem('push-asked');
  });
  const remember = () => localStorage.setItem('push-asked', 'yes');
</script>

{#if ask}
  <PushPermissionPrompt
    vapidPublicKey={VAPID_PUBLIC_KEY}
    onSubscribed={remember}
    onDismissed={remember}
    onUnavailable={remember}
  />
{/if}
