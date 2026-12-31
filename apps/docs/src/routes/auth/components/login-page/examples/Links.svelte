<!-- src/routes/auth/login/+page.svelte -->
<script lang="ts">
  import { LoginPage } from '@urbicon-ui/auth';
  import { Link } from '@urbicon-ui/blocks';
  import { goto } from '$app/navigation';
</script>

<LoginPage onSuccess={() => goto('/', { refreshAll: true })}>
  {#snippet links()}
    <p class="mt-6 text-center text-sm">
      <Link href="/auth/forgot-password">Forgot password?</Link>
    </p>
  {/snippet}
</LoginPage>
