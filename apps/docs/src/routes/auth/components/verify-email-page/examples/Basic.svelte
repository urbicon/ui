<!-- src/routes/auth/verify-email/+page.svelte -->
<script lang="ts">
  import { VerifyEmailPage } from '@urbicon-ui/auth';
  import { Link } from '@urbicon-ui/blocks';
  import { page } from '$app/state';

  // The link in the mail is /auth/verify-email?token=…
  const token = $derived(page.url.searchParams.get('token') ?? '');
</script>

<VerifyEmailPage {token}>
  {#snippet links()}
    <!-- The reload lets your load functions see the verified user -->
    <p class="mt-6 text-sm">
      <Link href="/" data-sveltekit-reload>Continue</Link>
    </p>
  {/snippet}
</VerifyEmailPage>
