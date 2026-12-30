<!--
  Preview-only wrapper: the docs site has no auth backend and no /auth/login
  route, so the live preview mocks the request via the `fetcher` prop and
  points that link at the LoginPage docs page. The displayed snippet stays Basic.svelte (the real-world usage, which
  keeps the '/auth/login' default and reads the token from the URL).
  `headingLevel` continues the host's outline: 4 below the doc page's example
  title (h3), 3 from Playground.svelte, which stages it under the landing
  hero's h2.
-->
<script lang="ts">
  import { ResetPasswordPage } from '@urbicon-ui/auth';
  import { createAuthFormDemoFetcher } from '#lib/demo/auth-demo-fetch.js';
  import { resolve } from '$app/paths';

  let { headingLevel = 4 }: { headingLevel?: 1 | 2 | 3 | 4 | 5 | 6 } = $props();

  const demoFetch = createAuthFormDemoFetcher();
</script>

<ResetPasswordPage
  {headingLevel}
  token="demo-token"
  email="ada@example.com"
  fetcher={demoFetch}
  loginUrl={resolve('/auth/components/login-page')}
/>
