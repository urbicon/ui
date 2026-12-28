import type { Cookies, RequestHandler } from '@sveltejs/kit';
import type { AuthLogger } from '../../types.js';
import type { FullAuthUser, Passkey, PasskeyRepository } from '../adapters/types.js';
import { sanitizeUser } from '../auth.js';
import { isSecureDeployment } from '../cookie-policy.js';
import { endAllSessions, readIfSameGeneration } from '../credential-generation.js';
import type { AuthDeps } from '../deps.js';
import type { MailBuilder, PasskeyAddedNoticeContext } from '../email/builders.js';
import { resolveEmailSettings } from '../email/resolve.js';
import { buildPasskeyAddedNotice } from '../email/templates.js';
import { base64UrlDecode } from '../encoding.js';
import {
  notifyHook,
  parseBody,
  privateEndpoints,
  requireSessionUser,
  validationRefusal,
  verifyCurrentPassword
} from '../handlers/_shared.js';
import { authError } from '../handlers/errors.js';
import { enforceRateLimit, sharedLimiter } from '../rate-limit.js';
import { establishSession, resolveSessionMeta } from '../session.js';
import { noteStaySignedIn } from '../stay-signed-in.js';
import {
  normalizeEmail,
  readJsonBody,
  validatePasskeyNameInput,
  validatePasskeyPasswordInput
} from '../validation.js';
import { generateChallenge, resolveChallengeTimeoutSeconds } from './challenge-store.js';
import { WebAuthnError } from './errors.js';
import {
  type AuthenticationCredentialJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationCredentialJSON,
  type VerifiedAssertion,
  verifyAssertion,
  verifyRegistration,
  type WebAuthnConfig
} from './webauthn.js';

export interface PasskeyHandlerOptions {
  /**
   * Build the notice sent to the account's address once a passkey was added.
   * Receives the resolved context (`name`, `passkeyName`, `addedAt`, `locale`,
   * `appName`, `from`, `t`) and returns `{ subject, html, text }`. Defaults to a
   * localized template. Sent through `deps.email`; without a transport,
   * `hooks.onPasskeyAdded` is the place to tell the owner.
   */
  passkeyAddedEmail?: MailBuilder<PasskeyAddedNoticeContext>;
}

// One warning per `WebAuthnConfig`: it describes the config, not the call. A
// consumer who calls this factory from several route modules with one shared
// config object gets one line; distinct config literals are distinct configs
// and warn once each.
const uvTwoFactorWarned = new WeakSet<WebAuthnConfig>();

// Cookie carrying the per-ceremony challenge handle for passkey authentication.
// Discoverable ("usernameless") login can't bind the challenge to a user at
// options time — the user is unknown until the authenticator returns a
// credential — so the options handler mints a fresh opaque handle, stores the
// challenge under it, and pins the handle here; the verify handler reads it
// back to locate and consume the right challenge. Single-use + short-lived.
const WEBAUTHN_AUTH_COOKIE = 'urbicon_webauthn_auth';

// The `__Host-` prefix blocks a sibling/parent subdomain from shadowing the
// handle via cookie-tossing. It mandates Secure + Path=/ + no Domain, so a
// browser drops such a cookie over plain HTTP — use it only when the
// deployment is HTTPS (`isSecureDeployment`) and fall back to the bare name for
// non-HTTPS dev. Both handlers derive `secure` from the same predicate, so the
// set and the read always agree on the name — across all three cookie configs,
// not just `jwt`.
function webauthnAuthCookieName(secure: boolean): string {
  return secure ? `__Host-${WEBAUTHN_AUTH_COOKIE}` : WEBAUTHN_AUTH_COOKIE;
}

/**
 * The full passkey route group: the four WebAuthn ceremony endpoints plus the
 * self-service list/rename/delete set behind `<PasskeyManager>`. One bundled factory
 * (the package's multi-route convention, like `createInvitationHandlers` /
 * `createNotificationsHandlers`) over the canonical `AuthDeps` bundle; the
 * WebAuthn ceremony config rides as the second argument. Mount the groups on
 * the paths the client components call (default base `/api/auth/passkey`):
 *
 * ```ts
 * const passkey = createPasskeyHandlers(deps, webauthnConfig);
 * // …/registration-options/+server.ts    → export const POST = passkey.registrationOptions.POST;
 * // …/registration-verify/+server.ts     → export const POST = passkey.registrationVerify.POST;
 * // …/authentication-options/+server.ts  → export const POST = passkey.authenticationOptions.POST;
 * // …/authentication-verify/+server.ts   → export const POST = passkey.authenticationVerify.POST;
 * // …/list/+server.ts                    → export const GET = passkey.list.GET;
 * // …/[credentialId]/+server.ts          → export const DELETE = passkey.item.DELETE;
 * //                                        export const PATCH = passkey.item.PATCH;
 * ```
 *
 * (The static sibling routes take precedence over the `[credentialId]` param
 * route, so all six share the base path.) Requires `deps.repos.passkey` —
 * throws at wiring time when it is missing (fail-loud, not a latent 500).
 *
 * **Adding a passkey takes a confirmation**, because a passkey signs in without
 * the password and outlives a new one. `registrationOptions` returns creation
 * options against `{ currentPassword }`, or against `{ credential }`: an
 * assertion by a passkey of the same account, over the request options that
 * `{ confirmWith: 'passkey' }` returns as `confirmOptions`. Once the passkey is
 * stored, the account's address gets a notice and `hooks.onPasskeyAdded` fires.
 *
 * Every ceremony failure answers with the bare `passkey_verification_failed`
 * code and no `message` override, so the browser gets one localized sentence
 * (`auth.errors.passkeyVerificationFailed`) whatever went wrong: none of the
 * causes is actionable by the user, and one of them — the sign-counter
 * regression — is a clone warning that must not be readable in a page. What
 * separates them stays server-side: `config.hooks.onLoginFailed(email, reason)`
 * receives a distinct reason per outcome, and `deps.logger` receives the three
 * details a reason string cannot carry.
 */
export function createPasskeyHandlers<R extends string>(
  deps: AuthDeps<R>,
  webauthn: WebAuthnConfig,
  options: PasskeyHandlerOptions = {}
): {
  registrationOptions: { POST: RequestHandler };
  registrationVerify: { POST: RequestHandler };
  authenticationOptions: { POST: RequestHandler };
  authenticationVerify: { POST: RequestHandler };
  list: { GET: RequestHandler };
  item: { DELETE: RequestHandler; PATCH: RequestHandler };
} {
  const passkeyRepo = deps.repos.passkey;
  if (!passkeyRepo) {
    throw new Error(
      'createPasskeyHandlers: deps.repos.passkey is required — pass the adapter’s passkey repository.'
    );
  }

  // `authenticationVerify` establishes the session without the TOTP gate, which
  // holds only while a passkey is more than possession. Opting out of user
  // verification makes it exactly that, so with `config.twoFactor` wired the
  // pair downgrades a TOTP-enrolled user's passkey login to one factor. Warn
  // rather than throw: the opt-out is legitimate for authenticators that cannot
  // do UV, and this is the consumer's call to make.
  if (
    webauthn.requireUserVerification === false &&
    deps.config.twoFactor &&
    !uvTwoFactorWarned.has(webauthn)
  ) {
    uvTwoFactorWarned.add(webauthn);
    deps.logger.warn(
      '[auth] webauthn.requireUserVerification is explicitly false while config.twoFactor is set — passkey logins are not TOTP-gated, so a tap-only authenticator signs a TOTP-enrolled user in with a single factor. Drop the opt-out (UV is required by default) or accept it deliberately.'
    );
  }

  // Resolve the authenticated caller from the session cookie — the same path
  // the account handlers use — instead of `locals.user`: a consumer's
  // `transformUser` hook may reshape locals arbitrarily, which used to break
  // these handlers silently (`user.id === undefined` flowing into repo
  // lookups, review finding R5). Cookie resolution also re-validates
  // `tokenVersion`.
  const sessionUser = (cookies: Cookies) => requireSessionUser(deps, cookies);

  // The ceremony core is deps-free, so hand it the resolved sink here rather
  // than letting it fall back to bare `console`. Copied once at factory time:
  // every handler below shares this object, so `challengeStore` identity and
  // the ceremony config stay single.
  const ceremony: WebAuthnConfig = { ...webauthn, logger: webauthn.logger ?? deps.logger };

  return privateEndpoints({
    registrationOptions: registrationOptionsHandler(deps, ceremony, passkeyRepo, sessionUser),
    registrationVerify: registrationVerifyHandler(
      deps,
      ceremony,
      passkeyRepo,
      sessionUser,
      options.passkeyAddedEmail
    ),
    authenticationOptions: authenticationOptionsHandler(deps, ceremony, passkeyRepo),
    authenticationVerify: authenticationVerifyHandler(deps, ceremony, passkeyRepo),
    list: listHandler(passkeyRepo, sessionUser),
    item: { ...deleteHandler(passkeyRepo, sessionUser), ...renameHandler(passkeyRepo, sessionUser) }
  });
}

type SessionUserResolver<R extends string> = (
  cookies: Cookies
) => ReturnType<typeof requireSessionUser<R>>;

/**
 * The store key of a signed-in user's challenge.
 *
 * A registration challenge is the proof that its request was confirmed, so
 * nothing else may leave one where `registrationVerify` looks. The purpose keeps
 * the challenge an unconfirmed request gets for its assertion apart from it. The
 * credential generation keeps a confirmation from outliving the password it was
 * given under: after a new one, the old challenge is under a key nobody reads.
 */
function accountChallengeKey(
  purpose: 'confirm' | 'register',
  user: Pick<FullAuthUser, 'id' | 'tokenVersion'>
): string {
  return `passkey-${purpose}:${user.id}:${user.tokenVersion}`;
}

// ---- Registration Options ----

// The confirmation is checked here and not again in `registrationVerify`: the
// challenge exists only in the answer to a confirmed request, and without it
// nothing verifies (`accountChallengeKey`).
//
// `rateLimit.passkeyConfirm` counts the requests that carry a confirmation,
// before it is checked. The one that asks for `confirmOptions` checks no secret
// and overwrites the caller's own challenge entry, so it is not counted.
function registrationOptionsHandler<R extends string>(
  deps: AuthDeps<R>,
  webauthn: WebAuthnConfig,
  passkeyRepo: PasskeyRepository,
  sessionUser: SessionUserResolver<R>
): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'passkeyConfirm');
  // User verification whatever the config says: without it an existing passkey
  // proves possession of a device, and whoever sits at an unlocked one has that.
  const confirming: WebAuthnConfig = { ...webauthn, requireUserVerification: true };

  return {
    POST: async ({ request, cookies }) => {
      const user = await sessionUser(cookies);
      if (!user) {
        return authError('not_authenticated');
      }

      const body = (await readJsonBody(request)) as {
        currentPassword?: unknown;
        credential?: unknown;
        confirmWith?: unknown;
      } | null;

      const existing = await passkeyRepo.findByUserId(user.id);
      const existingIds = existing.map((p) => p.credentialId);

      // Only with a passkey to confirm with: an empty `allowCredentials` would
      // have the browser offer whatever it holds for this site, other accounts
      // included.
      if (body?.confirmWith === 'passkey' && existingIds.length > 0) {
        const confirmOptions = await generateAuthenticationOptions(
          confirming,
          accountChallengeKey('confirm', user),
          existingIds
        );
        return Response.json({ confirmOptions });
      }

      const byPassword = body?.currentPassword != null;
      if (!byPassword && body?.credential == null) {
        return authError('passkey_confirmation_required');
      }

      const limited = await enforceRateLimit(rateLimiter, user.id);
      if (limited) return limited;

      if (byPassword) {
        const input = validatePasskeyPasswordInput(body);
        if (!input.success) return validationRefusal(input.errors);
        if (!(await verifyCurrentPassword(user, input.data.currentPassword, deps))) {
          return authError('current_password_incorrect');
        }
      } else {
        const credential = body?.credential as AuthenticationCredentialJSON;
        const stored = await findSigningPasskey(passkeyRepo, credential);
        const redeemed = await redeemAssertion({
          logger: deps.logger,
          webauthn: confirming,
          passkeyRepo,
          challengeKey: accountChallengeKey('confirm', user),
          credential,
          // A passkey of another account counts as unknown.
          stored: stored?.userId === user.id ? stored : null
        });
        if (!redeemed.ok) return authError('passkey_confirmation_failed');
      }

      const options = await generateRegistrationOptions(
        webauthn,
        { id: user.id, name: user.email, displayName: user.name },
        existingIds,
        accountChallengeKey('register', user)
      );

      return Response.json({ options });
    }
  };
}

// ---- Registration Verify ----

// This is the write that creates a credential row, so this is where
// `rateLimit.passkeyRegister` is enforced — keyed by user id, which needs the
// session resolved first. Enforcing on the options half instead would bound
// rows only through the challenge being single-use, and `consumeChallenge`
// guarantees that only for a `ChallengeStore` implementing `take`; a consumer
// store built from `get`/`delete` can hand the same challenge to two
// concurrent verifies. Limiting the row's own handler needs no such premise.
// The check sits above the body read, so a request past the budget is refused
// before the attestation parse and the signature verification run. What the
// default rate bounds, and why no per-user credential cap stands beside it:
// `RATE_LIMIT_DEFAULTS.passkeyRegister`.
function registrationVerifyHandler<R extends string>(
  deps: AuthDeps<R>,
  webauthn: WebAuthnConfig,
  passkeyRepo: PasskeyRepository,
  sessionUser: SessionUserResolver<R>,
  addedEmail: PasskeyHandlerOptions['passkeyAddedEmail']
): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'passkeyRegister');

  return {
    POST: async ({ request, cookies }) => {
      const user = await sessionUser(cookies);
      if (!user) {
        return authError('not_authenticated');
      }

      const limited = await enforceRateLimit(rateLimiter, user.id);
      if (limited) return limited;

      try {
        const { credential, name } = (await readJsonBody(request)) as {
          credential: RegistrationCredentialJSON;
          name?: string;
        };

        if (!credential) {
          return authError('validation_error', { message: 'Credential is required' });
        }

        // `name` is optional HERE and only here: `<PasskeyManager>` registers
        // without one and lets the adapter's `'Passkey'` default stand, so an
        // absent name has to keep reaching `create` untouched. A name that IS
        // supplied goes through the rename's rule — this endpoint and the
        // rename are the two writers of a passkey label, and a label a
        // consumer could store at registration but not set afterwards would be
        // a bound that depends on which door it came through.
        let label: string | undefined;
        if (name != null) {
          const checked = validatePasskeyNameInput({ name });
          if (!checked.success) return validationRefusal(checked.errors);
          label = checked.data.name;
        }

        const verified = await verifyRegistration(
          webauthn,
          accountChallengeKey('register', user),
          credential
        );

        // Checked right before the store as well, once the body is read and the
        // ceremony verified: a registration that a new password has overtaken by
        // now stores nothing, so no session has to end for taking it back.
        if (!(await readIfSameGeneration(deps.repos.user, user))) {
          return authError('not_authenticated');
        }

        const passkey = await passkeyRepo.create(user.id, {
          credentialId: verified.credentialId,
          publicKey: verified.publicKey,
          publicKeyAlg: verified.publicKeyAlg,
          counter: verified.counter,
          transports: verified.transports,
          aaguid: verified.aaguid,
          name: label
        });

        // Stored first, checked second (credential-generation.ts): a new
        // password that landed since the session was read ended this session,
        // and a passkey would outlive it. `finally`, so a failed read does not
        // leave behind a passkey nobody was told about.
        let owner: FullAuthUser<R> | null = null;
        try {
          owner = await readIfSameGeneration(deps.repos.user, user);
        } finally {
          if (!owner) await withdrawPasskey(deps, passkeyRepo, passkey);
        }
        if (!owner) return authError('not_authenticated');

        await announcePasskey(deps, owner, passkey, addedEmail);

        return Response.json(
          {
            passkey: {
              credentialId: passkey.credentialId,
              name: passkey.name,
              createdAt: passkey.createdAt,
              aaguid: passkey.aaguid
            }
          },
          { status: 201 }
        );
      } catch (err) {
        if (err instanceof WebAuthnError) {
          // The WebAuthn cause goes to the log, not onto the wire: it names
          // internals ("challenge mismatch", "origin"), and this handler has no
          // `onLoginFailed` seam to carry it — registration is not a login.
          deps.logger.warn('[auth] passkey registration verification failed:', err.message);
          return authError('passkey_registration_verification_failed');
        }
        throw err;
      }
    }
  };
}

/**
 * Take back a passkey that must not stand, and every session of the account
 * with it: one opened with the passkey is not told apart from the others. The
 * passkey goes first, so that no session is opened with it after they ended.
 * Never throws: the answer is a refusal either way.
 */
async function withdrawPasskey<R extends string>(
  { repos, logger }: Pick<AuthDeps<R>, 'repos' | 'logger'>,
  passkeyRepo: PasskeyRepository,
  { userId, credentialId }: Passkey
): Promise<void> {
  const failures: { step: string; error: unknown }[] = [];
  try {
    await passkeyRepo.delete(userId, credentialId);
  } catch (error) {
    failures.push({ step: 'passkey delete', error });
  }
  failures.push(...(await endAllSessions(repos, userId)));
  if (failures.length === 0) return;

  // An account deleted meanwhile signs nobody in: nothing is left to do by hand.
  const gone = await repos.user.findById(userId).then(
    (row) => !row,
    () => false
  );
  if (gone) return;
  logger.error(
    `[auth] a passkey registration of user ${userId} was refused after the passkey had been stored, but taking it back failed (${failures.map(({ step }) => step).join(', ')}). Delete credential ${credentialId} if it is still there and every later passkey of the account that the user does not recognise, then end the user's sessions: raise tokenVersion and revoke the refresh tokens. Until it is deleted the passkey signs in, and deleting it ends no session it opened.`,
    ...failures.map(({ error }) => error)
  );
}

/**
 * Tell the account's owner that a passkey was added. The passkey is stored by
 * now, so nothing in here may fail the request. The mail is awaited all the
 * same: on a runtime that freezes the worker after the response, detached work
 * can be lost, and this is the message that reveals an addition the owner did
 * not make.
 */
async function announcePasskey<R extends string>(
  deps: AuthDeps<R>,
  owner: FullAuthUser<R>,
  { credentialId, name, createdAt }: Passkey,
  addedEmail: PasskeyHandlerOptions['passkeyAddedEmail']
): Promise<void> {
  let emailSent = false;
  if (!deps.email) {
    deps.logger.warn(
      `[auth] a passkey was added to user ${owner.id}, and no notice was mailed: deps.email is not configured. Wire an EmailTransport, or tell the owner from hooks.onPasskeyAdded.`
    );
  } else {
    try {
      const { t, locale, appName, from } = resolveEmailSettings(deps.config, deps.logger);
      const ctx = {
        name: owner.name,
        passkeyName: name,
        addedAt: createdAt,
        locale,
        appName,
        from,
        t
      };
      const built = addedEmail?.(ctx) ?? buildPasskeyAddedNotice(ctx, t);
      await deps.email.send({ from, ...built, to: owner.email });
      emailSent = true;
    } catch (err) {
      deps.logger.error(
        `[auth] a passkey was added to user ${owner.id}, but the notice could not be mailed:`,
        err
      );
    }
  }
  await notifyHook(deps, { site: 'passkey', subject: owner.id }, 'onPasskeyAdded', owner.id, {
    credentialId,
    name,
    createdAt,
    emailSent
  });
}

// ---- Assertions ----

type RedeemedAssertion =
  | { ok: true }
  | {
      ok: false;
      /** Names the outcome for the audit hook; which of them a browser learns is the caller's. */
      reason:
        | 'unknown_credential'
        | 'invalid_assertion'
        | 'user_handle_mismatch'
        | 'credential_deleted'
        | 'counter_regression';
    };

/** The stored passkey an assertion names. The id is the browser's word, so it may be anything. */
async function findSigningPasskey(
  passkeyRepo: PasskeyRepository,
  { id }: AuthenticationCredentialJSON
): Promise<Passkey | null> {
  return typeof id === 'string' ? passkeyRepo.findByCredentialId(id) : null;
}

/**
 * Check an assertion against the stored passkey it names, consuming the
 * challenge under `challengeKey` and advancing the sign counter. It says
 * whether that passkey signed and nothing else: signing in and confirming a
 * registration both start here.
 */
async function redeemAssertion({
  logger,
  webauthn,
  passkeyRepo,
  challengeKey,
  credential,
  stored
}: {
  logger: AuthLogger;
  webauthn: WebAuthnConfig;
  passkeyRepo: PasskeyRepository;
  challengeKey: string;
  credential: AuthenticationCredentialJSON;
  /** From {@link findSigningPasskey}; `null` when the caller knows no such passkey. */
  stored: Passkey | null;
}): Promise<RedeemedAssertion> {
  if (!stored) return { ok: false, reason: 'unknown_credential' };

  let verified: VerifiedAssertion;
  try {
    verified = await verifyAssertion(
      webauthn,
      challengeKey,
      credential,
      stored.publicKey,
      stored.publicKeyAlg,
      stored.counter
    );
  } catch (err) {
    if (!(err instanceof WebAuthnError)) throw err;
    // `invalid_assertion` collapses every WebAuthn cause into one reason; the
    // specific one is only in the error, so it goes to the log.
    logger.warn('[auth] passkey assertion rejected:', err.message);
    return { ok: false, reason: 'invalid_assertion' };
  }

  // Defense-in-depth (WebAuthn L2 §7.2 step 6): when the authenticator returns a
  // user handle, it must identify the same user the stored credential belongs
  // to. We already trust `stored.userId` (our DB), so a mismatch can't escalate
  // by itself — but rejecting it keeps the assertion spec-compliant and guards
  // against a future caller that trusts the returned handle. The handle is
  // base64url(utf8(userId)).
  if (verified.userHandle) {
    let handleUserId: string | null = null;
    try {
      handleUserId = new TextDecoder().decode(base64UrlDecode(verified.userHandle));
    } catch {
      handleUserId = null;
    }
    if (handleUserId !== stored.userId) {
      return { ok: false, reason: 'user_handle_mismatch' };
    }
  }

  // Update counter (compare-and-set). A false result after a passed assertion
  // means a concurrent request already advanced the counter — i.e. a replay
  // slipped through the read→verify gap. Reject it; this closes the
  // cloned-authenticator window the bare update left open.
  if (!(await passkeyRepo.updateCounter(stored.credentialId, verified.newCounter))) {
    // A false compare-and-set has two causes: a concurrent request already
    // advanced the counter — a replay through the read→verify gap, the genuine
    // cloned-authenticator signal — OR the credential was deleted mid-ceremony (a
    // benign delete-race). Re-query to tell them apart so a SOC doesn't alarm on
    // a routine deletion as a clone attack. One extra read on this rare
    // fail-closed path; the assertion is refused either way.
    if (!(await passkeyRepo.findByCredentialId(stored.credentialId))) {
      return { ok: false, reason: 'credential_deleted' };
    }
    // Logged as well as returned: this is the one outcome an operator must see
    // even without an `onLoginFailed` hook wired, and the words "possible cloned
    // authenticator" belong nowhere near an end user.
    logger.warn(
      `[auth] passkey counter did not increase for credential ${stored.credentialId} (user ${stored.userId}) — possible cloned authenticator`
    );
    return { ok: false, reason: 'counter_regression' };
  }

  return { ok: true };
}

// ---- Authentication Options ----

function authenticationOptionsHandler<R extends string>(
  deps: AuthDeps<R>,
  webauthn: WebAuthnConfig,
  passkeyRepo: PasskeyRepository
): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'passkeyAuth');

  return {
    POST: async ({ request, cookies, getClientAddress }) => {
      const limited = await enforceRateLimit(rateLimiter, getClientAddress());
      if (limited) return limited;

      const body = (await readJsonBody(request)) as { email?: unknown };
      const email = normalizeEmail(body.email);

      // `email` is an optional UX hint: when supplied and known, scope the
      // ceremony to that user's credentials (`allowCredentials`), which a
      // security key without a resident credential needs. Absent or unknown →
      // an empty list, i.e. the discoverable-credential flow where the
      // authenticator offers any resident credential for this RP. So the answer
      // tells an address with passkeys from one without: AUTH.md, "Account
      // enumeration & timing".
      let credentialIds: string[] = [];
      if (email) {
        const user = await deps.repos.user.findByEmail(email);
        if (user) {
          const passkeys = await passkeyRepo.findByUserId(user.id);
          credentialIds = passkeys.map((p) => p.credentialId);
        }
      }

      // Bind the challenge to a fresh, opaque ceremony handle rather than to a
      // user: discoverable login has no user at this point, so keying by userId
      // left the challenge unfindable at verify time (Finding M4). Email-first
      // login benefits too — two overlapping ceremonies no longer clobber each
      // other's challenge. The handle travels in an HttpOnly cookie the verify
      // step reads back.
      //
      // `ceremonyId` is an independent random token used ONLY as the
      // challenge-store key — NOT the WebAuthn challenge itself.
      // `generateAuthenticationOptions` mints the real challenge separately and
      // stores it under this handle. (We reuse the package's CSPRNG primitive.)
      const ceremonyId = generateChallenge();
      const options = await generateAuthenticationOptions(webauthn, ceremonyId, credentialIds);

      const secure = isSecureDeployment(deps.config);
      cookies.set(webauthnAuthCookieName(secure), ceremonyId, {
        path: '/',
        httpOnly: true,
        secure,
        // `strict`: the whole ceremony is same-origin fetch (options → get() →
        // verify) with no navigation in between, so the tightest SameSite
        // applies without any UX cost — unlike the session cookie, this handle
        // never needs to survive a cross-site top-level navigation.
        sameSite: 'strict',
        // Expire the pointer with the challenge it points at — same resolver,
        // so the cookie cannot outlive what it points to.
        maxAge: resolveChallengeTimeoutSeconds(webauthn)
      });

      return Response.json({ options });
    }
  };
}

// ---- Authentication Verify ----

function authenticationVerifyHandler<R extends string>(
  deps: AuthDeps<R>,
  webauthn: WebAuthnConfig,
  passkeyRepo: PasskeyRepository
): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'passkeyAuth');

  // Audit-seam parity with the password login: every
  // terminal outcome of a passkey login fires the same consumer hooks, so an
  // audit log sees passkey logins too. The email argument is '' on every path —
  // discoverable login knows no address up front; the reason string
  // disambiguates. `subject` is the stored credential's owner where the path
  // got that far — the rejected assertion included, whose credential was
  // looked up before its signature failed — and `null` on the two that reject
  // before any lookup resolves one (challenge_missing, unknown_credential).
  // Never the email, which must stay out of the log.
  const loginFailed = (email: string, reason: string, subject: string | null) =>
    notifyHook(deps, { site: 'passkey', subject }, 'onLoginFailed', email, reason);

  return {
    POST: async (event) => {
      const { request, cookies, getClientAddress } = event;
      const limited = await enforceRateLimit(rateLimiter, getClientAddress());
      if (limited) return limited;

      // Gate on the ceremony handle first — it's the cheapest check and the
      // flow's precondition. No cookie → the options step never ran for this
      // browser, or the cookie was stripped/expired. Fail closed (like a
      // missing challenge) before parsing the body or touching the credential
      // store, and never fall back to a user-keyed lookup.
      const secure = isSecureDeployment(deps.config);
      const cookieName = webauthnAuthCookieName(secure);
      const ceremonyId = cookies.get(cookieName);
      if (!ceremonyId) {
        await loginFailed('', 'challenge_missing', null);
        return authError('passkey_verification_failed');
      }
      // Invalidate the single-use handle immediately, so no error path (or
      // replay) downstream can reuse it.
      cookies.delete(cookieName, { path: '/' });

      const { credential, rememberMe } = (await readJsonBody(request)) as {
        credential: AuthenticationCredentialJSON;
        rememberMe?: unknown;
      };

      if (!credential) {
        return authError('validation_error', { message: 'Credential is required' });
      }

      const stored = await findSigningPasskey(passkeyRepo, credential);
      const subject = stored?.userId ?? null;
      // Read before the assertion is redeemed, and given to `establishSession`
      // as read. The counter step passes only while the passkey is stored, and
      // `withdrawPasskey` ends the generation after deleting it, so a session
      // on this row ends with the passkey. A row read after the counter step
      // may be of the next generation already, and the session would stay.
      const user = stored && (await deps.repos.user.findById(stored.userId));

      // The challenge is consumed under the ceremony handle (not the owner's
      // id) — that is what makes discoverable login work; the user is identified
      // by the credential that signed.
      const redeemed = await redeemAssertion({
        logger: deps.logger,
        webauthn,
        passkeyRepo,
        challengeKey: ceremonyId,
        credential,
        stored
      });
      if (!redeemed.ok) {
        const { reason } = redeemed;
        await loginFailed('', reason, subject);
        // The browser offered a passkey this server does not hold — the steady
        // state after a deletion from another device, and what every retry after
        // `credential_deleted` lands on. A distinct code so the page can say
        // "sign in another way" instead of "try again". Not an oracle worth
        // hiding: in the email flow the options response already lists the
        // account's credential IDs, and in the discoverable flow the ID is
        // authenticator-minted (≥ 16 random bytes) — a probe with a made-up ID
        // learns that a random value is unregistered, which the lookup's timing
        // tells it anyway.
        return authError(
          reason === 'unknown_credential' || reason === 'credential_deleted'
            ? 'passkey_credential_deleted'
            : 'passkey_verification_failed'
        );
      }

      if (!user) {
        await loginFailed('', 'user_not_found', subject);
        return authError('passkey_verification_failed');
      }

      // A completed ceremony hands back the two calls it cost (options +
      // verify share this bucket), so only abandoned or failed ceremonies
      // spend a shared address's budget. Two and not a reset, for the same
      // reason as the password login: a success may only return what it took.
      await rateLimiter?.refund(getClientAddress(), 2);

      // No TOTP 2FA gate here, by design: a user-verified passkey is already
      // a strong, phishing-resistant factor, so a successful assertion
      // establishes the session directly even when `user.totpEnabled` is set.
      // The 2FA gate applies only to the password login path (see login.ts).
      noteStaySignedIn(cookies, deps.config.jwt, rememberMe);
      const established = await establishSession(
        cookies,
        user,
        deps.config,
        deps.repos,
        resolveSessionMeta(event, deps.config)
      );
      if (!established) {
        // A password reset ends every sign-in under way, this one included; a
        // passkey that stands still works on the next attempt.
        await loginFailed('', 'credentials_changed', subject);
        return authError('passkey_verification_failed');
      }

      const safeUser = sanitizeUser(user);
      // Post-commit: the counter is advanced and the session established.
      await notifyHook(deps, { site: 'passkey', subject: user.id }, 'onLoginSuccess', safeUser);
      return Response.json({ user: safeUser });
    }
  };
}

// ---- List ----

/**
 * One stored passkey as `<PasskeyManager>` renders it. The stored COSE public
 * key and the sign counter are server-internal verification state and must not
 * travel to the client, so the projection is by allow-list rather than by
 * subtraction — a column added to `Passkey` cannot leak through it.
 *
 * Shared by `list` and by the rename response, which is why it is a function:
 * the panel replaces one row with what the rename answered, so a field the two
 * shapes disagreed on would blank itself on every rename.
 */
function toPasskeyView(p: Passkey) {
  return {
    credentialId: p.credentialId,
    name: p.name,
    createdAt: p.createdAt,
    lastUsedAt: p.lastUsedAt,
    aaguid: p.aaguid
  };
}

// Self-service passkey listing: the server half of `<PasskeyManager>`'s list
// view (the four ceremony handlers above cover register/login).
function listHandler<R extends string>(
  passkeyRepo: PasskeyRepository,
  sessionUser: SessionUserResolver<R>
): { GET: RequestHandler } {
  return {
    GET: async ({ cookies }) => {
      const user = await sessionUser(cookies);
      if (!user) {
        return authError('not_authenticated');
      }

      const passkeys = await passkeyRepo.findByUserId(user.id);
      return Response.json({ passkeys: passkeys.map(toPasskeyView) });
    }
  };
}

// ---- Rename ----

/**
 * Self-service passkey relabelling — the only writer of
 * `PasskeyRepository.rename`, which every adapter had to implement while no
 * shipped code path reached it.
 *
 * **The ownership check is here, not delegated to the repository.** `rename` is
 * contractually owner-scoped, so a foreign credentialId is a no-op there — but
 * a handler that only calls it cannot tell a rename that happened from one that
 * did not, and would answer `200` on the strength of the adapter alone. Reading
 * the row first makes the refusal this handler's own, and pays for itself: the
 * response echoes the renamed row, so the panel adopts the stored name (the
 * server trims) instead of its own draft.
 *
 * No rate limiter, matching the `item.DELETE` and `list.GET` it is grouped
 * with: a relabel only changes a row the caller already owns, and such a write
 * carries no limit under the package's rule for authenticated writes (AUTH.md →
 * Rate-Limiting, Lockout & Route Scope).
 *
 * Its reach agrees: a rename costs one read and one write, fires no hook,
 * sends no mail, and this package keeps no audit table — so its worst case is
 * write load, the same worst case as the unlimited `DELETE` beside it, which
 * destroys a credential rather than relabelling one.
 */
function renameHandler<R extends string>(
  passkeyRepo: PasskeyRepository,
  sessionUser: SessionUserResolver<R>
): { PATCH: RequestHandler } {
  return {
    PATCH: async ({ request, cookies, params }) => {
      const user = await sessionUser(cookies);
      if (!user) {
        return authError('not_authenticated');
      }

      const credentialId = params.credentialId;
      if (!credentialId) {
        return authError('validation_error', { message: 'Credential id is required' });
      }

      const body = await parseBody(request, validatePasskeyNameInput);
      if (body instanceof Response) return body;
      const { name } = body.data;

      const stored = await passkeyRepo.findByCredentialId(credentialId);
      // One answer for "no such credential" and "not yours": a 403 on the
      // second would confirm that a credentialId the caller does not own is
      // registered here.
      if (!stored || stored.userId !== user.id) {
        return authError('passkey_not_found');
      }

      await passkeyRepo.rename(user.id, credentialId, name);

      // The row is echoed from what was read plus the name just written, the
      // way `update-profile` echoes the updated user — a re-read would cost a
      // second round trip to restate what this handler just decided.
      //
      // A delete landing in the await between the lookup and the write leaves
      // this answering 200 for a row the store no longer holds: `rename`
      // no-ops and returns `void`, so nothing reports it, and the panel shows
      // a passkey that is gone. Closing it needs `rename` to say whether it
      // wrote — a boolean, as `updateCounter` already returns — which is a
      // breaking change to every adapter written against this contract, so it
      // is not taken here. The window is one await wide and the panel's next
      // load corrects it.
      return Response.json({ passkey: toPasskeyView({ ...stored, name }) });
    }
  };
}

// ---- Delete ----

// Self-service passkey removal. The repository delete is owner-scoped
// (`delete(userId, credentialId)`), so a caller guessing someone else's
// credential id hits a no-op; the response is deliberately idempotent
// (`200` whether or not a row matched).
function deleteHandler<R extends string>(
  passkeyRepo: PasskeyRepository,
  sessionUser: SessionUserResolver<R>
): { DELETE: RequestHandler } {
  return {
    DELETE: async ({ cookies, params }) => {
      const user = await sessionUser(cookies);
      if (!user) {
        return authError('not_authenticated');
      }

      const credentialId = params.credentialId;
      if (!credentialId) {
        return authError('validation_error', { message: 'Credential id is required' });
      }

      await passkeyRepo.delete(user.id, credentialId);
      return Response.json({ success: true });
    }
  };
}
