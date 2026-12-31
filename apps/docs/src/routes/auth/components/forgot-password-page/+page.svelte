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
  import forgotRoute from './examples/routes/forgot-password.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const mailCode = `// src/lib/server/auth-setup.ts
import { createAuthDeps } from '@urbicon-ui/auth/server';
import {
  createConsoleEmailTransport
} from '@urbicon-ui/auth/server/email/console';

export const authDeps = createAuthDeps({
  config, // yours
  repos, // yours
  // Prints every mail to your terminal
  email: createConsoleEmailTransport()
});`;

  const hookCode = `// src/lib/server/auth-setup.ts
export const authDeps = createAuthDeps({
  config: {
    // …your settings
    hooks: {
      onPasswordResetFailed: async (email, err) => {
        await alertTeam(email, err); // your own function
      }
    }
  },
  repos, // yours
  email // yours
});`;
</script>

<SeoMeta
  title="ForgotPasswordPage - Auth"
  description="Asks for an email address and has your server mail a link for a new password."
/>

<DocsPageLayout
  title="ForgotPasswordPage"
  description="Asks for an email address and has your server mail a link for a new password."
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
      “Forgot password?” on <a href={resolve('/auth/components/login-page')}>LoginPage</a> leads to
      <code>/auth/forgot-password</code>. Put <code>ForgotPasswordPage</code> there: it takes an
      email address, and <a href="#server">your server</a> mails a link. That link opens
      <a href={resolve('/auth/components/reset-password-page')}>ResetPasswordPage</a>, so add that
      page as well.
    </p>
    <CodeExample
      title="Your “Forgot password?” page"
      description="The preview accepts any address and sends nothing."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server route and mail">
    <div class="space-y-6">
      <p>
        <code>authDeps</code> is the object your login route already uses; adjust the import if yours
        lives elsewhere.
      </p>
      <CodeExample
        title="The route the form posts to"
        code={forgotRoute}
        language="typescript"
        preview={false}
      />
      <p>
        <code>createForgotPasswordHandler</code> throws without a mail transport, and the route then
        answers 500. Pass one as <code>email</code>, next to <code>config</code>; the
        <a href="{resolve('/auth')}#setup">setup guide</a> has the rest of the file and a transport that
        sends:
      </p>
      <CodeExample
        title="A mail transport for development"
        code={mailCode}
        language="typescript"
        preview={false}
      />
      <p>To try it, enter the address of a user who exists and copy the link from the terminal.</p>
      <p>
        Signed-out visitors can open the page and the route by default. If you pass your own
        <code>publicRoutes</code> to <code>createAuthHandle</code>, start the list with
        <code>...DEFAULT_PUBLIC_ROUTES</code>, or they end up at the login page.
      </p>
    </div>
  </Section>

  <Section marker id="mail" title="The link in the mail">
    <NoteList>
      <Note title="Where it leads">
        <p>
          To <code>/auth/reset-password</code> on the <code>appUrl</code> from your auth config, so
          keep
          <a href={resolve('/auth/components/reset-password-page')}>ResetPasswordPage</a> at that address.
        </p>
      </Note>
      <Note title="How long it works">
        <p>
          One hour, and once. For another span, put
          <code>{"tokenTtl: { passwordReset: '15m' }"}</code> into <code>config</code>, next to
          <code>appUrl</code>; the mail names the span. A new request replaces the old link.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="no-mail" title="When no mail arrives">
    <div class="space-y-6">
      <p>
        The page shows “If an account with that email exists, we sent you a reset link.” for every
        address, so nobody can find out here who has an account. An address without one gets no
        mail.
      </p>
      <p>
        The page says the same when sending fails, because the server answers before it sends. The
        failure is in your server log, starting with <code>[auth] forgot-password:</code>. To hear
        about it in production, add a hook:
      </p>
      <CodeExample
        title="Report failed mails"
        code={hookCode}
        language="typescript"
        preview={false}
      />
      <p>
        “Something went wrong. Please try again.” while you are setting up means the route is
        missing or throws. After ten requests within 15 minutes from one network address, the form
        says “Too many requests. Please try again later.” You can change that with
        <code>rateLimit.forgotPassword</code> in <code>config</code>, but set <code>lockout</code>
        next to it: your own <code>rateLimit</code> otherwise
        <a href="{resolve('/auth/components/reset-password-page')}#after"
          >switches the account lockout off</a
        >.
      </p>
      <p>
        On a serverless host that stops your code once the response is out, the mail can get lost
        without a log line. A transport that only puts the mail into a queue makes that less likely,
        but the link is stored and handed to it after the response too.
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
      <Note title="Confirmation and errors">
        <p>The confirmation replaces the form and is announced, and so are errors.</p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/forgot-password-page/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
