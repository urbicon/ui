<!--
  LoginPage-Playground — die einzige Auth-Komponente mit ableitbaren Achsen
  (`mode` schaltet zwischen Passwort, Passkey und beidem). Der Rest der
  Auth-Familie hat keine Varianten, sondern API-Pfade und Callbacks; dort bleibt
  das statische `examples/Basic.svelte` das geteilte Beispiel.

  Zwei Konsumenten: die Doku-Seite und der Landing-Hero. Siehe
  `#lib/playground-host.ts`.
-->
<script lang="ts">
  import { LoginPage } from '@urbicon-ui/auth';
  import { Alert } from '@urbicon-ui/blocks';
  import {
    defaultValuesOf,
    deriveControls,
    extractPlaygroundDocs,
    PlaygroundConfigurator
  } from '@urbicon-ui/docs';
  import { createAuthFormDemoFetcher } from '#lib/demo/auth-demo-fetch.js';
  import type { PlaygroundHostProps } from '#lib/playground-host.js';
  import { resolve } from '$app/paths';
  import { componentData } from './api';

  let { size, showHeader = false, slotClasses, class: className }: PlaygroundHostProps = $props();

  const { propDocs, variantKeys } = extractPlaygroundDocs(componentData?.props ?? []);

  const controls = deriveControls(componentData, {
    pick: ['mode', 'rememberMe'],
    overrides: {
      rememberMe: { label: 'Remember Me', defaultValue: true }
    }
  });

  const demoFetch = createAuthFormDemoFetcher();
  let signedIn = $state(false);
</script>

<PlaygroundConfigurator
  componentName="LoginPage"
  {propDocs}
  {variantKeys}
  {size}
  {showHeader}
  {slotClasses}
  class={className}
  {controls}
  values={defaultValuesOf(controls)}
  codeSetup={{
    imports: [
      "import { LoginPage } from '@urbicon-ui/auth';",
      "import { goto } from '$app/navigation';"
    ],
    consts: {
      onSuccess: { raw: "() => goto('/', { refreshAll: true })" },
      passkeyApiPath: '/api/auth/passkey'
    },
    bind: ['onSuccess', 'passkeyApiPath']
  }}
>
  {#snippet children(values)}
    <div class="mx-auto w-full max-w-md">
      <!--
        The site has no auth backend and no /auth/register or /auth/forgot-password route, so the
        requests are mocked and the links lead to the docs pages of the two. None of that is in the
        snippet, which shows what makes the component usable: `onSuccess` and `passkeyApiPath`, as
        in `examples/Basic.svelte`.
      -->
      <LoginPage
        headingLevel={3}
        mode={values.mode}
        rememberMe={values.rememberMe}
        fetcher={demoFetch}
        onSuccess={() => (signedIn = true)}
        passkeyApiPath="/api/auth/passkey"
        registerUrl={resolve('/auth/components/register-page')}
        forgotPasswordUrl={resolve('/auth/components/forgot-password-page')}
      />
      {#if signedIn}
        <Alert intent="success" class="mt-4">Signed in. Your app goes on from onSuccess.</Alert>
      {/if}
    </div>
  {/snippet}
</PlaygroundConfigurator>
