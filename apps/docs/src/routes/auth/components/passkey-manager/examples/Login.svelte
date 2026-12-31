<!-- src/routes/auth/login/+page.svelte -->
<script lang="ts">
  import { LoginPage } from '@urbicon-ui/auth';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';

  const onSuccess = () => goto(resolve('/'), { refreshAll: true });
</script>

<LoginPage passkeyApiPath="/api/auth/passkey" {onSuccess} />
