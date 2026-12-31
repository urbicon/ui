<!--
  Preview-only wrapper: the docs site has no auth backend and no /auth/register or
  /auth/forgot-password route, so the requests are mocked and the two links lead to the docs
  pages. The displayed snippet stays Basic.svelte. `headingLevel` continues the outline below
  the example title (h3).
-->
<script lang="ts">
  import { LoginPage } from '@urbicon-ui/auth';
  import { Alert } from '@urbicon-ui/blocks';
  import { createAuthFormDemoFetcher } from '#lib/demo/auth-demo-fetch.js';
  import { resolve } from '$app/paths';

  const demoFetch = createAuthFormDemoFetcher();
  let signedIn = $state(false);
</script>

<div class="w-full max-w-md">
  <LoginPage
    headingLevel={4}
    fetcher={demoFetch}
    onSuccess={() => (signedIn = true)}
    registerUrl={resolve('/auth/components/register-page')}
    forgotPasswordUrl={resolve('/auth/components/forgot-password-page')}
  />
  {#if signedIn}
    <Alert intent="success" class="mt-4">Signed in. Your app goes on from onSuccess.</Alert>
  {/if}
</div>
