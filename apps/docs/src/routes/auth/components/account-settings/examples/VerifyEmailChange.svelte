<!-- src/routes/auth/verify-email-change/+page.svelte -->
<script lang="ts">
  import { VerifyEmailPage } from '@urbicon-ui/auth';
  import { page } from '$app/state';
</script>

<VerifyEmailPage
  token={page.url.searchParams.get('token') ?? ''}
  apiPath="/api/auth/verify-email-change"
/>
