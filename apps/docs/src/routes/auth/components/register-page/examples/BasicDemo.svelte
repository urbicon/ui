<!--
  Preview-only wrapper: the docs site has no auth backend and no /auth/login
  route, so the live preview mocks the registration via the `fetcher` prop and
  points that link at the LoginPage docs page. It also hands the checklist a
  policy inline — the docs site mounts no
  createPasswordPolicyHandler, so the default `policyPath` request would 404 and
  the preview would show the single default rule. The displayed snippet stays
  Basic.svelte (the real-world usage, which reads the policy off the endpoint).
  `headingLevel` continues the host's outline: 4 below the doc page's example
  title (h3), 3 from Playground.svelte, which stages it under the landing
  hero's h2.
-->
<script lang="ts">
  import { RegisterPage } from '@urbicon-ui/auth';
  import { Alert } from '@urbicon-ui/blocks';
  import { createAuthFormDemoFetcher } from '#lib/demo/auth-demo-fetch.js';
  import { resolve } from '$app/paths';

  let { headingLevel = 4 }: { headingLevel?: 1 | 2 | 3 | 4 | 5 | 6 } = $props();

  const demoFetch = createAuthFormDemoFetcher();
  let registered = $state(false);
</script>

<div class="w-full max-w-md">
  <RegisterPage
    {headingLevel}
    token=""
    fetcher={demoFetch}
    onSuccess={() => (registered = true)}
    loginUrl={resolve('/auth/components/login-page')}
    passwordPolicy={{
      minLength: 10,
      requireUppercase: true,
      requireLowercase: true,
      requireDigit: true,
      requireSpecial: false
    }}
  />
  {#if registered}
    <Alert intent="success" class="mt-4">Registered. Your app goes on from onSuccess.</Alert>
  {/if}
</div>
