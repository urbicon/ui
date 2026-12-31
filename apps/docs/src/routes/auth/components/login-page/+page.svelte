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
  import linksCode from './examples/Links.svelte?raw';
  import returnToCode from './examples/ReturnTo.svelte?raw';
  import loginRoute from './examples/routes/login.ts?raw';
  import signOutCode from './examples/SignOut.svelte?raw';
  import Playground from './Playground.svelte';

  const relatedLinks = buildRelatedLinks(componentData);

  const layoutCode = `// src/routes/+layout.server.ts
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ locals }) => ({ user: locals.user });`;
</script>

<SeoMeta
  title="LoginPage - Auth"
  description="Signs a user in with email and password, and with a passkey if you offer them."
/>

<DocsPageLayout
  title="LoginPage"
  description="Signs a user in with email and password, and with a passkey if you offer them."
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
      <code>LoginPage</code> is the sign-in page for an app that runs on
      <code>@urbicon-ui/auth</code>: email and password, and
      <a href="#options">passkeys</a> if you want them. It needs
      <a href="#server">one route file and a first user on the server</a>.
    </p>
    <CodeExample
      title="Your login page"
      description="The preview accepts any email and password."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server route and first user">
    <div class="space-y-6">
      <p>
        If your app has no <code>auth-setup.ts</code> yet, follow
        <a href="{resolve('/auth')}#setup">the setup guide</a>. Its five steps run without a
        database and end with this page. If you have one, this is the route the form posts to:
      </p>
      <CodeExample title="Login route" code={loginRoute} language="typescript" preview={false} />
      <p>
        Someone has to exist before anyone can sign in, and
        <a href={resolve('/auth/components/register-page')}>registering takes an invitation</a>. The
        guide's development config creates <code>you@example.com</code> with
        <code>dev-password</code> on every start. With a database,
        <a href="{resolve('/auth')}#setup-production">create the first user once</a>.
      </p>
      <p>
        If the form looks unstyled in places, <a href="{resolve('/auth')}#setup-stylesheet"
          >the auth stylesheet</a
        > is missing.
      </p>
    </div>
  </Section>

  <Section marker id="after" title="After signing in">
    <div class="space-y-6">
      <p>
        <code>LoginPage</code> calls <code>onSuccess</code> and stays where it is, so navigate
        there. From then on the hook puts the user on <code>locals.user</code>. Return it from your
        root layout, and every page can read <code>data.user</code>:
      </p>
      <CodeExample
        title="Who is signed in"
        code={layoutCode}
        language="typescript"
        preview={false}
      />
      <p>
        This is why the example passes <code>refreshAll</code>. After a plain
        <code>goto('/')</code>, <code>data.user</code> stays <code>null</code> until the page is
        reloaded. If TypeScript does not know <code>locals.user</code>,
        <a href="{resolve('/auth')}#setup-hook">declare it</a>.
      </p>
      <p>
        A visitor who opens <code>/orders</code> signed out lands on
        <code>/auth/login?redirectTo=%2Forders</code>. To send them on to the page they wanted, use
        <code>location.assign</code>. It loads the page from the server, user included, so it needs
        no <code>refreshAll</code>:
      </p>
      <CodeExample
        title="Back to the requested page"
        code={returnToCode}
        language="svelte"
        preview={false}
      />
      <p>
        To let users sign out again, put this button in your layout, inside
        <code>{'{#if data.user}'}</code>. It needs the
        <a href="{resolve('/auth')}#setup-routes">logout route</a> (<a
          href="{resolve('/auth/guide')}#logout">what it ends</a
        >):
      </p>
      <CodeExample title="Sign-out button" code={signOutCode} language="svelte" preview={false} />
    </div>
  </Section>

  <Section marker id="failures" title="When signing in fails">
    <NoteList>
      <Note title="Wrong email or password">
        <p>
          The form says “Invalid email or password.” for both, so it does not reveal who has an
          account.
        </p>
      </Note>
      <Note title="Too many wrong passwords">
        <p>
          Five wrong passwords, each within an hour of the last, lock the account for 15 minutes.
          Five from one network address within 15 minutes block signing in from there until the 15
          minutes are over, for colleagues who share the address too. Both refuse the right password
          as well.
        </p>
      </Note>
      <Note title="Changing these limits">
        <p>
          In your auth config, <code>lockout</code> changes the lock on the account and
          <code>rateLimit.login</code> the one on the network address. If you set
          <code>rateLimit</code>, set
          <code>lockout</code> too: without it, accounts are no longer locked. Behind a proxy, all
          your visitors can count as one address until you
          <a href="{resolve('/auth/guide')}#production-readiness-checklist"
            >tell SvelteKit where to find theirs</a
          >.
        </p>
      </Note>
      <Note title="The right password is refused">
        <p>
          While you are setting up, look at the request in the network tab. If it answers 404, the
          route file is missing or in the wrong folder; the form says “Invalid email or password”
          then as well. “Please sign in to continue.” means that your own <code>publicRoutes</code>
          lack <code>...DEFAULT_PUBLIC_ROUTES</code>.
        </p>
      </Note>
      <Note title="The login page redirects to itself">
        <p>
          This happens when the page is not at <code>/auth/login</code>. For another address, set
          <code>routes.loginPage</code> in your auth config and add the address to
          <code>publicRoutes</code>,
          <a href="{resolve('/auth')}#setup-hook">next to the defaults</a>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="options" title="Passkeys, two-factor and “Remember me”">
    <div class="space-y-6">
      <Playground />
      <NoteList>
        <Note title="Passkeys">
          <p>
            The button appears once you pass <code>passkeyApiPath</code>. The routes behind it are
            on the <a href="{resolve('/auth/components/passkey-manager')}#server">PasskeyManager</a>
            page, with the component users add a passkey with. With <code>mode="passkey"</code> there
            is no password form, so a browser without passkey support shows no way to sign in.
          </p>
        </Note>
        <Note title="Two-factor">
          <p>
            Nothing to switch on here. If an account has it on, the page asks for the code after the
            password and calls <code>onSuccess</code> once the code is right. The code goes to
            <code>/api/auth/2fa/verify</code>, a route you add together with
            <a href="{resolve('/auth/components/two-factor-manager')}#server">TwoFactorManager</a>.
          </p>
        </Note>
        <Note title="Remember me">
          <p>
            <code>rememberMe</code> adds the checkbox. Unticked, the session ends when the browser
            is closed, unless the browser restores its tabs; ticked, it lasts seven days, as every
            session does without the checkbox. Change that with <code>jwt.expiresIn</code> in your
            auth config; if you have switched on refresh tokens,
            <a href="{resolve('/auth/guide')}#remember-me"><code>refreshTokenTtl</code> counts</a>.
          </p>
        </Note>
      </NoteList>
    </div>
  </Section>

  <Section marker id="links" title="The links below the form">
    <div class="space-y-6">
      <p>
        “Forgot password?” leads to <code>/auth/forgot-password</code> and “Create account” to
        <code>/auth/register</code>. Both are pages you add, with
        <a href={resolve('/auth/components/forgot-password-page')}>ForgotPasswordPage</a> and
        <a href={resolve('/auth/components/register-page')}>RegisterPage</a>; for other addresses
        pass <code>forgotPasswordUrl</code> and <code>registerUrl</code>. Nobody can register
        without an invitation link, so you may want to leave “Create account” out:
      </p>
      <CodeExample
        title="Only “Forgot password?”"
        code={linksCode}
        language="svelte"
        preview={false}
      />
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
      <Note title="Errors and focus">
        <p>
          Errors are announced while the focus stays where it is, and password managers can fill the
          fields. When the code field replaces the password form, the focus does not move to it.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/login-page/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
