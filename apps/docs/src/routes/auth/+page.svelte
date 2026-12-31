<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, InfoCard, Section } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import loginPageCode from './components/login-page/examples/Basic.svelte?raw';
  import loginRoute from './components/login-page/examples/routes/login.ts?raw';
  import authSetupCode from './examples/auth-setup.ts?raw';
  import hookCode from './examples/hook.ts?raw';
  import logoutRoute from './examples/logout.ts?raw';

  const localsCode = `// src/app.d.ts
import type { AuthUser } from '@urbicon-ui/auth';

declare global {
  namespace App {
    interface Locals {
      user: AuthUser | null;
    }
  }
}

export {};`;

  const productionCode = `// src/lib/server/auth-setup.ts
import { createAuthDeps } from '@urbicon-ui/auth/server';
import { createPrismaRepos } from '@urbicon-ui/auth/server/adapters/prisma';
import {
  createLettermintTransport
} from '@urbicon-ui/auth/server/email/lettermint';
import { APP_URL, JWT_SECRET, LETTERMINT_TOKEN } from '$app/env/private';
import { prisma } from '#lib/server/db.js'; // your Prisma client
import { appLogger } from '#lib/server/logging.js'; // your logger

export const authDeps = createAuthDeps({
  config: {
    // The public address of your app. Never take it from request.url: an
    // attacker controls the Host header and could point reset links at
    // their own domain.
    appUrl: APP_URL,
    jwt: { secret: JWT_SECRET },
    logger: appLogger
  },
  repos: createPrismaRepos(prisma, { logger: appLogger }),
  email: createLettermintTransport({
    token: LETTERMINT_TOKEN,
    from: 'noreply@example.com'
  })
});`;

  const envCode = `// src/env.ts
import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
  APP_URL: {},
  JWT_SECRET: {}, // long and random: openssl rand -base64 32
  LETTERMINT_TOKEN: {},
  FIRST_USER_PASSWORD: {} // only until the first user exists
});`;

  const firstUserCode = `// src/hooks.server.ts, next to \`handle\` and its imports
import { hashPassword } from '@urbicon-ui/auth/server';
import { FIRST_USER_PASSWORD } from '$app/env/private';

// SvelteKit calls \`init\` once, when the server starts
export async function init() {
  const { user } = authDeps.repos;
  if (await user.findByEmail('you@example.com')) return;
  await user.create({
    email: 'you@example.com',
    name: 'You',
    role: 'ADMIN',
    passwordHash: await hashPassword(FIRST_USER_PASSWORD)
  });
}`;

  const cssCode = `/* app.css */
@import 'tailwindcss';
@import '@urbicon-ui/blocks/style/index.css';
@import '@urbicon-ui/auth/style/index.css'; /* after the blocks one */`;

  const routesCode = [loginRoute, logoutRoute].join('\n').trimEnd();

  // Handler, route below /api/auth/, exported method, used by
  const routeTable = [
    ['createRegisterHandler', 'register', 'POST', 'RegisterPage'],
    [
      'createPasswordPolicyHandler',
      'password-policy',
      'GET',
      'RegisterPage, ResetPasswordPage, AccountSettings'
    ],
    ['createVerifyEmailHandler', 'verify-email', 'POST', 'VerifyEmailPage'],
    ['createForgotPasswordHandler', 'forgot-password', 'POST', 'ForgotPasswordPage'],
    ['createResetPasswordHandler', 'reset-password', 'POST', 'ResetPasswordPage'],
    ['createMeHandler', 'me', 'GET', 'createAuthStore']
  ];

  const handlerTable = [
    ['LoginPage', 'createLoginHandler', '/api/auth/login', 'PBKDF2 verify, lockout, JWT session'],
    [
      'RegisterPage',
      'createRegisterHandler',
      '/api/auth/register',
      'Invitation check, hash, verify email'
    ],
    [
      'ForgotPasswordPage',
      'createForgotPasswordHandler',
      '/api/auth/forgot-password',
      'Token email, timing-safe'
    ],
    [
      'ResetPasswordPage',
      'createResetPasswordHandler',
      '/api/auth/reset-password',
      'Token verify, re-hash'
    ],
    [
      'VerifyEmailPage',
      'createVerifyEmailHandler',
      '/api/auth/verify-email',
      'SHA-256 token check'
    ],
    ['PasskeyManager', 'createPasskeyHandlers', '/api/auth/passkey/*', 'WebAuthn CBOR/COSE verify'],
    [
      'InvitationManager',
      'createInvitationHandlers',
      '/api/invitations, /api/invitations/[id]',
      'authorize-gated CRUD'
    ],
    [
      'NotificationListener',
      'createStreamHandler',
      '/api/notifications/stream',
      'SSE with keep-alive'
    ]
  ];
</script>

<SeoMeta
  title="Auth"
  description="Zero-dependency authentication, user management, and notification system for SvelteKit."
/>

<DocsPageLayout
  title="Auth"
  description="Authentication, user management, and notifications for a SvelteKit app: password and passkey login, sessions, registration with invitation gates, password reset, two-factor, and push. No third-party dependencies; sessions, passwords, passkeys and push all run on the Web Crypto API."
  maxWidth="2xl"
  showToc={true}
>
  <Section id="overview" title="Overview" titleHidden intent="primary">
    <p class="text-text-secondary mb-4">
      <code>@urbicon-ui/auth</code> covers registration, login (password or passkey), password reset,
      sessions, two-factor, and notifications, with zero third-party dependencies. Each flow has two halves:
      a server handler you mount on an API route, and a UI component that calls it.
    </p>
    <p class="text-text-secondary">
      All UI components use <code>@urbicon-ui/blocks</code> primitives, support
      <code>unstyled</code> / <code>slotClasses</code> / snippet overrides, and read the locale from
      the <code>@urbicon-ui/i18n</code> context. English is built in; every other locale needs its
      bundle registered once with <code>registerAuthLocale</code>.
    </p>
    <p class="text-text-secondary mt-4">
      For the complete reference — architecture, staged setup, federation (SSO), the adapter
      contract, and the known-limitations catalog with the production checklist — see the
      <a href={resolve('/auth/guide')}>Auth Reference (AUTH.md)</a>.
    </p>
  </Section>

  <Section id="architecture" title="Architecture">
    <p class="text-text-secondary mb-4">
      Each auth flow has two sides: a <strong>UI component</strong> (client) and a
      <strong>handler factory</strong> (server). The UI component sends a <code>fetch</code> to your SvelteKit
      API route; the handler factory is the endpoint behind it. What each handler verifies, hashes, or
      rate-limits is the last column below.
    </p>

    <SpecTable caption="UI components and their server handlers" captionHidden>
      <thead>
        <tr>
          <th>UI Component</th>
          <th>Server Handler</th>
          <th>Default Endpoint</th>
          <th>What it does</th>
        </tr>
      </thead>
      <tbody>
        {#each handlerTable as [component, handler, endpoint, desc] (component)}
          <tr>
            <th class="font-mono text-xs">{component}</th>
            <td class="font-mono text-xs">{handler}</td>
            <td class="font-mono text-xs">{endpoint}</td>
            <td class="text-xs">{desc}</td>
          </tr>
        {/each}
      </tbody>
    </SpecTable>

    <p class="text-text-tertiary mt-3 text-xs">
      All server handlers are imported from <code>@urbicon-ui/auth/server</code>. Database access
      goes through the Adapter pattern: a Prisma adapter is included, and custom adapters implement
      the repository interfaces.
    </p>
  </Section>

  <Section id="pages" title="Auth Pages">
    <div class="grid gap-4 sm:grid-cols-2">
      <InfoCard title="LoginPage" href={resolve('/auth/components/login-page')}>
        Login form with email/password, optional passkey, and remember-me.
      </InfoCard>
      <InfoCard title="RegisterPage" href={resolve('/auth/components/register-page')}>
        Invitation-gated registration with password requirements checklist.
      </InfoCard>
      <InfoCard title="ForgotPasswordPage" href={resolve('/auth/components/forgot-password-page')}>
        Password reset request; timing-safe to prevent email enumeration.
      </InfoCard>
      <InfoCard title="ResetPasswordPage" href={resolve('/auth/components/reset-password-page')}>
        Password reset with confirmation field.
      </InfoCard>
      <InfoCard title="VerifyEmailPage" href={resolve('/auth/components/verify-email-page')}>
        Auto-verifying email confirmation on mount.
      </InfoCard>
    </div>
  </Section>

  <Section id="management" title="Management">
    <div class="grid gap-4 sm:grid-cols-2">
      <InfoCard title="InvitationManager" href={resolve('/auth/components/invitation-manager')}>
        Admin panel for invitation-gated registration with email toggle.
      </InfoCard>
      <InfoCard title="PasskeyManager" href={resolve('/auth/components/passkey-manager')}>
        WebAuthn credential management: register, rename and delete passkeys.
      </InfoCard>
      <InfoCard title="AccountSettings" href={resolve('/auth/components/account-settings')}>
        Self-service panel: change name, email and password, or delete the account.
      </InfoCard>
      <InfoCard title="SessionManager" href={resolve('/auth/components/session-manager')}>
        Active-session list with "this device" badge and per-session sign-out.
      </InfoCard>
      <InfoCard title="TwoFactorManager" href={resolve('/auth/components/two-factor-manager')}>
        TOTP two-factor enrolment, backup codes, and disable, confirmed with the current password.
      </InfoCard>
    </div>
  </Section>

  <Section id="notifications" title="Notifications">
    <div class="grid gap-4 sm:grid-cols-2">
      <InfoCard title="NotificationCenter" href={resolve('/auth/components/notification-center')}>
        Notification list with mark-as-read, relative timestamps, and custom items.
      </InfoCard>
      <InfoCard title="NotificationBadge" href={resolve('/auth/components/notification-badge')}>
        Unread count badge, hidden when the count is 0.
      </InfoCard>
      <InfoCard
        title="NotificationListener"
        href={resolve('/auth/components/notification-listener')}
      >
        Headless SSE listener with automatic reconnection.
      </InfoCard>
      <InfoCard
        title="PushPermissionPrompt"
        href={resolve('/auth/components/push-permission-prompt')}
      >
        Opt-in prompt for push notifications via VAPID.
      </InfoCard>
    </div>
  </Section>

  <Section id="setup" title="Setup Guide">
    <div class="space-y-10">
      <p>
        Five steps to an app you can sign in to, without a database or a mail server. Swap those in
        <a href="#setup-production">once it runs</a>. Install the packages first:
        <code>bun add @urbicon-ui/auth @urbicon-ui/blocks</code>.
      </p>

      <Section id="setup-config" title="1. Create the auth config" headingLevel={3}>
        <div class="space-y-6">
          <CodeExample
            title="Config for development"
            headingLevel={4}
            code={authSetupCode}
            language="typescript"
            preview={false}
          />
          <p>
            <code>jwt.secret</code>, <code>appUrl</code> and <code>repos</code> are required.
            <code>email</code> is optional for signing in, but the handlers for registering, for a forgotten
            password and for a new email address throw without it. Password rules, lockout and the login
            page's address have defaults.
          </p>
          <p>
            <code>#lib</code> is SvelteKit's alias for <code>src/lib</code>; the files below import
            through it. If it does not resolve, add
            <code>{'"imports": { "#lib/*": "./src/lib/*" }'}</code> to your
            <code>package.json</code>.
          </p>

          <Section
            id="setup-production"
            title="With a database and real mail"
            headingLevel={4}
            slotClasses={{ title: 'text-sm font-semibold' }}
          >
            <div class="space-y-6">
              <p>
                You don't need this until the five steps work. Then replace the whole file. If the
                <code>user.create</code> call stays, your database gets an admin whose password is printed
                on this page:
              </p>
              <CodeExample
                title="Config for production"
                headingLevel={5}
                code={productionCode}
                language="typescript"
                preview={false}
              />
              <p>
                Your Prisma schema needs the models from
                <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>. If one for an optional
                feature is missing, that feature is off and the logger says so.
                <code>appLogger</code>
                is an object with
                <code>warn</code> and <code>error</code>; leave both <code>logger</code> lines out
                to log to the console. Another mail service is an object with a <code>send</code> method.
              </p>
              <p>
                SvelteKit only hands out variables you declare. Give each a value, for example in
                <code>.env</code>; if one is missing, the build fails and a running app answers
                every request with an error:
              </p>
              <CodeExample
                title="Environment variables"
                headingLevel={5}
                code={envCode}
                language="typescript"
                preview={false}
              />
              <p>The new database is empty. Create the first user from the hook file of step 2:</p>
              <CodeExample
                title="The first user in a database"
                headingLevel={5}
                code={firstUserCode}
                language="typescript"
                preview={false}
              />
              <p>
                Start one instance of the app and sign in. Then remove <code>init</code> and
                <code>FIRST_USER_PASSWORD</code>. Left in, they create an admin with this password
                again as soon as nobody has the address, for example after you change yours.
                Everyone else gets
                <a href={resolve('/auth/components/invitation-manager')}>an invitation</a>. Before
                you go live, work through the
                <a href="{resolve('/auth/guide')}#production-readiness-checklist">checklist</a>.
              </p>
            </div>
          </Section>
        </div>
      </Section>

      <Section id="setup-hook" title="2. Add the SvelteKit hook" headingLevel={3}>
        <div class="space-y-6">
          <p>
            The hook puts the signed-in user on <code>locals.user</code>, sends everyone else from
            protected pages to <code>/auth/login</code>, and adds CSRF checks and security headers.
          </p>
          <CodeExample
            title="Hook"
            headingLevel={4}
            code={hookCode}
            language="typescript"
            preview={false}
          />
          <p>
            Every page is protected unless <code>publicRoutes</code> lists it. Your list replaces
            the defaults, so spread them in, or signing in answers 401. If only one area of your
            site is protected,
            <a href="{resolve('/auth/guide')}#public-by-default-one-protected-area"
              >pass a function instead</a
            >. For a login page at another address, set <code>routes.loginPage</code> in the config of
            step 1 and list the address here.
          </p>
          <CodeExample
            title="Type of locals.user"
            headingLevel={4}
            code={localsCode}
            language="typescript"
            preview={false}
          />
        </div>
      </Section>

      <Section id="setup-routes" title="3. Create the API routes" headingLevel={3}>
        <div class="space-y-6">
          <CodeExample
            title="Sign in and sign out"
            headingLevel={4}
            code={routesCode}
            language="typescript"
            preview={false}
          />
          <p>
            The others follow the same pattern, each in a <code>+server.ts</code> under
            <code>src/routes/api/auth/</code>. Add them with the page that uses them:
          </p>
          <SpecTable caption="More auth routes" captionHidden>
            <thead>
              <tr><th>Handler</th><th>Folder</th><th>Export</th><th>Used by</th></tr>
            </thead>
            <tbody>
              {#each routeTable as [handler, folder, method, user] (handler)}
                <tr>
                  <td><code>{handler}</code></td>
                  <td><code>{folder}</code></td>
                  <td><code>{method}</code></td>
                  <td>{user}</td>
                </tr>
              {/each}
            </tbody>
          </SpecTable>
          <p>
            Passkeys, two-factor, sessions, invitations and account settings need several routes
            each. Their component pages print them.
          </p>
        </div>
      </Section>

      <Section id="setup-stylesheet" title="4. Import the stylesheet" headingLevel={3}>
        <div class="space-y-6">
          <p>
            Add the auth line to the file with your Tailwind import. Tailwind does not look into
            <code>node_modules</code> by itself, so without it the auth pages miss some of their
            styles. If the blocks line is not there yet either, start with
            <a href={resolve('/getting-started')}>Getting started</a>.
          </p>
          <CodeExample
            title="Stylesheet"
            headingLevel={4}
            code={cssCode}
            language="css"
            preview={false}
          />
        </div>
      </Section>

      <Section id="setup-pages" title="5. Add the login page" headingLevel={3}>
        <div class="space-y-6">
          <CodeExample
            title="Login page"
            headingLevel={4}
            code={loginPageCode}
            language="svelte"
            preview={false}
          />
          <p>
            Open <code>/auth/login</code> and sign in as <code>you@example.com</code> with
            <code>dev-password</code>.
            <a href={resolve('/auth/components/login-page')}>LoginPage</a>
            shows how your pages get the user, a sign-out button, and what to check when signing in fails.
          </p>
          <p>
            Only English is built in. For another language, register its texts with
            <code>registerAuthLocale</code> (<a href="{resolve('/auth/guide')}#locales">how</a>);
            the components then follow the locale of <code>@urbicon-ui/i18n</code>.
          </p>
        </div>
      </Section>
    </div>
  </Section>
</DocsPageLayout>
