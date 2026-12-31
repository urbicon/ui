<!--
  Preview-only wrapper: the docs site has no auth backend, so the live preview
  mocks a successful verification via the `fetcher` prop, and "Continue" leads to a docs page.
  The displayed snippet stays Basic.svelte (the real server-backed usage).
  `headingLevel` continues the host's outline: 4 below the doc page's example
  title (h3), 3 from Playground.svelte, which stages it under the landing
  hero's h2.
-->
<script lang="ts">
  import { VerifyEmailPage } from '@urbicon-ui/auth';
  import { Link } from '@urbicon-ui/blocks';
  import { createVerifyEmailDemoFetcher } from '#lib/demo/auth-demo-fetch.js';
  import { resolve } from '$app/paths';

  let { headingLevel = 4 }: { headingLevel?: 1 | 2 | 3 | 4 | 5 | 6 } = $props();

  const demoFetch = createVerifyEmailDemoFetcher();
</script>

<VerifyEmailPage {headingLevel} token="demo-token" fetcher={demoFetch}>
  {#snippet links()}
    <p class="mt-6 text-sm">
      <Link href={resolve('/auth/components/login-page')}>Continue</Link>
    </p>
  {/snippet}
</VerifyEmailPage>
