# @urbicon-ui/auth

Authentication, user management, and notification system for SvelteKit with zero third-party dependencies. Part of the Urbicon UI monorepo.

## Architecture

```
@urbicon-ui/auth
├── Server (import from '@urbicon-ui/auth/server')
│   ├── Core: JWT (HS256 default, ES256 opt-in + JWKS), PBKDF2 password hashing, CSRF, rate-limiting, security headers
│   ├── Handlers: login, logout, register, forgot-password, reset-password, verify-email, me
│   ├── Handle-Hook: createAuthHandle() — session hydration, route guard, CSRF, headers
│   ├── Passkeys: WebAuthn registration + authentication (CBOR, ECDSA P-256, RSA verification)
│   ├── Federation (SSO): createJWKSHandler (IdP side) + createFederatedAuthHandle (consumer side)
│   ├── Notifications: SSE manager, push service (RFC 8291/8292), event registry, dispatch
│   ├── Email: Transport interface + Lettermint adapter + console logger
│   └── Adapters: Repository interfaces + Prisma + in-memory adapters + conformance suite
│
├── Client (import from '@urbicon-ui/auth')
│   ├── Stores: createAuthStore(), createNotificationStore() — Svelte 5 Runes
│   ├── 14 UI Components: blocks-based, unstyled/slotClasses, snippet overrides
│   │   └── fetching components accept `fetcher` (DI for fetch — mocks in demos/tests,
│   │       custom retry/auth layers; default: global fetch)
│   └── Utils: service worker registration, push subscription
│
├── i18n (built in: EN — registerAuthLocale() adds any other)
│   └── EN + DE bundles ship ('@urbicon-ui/auth/i18n/en' | '/de'); any Locale is registrable
│
└── SW (import from '@urbicon-ui/auth/sw')
    └── handlePushEvent, handleNotificationClick
```

**One factory per feature.** A feature that serves several routes ships exactly one bundled factory, `create*Handlers(deps, …)`, taking `AuthDeps` and returning one entry per route group: `createSessionsHandlers(deps)`, `createTwoFactorHandlers(deps)`, `createPasskeyHandlers(deps, webauthn)`. A single-route feature is one `create*Handler(deps)`. The exceptions: `createInvitationHandlers(deps, options)` returns flat `POST` / `GET` / `DELETE` methods that mount across two routes (`/api/invitations` and `/api/invitations/[id]`); `createJWKSHandler(config)` and `createPushKeyHandler(vapidPublicKey)` take only the configuration they serve; and the notification stack is a deliberate second style, built around the service or repository each factory serves — `createNotificationsHandlers(service)`, `createPreferencesHandler(repo, registry)`, `createPushSubscriptionHandler(repo)`, `createStreamHandler(sse)` — not around `AuthDeps`.

## Zero-Dependency Design

All crypto is implemented via Web Crypto API (`crypto.subtle`):

| Feature          | Implementation                                                                                                   | Standards               |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------- |
| Password hashing | PBKDF2 (600k iterations, SHA-256)                                                                                | —                       |
| JWT sessions     | HMAC-SHA256 (HS256, default; timing-safe comparison) or ECDSA P-256 (ES256, `createJWKSHandler` serves the JWKS) | RFC 7515, 7517, 7638    |
| Web Push         | ECDH + HKDF + AES-128-GCM                                                                                        | RFC 8291, 8292, 8188    |
| Passkeys         | CBOR decoder, ECDSA/RSA verification                                                                             | WebAuthn Level 2, FIDO2 |
| Token hashing    | SHA-256                                                                                                          | —                       |
| bcrypt migration | Dual-verify (detects `$2b$` prefix, re-hashes to PBKDF2)                                                         | —                       |

### Post-quantum posture

A quantum computer large enough to run Shor's algorithm breaks every elliptic-curve and RSA scheme in the table above. It does not break the symmetric ones — Grover's algorithm only halves their effective key length. The package splits along that line:

- **Post-quantum by construction — symmetric only:** HS256 session tokens (the default), the short-lived signed tokens (`createSignedToken`, HMAC under every `jwt.algorithm`), PBKDF2 password hashes, the AES-256-GCM encryption of stored TOTP secrets, and the SHA-256 hashes of refresh, reset and invitation tokens. The strength of HS256 is the strength of `jwt.secret` — generate it as 32 random bytes or more, never as a passphrase.
- **ES256 session tokens (`jwt.algorithm: 'ES256'`) are not post-quantum.** A signature only matters while it is being verified, so a recorded token gains an attacker nothing later; the exposure is forging fresh tokens once such a computer exists. A post-quantum JWS signature is deliberately not offered: an ML-DSA-65 signature alone is 3,309 bytes (FIPS 204), more than 4,400 characters base64url-encoded, which puts the token past the 4,096-byte cookie that browsers guarantee (RFC 6265) — and the session token lives in a cookie, the federated one in a cookie shared across siblings. The smallest parameter set, ML-DSA-44, fits with little room to spare, at the lowest security category FIPS 204 defines. ES256 exists for federation only; a deployment that verifies its own sessions stays on HS256.
- **Passkeys verify what the authenticator signs** (ES256 or RS256). The authenticator, not this package, chooses the algorithm; post-quantum passkeys need authenticator support first.
- **Web Push payloads are encrypted with ECDH P-256** — fixed by RFC 8291 and the browsers' push services, not by this package. A recorded payload could be decrypted once the key exchange falls, so keep `PushPayload` free of anything that must stay confidential for years: a title and a link, with the details loaded over the session.
- **Transport is the deployment's.** What a network observer can record is protected by TLS, not by this package; a hybrid post-quantum key exchange (`X25519MLKEM768`) comes from the server's TLS stack — OpenSSL 3.5 and later negotiate it by default.

### Runtime requirements

Zero third-party **dependencies**, but the server runtime must provide a couple of platform
globals:

- **Web Crypto** — `globalThis.crypto` with `crypto.subtle` + `getRandomValues`
  backs every crypto path above. Global since Node 20, always present in Bun,
  Deno and edge runtimes.
- **Node `Buffer`** — password hashing (PBKDF2 hex encoding) and the TOTP secret
  cipher (base64) use `Buffer`. Password hashing is on the login/register path,
  so in practice this makes the package **Node or Bun** (both ship `Buffer`
  globally); the Prisma adapter is Node/Bun-only regardless.

**Bottom line: target Node.js ≥ 22.17 (SvelteKit 3's floor) or Bun.**
Edge/Workers/Deno-deploy need a Node-compatibility layer that polyfills `Buffer`
(e.g. Cloudflare's `nodejs_compat`); the Web Crypto paths themselves are
edge-clean.

#### Outside Vite

Every `@urbicon-ui/auth/server…` module imports `$app/server`, the marker that
keeps it out of browser code ([Upgrade note — SvelteKit 3](#upgrade-note--sveltekit-3)),
and only SvelteKit's Vite plugin resolves that specifier. A process without
it — `bun test`, a seed script, the key-generation script of
[Setup — IdP side](#setup--idp-side) — resolves it to an empty module itself;
the package imports nothing from it. The server entries need nothing else: no
module behind them is a Svelte component or a runes module. A script that
sends the default mails in a locale other than `en` also needs
`registerAuthLocale`, which only the root entry exports, beside the
components. Bun loads that entry; Node refuses its `.svelte` files
(`Unknown file extension ".svelte"`), so a Node script's mails go out in English,
with the one warning per locale that [Locales](#locales) describes.

Bun, one preload for `bun test` and for scripts:

```ts
// app-server-stub.ts
import { plugin } from 'bun';

plugin({
  name: 'app-server-stub',
  setup(build) {
    build.module('$app/server', () => ({ exports: {}, loader: 'object' }));
  }
});
```

```toml
# bunfig.toml
[test]
preload = ['./app-server-stub.ts']
```

Node ≥ 22.17, a resolve hook through `module.registerHooks` — experimental
(Stability 1.1) on Node 22 and up to 24.13.0 / 25.3.0, a release candidate
(1.2) from 24.13.1 / 25.4.0:

```js
// app-server-stub.mjs
import { registerHooks } from 'node:module';

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    specifier === '$app/server'
      ? { url: 'data:text/javascript,', shortCircuit: true }
      : nextResolve(specifier, context)
});
```

A script loads its stub first:

```sh
bun --preload ./app-server-stub.ts scripts/seed.ts
node --import ./app-server-stub.mjs scripts/seed.js
```

## Non-goals

What the package deliberately does not do. Each was decided as scope, not left as a gap to
close; reopening one takes a deliberate scope decision rather than a feature request.

- **OAuth / social login.** No provider plumbing and no provider adapters: provider APIs
  drift, which makes every provider a standing maintenance cost, and a provider SDK is the
  opposite of zero-dependency. Put your own buttons in the `header` snippet of
  `<LoginPage>` / `<RegisterPage>` and drive the flow with an OAuth 2.0 / OIDC client of your
  choice, such as Arctic.
- **Organisations, teams, RBAC, SAML, SCIM.** The package carries one `role` string per user
  and nothing above it. Tenancy, permission models and enterprise provisioning are built by
  the consumer, over its own repositories.
- **Acting as an OAuth / OIDC provider for third parties.** The package signs in your users to
  your apps; it issues no tokens to other people's clients.

**First-party SSO is not a non-goal.** Sign-in shared across your own apps under one parent
domain ships as [Federated Identity (SSO)](#federated-identity-sso). Opening your own apps to
AI clients — an OAuth 2.1 authorization server plus an MCP dispatcher — is planned as a
package of its own, outside this one
([#415](https://github.com/urbicon/ui/issues/415)), so the third non-goal above stays true.

## Package Exports

| Export                                              | Condition           | Content                                                                                                                                                                                                                                                                         |
| --------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@urbicon-ui/auth`                                  | Client + types      | Stores, components, types                                                                                                                                                                                                                                                       |
| `@urbicon-ui/auth/server`                           | Server only         | Handlers, auth core, adapters                                                                                                                                                                                                                                                   |
| `@urbicon-ui/auth/server/adapters/prisma`           | Server only         | Prisma adapter factory (`createPrismaRepos`)                                                                                                                                                                                                                                    |
| `@urbicon-ui/auth/server/adapters/in-memory`        | Server only         | In-memory adapter (`createInMemoryRepos`, per-repository factories on a `createInMemoryStore()`) — dev/test                                                                                                                                                                     |
| `@urbicon-ui/auth/server/adapters/conformance-core` | Server (tests)      | The suite without a runner import — pass your own `describe`/`it`/`expect` (bun:test's as they are, jest's `expect` wrapped as `(a) => expect(a)`). Outside Vitest with `sveltekit()`, any runner needs `$app/server` mapped to an empty module ([Outside Vite](#outside-vite)) |
| `@urbicon-ui/auth/server/adapters/conformance`      | Server only (tests) | Adapter conformance suite (`describeRepositoryConformance`)                                                                                                                                                                                                                     |
| `@urbicon-ui/auth/server/email/lettermint`          | Server only         | Lettermint email transport                                                                                                                                                                                                                                                      |
| `@urbicon-ui/auth/server/email/console`             | Server only         | Console email transport (dev)                                                                                                                                                                                                                                                   |
| `@urbicon-ui/auth/sw`                               | Service Worker      | Push + notification click handlers                                                                                                                                                                                                                                              |
| `@urbicon-ui/auth/i18n/en`                          | Universal           | English locale — the built-in bundle; import it for a parity test or as the base of a hand-built one                                                                                                                                                                            |
| `@urbicon-ui/auth/i18n/de`                          | Universal           | German locale — reaches the components only after `registerAuthLocale('de', de)` ([Locales](#locales))                                                                                                                                                                          |

## UI Components

All components use `@urbicon-ui/blocks` primitives and support:

- **`t`** — locale overrides as `PartialAuthLocale`: any subset, deep-merged by
  `mergeAuthLocale` (both root-exported) over the bundle registered for the
  `<I18nProvider>` locale — English unless `registerAuthLocale` was called for that
  locale, see [Locales](#locales). Overriding one string never blanks the rest; a
  hand-rolled bundle missing newer keys resolves them from the base. `AuthLocale`
  itself is fully required — no per-key fallback literals in markup.
- **`unstyled`** — strips _every_ default class, including inner wrappers and list-item
  internals; structural state that only styling used to carry is exposed as data
  attributes instead (`data-met` on RegisterPage requirement rows, `data-unread` on
  NotificationCenter items). Functionality never disappears with the flag. Set it on the
  prop or on `<BlocksProvider unstyled>` — a provider-wide flag reaches these components
  too. **Changed:** it used to strip only the blocks primitives inside them, leaving the
  auth components' own classes in place; a project relying on that half-stripped state
  now gets the whole thing.
- **`slotClasses`** — per-slot class overrides (e.g. `root`, `card`, `form`, `field`)
- **`preset`** — a named look registered on `<BlocksProvider presets={{ LoginPage: { … } }}>`,
  resolved after the provider's `defaults` and before this instance's `slotClasses`. Reach for it
  when the same override would otherwise be repeated at every usage site. `NotificationListener`
  is the one component without any of the three — it renders no markup.
- **Snippet overrides** — `header`/`footer`/`links` on all five pages, `item`
  (NotificationCenter), `qr` (TwoFactorManager)
- **`headingLevel`** — the rank of the component's title, clamped to 1..6: `h1` on the five
  pages, `h2` on the six managers, whose section headings sit one below. Pass the rank that
  continues the embedding page's outline wherever the component is not its own route or does
  not sit directly under the page's `h1`. The headings are styled by class, not by tag, so the
  level changes none of the components' own styling.
- **Semantic design tokens** — `text-text-primary`, `bg-surface-quiet`, etc. The tokens
  come from the consumer's blocks stylesheet; this package's own
  `@urbicon-ui/auth/style/index.css` adds only the Tailwind `@source` for its components.
- The five pages share one internal skeleton (`_shared/AuthPageShell.svelte`: wrapper →
  Card → title heading → outcome regions); the regions themselves are
  `_shared/FormErrorAlert.svelte`, the one place a request outcome (error or success)
  becomes markup — every component reports into it, AccountSettings once per form.
  It renders two live regions, both always mounted: an assertive `role="alert"` for the
  error and a polite `role="status"` for the success and for pending content. Neither is
  a public export.

| Component            | Purpose                                     |
| -------------------- | ------------------------------------------- |
| LoginPage            | Login form with optional passkey button     |
| RegisterPage         | Registration form (invitation-gated)        |
| ForgotPasswordPage   | Password reset request                      |
| ResetPasswordPage    | Password reset with confirmation            |
| VerifyEmailPage      | Auto-verifying email confirmation           |
| InvitationManager    | Admin invitation management                 |
| PasskeyManager       | WebAuthn credential management              |
| AccountSettings      | Change name/email/password + delete account |
| SessionManager       | List active sessions + sign out devices     |
| TwoFactorManager     | Enrol/disable TOTP 2FA + show backup codes  |
| NotificationCenter   | Notification list with read/delete          |
| NotificationBadge    | Unread count badge                          |
| NotificationListener | Headless SSE listener                       |
| PushPermissionPrompt | Push notification opt-in                    |

### Client stores

`createAuthStore` / `createNotificationStore` are the headless counterparts for
consumers building their own UI. They ride the same
infrastructure as the components: a `fetcher` config option (mock backends,
retry layers), the tolerant `postJson`/`getJson` request core, and the wire
contract instead of hardcoded English — a failed auth action returns
`{ success: false, error?, code? }` (server prose + machine code; localize via
`errorMessageFromCode(code, t, error)`), a request that never reached the
server synthesizes `code: 'network_error'`. The notification store records the
same shape on `lastError` (cleared by the next success), returns `false` from
failed operations instead of silently no-opping, and a failed `load` keeps the
existing list rather than blanking it into a fake empty inbox. `logout` clears
the local state unconditionally but still reports whether the server revoked
the session (threading the failure body's wire contract; what that call ends
server-side, and what it leaves alive, is [Logout](#logout)). `checkStatus`
distinguishes "signed out" from "could not ask": a 200 or the me-contract's
`401 { user: null }` resolves the user and reports success, while a transport
failure or non-contract error leaves the current user untouched and reports
the failure — a route guard can retry instead of bouncing a signed-in user
over a transient blip.

### Password policy

`config.password` is the only definition of what a password must satisfy. The
server measures against it (`validatePasswordStrength`), and
`createPasswordPolicyHandler(deps)` publishes it so `<RegisterPage>`,
`<ResetPasswordPage>` and `<AccountSettings>` gate against the same rules
instead of a hand-kept copy in component props:

```ts
// src/routes/api/auth/password-policy/+server.ts
export const GET = createPasswordPolicyHandler(authDeps).GET;
```

The three components read it from `policyPath` (default
`/api/auth/password-policy`) on mount. Without the route they fall back to
`DEFAULT_PASSWORD_POLICY` — min 8, no character classes, i.e. what an
unconfigured server enforces — and warn in dev. When your route already loads
the policy, pass it in as `passwordPolicy` (`resolvePasswordPolicy(config.password)`
in a `+page.server.ts`) and no request is made.

**A refusal is localized even when the client gated on the wrong policy.** The
three handlers that take a new password answer a rule failure with the English
prose _and_ the refusal in machine form:

```json
{ "error": "Password must be at least 12 characters", "code": "validation_error",
  "errors": ["Password must be at least 12 characters"],
  "rules": ["minLength"],
  "passwordPolicy": { "minLength": 12, "requireUppercase": false, … } }
```

`errorMessageFromCode` prefers the server prose for `validation_error` (it
names the field), so without `rules` a German user reads the English sentence
whenever the form measured against a different policy — the exact string this
work exists to remove. The shipped forms read `rules` first, render their own
labels for them, and **adopt** `passwordPolicy`, so the next attempt is gated on
the rules the checklist now shows instead of failing the same way again. A
consumer without i18n sees `error`/`errors` unchanged.

The **endpoint's** response is a five-field projection (`minLength`,
`requireUppercase`, `requireLowercase`, `requireDigit`, `requireSpecial`) and
nothing else — in particular never `pbkdf2Iterations`. It is unauthenticated on
purpose: registration and password reset are signed-out flows, and one failed
submit already spells the policy out ("Password must be at least 12
characters").

The checklist renders from the first paint rather than from the first
keystroke, and the password field points at it with `aria-describedby`: a
description added to an already-focused field is not reliably re-announced, and
there is deliberately no live region (it would fire on every keystroke). Set
`showRequirements={false}` to drop both — a refused password still names the
rules it missed, so the reason stays reachable.

### Locales

**Only English is built in.** Every other locale is one import plus one
registration, so an English-only app never carries the German bundle:

<!-- typecheck -->

```ts
// src/lib/locales.ts
import { registerAuthLocale } from '@urbicon-ui/auth';
import { de } from '@urbicon-ui/auth/i18n/de';

registerAuthLocale('de', de);
```

Import that module from **both** sides of the render:

```ts
// src/hooks.server.ts — the mail builders resolve `email.locale` while handling
// the first request, so the bundle has to be there before it arrives.
import '#lib/locales.js';

// src/routes/+layout.ts — evaluated in the browser as well as on the server, so
// the hydrating client resolves the same bundle the SSR HTML was rendered from.
import '#lib/locales.js';
```

Registering on one side only is the failure worth naming: German server HTML
hydrating into English text, or the reverse.

**App start is the recommendation, not a requirement.** The registry is
reactive, so a bundle registered later — after a locale switch, out of a lazily
loaded module — re-renders the auth components already on screen. What app start
buys is that the very first server render is already correct, which is what
removes the hydration mismatch above.

The registry is module-global and holds static, request-identical data, so one
registration at server start serves every concurrent request; the request-scoped
part (the locale that is active) stays in `<I18nProvider>`'s context, where
`useAuthLocale` reads it. `registerAuthLocale` takes any locale
`@urbicon-ui/i18n` supports (its `SUPPORTED_LOCALES`), not only the two that
ship a bundle — pass your own full `AuthLocale` for the rest.

It is write-strict, because a bundle that is wrong here is wrong for every
component at once: it throws on an unsupported locale, on a non-object bundle,
and on a bundle missing any key the built-in English one has. So registering
`en` **replaces** rather than merges — that is how you override the whole
surface at once instead of passing `t` at every usage site — and the override is
built from the shipped bundle:

<!-- typecheck -->

```ts
import { mergeAuthLocale, registerAuthLocale } from '@urbicon-ui/auth';
import { en } from '@urbicon-ui/auth/i18n/en';

registerAuthLocale('en', mergeAuthLocale(en, { auth: { login: { title: 'Welcome back' } } }));
```

The same guard reaches a hand-built bundle at upgrade time: one that was complete
against an older `AuthLocale` throws as soon as a release adds a key — at module
evaluation, which for the `hooks.server.ts` import above is server boot. This is
the opposite of what the `t` prop does with a stale bundle (it fills the gaps from
the base), and deliberately so: a registered bundle is the base. Build yours with
`mergeAuthLocale(en, yours)` and it stays complete across upgrades.

A locale with no registered bundle resolves to English. The components do that
silently; `config.email.locale` naming one warns **once per locale** through
`config.logger`, because a locale configured for the mails is a stated intent
rather than a default — but it still sends, in English: a wiring slip must not
block a password-reset mail.

### Breaking in 8.59.0

**`generateRegistrationOptions` and `generateAuthenticationOptions` take the passkeys, no longer their
ids.** Pass what `repos.passkey.findByUserId` returns, or `{ credentialId, transports }[]`. Both told the
browser `transports: ['internal', 'hybrid']` for every passkey, so it may not have offered a USB or NFC
key. They pass the transports stored at registration now, and none where none are stored. If you mount
`createPasskeyHandlers`, there is nothing to change.

**The conformance suite checks two things more.** A reset, verification or email-change token answers to
its exact hash only, in `findByResetToken` as well, and `passkey.create` without `transports` stores an
empty list. An adapter of your own that fails the first can give an account away; fix it before you
release.

### Breaking in 8.57.0

**The package asks for a `@urbicon-ui/blocks` of the same minor.** The peer range is `~` and
the version of this package, `~8.57.0` in this release, no longer `^8.0.0`: the same minor, and no older
patch. Raise both in one install: npm refuses `auth` alone with `ERESOLVE`, pnpm 11 warns, and Bun 1.5
says nothing.

### Breaking in 8.56.0

**An unticked "Remember me" now ends the session with the browser.** `<LoginPage rememberMe>`
used to send the box only when it was ticked, and no handler read it. Now it sends
`rememberMe: false` too, with the password and with a passkey, and both sign-in handlers act on
it: [Remember me](#remember-me). A page without the `rememberMe` prop changes nothing. With
`mode="passkey"` the prop shows the box above the passkey button; it showed none there.

**A verification mail that fails no longer fails the registration.** The account exists by then
and the invitation is used up, so the `500` left the person with an account they could not
create again. The answer is `201` and they are signed in. Nothing in this package sends the
mail a second time: wire `hooks.onVerificationEmailFailed(user, err, mail)`, whose `mail` is
the message as it was handed to the transport.

**`send()` stores and shows every notification before the first push.** Then it pushes to ten
recipients at a time, so `onPushResult` is called in no fixed order. Until now each recipient
waited for the pushes of the one before.

**A push goes to the address it was given, for ten seconds at most.** The push service follows
no redirect, gives up on an endpoint after `timeoutMs` (`createPushService(vapid, { timeoutMs })`),
and refuses more literal addresses: every IPv6 address outside `2000::/3`, those inside it that
carry an IPv4 address (6to4, Teredo), and the IPv4 ranges for benchmarking, multicast and
reserved use. The endpoints browsers hand out are public host names.

**The mails say how long their link works from `tokenTtl`.** They always said "1 hour". A locale
bundle of your own can write `{expiresIn}` in `emails.passwordReset.body` and
`emails.changeEmail.body`; one that states a time keeps it. A mail builder of your own gets the
words as `expiresIn`.

**An adapter of your own** meets three stricter checks in the conformance suite: `findByEmail`
returns the same row as `findById`, `revokeAllForUser` ends every family, `passkey.create`
refuses a credential id it already has. An `SSEManager` of your own needs `closeUser(userId)`.

**`<PasskeyManager>` and `<SessionManager>` write dates in the locale of the `I18nProvider`**, with
the month as a word in English: `Mar 4, 2026`. They used the numbers of the browser's locale. An app
without a provider gets the English form in every browser, also where its texts come from `t`: put an
`<I18nProvider>` with your locale around them. It takes `de`, `en`, `es`, `fr`, `it` and `nl`; in any
other language the dates stay English.

### Breaking in 8.49.0

**Turning on a second factor takes the current password.** `enable` answers with the backup
codes only for a code from the authenticator app together with the password of the account.
`setup`, `disable` and `verify` are unchanged, and so is every second factor already on. A
setup under way during the upgrade is confirmed with both; a page opened before it sends the
code alone and gets `400 validation_error` until it is reloaded.

An app that mounts `createTwoFactorHandlers` and renders `<TwoFactorManager>` changes no code:
the setup step has a password field beside the code. What else to look at:

**A client of your own** sends the password along to `POST …/enable`:

| Body                                   | Answer                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `{ code, currentPassword }`            | `200 { backupCodes }`. The code is checked first: a wrong one is `400 two_factor_setup_code_invalid`, a wrong password after a matching code `403 current_password_incorrect`. |
| one of the two missing or not a string | `400 validation_error`                                                                                                                                                         |

**An owner who knows no password**, because they sign in with a passkey only or through a
login of your own, sets one through the reset link before switching a second factor on.

**`rateLimit.twoFactorEnable` is new**, five passwords in 15 minutes per account. A wrong code
is not counted; beyond the limit the answer is `429 rate_limited`.

**A locale bundle of your own** needs no new key. The password field is labelled
`twoFactor.disablePassword`, "Current password" in the shipped bundles: if yours speaks of
turning two-factor off, it now also stands in the setup step.

**A notification the list already holds is updated where it stands.** `store.add(n)` used to put a
second entry with the same `id` on top; now it replaces the first, and one that was read stays read.
A list or a badge of your own that relied on the second entry needs a new `id` for what should count
as new.

### Breaking in 8.48.0

**Adding a passkey takes a confirmation.** `registration-options` returns creation options
only against the current password or an assertion by a passkey the account already has. Once
the new passkey is stored, the account's address gets a mail that names it and the time.
Signing in with a passkey is unchanged, and so are the passkeys already stored.

An app that mounts `createPasskeyHandlers` and renders `<PasskeyManager>` changes no code,
unless it registers a complete locale bundle of its own: the routes are the same, and the
panel asks for the confirmation. What else to look at:

**A client of your own** sends the confirmation to `POST …/registration-options`:

| Body                                                 | Answer                                                                                                                                            |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{ currentPassword }`                                | `200 { options }`, the creation options. A wrong password is `403 current_password_incorrect`.                                                    |
| `{ confirmWith: 'passkey' }`                         | `200 { confirmOptions }`, request options for `navigator.credentials.get()`, limited to the account's own passkeys. Without one, the `403` below. |
| `{ credential }`, the assertion for `confirmOptions` | `200 { options }`, or `403 passkey_confirmation_failed`.                                                                                          |
| none of these                                        | `403 passkey_confirmation_required`                                                                                                               |

The options stay valid for `webauthn.challengeTimeout` (five minutes by default) and for one
`registration-verify`, so a cancelled browser prompt can be opened again without a second
confirmation. They end with a new password: `registration-verify` then answers
`400 passkey_registration_verification_failed`, or `401 not_authenticated` when the password
lands while it runs. Options handed out before the upgrade end with it.

**A confirmation with a passkey always demands user verification**, also under
`requireUserVerification: false`. Whoever holds an authenticator without it confirms with the
password.

**A complete locale bundle of your own** needs the new keys, or `registerAuthLocale` throws:
`auth.errors.passkeyConfirmationRequired`, `auth.errors.passkeyConfirmationFailed`,
`auth.emails.passkeyAdded` (`subject`, `heading`, `body`, `ignore`) and, under `passkeys`,
`confirmTitle`, `confirmPassword`, `confirmSubmit`, `confirmWithPasskey`, `confirmCancel`,
`addRetry`, `added` and `alreadyAdded`. A bundle built with `mergeAuthLocale(en, yours)` has
them.

**A `ChallengeStore` of your own** receives longer keys: the challenges of a signed-in user are
stored under `passkey-confirm:<userId>:<tokenVersion>` and
`passkey-register:<userId>:<tokenVersion>` instead of the bare user id, so a key column sized
for the id has to be widened first, or nobody can add a passkey.

**The mail goes out through `deps.email`.** Without a transport every added passkey writes a
warning to `config.logger`; `hooks.onPasskeyAdded` is where such an app tells the owner. Your
own text goes in as `createPasskeyHandlers(deps, webauthn, { passkeyAddedEmail })`.

**`rateLimit.passkeyConfirm` is new**, five confirmations in 15 minutes per account.

**`generateRegistrationOptions` and `verifyRegistration`** work as before and check no
confirmation. An endpoint of your own that calls them has to ask for one itself.

### Breaking in 8.46.0

**The client stores' objects change through the store, not in place.** `createAuthStore().user`
and `createNotificationStore().notifications` are now held in `$state.raw`, because Svelte 6
makes `$state` shallow and the package ships uncompiled. An in-place edit
(`auth.user.name = name`, `store.notifications.push(n)`) no longer re-renders anything, and
nothing reports it. Before, the state proxy picked it up. Assign through the store instead of
mutating: `store.add(n)` for a notification, and `auth.checkStatus()` to reload the user after
you change it on the server. The components only ever used the store's actions, so they behave
as before.

### Breaking in 8.24.0

8.24.0 never reached npm — its release run failed — so an app installing from
the registry meets this change in 8.25.0.

**A locale other than `en` now has to be registered.** The package used to
import both shipped bundles and choose between them at runtime, so every auth
component carried both languages; only `en` is statically imported now. Measured
with `bun run size --package auth`, `NotificationBadge` goes from 20.5 KB gz to
17.6 KB, and every other component that renders a string drops by the same
~2.9 KB gz.

**Affected:** apps rendering auth components under `<I18nProvider locale="de">`,
and apps sending the default transactional mails with `email.locale: 'de'`.
Nothing throws — both render and send **English** until the registration is
added, and the mail path warns once per locale through `config.logger`.

<!-- typecheck -->

```ts
// src/lib/locales.ts — the three lines that bring German back
import { registerAuthLocale } from '@urbicon-ui/auth';
import { de } from '@urbicon-ui/auth/i18n/de';

registerAuthLocale('de', de);
```

Import that module from `src/hooks.server.ts` **and** from the root
`src/routes/+layout.ts` — [Locales](#locales) says why both. Nothing else moves:
`t`, `mergeAuthLocale`, `useAuthLocale`, `AuthLocale` and the
`@urbicon-ui/auth/i18n/*` subpaths are unchanged, and an English-only app needs
no edit at all.

### Breaking in 8.21.0

**`AuthDeps.email` is optional.** The field went from `email: EmailTransport` to
`email?: EmailTransport`, so an app that mounts no mailing route no longer has to
invent a transport it never uses. Passing one is unchanged, and no factory that
worked before stops working: `createRegisterHandler`,
`createForgotPasswordHandler` and `createChangeEmailHandler` now say so at wiring
time when it is missing, which a bundle that carries a transport never reaches.

What breaks is the **reading** side, and only there: `deps.email` is now
`EmailTransport | undefined`, so a consumer's own handler that calls
`deps.email.send(…)` off the bundle stops compiling. Narrow it once, the way the
package's own handlers do —

<!-- typecheck -->

```ts
import type { AuthDeps } from '@urbicon-ui/auth/server';

export function createOrderMailer(deps: AuthDeps) {
  const transport = deps.email;
  if (!transport) throw new Error('createOrderMailer: deps.email is required');
  return async (to: string) => transport.send({ to, subject: 'Ordered', html: '…' });
}
```

— or keep a reference to the transport you handed `createAuthDeps` and use that
instead of reading it back off the bundle.

**Every outcome now sits in exactly one live region, and successes are polite.**
`_shared/FormErrorAlert.svelte` — the single place a request outcome becomes
markup, reached by every page, every manager, and each of AccountSettings' four
forms — used to wrap blocks' `<Alert>` (which then rendered `role="alert"` at
every intent) in a `<div aria-live="polite">`. That is a live region inside a
live region: the same text carried two urgencies at once — `role="alert"` is
implicitly `aria-live="assertive"`, the wrapper was explicitly polite — with
nothing in ARIA saying which one wins. It also made every success as urgent as
every failure.

It now renders two sibling regions, both mounted from the first paint and empty
until something happens:

```html
<div>
  <div role="alert"><!-- the error, when there is one --></div>
  <div role="status"><!-- the success, or the pending content --></div>
</div>
```

The `<Alert>` inside carries no role of its own, so the message is announced
once, by the region that was already there when it arrived.

**What a consumer's test or selector has to do now.** A query for
`[aria-live="polite"]` matches nothing; the two regions are `[role="alert"]` and
`[role="status"]`. Neither is a presence test any more: both are in the DOM from
the first paint whether or not there is anything in them, `<AccountSettings>`
renders four of each (one pair per form), and `role="status"` is also what every
`Spinner` carries, so a loading manager has one more. So `getByRole('alert')` no
longer means "an error is shown" and `getByRole('status')` never did mean "a
success is shown".

Query the region and read its text, scoped to the form or panel you mean:

```ts
const region = (form: HTMLElement) => form.querySelector('[role="alert"]') as HTMLElement;
expect(region(profileForm).textContent).toContain('Current password is incorrect.');
expect(region(emailForm).textContent?.trim()).toBe(''); // the other forms stay quiet
```

A success reads the same way through `[role="status"]` — scoped, because an
unscoped one may find a spinner. A component's `error` / `success` slot classes
are unchanged: they still land on the inner `Alert`, never on the region, so
`region(form).firstElementChild` is the message element they style.

**`<VerifyEmailPage>`'s spinner** renders without its own `role="status"` for
the same reason — it sits inside the page's region.

**`<NotificationBadge>` has an accessible name and passes attributes through.**
Its accessible name used to be the bare "3", and its declared props accepted
nothing else. It now takes the localized `notifications.badge.unread` as its
`aria-label` (with the _shown_ text substituted, so past the cap the name says
`99+` too) and spreads the rest of its attributes onto the badge root, so your
own `aria-label`, `id` or `data-*` reach it. A test asserting that the badge's
accessible name is the number has to read the text content instead. Its ARIA
role is `Badge`'s to derive and did not change here: `button` with an `onclick`,
`status` without one — but the **interactive styling now follows the handler
too**: without an `onclick` the badge no longer renders `cursor-pointer` or the
hover/active scale and colour, because it is neither a button nor a tab stop. A
visual snapshot of a handler-less badge changes.

**Row actions name their row.** `<NotificationCenter>`'s delete button is now
"Delete — {title}" and `<SessionManager>`'s revoke "Sign out — {device}",
matching what `<PasskeyManager>` and `<InvitationManager>` already did. A query
for the exact name `'Delete'` or `'Sign out'` no longer matches; `/^Delete/`
does. Unread rows additionally carry a visually hidden "Unread" inside the row
button, so its accessible name begins with that word.

**The locale bundle grew three keys**, so a hand-written `AuthLocale` stops
compiling until it carries them — the intended signal:
`notifications.badge.unread` (`{n}` is the badge's own text),
`notifications.center.unread`, and `twoFactor.setupTitle` (the setup step gained
a heading, which is where focus now lands). Consumers passing a
`PartialAuthLocale` override are unaffected.

**Two components move focus where they did not before.**
`<PushPermissionPrompt>` hands focus on as it unmounts instead of dropping it on
`<body>`: back to whatever held it when the prompt appeared, else the next tab
stop after the card, else the one before it — skipping controls that are
disabled or not rendered, and mutating no element it does not own. On a page
with no other control it moves nothing. Your `onDismissed` / `onSubscribed` /
`onUnavailable` callback runs **first** on every closing path, so a callback
that places focus itself wins: the prompt only moves focus that is still on its
own buttons. `<TwoFactorManager>` moves focus to the heading of the step it just
opened (each step heading is now focusable, with the library's keyboard-only
focus ring). Both only move focus they still hold: a user who clicked elsewhere
while the request ran keeps their place, and a refused code changes no step, so
the caret stays in the field.

### Breaking in 8.17.0

Passkeys can be **renamed**. `createPasskeyHandlers` gains `item.PATCH` on
`…/[credentialId]` and `<PasskeyManager>` grows an inline rename control on
each row, so `PasskeyRepository.rename` — required of every adapter since it was
declared, and reached by no shipped code path — now has one.

Mount the new verb beside the delete it shares a route with:

```ts
// …/[credentialId]/+server.ts
export const DELETE = passkey.item.DELETE;
export const PATCH = passkey.item.PATCH;
```

The endpoint takes `{ name }`, bounded by the same display-name rule as the
profile name (non-empty once trimmed, at most 256 characters, stored trimmed),
and answers `200 { passkey }` with the row in the shape `list` returns. A name
that is absent, blank or over the bound is `validation_error` (`400`); a
credentialId that is not the caller's — absent or someone else's, deliberately
one answer — is the new `passkey_not_found` (`404`). Ownership is decided in the
handler, so the refusal does not rest on the adapter's own scoping.

**Registration now holds a supplied name to the same rule.**
`registrationVerify` passed `name` straight to the adapter unchecked, so a label
registration accepted could be one the rename refuses — 100 KB of it, blank, or
not a string — and it came back in every `list` response afterwards. A request
that supplies such a name now answers `validation_error` (`400`) where it
answered `201`. Omitting `name` is unchanged and remains what `<PasskeyManager>`
sends: the adapter's `'Passkey'` default still applies.

Adapters need no edit. **The other break is the locale bundle:** `AuthLocale` is fully required, so a hand-written
one stops compiling until it carries the new keys — the intended signal, not a
regression. Added: `auth.errors.passkeyNotFound` and `passkeys.rename`,
`passkeys.renameLabel`, `passkeys.renameSave`, `passkeys.renameCancel`,
`passkeys.renamed`. Consumers passing a `PartialAuthLocale` override are
unaffected.

### Breaking in 8.16.0

**The HTTP status is now a property of the error code.** One code answers under
exactly one status, everywhere it is sent, so `code` and status can no longer
disagree between two handlers. Where one name had been carrying two statuses
there are now two names, and both splits use the same rule: `401` means the
request was an attempt to authenticate and the credential it carried was
missing or refused; everything else about a request answers `400`, including a
wrong secret on a request that authenticates nobody.

- **Two-factor.** `invalid_code` keeps the sign-in step (`401`, unchanged).
  Enrolment answers the new `two_factor_setup_code_invalid` (`400`, unchanged)
  when the code typed against the staged secret does not match.
- **Passkeys.** `passkey_verification_failed` keeps the sign-in ceremony, and
  **its status changes from `400` to `401`** — the one wire change in this
  release. A sign-in ceremony that refuses the credential now answers the same
  status class as a refused password or second factor. Enrolment answers the
  new `passkey_registration_verification_failed` (`400`).
  `passkey_credential_deleted` **also moves from `400` to `401`**: the browser
  did present a credential and the server refused it, and "unknown" rather than
  "invalid" is the reason — which is what the `code` carries. Every way a
  passkey sign-in can be refused now answers `401`.

A client that switches on the code falls through to its `default` arm for the
two enrolment cases until it adds the new names; one that handles only the
sign-in codes is unaffected by the renames. A client that branches on the
**status** of a failed passkey sign-in must expect `401` where it saw `400`.

`AuthLocale` is fully required, so a **hand-written locale bundle stops
compiling** until it carries the new keys — the intended signal, not a
regression. Added: `auth.errors.twoFactorSetupCodeInvalid` and
`auth.errors.passkeyRegistrationVerificationFailed`. Consumers passing a
`PartialAuthLocale` override are unaffected.

### Breaking in 8.7.0

`<RegisterPage>`'s `passwordMinLength` / `requireUppercase` / `requireLowercase`
/ `requireDigit` / `requireSpecial` props are gone — they were the second copy.
Their old defaults (min 8 **plus** upper, lower and digit) were also stricter
than an unconfigured server, so the checklist blocked passwords the server would
have taken. Configure `config.password` and mount the endpoint; the UI follows.

`requireSpecial` is new on the server side. The registration checklist has
offered that rule since v8 while `validatePasswordStrength` ignored it, so a UI
demanding a symbol refused nothing the server would have accepted; it is now
enforced, and off by default like the other character classes.

`AuthLocale` is fully required, so a **hand-written locale bundle stops
compiling** until it carries the new keys — that is the intended signal, not a
regression. Added: `auth.errors.csrfFailed`, `auth.errors.passkeyVerificationFailed`,
`auth.errors.connectionLimit`, and the `auth.passwordRequirements` subtree
(`label`, `met`, `notMet`, `failed`, `rules.*`). Moved: `auth.register.requirementsLabel`
and `auth.register.requirements.*` became `auth.passwordRequirements.label` and
`auth.passwordRequirements.rules.*` — they are read by the account panel and the
reset page too, so `register` was the wrong home for them. Consumers passing a
`PartialAuthLocale` override are unaffected unless they overrode those two.

## Consumer Integration — staged setup

The full copy-paste walkthrough lives in [packages/auth/README.md →
Getting Started](../README.md#getting-started), structured as three
stages that build on each other. This section is the architectural view: which building
blocks each stage swaps in, and the invariants that hold across all of them.

**Cross-cutting:** `createAuthHandle` is mandatory in every stage — it hydrates the
session (`locals.user`), guards routes, applies the response security headers, and
enforces CSRF. The handler factories alone do none of that.

A request whose pathname SvelteKit cannot decode (`/%c0`) is answered before any of
that: a plain `400` with the security headers and `no-store`, before the hook reads a
cookie or calls anything of yours, and with `locals.user` set to `null`;
`createFederatedAuthHandle` answers it the same, without the headers. SvelteKit runs the
hook for such a pathname outside the code that turns a throw into a response, so a throw
there — the guard's redirect, a failing `transformUser`, a repository call during an
outage — would reject the request instead, and under adapter-node end the process. A
hook of your own that can throw is covered only when it runs after this one in
`sequence()`. The check reads the requested pathname, `event.url.pathname`, but
SvelteKit decodes the one a `reroute` hook returns: a `reroute` that returns a decoded
pathname — `/100%` for a request to `/100%25` — has the hook called just as
unprotected, so return pathnames from `reroute` still encoded.

**Mail transport:** `deps.email` is optional, like the feature-scoped repositories.
Three factories mail whenever they act at all — `createRegisterHandler`,
`createForgotPasswordHandler` and `createChangeEmailHandler`; the caller can neither
ask for nor opt out of the mail, and its failure never reaches them — and each throws
at wiring time without a transport, the way `createPasskeyHandlers` does without
`repos.passkey`. `createInvitationHandlers` does **not**: its mail hangs on the
per-request `sendEmail` flag and the copy-link flow needs no transport at all, so it
mounts either way and declines to mail per request — a `sendEmail: true` invite without a
transport still answers `201` with its `inviteUrl`, `emailSent: false`, and a logged
error that names the missing wiring instead of reporting a send failure. Nor does
`createPasskeyHandlers`: the notice about an added passkey is a side effect, so without a
transport the passkey is stored, a warning is logged, and `hooks.onPasskeyAdded` receives
`emailSent: false`. An app that mounts only login/logout/me/refresh/sessions plus 2FA needs
no transport at all. The cost of the optional field is on the reading side — `deps.email` is
`EmailTransport | undefined` for anyone who takes it off the bundle in a handler of
their own, and has to narrow before using it.

**Stylesheet:** every stage that mounts a component needs
`@import '@urbicon-ui/auth/style/index.css';` after the blocks import in the app's
Tailwind stylesheet (see [README → Installation](../README.md#installation)). The file
carries no tokens — only the `@source` directive that lets the consumer's Tailwind build
reach the classes inside this package. Without it the `sm:` layouts and the link colour
of the auth pages are missing from the compiled CSS.

`createAuthHandle` applies response security headers automatically:
`X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`,
`Permissions-Policy`, `Strict-Transport-Security` (only in a
[secure deployment](#secure-deployment)) and a `Content-Security-Policy` baseline
(`frame-ancestors 'none'`).

These are defaults, and a default yields to a header the response already carries: one
a route set with `setHeaders`, one a handle further in added, or the policy SvelteKit
writes for [its own `csp` option](https://svelte.dev/docs/kit/configuration#csp).
Only `X-Content-Type-Options` is always `nosniff`. A response that carries
`X-Frame-Options: DENY` or `SAMEORIGIN` gets no CSP baseline either, because browsers
follow `frame-ancestors` over that header. Any other value has no effect in a browser,
`ALLOW-FROM` included, so the baseline stays; to let one site frame a page, set
`frame-ancestors` in a CSP.

`config.securityHeaders` replaces or switches off the CSP and HSTS defaults, e.g.
`{ csp: "default-src 'self'", hsts: false }`. A policy string there wins over the
response's own header; `false` adds nothing and leaves the app's header alone. A full
policy is app-specific: write it in SvelteKit's `csp` option if it needs nonces or
hashes, here if it is one fixed string.

They go on every response the hook returns — what `resolve` renders and the
hook's own refusals alike: the guard's `401`, the remote-function default-deny,
the CSRF `403` and the `400` for a pathname that does not decode. What leaves
the hook as a throw gets none, because SvelteKit builds that response itself:
the guard's login redirect, in whichever form SvelteKit gives it for the
request, carrying the staged cookies — and the `500` for a step that
throws, such as a failing `transformUser`. The login page the redirect leads to
carries them.

**Responses are uncacheable by default.** Everything the handlers answer is
scoped to one account — the `me` payload, freshly minted tokens, the session,
invitation, notification and passkey lists, 2FA material, WebAuthn challenges,
and the per-account outcome a bare `{ success: true }` reports — so every
response the package builds carries `Cache-Control: no-store`. It is a
property of the endpoint rather than of each call site: refusals take it from
`authError`, every other response from the wrapper around each handler bundle,
so a route cannot answer without it and no handler has to remember to add it.
That matters because `Response.json()` emits nothing but `content-type`, and a
`200` carrying no cache directive is heuristically storable (RFC 9111 §4.2.2):
a shared cache in front of the app, keyed by URL and seeing no `Vary: Cookie`,
would be free to serve one account's
notification rows, notification preferences or passkey inventory to the next
caller. The
notification SSE stream is `no-store` for the same reason — `no-cache`, the
conventional stream header, only forces revalidation and still lets a shared
cache keep the response.

**Three endpoints are public and say so**, each with
`Cache-Control: public, max-age=300`: `createJWKSHandler` (the published public
key set), `createPasswordPolicyHandler` (the policy the sign-up and reset forms
gate against) and `createPushKeyHandler` (the VAPID public key browsers need in
order to subscribe to Web Push). None of the three is scoped to a caller, and
all three accept the same bounded staleness — after a key rotation or a
tightened policy a warm client keeps using the previous value for up to five
minutes, which costs one refused push subscription or one rejected submit and
corrects itself on the next fetch.

Those three are the whole exception list **among the responses this package
builds**. The rule does not reach what SvelteKit generates from a `throw`: the
handle's `302` to the login page for a guarded route, or the `500` raised when
a consumer hook throws. Neither carries a directive. Neither status is in the
heuristically-cacheable set either, so nothing that motivated the rule reopens
there — but if you put a cache in front of the app, those two are the
responses this package has not spoken for.

### Secure deployment

Whether the deployment runs over HTTPS is answered once, for every cookie the
package writes: it is secure **unless any of the three cookie configs a consumer
can declare it on — `jwt`, `csrf`, `refreshToken` — says `cookieSecure: false`**.
A deployment is one transport, so a single `false` settles the question for all
of them. Five decisions hang off that one answer: the `__Host-` prefix and the
`Secure` attribute of the 2FA and passkey-ceremony cookies, the
`csrf.useHostPrefix` warning, HSTS, and whether the wiring-time hardening
warnings (`rateLimit: null`, `lockout: null`, a weak `pbkdf2Iterations`) treat
the config as production. The signal is deliberately this wide: a `__Host-` +
`Secure` cookie is dropped by the browser over plain HTTP, and the flows that
lose it report a _challenge-store_ failure (`no_2fa_challenge`, a missing
passkey ceremony handle) — the cookie's name is nowhere in that message, so a
narrower signal would cost the operator the whole debugging trail.

Each cookie is still _written_ with its own `cookieSecure ?? true`, so the three
flags can disagree, and both directions bite: `csrf.cookieSecure: false` alone
switches HSTS and the production warnings off while the session cookie stays
`Secure`, so nobody can log in over HTTP; `jwt.cookieSecure: false` with
`csrf.doubleSubmit` and no `csrf.cookieSecure` writes a `Secure` CSRF cookie
over plain HTTP, the browser drops it, and every mutating request answers 403.
`createAuthDeps` therefore warns at wiring time whenever the configured slices
disagree (`[auth] cookieSecure disagrees between cookie configs: …`). Only
configured slices count — an absent `csrf` / `refreshToken` writes no cookie —
and `csrf.useHostPrefix: true` counts as `Secure`, because the prefix forces
it. Set `cookieSecure: false` on all of them for an HTTP dev deployment, or on
none of them for HTTPS. One pair is not a warning but a wiring-time error:
`cookieSameSite: 'none'` on a cookie that is not `Secure` — browsers reject it
outright, so the config is refused.

### Stage 1 — Quickstart (dev)

In-memory adapter (`createInMemoryRepos`) + console email transport
(`createConsoleEmailTransport`) + `jwt.cookieSecure: false`. No database, no mail
server, wiped on restart — **dev only**. `createAuthDeps` still applies the secure
brute-force defaults (login rate-limit + lockout), so the dev flow isn't unprotected.
**Every key of `rateLimit` carries a default.** Configuring some keys is a merge,
never a replacement (`rateLimit: { register }` still leaves login protected), and
the default table is derived from the key set — a new endpoint key cannot ship
without one. There are two opt-outs: `rateLimit: null` disables limiting for every
handler, and a single key set to `null` disables just that one — `rateLimit: {
register: null }` is "deliberately unlimited registration" without giving up the
login brake. An _omitted_ key is not an opt-out; it gets the default. The lockout
default applies only when you configured neither `rateLimit` nor `lockout`; opt out
of it with `null` too. The three sign-in limiters — `login`, `twoFactor`,
`passkeyAuth` — count attempts, and a success refunds the slot its request took:
behind a shared address they brake failures only, and twenty colleagues signing in
from one office spend nothing. A refund, not a reset — a success gives back exactly
what it cost, so an attacker with an account of his own cannot clear the address's
budget between guesses at other accounts. The re-auth keys (`changePassword`,
`changeEmail`, `deleteAccount`, `twoFactorDisable`, `twoFactorEnable`,
`passkeyConfirm`) take the account password too but refund nothing, successes
included: they sit behind a session and are used once in a while, never in a sign-in
wave. Three keys are identified differently from all the others: `twoFactorEnable`,
`passkeyConfirm` and `passkeyRegister` count per **authenticated user id**, not per
address — enrolment sits behind a session, so a per-user key cannot be dodged by
rotating addresses, and it does not brake an office enrolling from one NAT address.

| key                                                                     | window    | max | why this number                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------- | --------- | --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `login`                                                                 | 15 min    | 5   | the one endpoint offering a human-chosen secret                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `changePassword` · `changeEmail` · `deleteAccount` · `twoFactorDisable` | 15 min    | 5   | re-auth endpoints accept the account password; a hijacked session must not get a better budget than the login form, and failed re-auths feed no lockout                                                                                                                                                                                                                                                                                                                                                                              |
| `twoFactor`                                                             | 15 min    | 10  | 10⁶ codes — a few typos, online brute force hopeless                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `register` · `forgotPassword` · `resetPassword` · `verifyEmail`         | 15 min    | 10  | 256-bit single-use tokens, so the budget brakes cost (mail sending, PBKDF2), not guessing; more generous than login because the key is the client IP and these are once-in-a-while actions behind shared/NAT addresses. These count every request, successes included: onboarding twenty people behind one office address takes two windows — the eleventh signup within fifteen minutes gets a `429` with `Retry-After`, tolerable for something done once                                                                          |
| `passkeyAuth`                                                           | 15 min    | 30  | two calls per ceremony (options + verify share one bucket) = 15 failed or abandoned ceremonies, a completed one refunds both calls; it also bounds the challenge store, which prunes only at the 5-minute TTL — at **30** live entries per IP, not 15, because an abandoned ceremony spends one call and leaves its entry behind                                                                                                                                                                                                     |
| `twoFactorEnable`                                                       | 15 min    | 5   | the current password that switches a second factor on, keyed by **user id** and as strict as the re-auth keys. A request counts once its code has matched, so a mistyped code costs none of the budget                                                                                                                                                                                                                                                                                                                               |
| `passkeyConfirm`                                                        | 15 min    | 5   | the confirmation in front of adding a passkey, enforced on `registrationOptions` and keyed by **user id**. It accepts the account password, so it is as strict as the re-auth keys. Password and passkey confirmations share it; a request that carries neither is not counted                                                                                                                                                                                                                                                       |
| `passkeyRegister`                                                       | **1 min** | 10  | the authenticated half of the same feature, keyed by **user id**. Enforced on `registrationVerify`, the call that creates the credential row. It caps the rate at which one account adds credentials — and with them the `excludeCredentials` / `allowCredentials` payloads later ceremonies carry. At the defaults `passkeyConfirm` is the tighter bound, 20 rows an hour; this one holds where that is off, and on a `ChallengeStore` without `take`. **No per-user credential cap stands beside the two**: a brake, not a ceiling |
| `refresh`                                                               | **1 min** | 30  | the short window is the point: only the explicit refresh endpoint reads it (the handle hook rotates without it), a client needs it once per access-token lifetime, and every session behind one NAT address shares the counter — 30/min absorbs a many-tab burst and forgets it a minute later instead of locking the office out for fifteen                                                                                                                                                                                         |

`resetPassword` is the one worth understanding before you loosen it: the handler
runs PBKDF2 **before** claiming the token, deliberately, so the claim→write window
stays closed — which means one unauthenticated request with any garbage token costs
a full password hash (~55 ms at the default work factor). Without a limiter, a few
dozen requests per second saturate the thread pool that login's own hashing shares.

Two endpoints that read one key share **one** counter (`verifyEmail` covers both
verify-email and verify-email-change; `passkeyAuth` covers options and verify). The
counters live for the process, keyed on the `jwt.secret` (a fingerprint of it — the
secret itself is never retained), the key and the configured limit: every bundle
built for one secret with the same `rateLimit` for a key reads the same counter and
the same in-memory store, so a `createAuthDeps` call per request cannot reset them,
and a bundle that configures a key differently — an opt-out included — counts on
its own under its own values; no bundle's limit depends on which was built first.
Under `vite dev` the counters survive a hot reload of your files — it re-executes
those, not the package module, whether Vite serves it from its SSR module graph or
from Node's module cache — so unchanged limits keep their counters across the
reload, and an edited `rateLimit` counts afresh under its new values on the next
bundle, without a restart.
Still **call `createAuthDeps` once**, at module scope, and pass `deps` around: every
call validates and resolves the config again, and a second call with a `jwt.secret`
this process has already built a bundle for is warned about on the logger — once
per secret, in production too. A limit with a persistent `RateLimitStore` is not
registered at all: its counters live in the store, shared across processes as well.

The wiring is four files: deps → `hooks.server.ts` (`createAuthHandle`) → one
`+server.ts` per handler (`createLoginHandler`, …) → a `<LoginPage>` route.

#### Testing handlers

The counters are per secret and per process, not per config object, so a test file
that builds real handlers from one literal secret spends one budget across its
tests: a `max: 1` test meets the counter a sibling already moved to 1, and a `429`
is spent before the test that expects it. Two ways out. Reset the counters before
each test — `resetRateLimiters()` starts every in-memory limiter over with a fresh
store, for every handler, whenever it was built — from a setup file or the top of
the test file:

<!-- typecheck -->

```ts
import { resetRateLimiters } from '@urbicon-ui/auth/server';
import { beforeEach } from 'vitest';

beforeEach(() => resetRateLimiters());
```

Or hand each test its own `store` (`rateLimit: { login: { windowMs, max, store } }`):
a limit with a store is never registered, its counters are the store's, and a
`Map`-backed `RateLimitStore` per test isolates them without touching the registry.

### Stage 2 — Production

Swap in `createPrismaRepos` + a real transport (`createLettermintTransport`) and turn on
the additive hardening layers: `csrf.doubleSubmit` (only when every mutation sends the token header — see the production checklist; incompatible with remote-function / no-JS-form mutations), `refreshToken` rotation (+ a `refresh`
route stub via `createRefreshHandler`), per-handler `rateLimit`, `lockout`, and HTTPS
(which auto-enables HSTS). The three single-use tokens the package mails out have their
own windows under `tokenTtl` — `emailVerification` (default `'24h'`), `passwordReset` and
`emailChange` (default `'1h'`) — in the `Ns | Nm | Nh | Nd` grammar every other duration
field uses; set them when a policy prescribes a different one. Each is resolved when the
handler is created, so a malformed value throws at wiring time rather than in a request,
and shortening one never shortens a link that is already in someone's inbox. `appUrl` must be the real public origin — outbound email links
are built from it, never from `request.url` (the Host header is attacker-controlled). Work
through the **[Production-Readiness Checklist](#production-readiness-checklist)** before going
live.

### Stage 3 — Advanced

- **Custom persistence adapter** — see the [Adapter Authoring Guide](#adapter-authoring-guide); validate it against the exported conformance suite.
- **Post-login deep links** — the route guard preserves the originally requested path: an unauthenticated GET navigation redirects to `${loginPage}?redirectTo=<path+query>` (non-GET requests redirect without the param — a POST target must not be re-issued as a GET). The param is attacker-writable like any query string, so consume it **only** through the exported `sanitizeRedirect` (root and server export), which admits internal absolute paths and falls back on everything else (absolute/protocol-relative URLs, `/\` variants): `onSuccess={() => location.assign(sanitizeRedirect(page.url.searchParams.get('redirectTo'), '/dashboard'))}`. Navigate there with `location.assign`, not `goto`: the guard sends every guarded GET outside the API prefix to the login page, so the target can be a `+server` route or a path no route serves (a stale bookmark), and SvelteKit's `goto` rejects a URL that resolves to no page (`navigation_route_missing`), which leaves the signed-in user on the login page.
- **JWT key rotation** — `jwt.keyId` + `jwt.previousSecrets` roll the signing secret without invalidating live sessions.
- **Passkeys (WebAuthn)** — mount the `createPasskeyHandlers(deps, webauthn)` route group (the four ceremony groups plus `list`/`item` for `<PasskeyManager>`'s list, rename and remove — `item` carries both `DELETE` and `PATCH` on `…/[credentialId]`; requires `deps.repos.passkey`, throws at wiring time without it) with a `webauthn: WebAuthnConfig` (persistent `challengeStore` at >1 instance; **user verification is enforced by default** — `requireUserVerification: false` opts out for authenticators that cannot do UV, and because passkey logins skip the TOTP gate, that opt-out alongside `config.twoFactor` makes a passkey login single-factor for a TOTP-enrolled user; `createPasskeyHandlers` warns at wiring time when it sees the pair) and add `<PasskeyManager>` + `<LoginPage passkeyApiPath="/api/auth/passkey">`, which shows its passkey button only with that prop. **Adding a passkey takes the current password or an existing passkey** of the account, the latter always with user verification, whatever `requireUserVerification` says ([wire contract](#breaking-in-8480)). The owner then gets a mail with the passkey's name and the time, and `hooks.onPasskeyAdded(userId, { credentialId, name, createdAt, emailSent })` fires; both come after the write, so a failure of either leaves the passkey stored. The answer waits for both, so an `EmailTransport` or a hook of your own has to finish or reject in bounded time. Pass `{ passkeyAddedEmail }` as the third argument for a mail of your own.
- **Notifications & Web Push** — register domain events server-side, listen with `<NotificationListener>` + `<NotificationCenter>` client-side. **`notification.url` is untrusted at navigation time** — validate/allow-list it before `goto()`. The list/mark-read/read-all/delete routes that `createNotificationStore` calls are served by `createNotificationsHandlers(service)` — mount its `list`/`read`/`readAll`/`item` groups under the store's `apiPath` (default `/api/notifications`); every method derives `userId` from `locals.user` and goes through the ownership-scoped service methods (IDOR-safe by construction). **Endpoint takeover is key-gated**: `pushSubscription.create` upserts by endpoint, and reassigning the row to a _different_ account requires the submitted keys to match the stored ones (compared constant-time on the decoded bytes) — the legitimate user-switch-in-the-same-browser case re-sends the browser's existing subscription (same endpoint _and_ keys), while merely knowing the endpoint URL (say, from a log) is refused with `409` and no write (`'rejected'` outcome; all four outcomes — created/updated/reassigned/rejected — are conformance-tested). Endpoint URLs are still worth keeping out of logs (they are the push target), but takeover no longer rides on them alone. `recipients: 'online'` is presence-based, not account-based — it reaches the users with an open SSE stream in this process at send time, and nobody else (renamed from the misleading `'all'`; `send()` throws a migration error on the old value). The registry rejects duplicate keys and the legacy `'all'` value at registration time — note for dev-HMR setups: if you cache the registry on `globalThis` to survive hot reloads, module-scope `register()` calls re-run against the surviving instance and throw; cache the registrations together with the registry (or guard with `registry.get(key)`). A type declared with `recipients: 'admins'` requires a `resolveAdminRecipients` resolver on `createNotificationService` (e.g. `() => repo.findAdminUserIds()`) — the package has no role model of its own, so without it `send()` **throws** rather than silently delivering admin alerts to nobody. Push delivery failures are swallowed so one bad subscription can't break a send; pass `onPushResult` to observe them, and subscriptions the push service reports as gone (410/404) are pruned automatically. The preference/push-subscription endpoints are rate-limited per user by default (30/min PUT resp. 10/min POST; `rateLimit: null` opts out — the push-subscription `DELETE` carries none, see [the rule for authenticated writes](#rate-limiting-lockout--route-scope-deliberate-trade-offs)), `createPreferencesHandler` requires the registry and rejects unregistered `typeKey`s (bounding per-user preference rows to the registered types), and stored subscriptions are capped per user (`maxSubscriptionsPerUser`, default 10, `409` beyond — re-subscribes of a known endpoint always pass).
- **Invitations (admin)** — `createInvitationHandlers(deps, { authorize, roles })` is the server half of `<InvitationManager>`: mount `POST` + `GET` on `/api/invitations` and `DELETE` on `/api/invitations/[id]`. `authorize` is **required and fail-closed** (no open default) — registration's account-enumeration defense holds only while invitations stay admin-minted, so any authenticated user must not be able to mint one. `roles` allow-lists the assignable roles, so a crafted request can't escalate past what the UI offers. Every invitation carries a **one-time token** (SHA-256 in the database, raw value returned once) and an **expiry** (`invitationTtlMs`, default 7 days). The `201` returns `inviteUrl` — `${appUrl}/auth/register?token=…&email=…` — because that URL is the only way the invitation reaches anyone when no mail transport is configured, a case this package ships a console transport for. Once the mail went out, the answer leaves `inviteUrl` out. It is not in `GET`: the server keeps only the hash, so an admin who loses the link revokes the invitation and mints a new one. When the client sets `sendEmail`, the handler also mails that link — best-effort: a mail failure still returns `201` with `emailSent: false` (logged), since the invitation row is the durable effect. This group is the one mailing factory that does **not** require `deps.email` at wiring time (the copy-link deployment above is a complete configuration); a `sendEmail: true` request on a bundle without a transport gets the same `201 { emailSent: false }` plus a log line naming the missing wiring, kept distinct from the send-failure one so the two causes stay tellable apart. Override the mail via `inviteEmail`.
- **Pre-verified invited signups** — an invitation **that was emailed** proves mailbox ownership: the mail went to that address, it carried a secret, and the secret came back. A link the admin copied out of the panel proves nothing of the sort — it travelled whatever channel the admin chose — so `autoVerifyInvited` is honoured only for invitations with an `emailedAt`, and a copy-link signup gets the ordinary verification mail regardless of the setting. Pass `createRegisterHandler(deps, { autoVerifyInvited: true })` to create the account with `emailVerified: true` and skip the verification token **and** the verification mail entirely. Without it, the user — who is auto-logged-in on register — receives a "verify your email" mail _after_ already being signed in, and `emailVerified` never flips. Defaults to `false` (backwards-compatible: token + mail issued as before, for consumers that genuinely gate on `emailVerified`). The flag is an option on the register handler's **second argument**, not something threaded through `createAuthHandle` — that hook only resolves the session and guards routes; every handler is mounted with its own `+server.ts`. Email _change_ still verifies the new address independently (`createVerifyEmailChangeHandler`); there is no prior proof of ownership for it, so it is unaffected.
- **Session enrichment** — attach app-specific data (tenant/household id, plan, entitlements) to `locals.user` via `config.hooks.transformUser(user, event)`. It runs in the handle hook on every authenticated request with the sanitized `AuthUser` (never the password hash) and the request event; its return value becomes `locals.user` (type it through your `App.Locals`). `AuthUser` is intentionally fixed and the loaded row carries no custom columns, so load extras here keyed by `user.id` rather than adding a second `handle` that re-resolves the session. A throw fails the request — except on the transparent refresh-rotation path, where the rotation has already committed and its cookies would be lost with it; there the throw is caught and the request continues unauthenticated. Whatever you return lands on `locals.user` — keep secrets out of it if `locals.user` is serialized to the client. **Throw semantics across `config.hooks`:** `transformUser` and `onBeforeAccountDelete` are the only two gates, where a throw aborts; every other hook only reports, so a throw is caught and sent to `config.logger.error` and the handler's outcome stands. Each hook's JSDoc says which it is — read that before wiring one, and don't generalize from these two.
- **Account management (self-service)** — let a signed-in user manage their own account. Five server handlers (`createChangePasswordHandler`, `createChangeEmailHandler`, `createVerifyEmailChangeHandler`, `createUpdateProfileHandler`, `createDeleteAccountHandler`) plus the `<AccountSettings>` component (mount `change-password`, `change-email`, `profile` and `delete` under `/api/auth/account/*`; the verify-email-change route is `/api/auth/verify-email-change`, called by the page behind the link mailed to the new address). Invariants: every mutation except profile is **re-auth gated** (`verifyCurrentPassword`); `change-password` ends everything the old password started ([What a new password ends](#what-a-new-password-ends)), then re-establishes the _current_ device (others log out — a voluntary change isn't a compromise, so the initiating device stays in, unlike `reset-password` which signs out everywhere); `change-email` verifies the **new** address (notice to the old one) and is account-enumeration safe (token+mail decoupled, always `success: true`; a taken address gets no mail, everything the asker can see runs the same); `delete-account` is a hard delete (GDPR erasure) that fires `hooks.onBeforeAccountDelete` with the sanitized user **before** the row is removed (a throw aborts), with the Prisma adapter dropping sent invitations in the same `$transaction`. Config: `rateLimit.{changePassword,changeEmail,deleteAccount}`, hooks `onEmailChangeRequested` / `onEmailChangeFailed` / `onEmailChanged` / `onBeforeAccountDelete` (`onEmailChangeFailed` surfaces the decoupled token/mail failure, like `onPasswordResetFailed`).
- **Active-session listing** — let a user see and revoke their sessions. **Requires `config.refreshToken` rotation** — a "session" is a refresh-token family, so without rotation there is nothing server-side to list (the endpoint returns `available: false`). One route group — `createSessionsHandlers(deps)` with `list` (GET), `revoke` (POST) and `revokeOthers` (POST) — plus the `<SessionManager>` component. Each session row carries the user-agent (the component parses it to "Browser · OS" with a zero-dep heuristic) and a `createdAt`-based "last active"; the IP is listed only when the consumer opts in via `config.sessions.storeIp` (GDPR, default off). Revokes are **ownership-scoped** — `revokeFamilyForUser` returns 404 for a family that isn't the caller's, so a guessed family id can't sign out another user (IDOR). The session of the current request is flagged `current` (resolved from the request's refresh cookie). Login/register/passkey-verify tag their sessions with the device metadata via `resolveSessionMeta`, carried across rotation.
- **Two-factor authentication (TOTP)** — an opt-in authenticator-app second factor on top of the password. Set `config.twoFactor` (`encryptionKey` **required** — high-entropy, stable; it encrypts the secret at rest, and rotating it locks every enrolled user out until they get back in with a backup code — or, for users who enrolled one, a passkey, since passkey logins are not TOTP-gated — see the [key-rotation runbook](#key-rotation-runbook-twofactorencryptionkey)) and provide `repos.backupCode` (both shipped adapters include it). One route group — `createTwoFactorHandlers(deps)`: `setup`/`enable`/`disable` (authenticated, mount under `/api/auth/account/2fa/*`) plus `verify` (the **public** second login step, mount under `/api/auth/2fa/verify`); the `login` handler gates automatically on `user.totpEnabled`. UI: `<TwoFactorManager>` for enrol/disable + the two-step `<LoginPage>`. Invariants: the secret is **AES-256-GCM-encrypted at rest** and only ever returned (plaintext Base32 + otpauth URI) by `setup`; the login gate keys on `totpEnabled` **alone** so a missing `config.twoFactor` can never become a bypass (fail-closed) — it issues a signed, short-lived pending-2FA token (cookie `urbicon_2fa`, `__Host-`-prefixed unless a `cookieSecure: false` on the session, CSRF **or** refresh cookie declares the deployment non-HTTPS) instead of a session, leaving no session/refresh cookie and deferring `onLoginSuccess` to verify; verify accepts a TOTP **or** a single-use SHA-256 backup code, is **strictly rate-limited** (`createAuthDeps` injects a default), and clears the pending cookie only on success (a wrong code keeps it for retry within the TTL; the token in it is not tracked server-side, so a copy stays usable, with a second factor of its own, until the TTL or a new password ends it); `enable` takes the **current password** beside the code ([wire contract](#breaking-in-8490)), checked and counted only once the code matched; `disable` is **password re-auth gated** too and clears the secret + every backup code; backup codes are cleared before re-issue at enable so a re-enrol leaves none doubly-redeemable. Passkey logins are **not** gated — a claim that rests entirely on user verification: `webauthn.requireUserVerification` defaults to `true`, so an accepted assertion carries possession _and_ an asserted PIN/biometric (asserted, not attested — see [Known Limitations](#known-limitations--security-gaps)). Set it to `false` and a passkey is possession alone, which makes a passkey login a single-factor login for exactly the users who enrolled a second one (`createPasskeyHandlers` warns on that pairing). The TOTP core (`server/totp.ts`, RFC 6238/4226/4648) is exported for custom flows; the pending-token/cookie/backup-code plumbing (`server/two-factor.ts`) stays internal (consumed only by the login + 2FA handlers). Config knobs: `twoFactor.{issuer,algorithm,digits,period,window,pendingTokenTtl,backupCodeCount}`, `rateLimit.{twoFactor,twoFactorEnable,twoFactorDisable}`. `algorithm` defaults to **SHA-1** — the only one Google/Microsoft Authenticator reliably support; the secret's high entropy carries the security, not the hash, so SHA-256 stays opt-in. **Note:** the verify rate-limit is per-IP (like login) and TOTP codes are replayable within their window in v1 — both deliberate trade-offs (see [Known Limitations](#known-limitations--security-gaps)). **Requiring 2FA for a role is yours to enforce** — the package has no such policy: `locals.user` carries `role` and `totpEnabled`, so a hook of your own, sequenced after `createAuthHandle`, can send an un-enrolled user of that role to your `<TwoFactorManager>` page.
- **Federated identity / SSO** — one deployment becomes the identity provider (ES256 tokens + `createJWKSHandler`), sibling apps verify with `createFederatedAuthHandle` and decide access themselves. See [Federated Identity (SSO)](#federated-identity-sso).

<!-- typecheck -->

```typescript
// Server: register a domain event (Stage 3 notifications)
import { createNotificationRegistry } from '@urbicon-ui/auth/server';
const registry = createNotificationRegistry();
registry.register({
  key: 'order_shipped',
  title: (data) => `Order ${data.orderId} shipped`,
  url: (data) => `/orders/${data.orderId}`, // untrusted at click time — validate before goto()
  recipients: async (data) => [data.userId as string] // data is Record<string, unknown>
});
```

### What a new password ends

`createResetPasswordHandler` and `createChangePasswordHandler` end the same things;
the change then signs the device it came from in again:

- every access token (`tokenVersion` bump) and every refresh family; another app that
  accepts them through [federation](#limitations-deliberate-v1-scope) does so until they
  expire,
- a sign-in that passed the password step and still owes its second factor,
- a pending address change: the link mailed to the new address is dead,
- a passkey registration that has not finished: its confirmation is void,
- a request that is switching a second factor on: the factor stays off.

That covers requests already under way. A login, a second-factor or passkey step, a
session refresh, a password change, an address change or a passkey registration that read
the account before the new password and finishes after it is refused, or leaves nothing
behind. If a refused registration had stored its passkey already, the passkey is deleted and
every session of the account ends once more; the device the password was changed from may
then have to sign in again. The same happens when the account cannot be read right after the
passkey was stored: the request fails, and every device is signed out. A refused login
answers like a wrong password and reaches `hooks.onLoginFailed` as
`credentials_changed`. An account deletion or a 2FA-disable is refused when the new
password lands while the current one is being checked, a deletion also while
`hooks.onBeforeAccountDelete` runs. A request that was past its last check counts as
earlier and goes through.

Switching on a second factor is refused with `403 current_password_incorrect` at whatever
point before that check the new password lands. If the factor was on by then, it is switched
off again and its backup codes are deleted; the same happens when the switch itself fails or
the account cannot be read right after it. Should that fail too, one `config.logger.error`
line starting `[auth] 2fa-rollback:` names the user, the calls that failed and a time. While
the factor is on, the owner cannot sign in with the password alone. Read `totpConfirmedAt` on
the user row before you repeat those calls: if it is more than a minute later than that time,
the owner has set the factor up again since, and it stays.

**A reset link belongs to the mailbox, not to the password.** It works once, until a
newer one replaces it or it expires. A password change leaves it usable, so an owner who
has asked for one can still take the account back from whoever changed the password. A
confirmed address change ends it: the previous mailbox no longer speaks for the account.

**What stays, and what to do about it.** None of the following derives from the password.
After a compromise, go through it with the user:

| Stays                     | What to do                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Passkeys                  | The user removes what they do not recognise in `<PasskeyManager>`, then sets a new password, even if they have just set one: removing a passkey ends no session that was opened with it, the new password after it does.                                                                                                        |
| An enrolled second factor | If someone else switched it on, the new password alone does not let the owner in. Since 8.49.0 whoever switches it on had to know the password at that time. Once you have established who is asking, call `repos.user.disableTotp(userId)` and `repos.backupCode.deleteAll(userId)`; the owner then signs in and enrols again. |
| Invitations               | An invitation keeps the role it was sent with. If the account may invite, an admin revokes the pending ones in `<InvitationManager>` and checks who has registered through the others. The panel does not show who sent an invitation; `invitedById` in the database does.                                                      |
| An outstanding reset link | It works until it is used or expires. If someone else can read the mailbox, the owner secures that first and then requests a new link, which replaces the old one.                                                                                                                                                              |
| Web Push subscriptions    | Notifications keep going to every subscribed browser. List them with `repos.pushSubscription.findByUser(userId)` and remove them with `delete(userId, endpoint)`; the user switches push on again where they want it.                                                                                                           |
| Open notification streams | A stream opened before keeps receiving until the connection closes, and is refused when it reconnects. `sse.closeUser(userId)` closes those of one user in this process, for example from `hooks.onPasswordChanged`; restarting the process closes all of them.                                                                 |

**When the database fails halfway**, both handlers still answer `200`: the new password is
stored, and neither the link nor the old password would work for a second attempt. Every
remaining step is tried regardless. What did not go through is one `config.logger.error`
line, `[auth] the new password of user … is stored, but ending what the previous one
started failed`, with the steps and what to do. Until someone acts on it, a session or an
address change from before may still be live, so alert on that line. The device a change
came from may have to sign in again. Taking back the passkey of a refused registration has a
line of its own, `[auth] a passkey registration of user … was refused after the passkey had
been stored, but taking it back failed`, with the steps. Delete the credential it names if it
is still there and every later passkey of the account that the user does not recognise, then
end the user's sessions: raise `tokenVersion` and revoke the refresh tokens. The order
matters, because the passkey signs in until it is deleted, and deleting it ends no session.

When storing the password itself fails, the answer is `500` and nothing has been ended.
The database may have stored it all the same and lost only the reply: the new password
works in that case, and setting one once more ends the rest. A reset link is spent either
way, so the user requests a new one.

`tokenVersion` is what all of this hangs on. A handler of your own that signs users in
goes through `establishSession(cookies, user, config, repos)` with the whole `repos`
bundle and treats `false` as a failed sign-in.

### Remember me

`<LoginPage rememberMe>` shows the box and sends its state with the sign-in, by password or by
passkey. A client of your own puts `rememberMe` into the body of the same two requests.

| `rememberMe`     | The browser keeps the session                                              |
| ---------------- | -------------------------------------------------------------------------- |
| `false`          | until it is closed                                                         |
| `true` or absent | as long as configured: `jwt.expiresIn`, or `refreshTokenTtl` with rotation |

The answer holds through the second factor, every rotation and a password change, and is asked
again at the next sign-in. It is a matter of cookies alone:

- A browser set to restore its tabs keeps session cookies across a restart, and phones rarely
  close a browser at all.
- On the server the session lives on until its configured end, so `<SessionManager>` still lists
  it. Signing out ends it there too.

### Logout

`createLogoutHandler(deps)` ends the session of the refresh token the request's cookie
carries (when `refreshToken` rotation is configured), a successor another tab rotated in
at the same moment included, and clears both cookies. It requires no
valid session — a client whose access token has already expired still gets
`{ success: true }` with its cookies dropped — and a repo failure on the revoke is
logged, not propagated: the cookies are cleared in a `finally`, so a transient
database problem cannot leave a live refresh cookie behind.

**Web Push outlives a logout.** The subscription belongs to the browser, not to the session, so
on a shared computer the next person still sees the notifications. Where that matters, call
`unsubscribeFromPush()` before you sign out. The row on the server goes with the next push, which
the push service answers as gone.

**What it cannot end is the access token.** A session JWT is verified from its
signature rather than looked up, so a copy taken before the logout — a `curl`
session, a shared machine, a synced browser profile — keeps authenticating until
`jwt.expiresIn` elapses: 15 minutes under `refreshToken` rotation
(`refreshToken.accessTokenTtl`), 7 days without it. Nothing server-side refuses it,
because nothing server-side knows it exists. That is the stateless-JWT trade-off,
and the reason rotation shortens the access-token TTL in the first place.

Close the window at the price below:

<!-- typecheck -->

```ts
// src/routes/api/auth/logout/+server.ts
import { createLogoutHandler } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const { POST } = createLogoutHandler(authDeps, { invalidateAccessTokens: true });
```

The handler resolves the user from the session cookie and, **before** the revoke
and before the cookies are cleared, does two things: it bumps their
`tokenVersion`, so the generation check every request runs in `createAuthHandle`
(`user.tokenVersion === session.tokenVersion`) refuses every access token minted
before this logout, and — with rotation configured — revokes every refresh family
of that user, the ones a parallel request is just rotating included, so nothing
can rotate back in. These are the steps `reset-password` takes for its sessions. No
valid session, no writes — the request still answers `200` with the cookies cleared.

A sign-in on another device whose password is being checked at that moment is refused
like a wrong password; the next attempt works.

Neither the bump nor the revoke is propagated on failure, the same best-effort policy
the revoke of the cookie's own token follows: the cookies go either way. They report
**separately** (`[auth] logout: token-version bump failed`,
`[auth] logout: refresh-family revoke failed`), because the half-done state is worth
reading in a log — a bump without its family revoke leaves every other device's access
token dead but its refresh token alive, so that device rotates back in on its next page
navigation.
`tokenVersion` is one counter per user, so an adapter must increment it losslessly — the
conformance check `user.incrementTokenVersion loses no concurrent increments` is what
proves yours does.

**The price: both are per user, not per session.** Every session of the
account ends — every access token is refused by the generation check, and with
rotation configured every refresh token is revoked. Another device is signed out
until someone signs in again, and the refusals clear its cookies as they go: the
guard's `401` carries the clear for whichever cookie it was refused on, so a
still-valid access cookie goes on the first request and the revoked refresh
token on the next (a device whose access token had already expired loses both at
once). From there it sends no session cookie at all and the refusal costs no
repository write — across three polls `revokeFamily` runs exactly once, on the
one request that still presented the revoked token (`costs one family revoke,
not one per poll`, `logout.test.ts`). A page navigation redirects to the login
and clears the same cookies on the way. Hence the default `false`.

**A logout that arrives with no valid session invalidates nothing** — the option
included. Under rotation that case is rare: the hook rotates an expired access
cookie before the endpoint runs, so the handler reads the fresh session and the
writes land. Without rotation an expired access token resolves no user, and there
is nothing left to invalidate anyway — the copy someone took is that same expired
token.

Which to reach for:

- **`invalidateAccessTokens`** — logout must end every session of the account:
  single-user tools, shared devices, an admin panel someone signs out of before
  walking away.
- **`createSessionsHandlers(deps)` → `revoke` / `revokeOthers`** — sign a
  _specific_ device out, or every other one, and keep this session. A session is a
  refresh-token family, so this path needs `config.refreshToken`. It never touches
  `tokenVersion`, so a revoked device keeps authenticating with the access token it
  already holds until that one expires.
- **`createResetPasswordHandler`** — a compromise, not a logout: it ends every session
  and everything else the old password started
  ([What a new password ends](#what-a-new-password-ends)).

In a federated deployment the option is **IdP-side only**. Consumers verify the
IdP's tokens against its published key and never learn of a `tokenVersion` bump, so
a token a consumer holds stays verifiable there until `exp` — see
[Limitations](#limitations-deliberate-v1-scope).

### Public by default, one protected area

As a list, `publicRoutes` names what is public, so the guard is default-deny:
every pathname the list does not name is sent to the login page (`401` under
`/api/`), an unknown one included, where a public site wants its `404`. A site
that is public except for one area passes a predicate instead, on one handle.
Put every protected page and endpoint in a route group, and decide on the
route SvelteKit resolved rather than on the address:

<!-- typecheck -->

```typescript
import { createAuthHandle } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

// Every protected page and endpoint lives in the group src/routes/(admin).
export const handle = createAuthHandle({
  config: authDeps.config,
  repos: authDeps.repos,
  publicRoutes: (_, event) => !event.route.id?.includes('/(admin)')
});
```

SvelteKit resolves the route before the hook runs, so `event.route.id` names
the route that will answer — the same id for a page, its `__data.json` and
its form actions — and a route group adds nothing to the address. The test
therefore holds whatever address reaches the group: under `paths.base`,
through a `reroute` hook, behind a parameter prefix
(`src/routes/[[lang]]/(admin)/…`, which is why it reads `includes` rather
than `startsWith`) and with percent-escapes. `event.route.id` is `null` when
no route matches; the request then ends at SvelteKit's 404 page, rendered
through the root layout alone, so the predicate above lets it through.
Prefix it with `event.route.id !== null &&` to send an unknown address to the
login page instead.

The first argument is the address, for a predicate that has to read one:
`event.url.pathname`, decoded as SvelteKit decodes it, so `/%61dmin` arrives
as `/admin`. It is not the route. It still carries `paths.base`, no `reroute`
hook has run on it, and `src/routes/[[lang]]/admin` serves `/de/admin`, which
`startsWith('/admin')` does not catch. A test on it has to spell all of that
out itself — under `base: '/app'` that is
`(pathname) => !pathname.startsWith('/app/admin')`, plus every pathname a
`reroute` maps into the area and every parameter prefix in front of it.

A route is public only on a literal `true`: an async predicate returns a
Promise, and neither it nor a truthy non-boolean is `true`, so both leave the
route guarded — as does a throw. A throw, a Promise and its rejection are each
logged once per handle, through `config.logger`. The predicate is asked only
for an unauthenticated request that is not a remote-function call: a remote
call's pathname is client-controlled, and the remote guard decides it
whatever the predicate would answer
([Known Limitations](#rate-limiting-lockout--route-scope-deliberate-trade-offs)).
On a public route the hook still hydrates `locals.user`, runs the Origin gate
and sets the security headers, so a public page can show who is signed in.

Like the list, the predicate replaces `DEFAULT_PUBLIC_ROUTES`, so it has to
answer `true` for `/api/auth/` and the sign-in pages — the one above does
while they stay outside the group. A bare `'/'` in the list draws a warning
at construction, because it is the natural misspelling of the landing page; a
predicate states its intent and draws none, so `() => true` is the quiet
spelling of a handle that only hydrates the session.
`createFederatedAuthHandle` takes the same predicate.

### Machine callers

A cron runner posting with a secret header, an OAuth token endpoint, an API-key
route: callers that send no `Origin` header and hold no session cookie. The
`@urbicon-ui/sveltekit-utils` cron runner is one — it sends its secret header
and an empty JSON body. Step 1 of `createAuthHandle` is an Origin gate on every
mutating request, so such a POST answers `403 csrf_failed` before the endpoint
runs. Turning the job into a GET is not the fix (it gives up the mutation guard
everywhere else), and neither is routing the endpoint around the hook. Declare
it:

<!-- typecheck -->

```typescript
import { createAuthHandle } from '@urbicon-ui/auth/server';
import { authDeps } from '#lib/server/auth-setup.js';

export const handle = createAuthHandle({
  config: authDeps.config,
  repos: authDeps.repos,
  csrf: { exempt: ['/api/cron/', { path: '/oauth/token', exact: true }] }
});
```

`csrf.exempt` takes the `publicRoutes` vocabulary — a string is a pathname
prefix, `{ path, exact: true }` that pathname alone, matched against the
requested pathname (a `reroute` hook changes which route is resolved, not
this) — or a predicate over the event for callers a path does not identify:
`(event) => event.request.headers.has('x-cron-secret')`. Two entries are
refused at construction: a bare `'/'`, because nothing would be left on
(`exempt: () => true` is the deliberate spelling), and anything covering
`/api/auth/`, the package's own endpoints — for the reason below. An exempt
request is handled as **cookieless** by the hook, not merely as CSRF-skipped.
The argument that makes the exemption safe — nothing ambient rides along, so
there is nothing for a cross-site page to forge — holds only for a request
that carries no credential the browser sends on its own, so the hook reads no
cookie and writes none: no Origin gate, no session hydration, no refresh
rotation, no CSRF cookie, no route guard. `locals.user` is `null` even when a
valid session cookie is present — deliberately — and the response still gets
the security headers. That describes the hook, not the request: the cookie
still arrives, and a route that reads `event.cookies` itself keeps working
with the gate off — which is how every handler this package ships resolves
its user (`requireSessionUser`, from the session cookie, never from
`locals.user`). So **never exempt a cookie-authorised route**; exempt only
routes that authenticate every request without a cookie (bearer token, secret
header, PKCE). The list form is checked for `/api/auth/`; the predicate form
cannot be, and the rule is yours to keep there. Remote-function requests are
never exempt on either transport — their pathname is client-controlled — so
the remote guard's default-deny stands, and the predicate is not consulted for
them.

SvelteKit's own kernel CSRF gate is a separate, earlier gate that `csrf.exempt`
does not reach. It runs before any hook, in built apps only (never under
`vite dev`), on `POST`, `PUT`, `PATCH` and `DELETE` requests that carry a
**form content type** — `application/x-www-form-urlencoded`,
`multipart/form-data`, `text/plain`, plus Kit's internal
`application/x-sveltekit-formdata` — **or no `Content-Type` at all**, and
`403`s a cross-origin or Origin-less one with "Cross-site POST form
submissions are forbidden" (the method in the message follows the request).
A JSON POST (MCP JSON-RPC, dynamic client registration, the cron runner
above) passes it; a POST that sends no body and no content type does not —
send `Content-Type: application/json` with it — and neither does an OAuth
token endpoint, because RFC 6749 §4.1.3 mandates form encoding and real clients send
no `Origin`. The gate cannot be switched off per route from a hook, and its
allow-list — `csrf.trustedOrigins` on the `sveltekit()` plugin — is consulted
only when an `Origin` header is present, so no list of origins admits a
header-less caller. The off-switch is
`sveltekit({ csrf: { trustedOrigins: ['*'] } })` in `vite.config.ts`, resolved
at **build** time (Kit's Vite plugin compiles the check out when the list
contains `'*'`; the runtime check never matches `'*'` against a header).
Kit's strict same-origin check for remote-function requests is independent of
`csrf.*` and stays on. Disabling the kernel gate is safe
exactly when **(1)** every cookie-authenticated mutating route flows through
`createAuthHandle` — including form actions such as an OAuth consent
`?/approve`, and "cookie-authenticated" means any ambient-session route, not
only this package's; _reaching_ the hook is what counts, so a handle earlier in
a `sequence()` that answers without calling `resolve` (maintenance mode, a
webhook implemented as a handle, a redirect) leaves its routes uncovered — and
**(2)** `csrf.exempt` names only routes that authenticate themselves. Step 1 is
stricter than the kernel gate for everything that reaches it (every mutating
method, every content type, no allow-list), so the kernel check was redundant
there; if you relied on `trustedOrigins` as an allow-list for legitimate
cross-origin _browser_ form posts, note that `validateCsrf` has no equivalent.
On a federated consumer the wildcard is off-limits without a `validateCsrf`
backstop of your own — see [Limitations](#limitations-deliberate-v1-scope).

### Upgrade note — SvelteKit 3

The package requires `@sveltejs/kit` 3, and with it Node.js 22.17. Three things
change when an app upgrades — the first two for the machine callers above:

- **The kernel gate's options live on the Vite plugin.** `csrf: { trustedOrigins }`
  is an option of `sveltekit()` in `vite.config.ts`; Kit 3 reads no
  `svelte.config.js`, and `checkOrigin` no longer exists.
- **A POST without `Content-Type` now counts as a form.** A job that posted no
  body and no content type passed the kernel gate under Kit 2 and answers `403`
  in a built Kit 3 app. Send `Content-Type: application/json` with it, or open
  the gate as described above — the `@urbicon-ui/sveltekit-utils` cron runner
  sends a JSON body for this reason.
- **The `/server` entries are server-only.** Every module under
  `@urbicon-ui/auth/server…` imports `$app/server`, so SvelteKit fails the
  build when one of them reaches browser code (`server_only_import`, with the
  import chain) instead of shipping the signing code to the client. The same
  import needs SvelteKit's Vite plugin to resolve: a unit test that imports a
  server entry runs under a Vitest config that includes `sveltekit()` — the
  one `sv add vitest` writes does — and fails under a bare one with
  `Cannot find module '…/$app/server'`. `bun test` and a Bun or Node script
  resolve it themselves: [Outside Vite](#outside-vite) has the stubs.

### Upgrade note — user verification is enforced by default

`webauthn.requireUserVerification` defaults to `true`. Registration and
assertion both reject an authenticator that does not set the UV bit, so
**credentials already enrolled on a UV-less authenticator stop working** on
upgrade: a security key with no PIN configured, or one driven in a mode that
only proves User Presence. Platform authenticators (Touch ID, Windows Hello,
Android) set the bit and are unaffected.

What it looks like when it bites: the assertion answers `401` with the bare
`passkey_verification_failed` code — the body names no cause (see
[Error Contract](#error-contract)) — and `hooks.onLoginFailed` fires with the
reason `invalid_assertion` and an empty email. The cause is only in
`config.logger`: `[auth] passkey assertion rejected: User verification required
but not performed`. In an audit sink the hook entry reads like an attack, not
like a config change — so if you upgrade and your passkey-failure rate jumps,
look for that log line before you look for an attacker. Enrolling a _new_
credential on the same authenticator fails the same way, logged as `[auth]
passkey registration verification failed: User verification required but not
performed`.

Two ways out: have the affected users set a PIN on the key (the outcome the
default is asking for), or set `requireUserVerification: false` — in which case
read the 2FA note on the passkey bullet above before you do, because with
`config.twoFactor` wired the opt-out makes a passkey login single-factor. The
opt-out covers enrolment and sign-in, not the confirmation that adding a further
passkey asks for: there such a user takes the password.

### Key-rotation runbook (`twoFactor.encryptionKey`)

The 2FA secret is encrypted at rest with this key, and `decryptSecret` is
fail-closed. Changing the key therefore does not degrade — it **locks out every
user with `totpEnabled`**, and re-enrolment is not the way back: `setup` refuses
while 2FA is still on, so those users cannot mint a secret under the new key
either.

Two routes remain open. A **backup code** — the verify handler keeps that path
live because backup codes are hashed on their own rows and need no TOTP secret.
And a **passkey**, for users who enrolled one: passkey logins are not TOTP-gated
(see the passkey bullet above), so the rotated key never touches them. Either
route yields a session, and with it `disable` → `setup` → `enable` re-enrols under
the new key: `disable` and `enable` also take the current password. A passkey
holder who does not know theirs sets a new one through the reset link first; that
ends every session, so they sign in with the passkey once more.

Both decryption failures are reported through `config.logger` at `error` level,
naming a user id — but not at the same rate. `verify` reports every attempt
(that endpoint is rate-limited by default); `enable` reports only the first
attempt **per user**: it stops at the unreadable secret, before
`rateLimit.twoFactorEnable` counts anything, and one authenticated caller could
otherwise fill the sink. So the `enable` lines count the users the rotation
reached, not the attempts they made. Watch that sink: the response is a
`500 totp_secret_unreadable` built with `authError`, which **returns** a Response
rather than throwing `error()`, so SvelteKit's `handleError` never fires and a
Sentry integration hooked there sees nothing.

1. **Do not rotate on a schedule.** Unlike `jwt.previousSecrets`, this key has no
   overlap mechanism — one key is in force at a time.
2. **If you must** (key compromise): announce it, then rotate. Every TOTP user
   whose only other credential is the authenticator app needs a backup code at
   the next login; passkey holders sign in unaffected.
3. **After the rotation**, drive the affected users through
   `disable` → `setup` → `enable` (the `<TwoFactorManager>` flow) so their secret
   is re-encrypted under the new key and a fresh backup-code set is issued.
4. **A user out of backup codes and without a passkey** is locked out of their
   account; recovery is your own out-of-band identity proof plus an
   administrative `disableTotp`. Check for an enrolled passkey before running
   that ceremony — it is the cheaper route and the user can walk it alone.
5. **If the key was merely lost** (not compromised), restoring it from backup is
   the whole fix — nothing on the user rows changed.

## Federated Identity (SSO)

One deployment running this package becomes the **identity provider (IdP)**; any number of sibling apps become **consumers** that trust it. The token boundary is deliberately narrow:

> **Identity ≠ authorization.** The IdP's JWT proves _who_ the caller is — nothing else. Each consumer app decides _whether_ that identity gets in, and _as what_, in its own `resolveUser`. The IdP token's `role` and `tokenVersion` claims are IdP-application-internal and are structurally withheld from consumers (`FederatedIdentity` carries only `subject`, `email`, `issuedAt`, `expiresAt` — type **and** runtime). Forwarding the IdP's role would be exactly the identity/authorization confusion this design forbids: an "admin" at `auth.example.com` is not an admin of your billing app.

### Architecture (prose diagram)

- **IdP** (`auth.example.com`): switches its session JWT to `jwt.algorithm: 'ES256'` (ECDSA P-256; HS256 stays the default for non-federated deployments) and publishes the **public** half of its signing key as an RFC 7517 JWKS via `createJWKSHandler` — served with `Cache-Control: public, max-age=300`. Login, logout, registration, refresh rotation, 2FA: all stay exclusively at the IdP. With `jwt.cookieDomain: '.example.com'` the session cookie is shared with every `*.example.com` sibling (the refresh and CSRF cookies deliberately stay host-scoped — consumers verify, they never rotate).
- **Consumer** (`app.example.com`): mounts `createFederatedAuthHandle` as its `hooks.server.ts` handle. Per request it verifies the shared cookie's ES256 signature against the IdP's JWKS (fetched lazily, cached ~5 min, cooldown-limited refresh on unknown `kid` — no fetch storms; fetch failures fail _closed_ with one loud log line, never a 500), then calls `resolveUser(identity, event)`. The result is `locals.user` (same locals contract as `createAuthHandle`); `null` denies. Route guard: `publicRoutes` entries pass (a string prefix or `{ path, exact: true }`, or a predicate over the decoded pathname and the event, read exactly as on the IdP handle), `/api/` gets a JSON 401, pages 302 to `loginUrl` (typically the IdP login; used verbatim — no `redirectTo`, since the IdP's `sanitizeRedirect` admits IdP-local paths only), and unauthenticated remote-function calls are default-denied on both transports (the same default-deny as the IdP handle). The consumer handle **never writes cookies** (the cookie is the IdP's — clearing it would log the user out of every sibling app), runs no CSRF gate of its own (keep SvelteKit's kernel CSRF gate on — the default; do **not** set `trustedOrigins: ['*']` on a federated consumer) and sets no security headers (your app's own policy).
- **Why ES256 only:** a federated consumer must verify _asymmetrically_. Verifying HS256 requires the signing secret — and a shared signing secret means every "consumer" can also **mint** tokens, i.e. there is no trust boundary left. The consumer pins `alg: ES256` (plus a mandatory `kid`) before touching any key material; the IdP side pins its configured algorithm the same way (no algorithm-confusion downgrade in either direction).
- **Purpose binding:** every JWT this package mints carries a `purpose` claim, and every verifier requires it _in the primitive_ — not in each caller's claim-shape check. Session tokens (HS256 and ES256 alike) are stamped `purpose: 'session'` (exported as `SESSION_TOKEN_PURPOSE`); `verifySessionToken` **and** the consumer handle reject any token without exactly that value. The generic short-lived tokens (`createSignedToken`/`verifySignedToken` — e.g. the pending-2FA handle, `'2fa-pending'`) take a mandatory `purpose` parameter, stamped at mint and matched verbatim at verify (`purpose` is a reserved claim; a missing/empty purpose argument throws — API misuse, not a bad token). Result: two token kinds signed with the same `jwt.secret` can never be accepted for each other's purpose. **Version skew:** the claim crosses the app boundary, so upgrade the **IdP first** — a pre-purpose consumer ignores the extra claim, while an upgraded consumer rejects pre-purpose IdP tokens (fail-closed; the break heals as tokens re-mint via login/refresh after the IdP upgrade).
- **Verifier input cap:** `verifySessionToken`, `verifySignedToken` and the consumer handle reject input longer than `MAX_TOKEN_LENGTH` (8 KB — double the ~4 KB browser cookie ceiling, so a legitimate cookie-borne token can never hit it) _before any parsing_; on the consumer this also precedes any JWKS fetch. Belt-and-suspenders for verifiers applied to unbounded non-cookie input.

### Setup — IdP side

1. **One-time key setup** (a script, **never** on boot — a fresh key per process would invalidate every live session and desynchronize consumers):
   <!-- typecheck -->
   ```typescript
   import { generateES256KeyPair } from '@urbicon-ui/auth/server';
   const { privateKey, publicKey, kid } = await generateES256KeyPair();
   // privateKey → secret manager (it contains the private scalar `d`);
   // kid is the RFC 7638 thumbprint, stamped into both JWKs.
   ```
2. Config: `jwt: { algorithm: 'ES256', signingKey: privateKey, secret, cookieDomain: '.example.com' }`. `jwt.secret` stays required — package-internal short-lived tokens (pending-2FA handle etc.) deliberately remain HMAC. Misconfiguration (ES256 without a usable key, malformed `previousPublicKeys`) throws at wiring time in `createAuthDeps`/`createAuthHandle`.
3. Mount the JWKS route, e.g. `src/routes/.well-known/jwks.json/+server.ts`:
   ```typescript
   import { createJWKSHandler } from '@urbicon-ui/auth/server';
   export const { GET } = createJWKSHandler({ jwt: config.jwt });
   ```
   Exempt the route from the IdP's own guard if it falls outside your public prefixes — `publicRoutes` replaces the defaults rather than adding to them, so that reads `publicRoutes: [...DEFAULT_PUBLIC_ROUTES, '/.well-known/']`. Only public JWK members can reach the response (allow-list projection; a `d` in the config is warned about and never served).

### Setup — consumer side

<!-- typecheck -->

```typescript
// hooks.server.ts of app.example.com
import { createFederatedAuthHandle } from '@urbicon-ui/auth/server';
import { createPrismaFederatedAccountRepository } from '@urbicon-ui/auth/server/adapters/prisma';
import { prisma } from './prisma';

const federated = createPrismaFederatedAccountRepository(prisma); // throws if the model is missing

export const handle = createFederatedAuthHandle({
  jwksUrl: 'https://auth.example.com/.well-known/jwks.json', // https enforced (http: localhost only)
  cookieName: 'session', // must match the IdP's jwt.cookieName
  loginUrl: 'https://auth.example.com/auth/login',
  publicRoutes: [{ path: '/', exact: true }, '/pricing'], // exact: that pathname; a string: a prefix
  resolveUser: async (identity) => {
    // THE authorization decision of this app — identity.subject is the stable key.
    const link = await federated.findByFederatedId('https://auth.example.com', identity.subject);
    if (!link) return null; // unknown identity → no access (fail-closed)
    return prisma.user.findUnique({ where: { id: link.userId } }); // roles are THIS app's columns
  }
});
```

The `FederatedAccount` link table (`findByFederatedId` / `linkFederatedAccount` / `unlinkFederatedAccount`, unique on `(issuer, subject)`) ships as an optional repo section in both adapters — see the [Prisma Schema](#prisma-schema); the `issuer` string is _your_ stable label for the IdP (canonically its origin — the token carries no `iss` claim, the trust anchor is the one `jwksUrl` you configured). Linking is idempotent for the same user and **refuses** re-linking a pair to a different user (account-takeover primitive); the explicit path is `unlinkFederatedAccount(userId, { issuer, subject })` — **owner-scoped** (one conditional delete; returns `true` iff a link owned by `userId` was removed), so the unlink→re-link two-step cannot take over a foreign identity either. Onboarding flows (invite-based, email-match against `identity.email`, admin-approved) are the consumer's own policy in `resolveUser`. Consumers without a database can resolve users without any repo — `resolveUser` is just a function.

### Key-rotation runbook (`previousPublicKeys`)

1. Generate the next pair: `const next = await generateES256KeyPair()`.
2. On the IdP, deploy in ONE step: `signingKey: next.privateKey`, and move the **public** JWK of the retiring key into `jwt.previousPublicKeys` (it already carries its `kid`; for a hand-built entry derive it with `computeJwkThumbprint`). The JWKS now serves both keys; old sessions keep verifying, new tokens carry the new `kid`.
3. Consumers converge automatically: an unknown `kid` triggers a (cooldown-limited) JWKS refresh, so the new key propagates within about a minute — no consumer deploy.
4. After the old sessions have expired (`jwt.expiresIn`, default 7d), remove the retired entry from `previousPublicKeys`. Removal is the kill switch: tokens signed by a removed key fail verification everywhere.

### Limitations (deliberate v1 scope)

- **Revocation blindness:** consumers cannot see the IdP's `tokenVersion` bumps ("log out everywhere"), so an IdP-revoked session stays verifiable at consumers until `exp`. Bound the window with short-lived IdP access tokens (`refreshToken` rotation keeps UX intact) and/or the consumer-side `maxTokenAge` option; emergency global kill = rotate the signing key _without_ keeping the old public key.
- **Same trust domain:** cookie-based federation needs a shared parent domain (`cookieDomain`). Cross-domain SSO (redirect-based token handoff, OIDC) is out of scope — as is acting as an OAuth/OIDC provider for third parties (see [Non-goals](#non-goals)).
- **Logout is IdP-global:** the consumer never clears the shared cookie; "sign out of one app only" does not exist in this model (deny via `resolveUser` instead).
- **Sibling subdomains are full trust peers:** the shared-domain session cookie is readable and settable by every host under `cookieDomain`. A compromised sibling (`evil.example.com`) can (a) **replay** the bearer JWT it receives to any other sibling until `exp`, and (b) **set** a `.example.com` session cookie to pin a victim onto an attacker-chosen — but validly signed — session (cookie-tossing / session fixation). Put only apps you trust as peers under one `cookieDomain`, and give each sibling's CSRF cookie a `__Host-` prefix so it can't be tossed across subdomains.
- **The consumer handle runs no CSRF gate:** unlike `createAuthHandle`, `createFederatedAuthHandle` does not check request origin. SvelteKit's kernel CSRF gate covers form-encoded cross-site POSTs but **not** JSON ones (see [Known Limitations](#known-limitations--security-gaps)), so a cookie-authenticated JSON mutating endpoint on a consumer must enforce its own CSRF defense. The `trustedOrigins: ['*']` resolution from Known Limitations is **off-limits on a federated consumer** unless you build the backstop yourself: there is no `validateCsrf` behind this handle, so `['*']` would leave every cookie-authenticated form mutation of the app unprotected. A federated consumer that must expose its own header-less cross-origin endpoint (own OAuth token endpoint, webhook) first gates its cookie-authenticated mutations by calling the exported `validateCsrf(event.request, event.url)` in its own hook (sequenced before `createFederatedAuthHandle`), exempting its machine routes there. What that hook cannot give is the cookieless handling `createAuthHandle` gives `csrf.exempt`: `createFederatedAuthHandle` hydrates `locals.user` on every request and has no exemption seam, so an exempted route is CSRF-skipped but stays fully session-hydrated — it must therefore not be cookie-authorised (bearer token, secret header, PKCE only), and it still has to be listed in `publicRoutes`, or the federated guard answers 401 before the route runs. What the kernel gate still does to such a route and when its off-switch is safe: [Machine callers](#machine-callers). Only then disable the kernel gate.

## Prisma Schema

The reference schema ships in the package, at `node_modules/@urbicon-ui/auth/prisma/auth-schema.prisma` (`packages/auth/prisma/auth-schema.prisma` in this repo). Ten models: User, Invitation, PushSubscription, Notification, NotificationType, NotificationPreference, Passkey, RefreshToken (rotation; required once `config.refreshToken` is set), TwoFactorBackupCode, FederatedAccount (consumer-side federation link, optional). The User model carries the 2FA columns `totpSecret` (AES-256-GCM-encrypted), `totpEnabled`, `totpConfirmedAt`. The reference schema puts `onDelete: Cascade` on all eight dependent models, `Invitation.invitedBy` included. The delete-account handler **still** removes sent invitations by hand inside its `$transaction`, so an adapter over a schema without that cascade behaves identically; the conformance suite pins both — the hand-written half directly, the rest through `user.delete erases the dependents of every declared repository`.

**A model your client does not have drops its feature to `undefined`.** That is the design — `createPrismaRepos` wires what exists — but the absences differ in how visible they are. `passkey` makes `createPasskeyHandlers` throw at wiring; `refreshToken` makes both wiring entry points throw whenever `config.refreshToken` is set; `twoFactorBackupCode` makes the 2FA handlers answer `feature_unavailable` 400; `notification` is a type error, because the notification service requires that repo. The two that nothing else surfaces are **`pushSubscription`** (web-push delivery is skipped for every notification — the DB row and the SSE event still happen) and **`notificationPreference`** (per-user channel preferences are ignored and notifications go out on every channel the type declares). Every absent model is reported once per Prisma client at factory time. The report defaults to `console` — the same sink `config.logger ?? console` resolves to — so pass `createPrismaRepos(prisma, { logger })` when the app configures its own `config.logger`, to keep the wiring diagnostics with the rest of the auth logs. Note the dedup key is the client, not the logger: whichever call comes first wins, so wire the logger on the first one.

### Upgrading an existing database

The `Invitation` model gained three columns: `tokenHash` (`@unique`, NOT NULL),
`expiresAt` (NOT NULL) and `emailedAt`. Two of them have no default, and that is
deliberate — an invitation minted under the old rules is redeemable by anyone who
knows the address, which is the hole this closes.

**Every unused invitation becomes invalid. The admins re-invite** — which no
longer needs a mail transport, since the panel now hands back a copyable link.

Adding two NOT NULL columns to a table that already has rows does not work in one
statement, and a constant backfill collides with the unique index. Add them
nullable, fill per row, then tighten — the shape below runs on PostgreSQL as
written and translates directly to other engines:

```sql
-- 1. Unused invitations are the ones that must not survive: under the old rules
--    they are redeemable by anyone who knows the address.
DELETE FROM "Invitation" WHERE "usedAt" IS NULL;

-- 2. Add nullable, so existing (already-redeemed) rows are accepted.
ALTER TABLE "Invitation"
  ADD COLUMN "tokenHash" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "emailedAt" TIMESTAMP(3);

-- 3. Backfill the surviving history. The values are inert — these invitations
--    are spent — but `tokenHash` is UNIQUE, so a constant will not do. Anything
--    per-row and unguessable works; the id is both.
UPDATE "Invitation"
   SET "tokenHash" = 'migrated:' || "id",
       "expiresAt" = "createdAt"
 WHERE "tokenHash" IS NULL;

-- 4. Now the constraints hold.
ALTER TABLE "Invitation"
  ALTER COLUMN "tokenHash" SET NOT NULL,
  ALTER COLUMN "expiresAt" SET NOT NULL;
CREATE UNIQUE INDEX "Invitation_tokenHash_key" ON "Invitation"("tokenHash");
```

Redeemed rows are kept because the admin panel lists them (they render as
`Registered`); their backfilled `expiresAt` sits in the past and their
`tokenHash` matches no real token, so neither is redeemable.

## Adapter Authoring Guide

Persistence is behind a repository interface (`Repositories` in `packages/auth/src/lib/server/adapters/types.ts`). The auth core never talks to a database directly — it talks to `repos.user`, `repos.refreshToken`, etc. This section is the contract for writing your own adapter.

### What we ship, and the strategy

| Adapter               | Import                                                                           | Use                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Prisma**            | `@urbicon-ui/auth/server/adapters/prisma` (`createPrismaRepos`)                  | Production reference. Copy the models from the shipped `prisma/auth-schema.prisma`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| **In-memory**         | `@urbicon-ui/auth/server/adapters/in-memory` (`createInMemoryRepos`)             | Dev/test only — heap Maps, single-process, wiped on restart. The five-minute quickstart and the test fixture. `createInMemoryRepos()` is a fresh `createInMemoryStore()` with every repository built on it; take a piece of it — say the refresh-token repository beside a user store of your own — by building that factory on a store handle (`createInMemoryRefreshTokenRepository(createInMemoryStore())`). Repositories on one store share its rows, and `user.delete` erases a user's dependents from every table of that store. The store carries the role type — `createInMemoryStore<'ADMIN' \| 'USER'>()` — and every factory infers it from the handle; a role-typed factory on an untyped store is a type error. |
| **Conformance suite** | `@urbicon-ui/auth/server/adapters/conformance` (`describeRepositoryConformance`) | Not an adapter — the executable contract every adapter validates itself against. Wired to vitest; under another runner import `…/conformance-core` and pass `{ runner: { describe, it, expect } }`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

We deliberately **do not** ship one official adapter per ORM (Drizzle, Kysely, …). Each interface change would then have to be maintained × N adapters. Instead the interface **is** the contract and the conformance suite makes a third-party adapter _provably_ safe rather than hopefully-safe. A Drizzle worked example is below; ship it in your own app, validate it with the suite.

### The contract: what every adapter MUST guarantee

The interface JSDoc (`types.ts`) is authoritative; these are the invariants that are easy to get wrong. **Getting any of these wrong is a security bug**, not a style nit — a non-atomic token claim double-spends a single-use reset link; an unscoped delete lets one user silence another's security notifications.

| Operation                                                                                | Guarantee                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `refreshToken.revoke(id)`                                                                | Compare-and-set: flip `revokedAt` null→now **only if still live**; return `true` iff this call won (`count === 1`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Rotation race-safety — two concurrent rotations must yield exactly one live successor.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `refreshToken.revokeFamilyForUser(userId, family)`                                       | Revoke the family in one write **scoped to `userId`** (`UPDATE … WHERE family = ? AND userId = ?`); return `true` iff a row the caller owns was revoked, else `false` (→ 404/no-op). Never revoke by `family` alone.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | IDOR — a guessed family id must not let one user sign another user out of their session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `refreshToken.listActiveByUser(userId)`                                                  | Return only live rows: `revokedAt` null **and** unexpired.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Ending all sessions of an account revokes until this lists nothing, so a revoked row reported live would have a password reset revoking for nothing. Without `refreshToken.findById` the rotation's race tolerance reads it too, and such a row would keep a "sign out everywhere" open for ten seconds.                                                                                                                                                                                                                                                                     |
| `refreshToken.findById(id)`                                                              | **Optional.** The row with this id, revoked and expired ones included, `replacedById` as stored; `null` for an unknown id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | A spent token presented inside the ten-second grace window passes as the loser of a concurrent rotation only when its successors lead to a live token, and this is how the package follows them. Without the method it can check the direct successor only: a request that arrives after its session has rotated twice within ten seconds (several tabs calling the refresh endpoint) is then refused, its cookies and the session left alone. An API or refresh call gets `401`, a page navigation the redirect to the login page, and the next request is signed in again. |
| `user.consumeResetToken` / `consumeVerificationToken`                                    | Single conditional write that clears the token; return the user only on the winning claim, else `null`. Purge an expired token's hash. **A `null` stored expiry reads as _no deadline_** in both shipped adapters — write the expiry the setter handed you, or that token stays claimable forever.                                                                                                                                                                                                                                                                                                                                                                                                             | One reset/verify link → one use; no double-spend under concurrency.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `user.consumeEmailChangeToken`                                                           | Single conditional write that swaps `email`←`pendingEmail` and sets `emailVerified`, clearing the pending fields — only if the token matches, is unexpired, **and** the target address is still free. A collision with another account is a **failed claim** (`null`), never a duplicate email. Purge an expired token's artifacts.                                                                                                                                                                                                                                                                                                                                                                            | One email-change link → one use; respects `email` uniqueness under concurrency.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `invitation.findByTokenHash(hash)`                                                       | Look up by SHA-256 of the token. Returns used and expired rows too — the handler tells the three cases apart.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | This is the registration gate; knowing an address is not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `invitation.markEmailed(id, at)`                                                         | Record that the invite mail went out. No-op for a missing id.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | `emailedAt` is what allows `autoVerifyInvited` to skip verification.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `invitation.markUsedIfUnused(id)`                                                        | CAS: flip `usedAt` null→now; `true` iff this call won.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | One invitation → one registration.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `backupCode.consumeIfUnused(userId, hash)`                                               | Single conditional write scoped to `userId` that flips an unused code to used; `true` iff this call won. Never `SELECT` then `UPDATE`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | One backup code → one redemption; no cross-user redemption (IDOR).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `user.incrementTokenVersion`                                                             | Atomic `increment`, never read-modify-write.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Parallel "log out everywhere" must not lose an increment.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `user.findByResetToken(hash)`                                                            | **Optional.** The owner of a live reset token, as a read: the token stays claimable; `null` for an unknown, consumed or expired one.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `findResetTokenEmail` calls it so that the reset page can name the account. Without the method that function throws; nothing else needs it.                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `user.updatePasswordIfCurrent(id, expectedHash, hash)`                                   | **Optional.** CAS: store the new hash only while the stored one still equals `expectedHash`; `true` iff this call wrote it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The password change and the login's hash upgrade write a hash derived from a password verified a moment earlier; a reset in between must win. Without the method the package re-reads the account right before `updatePassword`, which leaves a window of one round trip.                                                                                                                                                                                                                                                                                                    |
| `user.findById` / `findByEmail`                                                          | A copy that neither a later write nor a later read changes, with `tokenVersion`, `passwordHash`, `totpEnabled`, `totpSecret`, `passwordResetToken` and `emailChangeToken` as stored, the same by either lookup. An ORM session that keeps one instance per row and refreshes it needs a copy here.                                                                                                                                                                                                                                                                                                                                                                                                             | The handlers compare the account they read with the account as it is now, and an object that follows the store always matches. A pending address change and an outstanding reset link are found on that row too; a column left out of the mapping keeps its link alive.                                                                                                                                                                                                                                                                                                      |
| `user.findById`, `refreshToken.findById` / `findByHash` / `listActiveByUser`             | See every write that has finished: read from the primary, never from a replica that may lag.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | They decide whether a new password has overtaken a sign-in and whether a session is still alive. A stale answer keeps an ended session going, or logs tokens as live that are revoked.                                                                                                                                                                                                                                                                                                                                                                                       |
| `user.recordFailedLogin(id, lock?)`                                                      | Atomic `increment`; read the new count from the write. The threshold and the lock instant arrive **as values** (`lock.maxAttempts`, `lock.lockedUntil`, resolved by the login handler): compare against the one, store the other verbatim — never a threshold or duration of your own; `lockedUntil` is stored at least to the second, and the suite tolerates rounding under one second. Set the lock with a write **guarded** on the DB-side count (`failedLoginAttempts >= lock.maxAttempts`), not the value just read. Stamp the attempt's time, and hand it back as `lastFailedAt` from `getFailedLoginAttempts`. A store that cannot keep that column returns `null` there — never a stand-in timestamp. | Lockout must not under-count under credential stuffing, nor set the lock from a stale count. Time arithmetic lives in one place: an adapter with numbers of its own silently overrides the configured policy (the suite hands in values the defaults cannot reproduce). `lastFailedAt` is what dates the count: `null` costs the decay (counters then only fall on a successful sign-in, the pre-decay behaviour), a stand-in would date an old count as current and hand out a fresh set of attempts.                                                                       |
| `user.resetFailedLoginsIfStale(id, cutoff)`                                              | The clear of `resetFailedLogins`, **guarded in the store**: one conditional write, `UPDATE … WHERE id = ? AND lastFailedLogin <= ?`. A row without a `lastFailedAt` matches nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The login handler decays a count it read as stale, and that write can land after other requests counted failures and set a lock; each of those re-dates the row past the cutoff. Applied unguarded, the decay becomes a way to wipe a live lockout.                                                                                                                                                                                                                                                                                                                          |
| `passkey.create`                                                                         | Throw for a `credentialId` that is stored already, whoever owns it. Never an upsert. An omitted `transports` comes back as `[]`, not `null`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | An upsert would hand the account's passkey to whoever registers that id again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `passkey.updateCounter(id, n)`                                                           | CAS: bump only if stored `< n`; `false` if nothing advanced. `n === 0` → counterless, touch `lastUsedAt` only.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Cloned-authenticator detection.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `notification.markAsRead`/`delete`, `pushSubscription.delete`, `passkey.delete`/`rename` | Scope every mutation to the owner `userId`. A non-owner call must not mutate (no-op **or** throw both fine).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | IDOR — knowing an id/endpoint must not let an attacker touch another user's row.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `pushSubscription.create`                                                                | Upsert-by-`endpoint`: a row with the same endpoint is updated in place. Reassigning it to a _different_ user is **key-gated**: only when the submitted keys equal the stored ones (constant-time on the decoded bytes) — otherwise return `'rejected'` without writing. Never fail on the unique endpoint.                                                                                                                                                                                                                                                                                                                                                                                                     | Re-enabling push re-sends the browser's _existing_ subscription (the duplicate POST is the normal case); key possession is what separates the legitimate user switch from an endpoint-URL takeover.                                                                                                                                                                                                                                                                                                                                                                          |
| `user.delete`                                                                            | Hard-delete plus dependents: rely on `onDelete: Cascade` for passkeys/tokens/notifications/subscriptions/preferences/backup-codes/federated-links, and delete the invitations the user **sent** by hand as well (portable for a schema whose `invitedBy` FK has no cascade), ideally in one transaction. Conformance pins every dependent whose repository you declare — removed, not merely revoked.                                                                                                                                                                                                                                                                                                          | GDPR erasure must not leave orphans; the sent-invitations half is the part every adapter writes itself.                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

The CAS/claim operations are why the interface returns `Promise<boolean>` (or the claimed entity) rather than `void`: the business logic in the core (`rotateRefreshToken`, the register/reset/verify handlers) reads that return value to detect a lost race. Implement each as a **single conditional statement** (`UPDATE … WHERE <still-claimable> RETURNING …`), never `SELECT` then `UPDATE` across an `await` — that gap is the race.

#### Ids: opaque strings, and a miss is never an error

The package never generates or parses an id. It stores what your adapter returned and hands it back verbatim, so any id scheme works — `uuid`, cuid2, ULID, or an integer key rendered as a string. The shipped schema writes `String @id @default(uuid())`, which Prisma maps to `text`; **you may map ids to a native type instead** (`String @id @default(uuid()) @db.Uuid`), and you do not need to change the interface for it, because `id: string` describes the wire value, not the column.

One limit on the shipped Prisma adapter specifically: it passes ids through as the strings the interface gives it, so the column has to be string-shaped (`text`, `uuid`, `citext`). A numeric key needs an adapter that converts at the boundary — the interface still fits (render the number as a string), the shipped adapter does not do the conversion for you.

What a native id type does change is what happens to a value that does not fit it. Ids arrive from outside — a URL segment, a request body — and a `uuid` or `bigint` column rejects an unparsable value with SQLSTATE 22P02 rather than simply matching nothing, on **reads** as much as on writes:

```sql
SELECT … WHERE id = 'not-an-id'   -- text: 0 rows · uuid: ERROR 22P02
```

So the contract has two rules about misses, and both are pinned by the conformance suite:

1. **An id your store cannot represent behaves exactly like an id that is absent** — return `null`, return `false`, no-op. Never throw. Catch that one error on that one argument and turn it into the miss; every other database error must keep propagating. The shipped Prisma adapter does this for you (`idSafeClient` in `adapters/prisma.ts`).
2. **A scoped mutation that matches no row is a no-op, not a throw.** "Not yours" and "not there" are the same answer. In Prisma terms: `updateMany`/`deleteMany`, whose zero-match result is a count, not the `P2025` that `update`/`delete` raise.

Both exist because a miss is a normal answer, and only a throw is not. What the route does with it varies — the session revoke answers `404` (it gets a boolean back), while the notification, passkey and invitation delete routes are deliberately idempotent and answer `200` whether or not a row matched — but an adapter that throws turns every one of them into a `500`, so a malformed id becomes a way to fail those endpoints on demand.

The passkey **rename** route also answers `404` (`passkey_not_found`) for a row that is absent or is not the caller's. What separates it from the deletes above is not that it refuses — the session revoke refuses too — but where its answer comes from: the revoke is handed a boolean by its repository, while `rename` returns `void`, so this route reads the row itself before writing rather than inferring the outcome from a call that cannot report one. A `200` on a rename that did not happen would leave the panel showing a name the store does not hold; a delete's no-op has no such reading, because dropping the row is what the client does either way. The repository's own owner scope is still required: it is the second gate, and the only one a consumer route calling `rename` directly has.

Three further cross-cutting conventions round the contract off. **Owner-first parameters:** every owner-scoped mutation takes `(userId, id, …)` — `markAsRead(userId, id)`, `passkey.delete(userId, credentialId)`, `pushSubscription.delete(userId, endpoint)`, `backupCode.consumeIfUnused(userId, codeHash)`. With two plain strings a swapped call still compiles, so the single fixed order is what keeps a swap greppable. **Pre-normalized emails:** every email reaching a repository (lookups and create data) was already trimmed + lowercased by the package's validation — match and store verbatim, never re-normalize. **Feature tiers:** `UserRepository` is sectioned by feature (core · email verification · password reset · email change · TOTP); an adapter for an app that will never mount a feature may stub that section with throwing methods, since nothing calls a section whose feature is not wired (a pending link is voided only where the row shows one) — the shipped adapters implement everything (see the section comments in `adapters/types.ts`).

### Structural boundary — the `XLike` pattern

`createPrismaRepos<AppRole>(prisma)` accepts the consumer's generated client through a structural interface (`PrismaLike`). Every method returns `Promise<PrismaRow>` where `PrismaRow = any` — a single, intentional `biome-ignore lint/suspicious/noExplicitAny` at the module boundary.

`PrismaLike` lists what the adapter actually calls, so it moves when the adapter does. It now asks for `deleteMany` on `notification` and `passkey`, and no longer asks for the single-row `delete` on `notification`, `passkey` and `invitation`, nor `update` on `notification` and `passkey` — those scoped writes moved to the `…Many` operations (see the id contract above). A generated client satisfies both versions; only a hand-written stand-in needs the two new methods. It buys wider version coverage in exchange: the old calls needed Prisma's extended `WhereUniqueInput` (`update({ where: { credentialId, userId } })`, GA in 5.0), while `updateMany`/`deleteMany` take an ordinary filter.

The reason is concrete: every consumer generates its **own** row shapes from its **own** schema (extra columns, RLS-only fields, soft-delete flags). Typing `PrismaLike.user.findUnique` against our internal `User`/`Passkey` shapes would either reject the consumer's wider rows or force a per-method generic. Both leak the adapter's internal type model into the consumer signature.

Inside the adapter, each method casts the returned row to the **internal** shape via a named `mapX(row)` seam — that's where a missing column surfaces as a TypeScript error, not as a silent `any` at the call site:

```ts
// XLike — permissive at the boundary
type PrismaRow = any;
interface PrismaLike {
  user: { findUnique(args: unknown): Promise<PrismaRow> /* … */ };
  passkey: { findMany(args: unknown): Promise<PrismaRow> /* … */ };
}

// Adapter method — strict at the seam
async function listPasskeys(userId: string): Promise<Passkey[]> {
  const rows = await prisma.passkey.findMany({ where: { userId } });
  return (rows as PrismaPasskeyRow[]).map(mapPasskey); // ← typed conversion
}
```

The `mapX` seams (`mapUser`, `mapPasskey`, `mapRefreshToken`, `mapInvitation`, `mapNotification`, `mapPushSubscription`, `mapNotificationPreference`) live next to each other at the bottom of `prisma.ts`. `mapInvitation` doubles as a security projection: invitation results feed the admin HTTP response directly, so the seam is what keeps `invitedById` (and consumer extra columns) out of the wire format — the conformance suite asserts the exact field set. A new adapter follows the same shape: a structural `XLike` interface with `unknown` args + one permissive return type, narrow casts inside each method, named `mapX(row)` helpers so the conversion is testable. Don't expose generated row types to the consumer — that's what made the original adapter sprout 32 `Promise<unknown>` errors cross-package.

### Validate it: the conformance suite

Whatever you build, prove it upholds the contract by running the shared suite from a `*.test.ts`. Under any runner but vitest, import `…/adapters/conformance-core` rather than the entry below and pass `{ runner: { describe, it, expect } }` — that module imports no runner of its own. Like every server module it imports `$app/server`, which any runner but Vitest with `sveltekit()` has to map to an empty module ([Outside Vite](#outside-vite) has the preload for `bun test`). The entry below registers vitest for you:

<!-- typecheck -->

```ts
import { describeRepositoryConformance } from '@urbicon-ui/auth/server/adapters/conformance';
import { createMyAdapter } from './my-adapter';
import { freshTestDatabase } from './test-db';

describeRepositoryConformance('my-adapter', {
  role: 'USER',
  // All seven optional repos, `false` for the ones you do not implement — an
  // omitted key reads as "not implemented" and drops its checks silently.
  capabilities: {
    refreshToken: true,
    passkey: true,
    notification: true,
    pushSubscription: true,
    notificationPreference: true,
    backupCode: true, // set to false if you do not implement this
    federatedAccount: true // set to false if you do not implement this
  },
  // MUST hand back a fresh, isolated repo set per check (wipe schema / new tx).
  setup: () => createMyAdapter(freshTestDatabase())
});
```

The suite drives each atomic claim under `Promise.all` concurrency, asserts exactly one winner, and checks every ownership scope. It is exactly what the shipped Prisma and in-memory adapters run against in CI — including a negative control proving a non-atomic adapter is _rejected_, so the checks have teeth.

Read the suite title: it states how many checks ran out of how many, and names every repository you left undeclared. A check whose repository is undeclared is reported as skipped, so a short capability list is a green run that asserted less than you think — including `backupCode.consumeIfUnused`, whose single-use-under-concurrency guarantee is in the table above. `summarizeConformanceRun(harness)` returns the same numbers if you want to gate on them yourself.

### Worked example — a Drizzle adapter

The same `XLike` + `mapX` + single-statement-CAS pattern in Drizzle. The trick on every claim is `UPDATE … WHERE <still-claimable> RETURNING …` and treating "0 rows returned" as "lost the race" — Drizzle's `.returning()` gives the row count for free.

<!-- typecheck: stub drizzle-orm -->

```ts
import { and, desc, eq, gt, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import type {
  FullAuthUser,
  RefreshTokenRecord,
  RefreshTokenRepository,
  UserRepository /* … */
} from '@urbicon-ui/auth/server';

// The `mapX` seam. The row shape gets its own type and the seam takes it as a
// parameter — that is the half that does the work. Against `row: any` a
// renamed column (`row.token_hash`) type-checks silently; against
// `RefreshTokenRow` it is a `TS2551` right at the seam. The shipped Prisma
// adapter types every seam this way; `any` belongs at the db boundary, not here.
interface RefreshTokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  family: string;
  expiresAt: Date;
  revokedAt?: Date | null;
  replacedById?: string | null;
  createdAt: Date;
  userAgent?: string | null;
  ip?: string | null;
}

const mapRefreshToken = (row: RefreshTokenRow): RefreshTokenRecord => ({
  id: row.id,
  userId: row.userId,
  tokenHash: row.tokenHash,
  family: row.family,
  expiresAt: row.expiresAt,
  revokedAt: row.revokedAt ?? null,
  replacedById: row.replacedById ?? null,
  createdAt: row.createdAt,
  userAgent: row.userAgent ?? null,
  ip: row.ip ?? null
});
// Same seam against `FullAuthUser`, in your own file — declared here so this
// excerpt type-checks standalone.
declare function mapUser(row: any): FullAuthUser;

// `DrizzleLike` is the structural boundary — pass any drizzle db + your tables.
// All nine required `RefreshTokenRepository` methods are here, and the annotated
// return type is what keeps them here: leave one out and the factory is a
// `TS2741` naming it. `findById` is optional, so nothing reports its absence.
// Annotate, never assert — see the note on the user factory below.
export function createDrizzleRefreshTokenRepository(db: any, t: any): RefreshTokenRepository {
  return {
    async create(data) {
      const [row] = await db.insert(t.refreshToken).values(data).returning();
      return mapRefreshToken(row);
    },
    async findByHash(tokenHash) {
      const [row] = await db
        .select()
        .from(t.refreshToken)
        .where(eq(t.refreshToken.tokenHash, tokenHash))
        .limit(1);
      return row ? mapRefreshToken(row) : null;
    },
    async findById(id) {
      const [row] = await db
        .select()
        .from(t.refreshToken)
        .where(eq(t.refreshToken.id, id))
        .limit(1);
      return row ? mapRefreshToken(row) : null;
    },
    async revoke(id, replacedById) {
      // CAS: revoke only while still live; RETURNING gives the win/lose count.
      const won = await db
        .update(t.refreshToken)
        .set({ revokedAt: new Date(), replacedById: replacedById ?? null })
        .where(and(eq(t.refreshToken.id, id), isNull(t.refreshToken.revokedAt)))
        .returning({ id: t.refreshToken.id });
      return won.length === 1;
    },
    async revokeFamily(family) {
      await db
        .update(t.refreshToken)
        .set({ revokedAt: new Date() })
        .where(and(eq(t.refreshToken.family, family), isNull(t.refreshToken.revokedAt)));
    },
    async revokeAllForUser(userId) {
      await db
        .update(t.refreshToken)
        .set({ revokedAt: new Date() })
        .where(and(eq(t.refreshToken.userId, userId), isNull(t.refreshToken.revokedAt)));
    },
    async deleteExpired() {
      const gone = await db
        .delete(t.refreshToken)
        .where(lt(t.refreshToken.expiresAt, new Date()))
        .returning({ id: t.refreshToken.id });
      return gone.length;
    },
    async listActiveByUser(userId) {
      // Live sessions for the session list: non-revoked AND unexpired, newest
      // first. Rotation keeps one live token per family, so one row = one
      // session.
      const rows = await db
        .select()
        .from(t.refreshToken)
        .where(
          and(
            eq(t.refreshToken.userId, userId),
            isNull(t.refreshToken.revokedAt),
            gt(t.refreshToken.expiresAt, new Date())
          )
        )
        .orderBy(desc(t.refreshToken.createdAt));
      return rows.map(mapRefreshToken);
    },
    async revokeFamilyForUser(userId, family) {
      // revokeFamily plus the mandatory owner guard. Without the userId
      // predicate a guessed family id signs another user out (IDOR) — this is
      // the method the session-revoke route calls, and its boolean is what
      // becomes the 404.
      const revoked = await db
        .update(t.refreshToken)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(t.refreshToken.userId, userId),
            eq(t.refreshToken.family, family),
            isNull(t.refreshToken.revokedAt)
          )
        )
        .returning({ id: t.refreshToken.id });
      return revoked.length > 0;
    },
    async revokeOtherFamiliesForUser(userId, keepFamily) {
      // "Sign out all other sessions": everything of this user except the
      // caller's own family, in one write.
      await db
        .update(t.refreshToken)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(t.refreshToken.userId, userId),
            ne(t.refreshToken.family, keepFamily),
            isNull(t.refreshToken.revokedAt)
          )
        );
    }
  };
}

export function createDrizzleUserRepository(db: any, t: any): UserRepository {
  return {
    // … findById/findByEmail/create/setPasswordResetToken etc. as plain reads/writes …
    async consumeResetToken(tokenHash) {
      const now = new Date();
      // Single conditional claim: clear the token only if it still matches and
      // is unexpired; RETURNING tells us if *this* call won.
      const [claimed] = await db
        .update(t.user)
        .set({ passwordResetToken: null, passwordResetTokenExpires: null })
        .where(
          and(
            eq(t.user.passwordResetToken, tokenHash),
            or(isNull(t.user.passwordResetTokenExpires), gt(t.user.passwordResetTokenExpires, now))
          )
        )
        .returning();
      if (claimed) return mapUser(claimed);
      // Lost the race or expired → purge any expired artifact, return null.
      await db
        .update(t.user)
        .set({ passwordResetToken: null, passwordResetTokenExpires: null })
        .where(
          and(eq(t.user.passwordResetToken, tokenHash), lte(t.user.passwordResetTokenExpires, now))
        );
      return null;
    },
    async incrementTokenVersion(id) {
      // Atomic increment — never read-modify-write.
      await db
        .update(t.user)
        .set({ tokenVersion: sql`${t.user.tokenVersion} + 1` })
        .where(eq(t.user.id, id));
    },
    async updatePasswordIfCurrent(id, expectedHash, passwordHash) {
      // Optional method: without it, a reset can slip in before this write.
      const stored = await db
        .update(t.user)
        .set({ passwordHash })
        .where(and(eq(t.user.id, id), eq(t.user.passwordHash, expectedHash)))
        .returning({ id: t.user.id });
      return stored.length === 1;
    }
    // … recordFailedLogin (sql increment), consumeVerificationToken (same CAS shape) …

    // The assertion is what lets this excerpt stop at 2 of the 21 required methods, and
    // it switches off exactly the check the refresh-token factory above gets
    // from its return type — without the `as`: `TS2740`, 19 missing. Do not
    // carry it into your own file: `createAuthHandle` calls `user.findById` on
    // every authenticated request, so a method you never wrote fails per
    // request rather than at startup. Annotate the return type instead and let
    // the compiler enumerate what is left to write.
  } as UserRepository;
}

// invitation.markUsedIfUnused and passkey.updateCounter follow the identical
// "UPDATE … WHERE <claimable> RETURNING {id}; return rows.length === 1" shape.
```

Wire the per-repo factories into one `Repositories` object (mirroring `createPrismaRepos`), point `describeRepositoryConformance` at it, and you have a _proven_ adapter. `drizzle-orm` stays a `peerDependency`/optional in your app — never a runtime dependency of this package.

## Tests

Unit tests (Vitest, next to the modules they cover) + the E2E flow (`e2e/auth.spec.ts`). Run with:

```bash
bun --filter='@urbicon-ui/auth' run test   # unit
bun run test:e2e                           # Playwright (from the repo root)
```

**Covered:** crypto primitives (JWT, HMAC, PBKDF2, CBOR, WebAuthn parsing, TOTP/HOTP against RFC 6238/4226 vectors, AES-256-GCM secret encrypt/decrypt), CSRF, rate-limiter, session cookies, validation, notification registry/SSE/push, login handler (incl. 2FA gate), account-management and session-listing handlers, 2FA flow (setup/enable/disable/verify, backup-code single-use, pending-2FA token), E2E core flow (register → protected → logout → refresh rotation → reuse detection). **Adapter conformance** (`adapters/conformance.ts`): the atomic claim/scope guarantees run against the in-memory adapter **and** the Prisma adapter (via a faithful in-memory `PrismaLike` fake) — this is the first real test coverage for `adapters/prisma.ts` — plus a negative control that demonstrably fails a non-atomic adapter. The release history (v0.8.1 – v0.11.0) covers every hardening-1.0 milestone — details in the changelog.

**Still open:** end-to-end attestation/assertion with a real authenticator; conformance against a _real_ database engine (the Prisma path is currently covered via the `PrismaLike` fake, not against a running Postgres).

## Error Contract

Every handler (and the `createAuthHandle` gates) answers errors with one JSON shape: `{ error: string, code: AuthErrorCode, … }` — `error` is human-readable English prose, `code` the stable machine value from the append-only `AUTH_ERROR_CODES` set (never repurposed, only extended). **The status is a property of the code**: one code answers under exactly one HTTP status, everywhere it is sent, so `code` and status can never disagree between two handlers. The 400/401 boundary is one rule: **401 means the request was an attempt to authenticate and the credential it carried was missing or refused**, and everything else about a request answers 400 — a payload the server cannot read, a request that does not match the server's state, and a wrong secret on a request that authenticates nobody. Being signed in is not itself the test. What counts as _the credential it carried_ is worth stating, because two server-issued cookies answer differently: a refresh token **is** the credential — the request offers it and asks for a session in exchange — so `missing_refresh_token` and `invalid_refresh_token` are both 401, while the pending-2FA cookie is only a handle naming which challenge is open (the credential is the code in the body), so `no_2fa_challenge` and `two_factor_challenge_expired` are 400 on the same _unauthenticated_ endpoint. One seam follows from that: a signature check cannot be told from an expiry check here, so a forged pending cookie answers 400 where a forged refresh token answers 401 — both refused, different class. Where one name would have had to straddle that boundary there are two names: `invalid_code` (2FA sign-in, 401) beside `two_factor_setup_code_invalid` (2FA enrolment, 400), and `passkey_verification_failed` (passkey sign-in, 401) beside `passkey_registration_verification_failed` (passkey enrolment, 400). Statuses outside that pair follow their own HTTP meaning and the rule does not reach them — 403 when an authenticated caller is refused the action, a failed re-auth gate (`current_password_incorrect`) included. Validation failures additionally carry the full field list as `errors`, and the first field message replaces the generic prose. Rate limits answer `429 rate_limited` with a `Retry-After` header, while the per-user cap on concurrent SSE streams answers `429 connection_limit` — a separate code because backoff never clears a connection cap, so a client that treats the two alike retries forever. `<NotificationListener>` reads the stream off `fetch`, so it sees the code: it reports the refusal through `onRefused(code, status)` and does not reconnect on a 4xx (anything reading the log or metrics by `code` tells the two apart the same way). The CSRF gate answers `403 csrf_failed`; the SSE-stream refusals are JSON as of v6.17.0. The push-subscription writes distinguish `push_endpoint_conflict` (endpoint owned by another account — permanent) from `push_subscription_limit` (per-user device cap). The one deliberate exception: `createMeHandler` answers `401 { user: null }` — that is the session-status contract of the client store, not an error report. Every refusal also carries `Cache-Control: no-store`, set by `authError` itself rather than passed at the call site, so a `404 session_not_found` — a status a cache may hold on its own — cannot be replayed to anyone else; `Retry-After` on a `429` rides alongside it.

Localized clients map `code` via `errorMessageFromCode(code, t, error)` (exported from the package root): known code → locale bundle, unknown code or missing translation → the server prose, neither → `undefined` for the caller's own fallback. `validation_error` deliberately prefers the field-level server prose. The pre-built components do this everywhere via their shared `errorTextFromBody` helper. One code is client-synthesized rather than served: `network_error` (the request never reached the server — offline, DNS, CORS), produced by the stores and mapped to `auth.errors.networkError` like any other code.

**The code→locale-key table is bound to the union.** `AUTH_ERROR_MESSAGE_KEYS` (`i18n/error-keys.ts`) is `satisfies Record<AuthErrorCode | 'network_error', …>`, so a new server code that nobody keys is a compile error rather than an English sentence on a localized page; `null` marks the two push codes, whose copy `<PushPermissionPrompt>` owns (`notifications.push.errorConflict` / `errorLimit`). The English `error` prose is **read out of the `en` bundle through that same table** — there is one English text per code, not one for i18n consumers and another for the rest.

**Passkey ceremonies answer uniformly, with one exception.** The failure paths return the bare `passkey_verification_failed` with no prose override: none of those causes is actionable by the end user, and one of them — the sign-counter regression — is a possible-cloned-authenticator signal that must not be readable in a page. The exception is a passkey the server does not hold — deleted from another device while the browser keeps offering it: that answers `passkey_credential_deleted` (401, like every other refused sign-in credential), because a retry presents the same passkey again and the sentence has to name the way out (sign in another way, then set it up again). Every outcome, those two included, is told apart server-side: `config.hooks.onLoginFailed(email, reason)` receives a distinct reason per outcome (`challenge_missing`, `unknown_credential`, `user_handle_mismatch`, `credential_deleted`, `counter_regression`, `user_not_found`, `invalid_assertion`, `credentials_changed`), and `config.logger` receives the WebAuthn detail on the paths a reason cannot carry. A passkey that confirms adding another one is judged by the same checks but signs nobody in, so every refusal there is the one `403 passkey_confirmation_failed`, with its cause in `config.logger` and no `onLoginFailed`.

## Known Limitations & Security Gaps

The auth core is **stable** — all initial hardening items are closed; the self-service surfaces added in v5.x (account management, session listing, TOTP 2FA) are initially marked **`beta`**. The complete fix history lives in the monorepo changelog; relevant versions per area are referenced in the feature-matrix tables of the [package README](../README.md).

### 🛡️ Defense-in-Depth (planned)

- **Monitoring recommendations** — for production deployments, track latency/error rate on the auth handlers; no package code needed, only a doc reference in the consumer app.

### Account Enumeration & Timing

The package avoids revealing whether an account exists, via either response content **or** timing, with the exceptions listed below:

- **Login** — an unknown email goes through the same PBKDF2 verify as a wrong password (against a discarded dummy hash with the configured work factor) before returning `401`. There is no measurable "user does not exist" shortcut.
- **Forgot password** — always responds with `{ success: true }`; the token write + email send run decoupled from the response (fire-and-forget), so the response time doesn't reveal whether the account exists. Since a failure then no longer surfaces as an HTTP status, it is reported via `config.hooks.onPasswordResetFailed` (+ `config.logger.error`) — hook it into your own error tracker so a broken mail transport doesn't silently lock users out of recovery. **Serverless/edge note:** runtimes that freeze the worker after the response is sent can cut off the downstream work (and its logging/the hook) — a queue-backed email transport makes that less likely there, but the token write and the hand-over to the queue run after the response too.
- **Register** — gated on **possession of the invitation token**, and on nothing else. Without a valid token every email returns the same `403 "invitation required"`, registered or not. The more precise `403`/`409` messages are visible only to someone holding a valid unused token, which is admin-minted and not guessable — not a usable enumeration vector, and the clear messages help the legitimately invited person. The token also names its invitee: registering with a different address is refused, so a leaked link cannot be redeemed onto an attacker-chosen account.

Three answers do tell, to someone who asks address by address and stays under the rate limits:

- **WebAuthn auth options** — with the email of an account that has passkeys, `allowCredentials` lists their ids and the transports stored with them, so it also tells a USB or NFC key from a phone or a laptop; for every other email it is empty. A security key that keeps no resident credential cannot sign without the list. `<LoginPage>` sends the email once it is filled in.
- **Lockout** — only an account can be locked, so enough wrong passwords end in `423` for an address that has one and stay `401` for one that has none. `lockout: null` closes this and gives up the lockout.
- **A hash with other work than configured** — an unknown email costs one check at today's `pbkdf2Iterations`. A hash with fewer iterations, or a bcrypt one, takes a different time until its owner has signed in once and it is replaced. One with more is not replaced at sign-in: after you lower the setting, older accounts answer more slowly until they get a new password.

### Rate-Limiting, Lockout & Route Scope (deliberate trade-offs)

- **Lockout DoS** — the login rate-limit is **per-IP**, the lockout is **account-based**. An attacker with many IPs (IPv6 rotation, proxy pool) can thereby deliberately lock out someone else's account without tripping their own IP rate-limit. This is the classic lockout trade-off (brute-force protection vs. DoS). If you don't want that, set `lockout: null` (then the per-IP rate-limit alone protects) — but the default deliberately leaves the lockout on, because brute-force protection is the more important risk for most apps. For visibility, consider adding your own monitoring on `lockedUntil` writes.
- **The login limiter brakes failures, not cost** — a correct password refunds the slot its request took, so successful sign-ins from one address are not limited at all, and each of them costs a PBKDF2 run (~38 ms at the default work factor) plus a session establish. An attacker needs one account of their own for that, no one else's password; credential stuffing with a high hit rate reads the same way, every valid pair being a free session. Deliberately not capped here: a per-IP counter has never stopped a distributed cost attack, and one account hammering from one address is what an edge rate-limit (reverse proxy, WAF) is for — so a second per-IP counter that successes do not refund would be surface without protection. If the cost matters to you, brake at the edge; do not lower `password.pbkdf2Iterations` for it.
- **At the defaults the limiter answers before the lockout does** — both thresholds are five, and the per-IP limiter runs at the top of the handler, before the account is looked up. Six wrong passwords from one address are answered `401 ×5, 429`: the fifth failure did set `lockedUntil`, but that address never sees the `423`. The same six attempts from six addresses are answered `401 ×5, 423`. The two brakes therefore divide the work by _who_ is attacking: the limiter is per IP and stops a single source, the lockout is per account and stops the distributed attempt the limiter cannot see — which is also why it is the DoS-prone one of the pair. (Both sequences are pinned against the real handler and the in-memory adapter in `login.test.ts`.)
- **Failed attempts decay, and that sets the sustained guess rate** — an attempt stops counting once it is `lockout.decayMinutes` old (default 60), so typos on separate occasions never add up to a lock. The window is also the attacker's budget: every further failure re-dates the count, so waiting it out buys `maxAttempts` guesses per window — **5 per hour at the defaults**, against the ~4.3 per hour a stuck-at-threshold counter allows (one guess per `durationMinutes`, each re-locking the account). Shortening it multiplies that rate — 15 minutes would allow 20 per hour — and buys a user nothing an hour of quiet does not. (All three numbers are simulated against the real handler on a 12-hour clock in `login.test.ts`, not derived on paper.) `decayMinutes: 0` is **refused when the login handler is created**: a zero window resets the counter before every increment, so it would read as "no decay" and act as "no lockout" — run without a lockout via `lockout: null` instead. The decay needs `lastFailedAt` from `getFailedLoginAttempts`: an adapter that returns `null` there gets no decay, never a lost lockout. Its reset is `resetFailedLoginsIfStale`, guarded in the store on that same timestamp: a reset that lands after other requests have counted failures and set a lock matches nothing, so it cannot end that lock — the conformance suite fails an adapter that applies it unguarded.
- **The lockout bounds what follows a burst, not the burst** — the counter is read, then written, once per request, so requests that arrive together all pass the lock check before any of them has been counted: a simultaneous burst reaches the password check in full, with or without the decay window (pinned at twelve in `login.test.ts`, measured unchanged at fifty). That is what the per-IP `rateLimit.login` is for; the lockout limits the _next_ attempts.
- **2FA verify rate-limit is per-IP, not per-account** — the public `/2fa/verify` endpoint is limited per-IP like login (`rateLimit.twoFactor`, strict default), not per-account — consistent with the package philosophy (account-level limits are themselves DoS-prone and opt-in). A distributed-IP attack would additionally need the victim's password (to set the pending-2FA cookie); with a ±1 window (10⁶ codes) + ~5-min TTL this remains practically hopeless. A per-account limiter is a deliberate later option.
- **The UV bit is self-asserted, not attested** — `attestation: 'none'` is hard-wired in the generated registration options, so the relying party never receives an authenticator certificate. `requireUserVerification` therefore verifies that the _credential itself signed_ a UV flag, not that a genuine authenticator model performed a genuine PIN or biometric check; software or a modified authenticator can set the bit. It still moves the practical threat model — a stolen hardware key that demands its PIN is no longer a one-tap login — which is why passkey logins skip the TOTP gate only under enforced UV. Read the guarantee as "the credential claims user verification", not as a proof of it. Attestation-based authenticator allow-listing is out of v1 scope.
- **TOTP replay within the same time window** — v1 relies solely on the strict verify rate-limit. A stored `lastUsedStep` that prevents re-redeeming the same code within its validity (±1 period) is noted as a later hardening.
- **`publicRoutes` replaces the defaults, and a string entry is a prefix** — passing the option drops the built-in list rather than adding to it. That list is exported as `DEFAULT_PUBLIC_ROUTES` (read it there; it is not transcribed here), and `'/api/auth/'` is in it — so an override that omits it guards the app's own sign-in: an unauthenticated `POST /api/auth/login` gets `401 not_authenticated` instead of a session. Spread the constant to extend — `publicRoutes: [...DEFAULT_PUBLIC_ROUTES, '/pricing']` — and replace wholesale only for a handle scoped to routes that mount no auth endpoints of their own. A string matches with `startsWith`: `'/api/auth/'` makes **all** subroutes below it public, `'/pricing'` also publishes `/pricing-admin` and `/pricing/internal`, and `'/'` makes the **entire app** public — the obvious spelling of "my landing page is public" turns the guard off completely, and the handle warns about it at construction. One pathname alone is the object form, `{ path: '/', exact: true }`: the landing page, and nothing under it. A list held in a variable first (`const routes = [...]; createAuthHandle({ publicRoutes: routes })`) needs `as const` or the annotation `PublicRoute[]` — TypeScript otherwise widens `exact: true` to `boolean` and the assignment is a type error; an inline list needs nothing. The same two forms apply to `createFederatedAuthHandle`. Keep the list narrow, and don't place protectable app routes below a public prefix. An app that is public except for one area passes a predicate instead — with the protected routes in a route group, `publicRoutes: (_, event) => !event.route.id?.includes('/(admin)')`, which holds under `paths.base`, a `reroute` hook and a parameter prefix where a test on the pathname does not — under which only a literal `true` makes a route public, and which draws no warning: [Public by default, one protected area](#public-by-default-one-protected-area).
- **Remote functions are guarded by `event.isRemoteRequest` (+ a `/remote` POST check), not `publicRoutes`.** For SvelteKit Remote Functions (`kit.experimental.remoteFunctions`) the pathname the guard sees is **client-controlled**, via either of two transports: **(1)** the `/_app/remote/…` calls (`query` / `command` / JS-enhanced `form`) — SvelteKit overwrites `event.url.pathname` from the `x-sveltekit-pathname` header _before_ the `handle` hook runs; a plain `query` is even a **GET** (payload in `?payload=`), so the kernel's non-`GET` cross-site block doesn't catch it either; and **(2)** the no-JS `<form action="?/remote=…">` fallback — dispatched through the page pipeline from the `/remote` search param, decoupled from the pathname, with `event.isRemoteRequest` left **`false`**. Either way a spoofed (or genuinely) public route such as `/auth/login` would let an unauthenticated remote call run without a session and leak every reachable row. `createAuthHandle` **default-denies** (`401`) both: keyed on the unspoofable `event.isRemoteRequest`, and — for the fallback — a `POST` carrying a truthy `/remote` action param (mirroring SvelteKit's own dispatch gate; a normal action named `remote` serializes to an empty `?/remote` and is correctly left to the path guard). Set `allowUnauthenticatedRemote: true` **only** if you deliberately expose public remote functions — you then own their authorization (check `event.locals.user` inside each). **Defense-in-depth:** even with the guard active, prefer an explicit `event.locals.user` (+ per-user ownership) check inside each remote function rather than relying on the handle alone — the guard is a backstop, not a substitute for per-function authorization.
- **SvelteKit's built-in CSRF check is a separate gate that runs _before_ this package's check.** SvelteKit's request kernel performs its own Origin-CSRF check _before_ the `handle` hook runs (`@sveltejs/kit` → `src/runtime/server/respond.js`), so `csrf.exempt` cannot reach it: a cross-origin, form-encoded `POST` — an OAuth 2.1 token endpoint, a third-party webhook — is answered `403 "Cross-site POST form submissions are forbidden"` before your hook (and therefore this package's `validateCsrf`) ever runs. It fires on form content types and on requests with no `Content-Type`, cannot be disabled per route from a hook, admits no header-less caller through `trustedOrigins`, and is **skipped under `vite dev`, never in a build**, so the 403 typically first surfaces _after deploy_, never in local development. Which callers it stops, the build-time off-switch (`csrf: { trustedOrigins: ['*'] }` on the `sveltekit()` plugin) and the two conditions under which disabling it is safe: [Machine callers](#machine-callers). The exemption from _this_ package's gate is `csrf.exempt` on `createAuthHandle` — never a route mounted around the hook.
- **SSE presence is process-local** — `createSSEManager` registers connections in this process only; there is no cross-instance seam. On multi-instance/serverless deployments, `isOnline` false-negatives make `send()` skip the live SSE event for users connected to another instance and fall back to push (delivery still happens, via the heavier channel, provided a push subscription exists), and `recipients: 'online'` broadcasts only reach the users connected to the instance running `send()`. Treat the notification system as single-instance until a shared presence backend exists — the same class of assumption as the in-memory rate-limit store.
- **In-memory adapter grows unbounded** — `createInMemoryRepos` doesn't clean up notifications/push subscriptions and doesn't call `deleteExpired` for refresh tokens automatically. `user.delete` is not one of these: every repository built on one `createInMemoryStore()` shares its tables, and the delete removes a user's dependent rows from all of them, the same end state the Prisma adapter gets from `onDelete: Cascade` — both are pinned by the conformance suite. This is fine for the declared dev/test scope; for long-lived processes use a persistent adapter.
- **What an authenticated write is limited for, and what it is deliberately not limited for** — the package's limiters guard three things: **state growth** (a write that can create or reassign rows), **secret verification** (a write that checks a secret the session does not itself hold — the current password on a hijacked session, a refresh token, a pending-2FA code — and is therefore a guessing target) and **third-party cost** (a write that sends a mail or a push). Three they deliberately leave alone: a write that only changes or removes rows the caller already owns, which is bounded by what the caller owns; a read; and anything behind the consumer's **`authorize` gate**, which outranks the three guarded clauses — a write may create rows and send mail and still carry no limit here, because behind a gate this package does not define, who may do it and how often is the consumer's policy. The request rate of an authenticated caller is not this package's brake — that is the edge's, the same line the login limiter already draws above ("brakes failures, not cost"). A list of the limits that exist is therefore not a list of what is covered, so the table below is both halves at once. The unauthenticated per-IP flows — login, register, the token flows, `/2fa/verify`, passkey authentication — are not in it; their keys and numbers are the table under [Stage 1 — Quickstart (dev)](#stage-1--quickstart-dev).

| Authenticated write                                                                                                                                                                                                       | Limit                                    | Key     | Clause                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ------- | ------------------------------------------------------------------------------------------------- |
| `createChangePasswordHandler` `POST`                                                                                                                                                                                      | `rateLimit.changePassword`, 5 / 15 min   | IP      | secret verification                                                                               |
| `createChangeEmailHandler` `POST`                                                                                                                                                                                         | `rateLimit.changeEmail`, 5 / 15 min      | IP      | secret verification, third-party cost                                                             |
| `createDeleteAccountHandler` `POST`                                                                                                                                                                                       | `rateLimit.deleteAccount`, 5 / 15 min    | IP      | secret verification                                                                               |
| `createTwoFactorHandlers` `disable`                                                                                                                                                                                       | `rateLimit.twoFactorDisable`, 5 / 15 min | IP      | secret verification                                                                               |
| `createTwoFactorHandlers` `enable`                                                                                                                                                                                        | `rateLimit.twoFactorEnable`, 5 / 15 min  | user id | secret verification (the password; the code is checked before it and not counted)                 |
| `createRefreshHandler` `POST`                                                                                                                                                                                             | `rateLimit.refresh`, 30 / min            | IP      | secret verification                                                                               |
| `createPasskeyHandlers` `registrationOptions` with `currentPassword` or `credential`                                                                                                                                      | `rateLimit.passkeyConfirm`, 5 / 15 min   | user id | secret verification                                                                               |
| `createPasskeyHandlers` `registrationVerify`                                                                                                                                                                              | `rateLimit.passkeyRegister`, 10 / min    | user id | state growth (the call that creates the credential row)                                           |
| `createPreferencesHandler` `PUT`                                                                                                                                                                                          | its own `rateLimit` option, 30 / min     | user id | state growth                                                                                      |
| `createPushSubscriptionHandler` `POST`                                                                                                                                                                                    | its own `rateLimit` option, 10 / min     | user id | state growth                                                                                      |
| `createPasskeyHandlers` `registrationOptions` with `confirmWith` or neither                                                                                                                                               | none                                     | —       | overwrites the caller's own challenge entry at most                                               |
| `createPushSubscriptionHandler` `DELETE`                                                                                                                                                                                  | none                                     | —       | removes a row the caller owns                                                                     |
| `createNotificationsHandlers` `read` / `readAll` / `item.DELETE`                                                                                                                                                          | none                                     | —       | changes or removes rows the caller owns                                                           |
| `createPreferencesHandler` `GET`, `createNotificationsHandlers` `list`, `createSessionsHandlers` `list`, `createPasskeyHandlers` `list`, `createMeHandler`, `createInvitationHandlers` `GET`, `createStreamHandler` `GET` | none                                     | —       | reads                                                                                             |
| `createUpdateProfileHandler` `POST`                                                                                                                                                                                       | none                                     | —       | changes the caller's own row                                                                      |
| `createSessionsHandlers` `revoke` / `revokeOthers`                                                                                                                                                                        | none                                     | —       | revokes the caller's own sessions                                                                 |
| `createLogoutHandler` `POST`                                                                                                                                                                                              | none                                     | —       | ends the caller's own session                                                                     |
| `createPasskeyHandlers` `item.PATCH` / `item.DELETE`                                                                                                                                                                      | none                                     | —       | changes or removes a row the caller owns                                                          |
| `createTwoFactorHandlers` `setup`                                                                                                                                                                                         | none                                     | —       | changes the secret on the caller's own row                                                        |
| `createInvitationHandlers` `POST`                                                                                                                                                                                         | none                                     | —       | behind the consumer's `authorize` gate (who may mint, and how many, is decided where the gate is) |
| `createInvitationHandlers` `DELETE`                                                                                                                                                                                       | none                                     | —       | behind the consumer's `authorize` gate (who may revoke is decided where the gate is)              |

What `rateLimit.passkeyRegister` bounds beside `passkeyConfirm`, and that there is no per-user credential cap, is stated once beside the number itself: `RATE_LIMIT_DEFAULTS.passkeyRegister` in `server/security-defaults.ts`.

### Production-Readiness Checklist

Before production use outside of controlled environments:

**Package setup (one-time):**

- [ ] Persistent-storage adapter for challenges, refresh tokens, and rate-limits configured (at >1 instance). Interfaces/adapters since v0.8.5 – v0.11.0.
- [ ] CSRF double-submit decided (`config.csrf = { doubleSubmit: true }`, since v0.8.4). Enable it **only when every cookie-authenticated mutation sends the `x-csrf-token` header** — i.e. all mutations go through this package's client stores/components or `csrfFetch`. SvelteKit **Remote Functions** (`command` / `form`) and native no-JS form posts send no such header (the remote transport is Kit-internal — you cannot attach one), so with those in play `doubleSubmit: true` would 403 every such mutation: keep it `false` and rely on Layer 1 — the Origin gate holds for a same-origin deployment on the default `SameSite=Lax` cookies, provided nothing in front of the app rewrites or injects the `Origin` header; remote-function mutations additionally sit behind Kit's own non-configurable strict same-origin remote gate. Layer 2's real added value is exactly that residue: an Origin-normalizing proxy/gateway combined with `cookieSameSite: 'none'` lets a cross-site request _satisfy_ the Origin check, while the token cookie stays unreadable to the attacker — if that is your deployment, don't drop Layer 2; restructure the mutating surface so it can send the header. Optionally also `useHostPrefix: true` (HTTPS-only) against subdomain cookie injection — then also set `useHostPrefix: true` in the `csrf` config of the client stores/components.
- [ ] Refresh-token rotation enabled (`config.refreshToken = { … }`, since v0.11.0) — non-breaking, recommended in production.

**Deployment:**

- [ ] HTTPS enforced (cookies are already `secure: true`; HSTS is then set automatically by `createAuthHandle`).
- [ ] **Client address behind a proxy.** The per-IP limits count by `event.getClientAddress()`, which comes from your SvelteKit adapter. With `adapter-node` behind a reverse proxy that is the proxy's address, so all visitors share one budget and a few wrong passwords lock everyone out of signing in for the window. Set `ADDRESS_HEADER`, and for `X-Forwarded-For` also `XFF_DEPTH`, the number of proxies you run: it counts from the right. Never take the leftmost entry of that header. The client writes it, and a new one per request has no limit at all.
- [ ] CSP adapted to the app (SvelteKit's `csp` option or `config.securityHeaders.csp`) — the default `frame-ancestors 'none'` blocks only framing; a complete policy is app-specific.
- [ ] Monitoring for auth-handler latency and error rate active; `hooks.onPasswordResetFailed` and `hooks.onVerificationEmailFailed` report to it, or a broken mail transport stays in the log.
- [ ] Incident runbook for a compromised JWT secret prepared (`keyId` + `previousSecrets` allows uninterrupted rotation).
- [ ] Incident runbook for `twoFactor.encryptionKey` prepared — it has **no** overlap mechanism, so a rotation locks out every TOTP user _and_ blocks their re-enrolment; a backup code — or a passkey, which is not TOTP-gated — is the way back in (see the [key-rotation runbook](#key-rotation-runbook-twofactorencryptionkey)). Keep the key backed up separately from the database, and alert on the `2fa-enable` / `2fa-verify` lines in `config.logger` — they never reach `handleError`. Alert on `2fa-rollback` too: until somebody acts on that line, its user may be unable to sign in.
- [ ] **Machine callers declared** — every cron, OAuth-token or API-key route that posts without an `Origin` header is listed in `csrf: { exempt }` on `createAuthHandle` and authenticates each request itself (it sees `locals.user === null` by design). For the form-encoded or `Content-Type`-less ones (an OAuth 2.1 token endpoint, a webhook, a body-less cron POST): `csrf: { trustedOrigins: ['*'] }` set on the `sveltekit()` plugin in `vite.config.ts` — the build-time off-switch for SvelteKit's kernel gate, which a _specific_ origin list cannot open for a header-less caller — and confirmed every cookie-authenticated mutating route still flows through the auth handle ([Machine callers](#machine-callers)). The kernel CSRF check never runs under `vite dev`, so this won't show up before a deployed build.
- [ ] If you run **`createFederatedAuthHandle`** (SSO consumer): the kernel CSRF gate stays **on** — the `trustedOrigins: ['*']` resolution above is off-limits there (no `validateCsrf` backstop behind the federated handle) unless you gate cookie-authenticated mutations yourself via the exported `validateCsrf` in your own hook (see [Federated Identity](#federated-identity-sso)).
- [ ] If you use **SvelteKit Remote Functions** (`kit.experimental.remoteFunctions`): confirmed each remote function checks `event.locals.user` (and per-user ownership) itself — the handle default-denies unauthenticated remote requests, but per-function checks are defense-in-depth. Only set `allowUnauthenticatedRemote: true` for deliberately public remote functions (see [Known Limitations](#known-limitations--security-gaps)).

**Your own tests:**

- [ ] E2E passkey flow against a real authenticator (registration + authentication) — the shipped tests cover the session core flow, the WebAuthn crypto at the parser level, and the auth-ceremony plumbing at the handler level: the challenge is bound to an opaque per-ceremony handle (HttpOnly cookie between `authentication-options` and `authentication-verify`), enabling both **discoverable/usernameless** _and_ email-first login. An end-to-end signature check against real hardware remains on the consumer side. **Your own client:** the cookie from the `authentication-options` response must be sent along with the `authentication-verify` request — `fetch`/`csrfFetch` do that same-origin automatically; the shipped `LoginPage` is already correct.

## Consumer Migration

Lifting an existing SvelteKit app onto `@urbicon-ui/auth` roughly follows the staged setup progression from [README → Getting Started](../README.md#getting-started) (Quickstart → Production → Advanced). The detailed migration order and app-specific steps (e.g. schema diffs, role mapping, replacing existing stores) belong in the respective consumer repo — not in this package.
