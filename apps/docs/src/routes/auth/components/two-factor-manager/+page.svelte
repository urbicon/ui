<script lang="ts">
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
  import disableRoute from './examples/routes/disable.ts?raw';
  import enableRoute from './examples/routes/enable.ts?raw';
  import handlersCode from './examples/routes/handlers.ts?raw';
  import setupRoute from './examples/routes/setup.ts?raw';
  import verifyRoute from './examples/routes/verify.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const configCode = `// src/lib/server/auth-setup.ts
// A secret of its own, declared in src/env.ts,
// for example from \`openssl rand -base64 32\`
import { TWO_FACTOR_KEY } from '$app/env/private';

// In the config you pass to createAuthDeps
twoFactor: { encryptionKey: TWO_FACTOR_KEY },`;

  const serverCode = [handlersCode, setupRoute, enableRoute, disableRoute, verifyRoute]
    .join('\n')
    .trimEnd();
</script>

<SeoMeta
  title="TwoFactorManager - Auth"
  description="Lets a user set up two-factor sign-in with an authenticator app, save backup codes and turn it off again."
/>

<DocsPageLayout
  title="TwoFactorManager"
  description="Self-service two-factor (TOTP) management: enrol with an authenticator app, show one-time backup codes, and disable again. Turning it on takes a code from the app and the current password, turning it off the password. Pass a `qr` snippet to render the setup QR code; the package ships no QR encoder, so without one the user types the Base32 secret into the app."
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
      <code>TwoFactorManager</code> lets a signed-in user protect their login with codes from an
      authenticator app, and turn that off again. Put it on your account page. It needs
      <a href="#server">a key and five files on the server</a>.
    </p>
    <CodeExample
      title="On your account page"
      description="The preview runs on demo data and accepts any password with any six digits. The QR code is drawn by the qr snippet; without one the user types the key into the app."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server setup">
    <div class="space-y-6">
      <p>The server encrypts each user's secret with a key you provide:</p>
      <CodeExample title="Encryption key" code={configCode} language="typescript" preview={false} />
      <p>
        Keep this key for good. If it changes, codes from the app stop working for everyone who has
        two-factor on (<a
          href="{resolve('/auth/guide')}#key-rotation-runbook-twofactorencryptionkey"
          >what to do then</a
        >). With Prisma, your schema also needs the <code>TwoFactorBackupCode</code> model and the
        <code>totp…</code> columns on <code>User</code> from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>.
      </p>
      <p>
        Then create the handlers and mount them on four paths. <code>authDeps</code> is the object your
        login route already uses; adjust the import if yours lives elsewhere.
      </p>
      <CodeExample
        title="Handlers and route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        The last file is the one the login page calls, and it sits outside <code>account/</code>.
        Without it, users who turned two-factor on cannot sign in with their password any more. If
        you pass your own <code>publicRoutes</code> to
        <code>createAuthHandle</code>, keep <code>/api/auth/</code> in it, or this route answers 401.
      </p>
      <p>
        The authenticator app lists the account under the host of your <code>appUrl</code>. Set
        <code>twoFactor.issuer</code> to show your product's name instead. If TypeScript does not
        know
        <code>locals.user</code>, declare <code>{'user: AuthUser | null'}</code> on
        <code>App.Locals</code> in <code>src/app.d.ts</code>.
      </p>
    </div>
  </Section>

  <Section marker id="effects" title="Once it is on">
    <NoteList>
      <Note title="Signing in">
        <p>
          <code>LoginPage</code> asks for the code by itself after the password. With a login form
          of your own, watch for <code>{'{ twoFactorRequired: true }'}</code> in the answer from the
          login route, then post <code>{'{ code }'}</code> to <code>/api/auth/2fa/verify</code>.
          Passkey sign-ins are not asked for a code. Devices that are already signed in stay signed
          in.
        </p>
      </Note>
      <Note title="Backup codes">
        <p>
          The user gets ten codes and sees them only once. Each works for one sign-in, typed into
          the same field as a code from the app. For a new set, the user turns two-factor off and on
          again.
        </p>
      </Note>
      <Note title="A lost phone">
        <p>
          The user signs in with a backup code or a passkey, turns two-factor off with their
          password and sets it up on the new phone. If they have neither, you have to help: make
          sure who is asking, then call <code>authDeps.repos.user.disableTotp(userId)</code> and
          <code>authDeps.repos.backupCode?.deleteAll(userId)</code> on the server. After that the password
          alone is enough.
        </p>
      </Note>
      <Note title="Refreshing the user">
        <p>
          <code>onEnabled</code> and <code>onDisabled</code> reload the page data in the example, so
          that
          <code>user.totpEnabled</code> is right the next time the panel opens. The backup codes stay
          on screen during the reload, until the user closes them.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Name the QR code">
        <p>
          <code>QRCode</code> announces itself as “QR code”. If you draw the code with another
          library, give the image an <code>alt</code> text yourself, and leave the key out of it. The
          key is always shown as text next to the code, for anyone who cannot scan.
        </p>
      </Note>
      <Note title="Heading level">
        <p>
          The title is an <code>h2</code> and each step has an <code>h3</code> that takes the focus
          when the step opens. If the component sits below an <code>h2</code> of your own, pass
          <code>{'headingLevel={3}'}</code>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { TwoFactorManager } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/two-factor-manager/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
