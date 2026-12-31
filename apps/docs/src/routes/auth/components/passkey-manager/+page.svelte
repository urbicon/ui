<script lang="ts">
  import { Kbd } from '@urbicon-ui/blocks';
  import {
    CodeExample,
    DocsLayout as DocsPageLayout,
    Note,
    NoteList,
    ReferenceSections,
    Section
  } from '@urbicon-ui/docs';
  import { buildRelatedLinks } from '#lib/component-links.js';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { asset, resolve } from '$app/paths';
  import { componentData } from './api';
  import basicCode from './examples/Basic.svelte?raw';
  import BasicDemo from './examples/BasicDemo.svelte';
  import loginCode from './examples/Login.svelte?raw';
  import loginOptionsRoute from './examples/routes/authentication-options.ts?raw';
  import loginVerifyRoute from './examples/routes/authentication-verify.ts?raw';
  import handlersCode from './examples/routes/handlers.ts?raw';
  import itemRoute from './examples/routes/item.ts?raw';
  import listRoute from './examples/routes/list.ts?raw';
  import optionsRoute from './examples/routes/registration-options.ts?raw';
  import verifyRoute from './examples/routes/registration-verify.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const serverCode = [
    handlersCode,
    listRoute,
    optionsRoute,
    verifyRoute,
    itemRoute,
    loginOptionsRoute,
    loginVerifyRoute
  ]
    .join('\n')
    .trimEnd();
</script>

<SeoMeta
  title="PasskeyManager - Auth"
  description="Lists a user's registered passkeys and lets them add, rename or remove one."
/>

<DocsPageLayout
  title="PasskeyManager"
  description="Lists a user's registered passkeys (WebAuthn credentials) and lets them register a new one, rename one in place, or delete one."
  maxWidth="2xl"
  showToc={true}
  breadcrumbs={[
    { label: 'Auth', href: resolve('/auth') },
    { label: 'Components', href: resolve('/auth') }
  ]}
  stability={componentData?.stability}
  sourceHref={componentData?.sourceHref}
  related={relatedLinks}
>
  <Section marker id="usage" title="Usage" intent="primary">
    <p class="mb-4">
      <code>PasskeyManager</code> lets a signed-in user add a passkey to their account, rename it
      and delete it. Put it on your account page. It needs
      <a href="#server">seven files on the server</a>, and your
      <a href="#login">login page has to offer passkeys</a> before anyone can use one.
    </p>
    <CodeExample
      title="On your account page"
      description="The preview runs on demo data. Renaming and deleting work; adding stops after the password, because a real passkey needs a server."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server routes">
    <div class="space-y-6">
      <p>
        Create the handlers once and mount them on six paths. <code>authDeps</code> is the object
        your login route already uses; adjust the import if yours lives elsewhere. With Prisma, your
        schema also needs the <code>Passkey</code> model from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>.
      </p>
      <CodeExample
        title="Handlers and route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        Settle on the domain before you go live: a passkey only works for the <code>rpId</code> it
        was created with. If your app runs in more than one process, also pass a shared
        <code>challengeStore</code>: an object of the type <code>ChallengeStore</code> from
        <code>@urbicon-ui/auth/server</code>, whose <code>take</code> reads and deletes in one step. The
        default keeps its entries in memory, so adding a passkey or signing in with one fails when the
        second request reaches another process.
      </p>
    </div>
  </Section>

  <Section marker id="login" title="Signing in with a passkey">
    <div class="space-y-6">
      <p>
        <code>LoginPage</code> shows its passkey button once you tell it where the routes are. The
        two
        <code>authentication-…</code> files above belong to this button. If you pass your own
        <code>publicRoutes</code> to <code>createAuthHandle</code>, keep <code>/api/auth/</code> in it,
        or both answer 401.
      </p>
      <CodeExample title="On your login page" code={loginCode} language="svelte" preview={false} />
      <p>
        A passkey sign-in never asks for a two-factor code. In exchange the device has to check a
        fingerprint, a face or a PIN each time, so a security key without a PIN is refused, both
        here and when adding it. <code>requireUserVerification: false</code> in
        <code>createPasskeyHandlers</code> accepts such a key; whoever holds it can then sign in,
        even to an account with two-factor on (<a
          href="{resolve('/auth/guide')}#upgrade-note--user-verification-is-enforced-by-default"
          >details</a
        >).
      </p>
    </div>
  </Section>

  <Section marker id="effects" title="Adding and deleting">
    <NoteList>
      <Note title="Adding">
        <p>
          The user confirms with their password or with a passkey they already have; then the
          browser takes over. A new passkey is called “Passkey” until the user renames it. The
          account's address gets a mail about it. Without a mail transport the passkey is added all
          the same, and <code>hooks.onPasskeyAdded</code> in your auth config is the place to tell the
          user.
        </p>
      </Note>
      <Note title="Deleting">
        <p>
          Deleting takes effect at once and does not ask first, not even for the last passkey. The
          password still works after that, but with two-factor on it needs a code: a user who has
          lost their phone and backup codes should keep the passkey. Devices that signed in with
          that passkey stay signed in; a new password signs them out.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Inside a dialog, and below a heading">
        <p>
          You can put the panel in a dialog: <Kbd keys="Esc" /> closes an open rename or password form
          first, and the dialog only on the next press. The title is an <code>h2</code>; below an
          <code>h2</code> of your own, pass <code>{'headingLevel={3}'}</code>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { PasskeyManager } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/passkey-manager/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
