<!-- src/routes/auth/register/+page.svelte -->
<script lang="ts">
  import { RegisterPage } from '@urbicon-ui/auth';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';

  // The invitation link is /auth/register?token=…&email=…
  const token = $derived(page.url.searchParams.get('token'));
  const email = $derived(page.url.searchParams.get('email'));
</script>

{#if token}
  <RegisterPage
    {token}
    defaultEmail={email ?? ''}
    onSuccess={() => goto('/', { refreshAll: true })}
  />
{:else}
  <p>You need an invitation to create an account.</p>
{/if}
