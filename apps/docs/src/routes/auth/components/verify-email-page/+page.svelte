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
  import verifyRoute from './examples/routes/verify-email.ts?raw';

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

  const resendCode = `// src/routes/api/auth/resend-verification/+server.ts
import {
  createRateLimiter,
  generateSecureToken,
  hashToken
} from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';
import { error, json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const { config, email, repos } = authDeps;
const DAY = 24 * 60 * 60 * 1000; // tokenTtl does not reach this route
// Every call sends a mail, so each user gets three in 15 minutes
const limiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 3 });

export const POST: RequestHandler = async ({ locals }) => {
  const { user } = locals;
  if (!user) error(401);
  if (user.emailVerified) return json({ sent: false });
  if (!email) error(500, 'No mail transport');
  const { allowed } = await limiter.check(user.id);
  if (!allowed) error(429);

  // Replaces the old token: the old link is dead even if sending fails
  const token = generateSecureToken();
  await repos.user.setVerificationToken(
    user.id,
    hashToken(token),
    new Date(Date.now() + DAY)
  );

  const url = new URL('/auth/verify-email', config.appUrl);
  url.searchParams.set('token', token);
  await email.send({
    from: config.email?.from,
    to: user.email,
    subject: 'Verify your email',
    html: \`<a href="\${url}">Verify your email</a>\`,
    text: \`Verify your email: \${url}\`
  });
  return json({ sent: true });
};`;
</script>

<SeoMeta
  title="VerifyEmailPage - Auth"
  description="Opens from the link in the verification mail, checks its token and shows whether the address is verified."
/>

<DocsPageLayout
  title="VerifyEmailPage"
  description="Opens from the link in the verification mail, checks its token and shows whether the address is verified."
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
      Everyone who registers gets a mail with a link that shows the address is theirs.
      <code>VerifyEmailPage</code> is the page behind that link: it checks the token as soon as it
      opens and shows the result. It needs <a href="#server">one route file on the server</a>.
    </p>
    <CodeExample
      title="The page behind the link"
      description="The preview always succeeds."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server route">
    <div class="space-y-6">
      <p>
        <code>authDeps</code> is the object your login route already uses; adjust the import if yours
        lives elsewhere.
      </p>
      <CodeExample
        title="The route the page posts to"
        code={verifyRoute}
        language="typescript"
        preview={false}
      />
      <p>
        Signed-out visitors can open the page and the route by default. If you pass your own
        <code>publicRoutes</code> to <code>createAuthHandle</code>, start the list with
        <code>...DEFAULT_PUBLIC_ROUTES</code>, or the link in the mail ends at the login page.
      </p>
    </div>
  </Section>

  <Section marker id="mail" title="The mail that leads here">
    <div class="space-y-6">
      <p>
        <code>createRegisterHandler</code>, the handler behind
        <a href={resolve('/auth/components/register-page')}>RegisterPage</a>, mails the link to each
        new user. It throws without a mail transport. Pass one as <code>email</code>, next to
        <code>config</code>; the <a href="{resolve('/auth')}#setup">setup guide</a> has the rest of the
        file:
      </p>
      <CodeExample
        title="A mail transport for development"
        code={mailCode}
        language="typescript"
        preview={false}
      />
      <p>Register someone, then copy the link from the terminal.</p>
    </div>
    <NoteList class="mt-6">
      <Note title="Where the link leads">
        <p>
          To <code>/auth/verify-email</code> on the <code>appUrl</code> from your auth config, so keep
          the page at that address.
        </p>
      </Note>
      <Note title="How long it works">
        <p>
          24 hours, and once. For another span, put
          <code>{"tokenTtl: { emailVerification: '3d' }"}</code> into <code>config</code>, next to
          <code>appUrl</code>.
        </p>
      </Note>
      <Note title="Invited by mail">
        <p>
          People who came through a mailed invitation have shown already that the address is theirs.
          <code>{'createRegisterHandler(authDeps, { autoVerifyInvited: true })'}</code> counts them as
          verified and sends them no second mail.
        </p>
      </Note>
      <Note title="Changing an address">
        <p>
          A user who changes their email gets a different mail. Its link leads to
          <code>/auth/verify-email-change</code>, a second page with this component and another
          <code>apiPath</code>.
          <a href={resolve('/auth/components/account-settings')}>AccountSettings</a> shows it.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="after" title="After verifying">
    <NoteList>
      <Note title="The user is marked as verified">
        <p>
          <code>locals.user.emailVerified</code> is <code>true</code> from then on. Until then the user
          can still sign in and use your app. Where a verified address matters, check the field yourself.
        </p>
      </Note>
      <Note title="Nobody is signed in by the link">
        <p>
          It works in any browser. Someone who registered in this one is still signed in. In another
          one they are not, and “Continue” takes them to the login page if <code>/</code> is protected.
        </p>
      </Note>
      <Note title="The way on is yours">
        <p>
          The page has no link of its own and calls nothing when it is done, so pass one in
          <code>links</code>. It shows from the start and also when verifying fails. Without
          <code>data-sveltekit-reload</code>, a user your layout's <code>load</code> returned before still
          counts as unverified until the next reload.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="failures" title="When the link does not work">
    <div class="space-y-6">
      <p>
        “This link is invalid or has expired.” means the link is too old, was replaced by a newer
        one, or was opened before, by the user or by a mail scanner that runs scripts. Only if it
        was opened before is the address already verified.
      </p>
      <p>
        “Invalid or expired verification link.” means there is no token in the address. You also see
        it while the route file is missing or in the wrong folder; the network tab then shows a 404.
      </p>
      <p>
        The package has no route that sends a new link. If you want users to be able to ask for one,
        add it yourself:
      </p>
      <CodeExample
        title="Send a new link to the signed-in user"
        code={resendCode}
        language="typescript"
        preview={false}
      />
      <p>
        Call it from a page for signed-in users with
        <code>{"csrfFetch('/api/auth/resend-verification', { method: 'POST' })"}</code>;
        <code>csrfFetch</code> comes from <code>@urbicon-ui/auth</code>.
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
      <Note title="The result">
        <p>The result is announced when it arrives, and the focus stays where it is.</p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/verify-email-page/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
