<!-- src/routes/auth/login/+page.svelte -->
<script lang="ts">
  import { LoginPage } from '@urbicon-ui/auth';
  import { goto } from '$app/navigation';
</script>

<LoginPage passkeyApiPath="/api/auth/passkey" onSuccess={() => goto('/')} />
