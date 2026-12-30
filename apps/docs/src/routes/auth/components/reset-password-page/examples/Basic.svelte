<script lang="ts">
  import { ResetPasswordPage } from '@urbicon-ui/auth';
  import { page } from '$app/state';

  // From +page.server.ts: { email: await findResetTokenEmail(authDeps, token) },
  // sent with `cache-control: no-store`.
  let { data }: { data: { email: string | null } } = $props();

  // Token from the reset link, e.g. /auth/reset-password?token=...
  const token = $derived(page.url.searchParams.get('token') ?? '');
</script>

<ResetPasswordPage {token} email={data.email} />
