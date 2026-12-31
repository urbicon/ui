<!-- src/routes/auth/reset-password/+page.svelte -->
<script lang="ts">
  import { ResetPasswordPage } from '@urbicon-ui/auth';
  import { Link } from '@urbicon-ui/blocks';
  import { page } from '$app/state';

  // From +page.server.ts below: null when the link no longer works
  let { data }: { data: { email: string | null } } = $props();

  // The link in the mail is /auth/reset-password?token=…
  const token = $derived(page.url.searchParams.get('token') ?? '');
</script>

{#if data.email}
  <ResetPasswordPage {token} email={data.email} />
{:else}
  <p>This link has expired or was already used.</p>
  <Link href="/auth/forgot-password">Request a new link</Link>
{/if}
