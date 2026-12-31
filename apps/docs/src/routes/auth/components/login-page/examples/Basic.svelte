<!-- src/routes/auth/login/+page.svelte -->
<script lang="ts">
  import { LoginPage } from '@urbicon-ui/auth';
  import { goto } from '$app/navigation';
</script>

<!-- refreshAll runs your load functions again, now with a user -->
<LoginPage onSuccess={() => goto('/', { refreshAll: true })} />
