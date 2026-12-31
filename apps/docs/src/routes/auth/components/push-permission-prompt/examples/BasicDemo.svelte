<!--
  Preview-only version of PushPrompt.svelte: this site has no keys, no service worker
  and no endpoint, so "Enable" ends in the prompt's own error message.
-->
<script lang="ts">
  import { PushPermissionPrompt } from '@urbicon-ui/auth';
</script>

<PushPermissionPrompt vapidPublicKey="" />
