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
  import changeEmailRoute from './examples/routes/change-email.ts?raw';
  import changePasswordRoute from './examples/routes/change-password.ts?raw';
  import deleteRoute from './examples/routes/delete.ts?raw';
  import policyRoute from './examples/routes/password-policy.ts?raw';
  import profileRoute from './examples/routes/profile.ts?raw';
  import verifyRoute from './examples/routes/verify-email-change.ts?raw';
  import verifyPageCode from './examples/VerifyEmailChange.svelte?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const serverCode = [
    profileRoute,
    changeEmailRoute,
    changePasswordRoute,
    deleteRoute,
    verifyRoute,
    policyRoute
  ]
    .join('\n')
    .trimEnd();
</script>

<SeoMeta
  title="AccountSettings - Auth"
  description="Self-service panel to change name, email and password, and delete the account."
/>

<DocsPageLayout
  title="AccountSettings"
  description="Self-service account panel to change name, email and password, and delete the account. Every change except the profile rename asks for the current password first."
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
      <code>AccountSettings</code> lets a signed-in user change their name, email and password, or
      delete the account. Put it on your account page. Besides a login that runs on
      <code>@urbicon-ui/auth</code>, it needs a mail transport and
      <a href="#server">six small route files</a>.
    </p>
    <CodeExample
      title="On your account page"
      description="The preview runs on demo data: saving works, deleting is refused. Its password rules (10 characters, upper case, lower case, a digit) are the demo's; yours come from the server."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server routes">
    <div class="space-y-6">
      <p>
        Create one file per path. <code>authDeps</code> is the object your login route already uses;
        adjust the import if yours lives elsewhere. <code>createChangeEmailHandler</code> throws
        without a mail transport: pass one as <code>email</code> to <code>createAuthDeps</code>,
        during development
        <code>createConsoleEmailTransport()</code> (<a
          href="{resolve('/auth/guide')}#consumer-integration--staged-setup">setup</a
        >).
      </p>
      <CodeExample
        title="Six route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        The last one publishes the <code>password</code> rules from your auth config, so the form
        checks what the server checks. Without it the form assumes 8 characters and nothing else. If
        TypeScript does not know <code>locals.user</code>, declare
        <code>{'user: AuthUser | null'}</code> on <code>App.Locals</code> in
        <code>src/app.d.ts</code>.
      </p>
      <p>
        A changed email address has to be confirmed. The link in that mail opens
        <code>/auth/verify-email-change</code> on your <code>appUrl</code>, so your app needs this
        page:
      </p>
      <CodeExample
        title="The page behind the mailed link"
        code={verifyPageCode}
        language="svelte"
        preview={false}
      />
      <p>
        Signed-out visitors can open this page by default. If you pass your own
        <code>publicRoutes</code> to <code>createAuthHandle</code>, list
        <code>/auth/verify-email-change</code> and <code>/api/auth/</code> there, or the link ends at
        the login page.
      </p>
    </div>
  </Section>

  <Section marker id="effects" title="What each change does">
    <NoteList>
      <Note title="Name">
        <p>
          Saved at once, without a password. <code>onProfileUpdated</code> receives the updated user;
          the example reloads the page data so that a header showing the name follows.
        </p>
      </Note>
      <Note title="Email">
        <p>
          The user enters their password, and the new address gets a link that works for one hour.
          The old address gets a notice and stays valid until the link is opened. Nobody is signed
          out. The form answers “Check your new inbox to confirm the change.” even if the new
          address belongs to another account; no link is sent then.
        </p>
      </Note>
      <Note title="Password">
        <p>
          Every other device is signed out at once; this one stays signed in. The change also ends a
          pending email change, but leaves passkeys in place. The full list is under
          <a href="{resolve('/auth/guide')}#what-a-new-password-ends">What a new password ends</a>.
        </p>
      </Note>
      <Note title="Delete account">
        <p>
          The user enters their password and confirms in a dialog. The account is erased for good,
          together with the invitations this user sent, and the user is signed out on every device.
          The form stays on screen, so leave the page in
          <code>onDeleted</code>. To archive data first, set
          <code>hooks.onBeforeAccountDelete</code> in your auth config; if it throws, the account stays.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Heading level">
        <p>
          The title is an <code>h2</code> and each form has an <code>h3</code>. If the component
          sits below an <code>h2</code> of your own, pass <code>{'headingLevel={3}'}</code>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { AccountSettings } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/account-settings/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
