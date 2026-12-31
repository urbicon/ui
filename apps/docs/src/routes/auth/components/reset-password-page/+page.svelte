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
  import policyRoute from './examples/routes/password-policy.ts?raw';
  import resetRoute from './examples/routes/reset-password.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const loadCode = `// src/routes/auth/reset-password/+page.server.ts
import { findResetTokenEmail } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url, setHeaders }) => {
  // The page shows an email address, so no cache may keep it
  setHeaders({ 'cache-control': 'no-store' });
  const token = url.searchParams.get('token');
  return { email: await findResetTokenEmail(authDeps, token) };
};`;

  const limitCode = `// src/lib/server/auth-setup.ts, inside \`config\`
rateLimit: { login: { windowMs: 5 * 60 * 1000, max: 10 } },
// Leave this out and your own rateLimit switches the account lockout off
lockout: { maxAttempts: 10, durationMinutes: 5 }`;

  const serverCode = [resetRoute, policyRoute].join('\n').trimEnd();
</script>

<SeoMeta
  title="ResetPasswordPage - Auth"
  description="Opens from the link in the password reset mail and sets a new password."
/>

<DocsPageLayout
  title="ResetPasswordPage"
  description="Opens from the link in the password reset mail and sets a new password."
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
      <a href={resolve('/auth/components/forgot-password-page')}>ForgotPasswordPage</a> has your
      server mail a link, and <code>ResetPasswordPage</code> is the page it opens. The user picks a
      new password there and then signs in with it. It needs
      <a href="#server">three files on the server</a>.
    </p>
    <CodeExample
      title="The page behind the link"
      description="The preview accepts any two matching passwords of eight characters or more."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server files">
    <div class="space-y-6">
      <p>
        The page's <code>load</code> looks up whose link it is. With the address in
        <code>email</code>, the form shows it, and a password manager saves the new password for the
        right account. Looking it up does not use up the link.
      </p>
      <CodeExample
        title="Whose link is it?"
        code={loadCode}
        language="typescript"
        preview={false}
      />
      <p>
        <code>authDeps</code> is the object your login route already uses; adjust the import if
        yours lives elsewhere. If you wrote your own database adapter, it needs
        <a href="{resolve('/auth/guide')}#adapter-authoring-guide"><code>findByResetToken</code></a>
        for this.
      </p>
      <CodeExample
        title="Two route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        The second one tells the form your password rules; you may have it from
        <a href={resolve('/auth/components/register-page')}>RegisterPage</a> already. Without it the
        form assumes at least 8 characters and nothing else, which is also what the server asks for
        until you set <code>password</code> in your auth config.
      </p>
      <p>
        Signed-out visitors can open the page and both routes by default. If you pass your own
        <code>publicRoutes</code> to <code>createAuthHandle</code>, start the list with
        <code>...DEFAULT_PUBLIC_ROUTES</code>, or the link in the mail ends at the login page.
      </p>
      <p>
        The link leads to <code>/auth/reset-password</code> on the <code>appUrl</code> from your auth
        config, so keep the page at that address. Until the link is used, whoever knows its address can
        set the password. Leave analytics and other foreign scripts off this page; they can record it.
      </p>
    </div>
  </Section>

  <Section marker id="after" title="After the reset">
    <NoteList class="mb-6">
      <Note title="The user signs in">
        <p>
          Nobody is signed in by a reset. The page confirms it and shows a link to
          <code>/auth/login</code>; pass <code>loginUrl</code> for another address. An account with two-factor
          on still needs its code.
        </p>
      </Note>
      <Note title="Every session ends">
        <p>
          The account is signed out on all devices, this one included. Passkeys and a few other
          things stay: <a href="{resolve('/auth/guide')}#what-a-new-password-ends"
            >what a new password ends</a
          >.
        </p>
      </Note>
      <Note title="A blocked account stays blocked">
        <p>
          Five wrong passwords block signing in for up to 15 minutes, and a reset does not lift
          that. Someone who guessed first and then asked for a link may have to wait, with the new
          password too. Two settings count the attempts: <code>rateLimit.login</code> for a network
          address, <code>lockout</code> for an account. For a shorter wait, change both.
        </p>
      </Note>
    </NoteList>
    <CodeExample
      title="Ten attempts, five minutes"
      code={limitCode}
      language="typescript"
      preview={false}
    />
  </Section>

  <Section marker id="failures" title="When the link or the password is refused">
    <NoteList>
      <Note title="The link is dead">
        <p>
          A link works for one hour and once, and a newer one replaces it. After that
          <code>data.email</code> is <code>null</code>, and the example offers a new link instead of
          the form. The same happens without a token in the address, and when someone reloads the
          page after the reset.
        </p>
      </Note>
      <Note title="It runs out while the page is open">
        <p>
          The form then says “This link is invalid or has expired.” It has no link to request a new
          one, but after a reload the visitor sees the one from the example.
        </p>
      </Note>
      <Note title="The password is refused">
        <p>
          The form names the rules it misses, or says that the two passwords differ. The mailed link
          stays usable.
        </p>
      </Note>
      <Note title="Every password is refused">
        <p>
          “Invalid or expired reset link.” with a fresh link means the route file is missing or in
          the wrong folder; the network tab shows a 404.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Heading level">
        <p>
          The title is an <code>h1</code>. If your layout already has one, pass
          <code>{'headingLevel={2}'}</code>.
        </p>
      </Note>
      <Note title="Errors and password rules">
        <p>
          Errors and the confirmation are announced. Mismatched passwords get one message for the
          whole form, not one at a field. If you hide the password rules with
          <code>{'showRequirements={false}'}</code>, users learn them only from the refusal.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/reset-password-page/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
