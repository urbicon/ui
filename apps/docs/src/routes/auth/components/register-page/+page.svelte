<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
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
  import policyRoute from './examples/routes/password-policy.ts?raw';
  import registerRoute from './examples/routes/register.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const serverCode = [registerRoute, policyRoute].join('\n').trimEnd();

  const configCode = `// src/lib/server/auth-setup.ts
import {
  createConsoleEmailTransport
} from '@urbicon-ui/auth/server/email/console';

export const authDeps = createAuthDeps({
  config: {
    // ...what you have
    password: { minLength: 12, requireDigit: true } // optional
  },
  repos: createInMemoryRepos(), // or your database
  email: createConsoleEmailTransport() // prints mails to the terminal
});`;
</script>

<SeoMeta
  title="RegisterPage - Auth"
  description="Lets an invited person create their account, with the password rules shown as they type."
/>

<DocsPageLayout
  title="RegisterPage"
  description="Lets an invited person create their account, with the password rules shown as they type."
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
      Only invited people can register: <code>RegisterPage</code> takes the token from an invitation
      link, and without it the server refuses. An admin sends the invitations. The first admin is a
      user <a href="{resolve('/auth')}#setup-config">you create on the server</a>.
    </p>
    <CodeExample
      title="The page behind the invitation link"
      description="The preview accepts any name, email and matching passwords. Its password rules are the demo's; yours come from the server."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server routes">
    <div class="space-y-6">
      <p>
        This builds on a working login. If you have none yet, start with
        <a href="{resolve('/auth')}#setup">the setup guide</a>.
      </p>
      <CodeExample
        title="Two route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        Every new user gets a mail, so <code>createRegisterHandler</code> throws without a mail
        transport. The guide's config has one. If yours does not, add <code>email</code>:
      </p>
      <CodeExample
        title="Mail transport and password rules"
        code={configCode}
        language="typescript"
        preview={false}
      />
      <p>
        Without rules of your own, a password needs 8 characters. Once you set some, the second
        route file is what tells the form about them. For real mails and a database, see
        <a href="{resolve('/auth')}#setup-production">the production config</a>.
      </p>
      <p>
        Signed-out visitors can open this page and the one behind the verification mail by default.
        If you pass your own <code>publicRoutes</code> to <code>createAuthHandle</code>, start the
        list with <code>...DEFAULT_PUBLIC_ROUTES</code>, or the invitation link ends at the login
        page.
      </p>
    </div>
  </Section>

  <Section marker id="invitation" title="Getting an invitation link">
    <div class="space-y-4">
      <ol>
        <li>
          Add <a href={resolve('/auth/components/invitation-manager')}>InvitationManager</a> and its three
          server files to an admin page.
        </li>
        <li>Sign in as the admin and open that page.</li>
        <li>
          Enter an address, untick “Send invitation email” and send. The panel shows the link to
          copy.
        </li>
        <li>
          Open the link in a private window. Otherwise registering signs you out as the admin.
        </li>
      </ol>
      <p>
        Links lead to <code>/auth/register</code> on the <code>appUrl</code> from your auth config, so
        keep the page at that address.
      </p>
    </div>
  </Section>

  <Section marker id="after" title="After registering">
    <NoteList>
      <Note title="Signed in at once">
        <p>
          The user gets the role from the invitation and is signed in when
          <code>onSuccess</code> runs. <code>RegisterPage</code> stays where it is, so navigate
          there. Keep <code>refreshAll</code>: without it, pages that show the user still show
          nobody.
        </p>
      </Note>
      <Note title="A mail to verify the address">
        <p>
          The link in it opens <code>/auth/verify-email</code> on your <code>appUrl</code> and works
          for 24 hours. Add that page with
          <a href={resolve('/auth/components/verify-email-page')}>VerifyEmailPage</a>. Nothing waits
          for it: the user stays signed in and can sign in again without having verified. Where a
          verified address matters, check
          <code>locals.user.emailVerified</code>.
        </p>
      </Note>
      <Note title="No second mail for mailed invitations">
        <p>
          Someone who opened an invitation from their inbox has already shown that the address is
          theirs. <code>{'createRegisterHandler(authDeps, { autoVerifyInvited: true })'}</code> marks
          it as verified and skips the mail. A link you passed on by hand still gets one. Leave this off
          with the console transport: whoever reads your log can open the link, so it proves nothing.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="failures" title="When registering is refused">
    <div class="space-y-4">
      <SpecTable caption="What the visitor sees" captionHidden>
        <thead>
          <tr><th>Invitation</th><th>What the visitor sees</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>No token in the address</td>
            <td>The <code>{'{:else}'}</code> branch of the example</td>
          </tr>
          <tr>
            <td>Unknown or deleted, or another email than the invited one</td>
            <td>“An invitation is required to register.”</td>
          </tr>
          <tr><td>Already used</td><td>“This invitation has already been used.”</td></tr>
          <tr>
            <td>Older than seven days</td>
            <td>“This invitation has expired. Ask for a new one.”</td>
          </tr>
          <tr><td>The address has an account</td><td>“This email is already registered.”</td></tr>
        </tbody>
      </SpecTable>
      <p>
        If a link has expired or got lost, the admin deletes the invitation and sends a new one. A
        password that breaks your rules gets a message naming the rules it misses, and the
        invitation stays usable.
      </p>
    </div>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Heading level">
        <p>
          The title is an <code>h1</code>. If your layout already has one, pass
          <code>{'headingLevel={2}'}</code>.
        </p>
      </Note>
      <Note title="Password rules and errors">
        <p>
          A screen reader hears the rules when the password field gets the focus, but not again on
          every keystroke. Errors are announced wherever the focus is. If you hide the list with
          <code>{'showRequirements={false}'}</code>, users learn the rules only from the refusal.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/register-page/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
