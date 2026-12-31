<script lang="ts" module>
  import { registerAuthLocale } from '@urbicon-ui/auth';
  import { de } from '@urbicon-ui/auth/i18n/de';

  registerAuthLocale('de', de);
</script>

<script lang="ts">
  // Playwright fixture for e2e/auth-panels.spec.ts: every auth form and every
  // auth action that sends, each in its own `data-panel`, on the docs previews'
  // demo backends. `?hold` keeps every write unanswered, so a spec can look at
  // the state in between for as long as it needs. `?locale=de` renders German.
  // The side padding leaves a panel 294px on a 390px phone, as the docs previews do.
  // Not part of the docs nav, and not under `/test-fixtures/auth`: the auth
  // handle in hooks.server.ts takes every path with that prefix.
  import {
    AccountSettings,
    ForgotPasswordPage,
    InvitationManager,
    LoginPage,
    RegisterPage,
    ResetPasswordPage,
    SessionManager,
    TwoFactorManager
  } from '@urbicon-ui/auth';
  import { I18nProvider } from '@urbicon-ui/i18n';
  import {
    createAccountDemoFetcher,
    createAuthFormDemoFetcher,
    createInvitationDemoFetcher,
    createSessionDemoFetcher,
    createTwoFactorDemoFetcher,
    demoAuthUser
  } from '#lib/demo/auth-demo-fetch.js';
  import { page } from '$app/state';

  type Fetcher = typeof globalThis.fetch;

  const hold = page.url.searchParams.has('hold');
  const locale = page.url.searchParams.get('locale') === 'de' ? 'de' : 'en';

  const held = (demo: Fetcher): Fetcher =>
    hold
      ? (input, init) =>
          (init?.method ?? 'GET') === 'GET' ? demo(input, init) : new Promise<Response>(() => {})
      : demo;

  const toCodeStep: Fetcher = async (input) =>
    String(input).endsWith('/login')
      ? Response.json({ twoFactorRequired: true })
      : new Promise<Response>(() => {});
</script>

<I18nProvider {locale}>
  <div class="bg-surface-base flex flex-col gap-10 px-12 py-4" data-testid="auth-panels-fixtures">
    <div data-panel="login">
      <LoginPage
        fetcher={held(createAuthFormDemoFetcher())}
        passkeyApiPath="/api/auth/passkey"
        headingLevel={2}
      />
    </div>
    <div data-panel="login-code"><LoginPage fetcher={toCodeStep} headingLevel={2} /></div>
    <div data-panel="register">
      <RegisterPage token="t" fetcher={held(createAuthFormDemoFetcher())} headingLevel={2} />
    </div>
    <div data-panel="forgot">
      <ForgotPasswordPage fetcher={held(createAuthFormDemoFetcher())} headingLevel={2} />
    </div>
    <div data-panel="reset">
      <ResetPasswordPage token="t" fetcher={held(createAuthFormDemoFetcher())} headingLevel={2} />
    </div>
    <div data-panel="account">
      <AccountSettings user={demoAuthUser} fetcher={held(createAccountDemoFetcher())} />
    </div>
    <div data-panel="invitations">
      <InvitationManager
        roles={[{ value: 'USER', label: 'User' }]}
        fetcher={held(createInvitationDemoFetcher())}
      />
    </div>
    <div data-panel="sessions"><SessionManager fetcher={held(createSessionDemoFetcher())} /></div>
    <div data-panel="two-factor">
      <TwoFactorManager user={demoAuthUser} fetcher={held(createTwoFactorDemoFetcher())} />
    </div>
    <div data-panel="two-factor-on">
      <TwoFactorManager
        user={{ ...demoAuthUser, totpEnabled: true }}
        fetcher={held(createTwoFactorDemoFetcher())}
      />
    </div>
  </div>
</I18nProvider>
