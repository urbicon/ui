import type { RequestHandler } from '@sveltejs/kit';
import type { BackupCodeRepository, FullAuthUser } from '../adapters/types.js';
import { sanitizeUser } from '../auth.js';
import { attempt, type Failure, readIfSameGeneration } from '../credential-generation.js';
import type { AuthDeps } from '../deps.js';
import { enforceRateLimit, sharedLimiter } from '../rate-limit.js';
import { establishSession, resolveSessionMeta } from '../session.js';
import {
  buildOtpauthUri,
  decryptSecret,
  encryptSecret,
  generateTotpSecret,
  verifyTotp
} from '../totp.js';
import {
  clearPending2faCookie,
  generateBackupCodes,
  hashBackupCode,
  readPending2faCookie,
  resolveBackupCodeCount,
  resolveIssuer,
  resolveTotpOptions,
  verifyPending2faToken
} from '../two-factor.js';
import {
  validateDisable2faInput,
  validateEnable2faInput,
  validateTotpInput
} from '../validation.js';
import {
  notifyHook,
  parseBody,
  privateEndpoints,
  requireSessionUser,
  verifyCurrentPassword
} from './_shared.js';
import { authError } from './errors.js';

// Users whose unreadable staged secret has been reported. `enable` stops at such
// a secret before its rate limiter, which counts only requests whose code
// matched, so one authenticated caller would otherwise write into the
// operator's sink without bound. The key is the **user id**, so the cap holds
// however the consumer assembles its config: a set keyed on the config object
// caps nothing for a deployment that rebuilds it per request, and one keyed on
// `encryptionKey` would park key material in a module global for the life of
// the process. One line per affected user caps each caller at one and leaves
// the line count equal to the number of users the rotation reached.
const staleKeyReported = new Set<string>();

/**
 * The TOTP two-factor route group — one bundled factory (the package's
 * multi-route convention). Mount the groups on the paths the client components
 * call (`<TwoFactorManager>` talks to `setup`/`enable`/`disable` under its
 * `apiPath`, default `/api/auth/account/2fa`; the auth store's login flow
 * posts to `verify`):
 *
 * ```ts
 * const twoFactor = createTwoFactorHandlers(deps);
 * // …/2fa/setup/+server.ts   → export const POST = twoFactor.setup.POST;
 * // …/2fa/enable/+server.ts  → export const POST = twoFactor.enable.POST;
 * // …/2fa/disable/+server.ts → export const POST = twoFactor.disable.POST;
 * // …/2fa/verify/+server.ts  → export const POST = twoFactor.verify.POST;
 * ```
 *
 * - `setup` (authenticated) — begin enrolment: stage an **encrypted** secret
 *   (2FA not yet active) and return the `otpauth://` URI + Base32 secret.
 *   Refuses when already enabled, so a hijacked session can't silently
 *   re-enrol a new device.
 * - `enable` (authenticated, re-auth) — `{ code, currentPassword }`: the code
 *   proves possession against the staged secret, the password that the owner is
 *   asking. Flips `totpEnabled` on and returns the backup codes (**once**, in
 *   plaintext). The old code set is cleared first. The password is checked, and
 *   counted against `rateLimit.twoFactorEnable`, only once the code matched.
 * - `disable` (authenticated, re-auth) — `{ currentPassword }` gates turning
 *   2FA off; clears the secret + every backup code. Rate-limited by default
 *   (`rateLimit.twoFactorDisable`) — success removes the second factor.
 * - `verify` (UNauthenticated) — the second login step: reads the short-lived
 *   pending-2FA cookie set by the login handler, accepts a TOTP **or** backup
 *   code, and establishes the real session. Strictly rate-limited.
 */
export function createTwoFactorHandlers<R extends string>(
  deps: AuthDeps<R>
): {
  setup: { POST: RequestHandler };
  enable: { POST: RequestHandler };
  disable: { POST: RequestHandler };
  verify: { POST: RequestHandler };
} {
  return privateEndpoints({
    setup: setupHandler(deps),
    enable: enableHandler(deps),
    disable: disableHandler(deps),
    verify: verifyHandler(deps)
  });
}

function setupHandler<R extends string>(deps: AuthDeps<R>): { POST: RequestHandler } {
  return {
    POST: async (event) => {
      const { config, repos } = deps;
      const user = await requireSessionUser(deps, event.cookies);
      if (!user) return authError('not_authenticated');

      if (!config.twoFactor) {
        return authError('feature_unavailable', { message: 'Two-factor is not available.' });
      }
      if (user.totpEnabled) {
        return authError('two_factor_already_enabled');
      }

      const secret = generateTotpSecret();
      await repos.user.setTotpSecret(
        user.id,
        await encryptSecret(secret, config.twoFactor.encryptionKey)
      );

      const otpauthUri = buildOtpauthUri({
        issuer: resolveIssuer(config),
        label: user.email,
        secret,
        ...resolveTotpOptions(config.twoFactor)
      });

      return Response.json({ secret, otpauthUri });
    }
  };
}

function enableHandler<R extends string>(deps: AuthDeps<R>): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'twoFactorEnable');

  return {
    POST: async (event) => {
      const { config, repos } = deps;
      const user = await requireSessionUser(deps, event.cookies);
      if (!user) return authError('not_authenticated');

      if (!config.twoFactor || !repos.backupCode) {
        return authError('feature_unavailable', { message: 'Two-factor is not available.' });
      }
      if (user.totpEnabled) {
        return authError('two_factor_already_enabled');
      }
      if (!user.totpSecret) {
        return authError('two_factor_setup_required');
      }

      const body = await parseBody(event.request, validateEnable2faInput);
      if (body instanceof Response) return body;

      const secret = await decryptSecret(user.totpSecret, config.twoFactor.encryptionKey);
      if (secret === null) {
        // A server-side fault (twoFactor.encryptionKey changed since setup, or
        // corruption), not a bad code — and one nothing else records: authError
        // *returns* a Response instead of throwing `error()`, so SvelteKit's
        // `handleError` never fires and no Sentry event, log line or stack
        // trace exists apart from this call.
        if (!staleKeyReported.has(user.id)) {
          staleKeyReported.add(user.id);
          deps.logger.error(
            `[auth] 2fa-enable: the staged TOTP secret could not be decrypted (user ${user.id}) — twoFactor.encryptionKey does not match the key it was staged with. Further attempts by this user are not logged.`
          );
        }
        return authError('totp_secret_unreadable');
      }

      const valid = await verifyTotp(secret, body.data.code, resolveTotpOptions(config.twoFactor));
      if (!valid) {
        return authError('two_factor_setup_code_invalid');
      }

      // The password comes after the code, so that a mistyped code costs none of
      // its attempts. The order gives nothing away: whoever holds the session can
      // have `setup` stage a secret they know.
      const limited = await enforceRateLimit(rateLimiter, user.id);
      if (limited) return limited;
      if (!(await verifyCurrentPassword(user, body.data.currentPassword, deps))) {
        return authError('current_password_incorrect');
      }

      // Another `enable` may have gone through since the account was read, and its
      // codes are the ones the owner was shown. Asked only here: once the codes
      // are replaced, a refusal for that reason would leave a factor on without any.
      const reread = () => readIfSameGeneration(repos.user, user);
      const now = await reread();
      const early = now?.totpEnabled ? 'two_factor_already_enabled' : overtakenBy(user, now);
      if (early) return authError(early);

      // Issue backup codes BEFORE flipping the flag, so that a factor is never on
      // without them. Clearing first guarantees no stale, still-redeemable codes
      // survive a re-enrol.
      const { plain, hashes } = generateBackupCodes(resolveBackupCodeCount(config.twoFactor));
      await repos.backupCode.deleteAll(user.id);
      await repos.backupCode.createMany(user.id, hashes);

      // Checked right before the flag is set and again after it
      // (credential-generation.ts): a factor that outlasts a new password would
      // keep the owner out of the account.
      const refusal = overtakenBy(user, await reread());
      if (refusal) {
        await repos.backupCode.deleteAll(user.id);
        return authError(refusal);
      }
      let stands = false;
      try {
        await repos.user.enableTotp(user.id);
        const late = overtakenBy(user, await reread());
        if (late) return authError(late);
        stands = true;
      } finally {
        // Also when the write or the read failed: a rejected write may have landed,
        // and nobody is shown the backup codes.
        if (!stands) await switchOffAgain(deps, repos.backupCode, user.id);
      }

      return Response.json({ backupCodes: plain });
    }
  };
}

/**
 * What came in after `user` was read that voids switching its second factor on,
 * as the answer to give, or `null`. `row` is the account as it is now, `null`
 * once its generation has ended.
 *
 * The password hash is compared beside the generation because a new password
 * stores it first: in between, the generation still matches. The staged secret,
 * because another `setup` may have replaced the one the code was checked against.
 */
function overtakenBy(
  user: FullAuthUser,
  row: FullAuthUser | null
): 'current_password_incorrect' | 'two_factor_setup_code_invalid' | null {
  if (row?.passwordHash !== user.passwordHash) return 'current_password_incorrect';
  return row.totpSecret === user.totpSecret ? null : 'two_factor_setup_code_invalid';
}

/**
 * Take back a second factor that must not stand, with its backup codes. The
 * factor goes first: codes without it redeem nothing. Never throws, the request
 * is refused either way.
 */
async function switchOffAgain<R extends string>(
  { repos, logger }: Pick<AuthDeps<R>, 'repos' | 'logger'>,
  backupCode: BackupCodeRepository,
  userId: string
): Promise<void> {
  const failures: Failure<'repos.user.disableTotp' | 'repos.backupCode.deleteAll'>[] = [];
  await attempt(failures, 'repos.user.disableTotp', () => repos.user.disableTotp(userId));
  await attempt(failures, 'repos.backupCode.deleteAll', () => backupCode.deleteAll(userId));
  if (failures.length === 0) return;
  // The line may be read days later, when both calls would hit a factor the
  // owner has set up properly since; the time in it is what tells the two apart. By
  // a minute, because a database may stamp the row with a clock of its own, and
  // setting a factor up again takes longer than clocks differ.
  const calls = failures.map(({ step }) => step).join(' and ');
  logger.error(
    `[auth] 2fa-rollback: switching on the second factor of user ${userId} did not complete, and taking it back failed at ${calls}. If the user's totpConfirmedAt is more than a minute later than ${new Date().toISOString()}, the owner has set it up again since: leave it. Otherwise call ${calls} with this user id.`,
    ...failures.map(({ error }) => error)
  );
}

function disableHandler<R extends string>(deps: AuthDeps<R>): { POST: RequestHandler } {
  // Re-auth endpoints are credential-accepting: without a limiter a hijacked
  // session could brute-force the current password here — at the most valuable
  // target of all, since success removes the second factor.
  // `createAuthDeps` injects a strict default; explicit config tunes it.
  const rateLimiter = sharedLimiter(deps.config, 'twoFactorDisable');

  return {
    POST: async (event) => {
      const { repos } = deps;
      const limited = await enforceRateLimit(rateLimiter, event.getClientAddress());
      if (limited) return limited;

      const user = await requireSessionUser(deps, event.cookies);
      if (!user) return authError('not_authenticated');

      const body = await parseBody(event.request, validateDisable2faInput);
      if (body instanceof Response) return body;

      // Re-auth before removing a security factor.
      if (!(await verifyCurrentPassword(user, body.data.currentPassword, deps))) {
        return authError('current_password_incorrect');
      }

      // Disable first (the security-relevant write), then clear backup codes.
      // If the code cleanup fails the codes are orphaned but unredeemable — the
      // verify path is gated on totpEnabled — so log and still report success.
      await repos.user.disableTotp(user.id);
      try {
        await repos.backupCode?.deleteAll(user.id);
      } catch (err) {
        deps.logger.error(
          `[auth] 2fa-disable: failed to clear backup codes (user ${user.id})`,
          err
        );
      }

      return Response.json({ success: true });
    }
  };
}

// A wrong code leaves the pending cookie in place (the user retries within the
// TTL); a correct one clears it. The token inside is not tracked: until its TTL
// or a new password ends it, a copy can start another session, and like the
// first it needs a second factor of its own.
function verifyHandler<R extends string>(deps: AuthDeps<R>): { POST: RequestHandler } {
  const rateLimiter = sharedLimiter(deps.config, 'twoFactor');

  return {
    POST: async (event) => {
      const { config, repos } = deps;
      const { cookies, getClientAddress } = event;

      // Rate-limit FIRST — this is the brute-force surface.
      const limited = await enforceRateLimit(rateLimiter, getClientAddress());
      if (limited) return limited;

      if (!config.twoFactor || !repos.backupCode) {
        return authError('feature_unavailable', { message: 'Two-factor is not available.' });
      }

      const pending = readPending2faCookie(cookies, config);
      if (!pending) {
        return authError('no_2fa_challenge');
      }

      const passwordStep = await verifyPending2faToken(pending, config);
      if (!passwordStep) {
        // Expired or forged — drop the dead cookie so the client restarts login.
        clearPending2faCookie(cookies, config);
        return authError('two_factor_challenge_expired');
      }

      const user = await readIfSameGeneration(repos.user, passwordStep);
      if (!user?.totpEnabled || !user.totpSecret) {
        // The user vanished, the password was replaced or 2FA was disabled since
        // the password step — the pending cookie is meaningless now.
        clearPending2faCookie(cookies, config);
        return authError('two_factor_challenge_expired');
      }

      const body = await parseBody(event.request, validateTotpInput);
      if (body instanceof Response) return body;
      const code = body.data.code;

      // Report every occurrence here, and do not end the request. Per-occurrence
      // is bounded on this endpoint — it is rate-limited by default and sits
      // behind a valid signed pending-2FA cookie, so a caller reaches at most
      // 10 lines per IP per 15 min before the 429 (measured against the limiter
      // `createAuthDeps` injects). And it must not end the request:
      // a backup code is hashed on its own row and needs no TOTP secret, so an
      // unreadable secret is exactly when the recovery path has to stay open.
      const secret = await decryptSecret(user.totpSecret, config.twoFactor.encryptionKey);
      if (secret === null) {
        deps.logger.error(
          `[auth] 2fa-verify: the stored TOTP secret could not be decrypted (user ${user.id}) — twoFactor.encryptionKey does not match the key it was enrolled with. TOTP codes cannot be checked until that key is restored; backup codes still redeem.`
        );
      }

      // Try the TOTP code first; a non-numeric/wrong code falls through to a
      // single-use backup-code redemption (atomic, owner-scoped). A wrong TOTP
      // can never accidentally burn a backup code — its hash won't match one.
      let verified =
        secret !== null && (await verifyTotp(secret, code, resolveTotpOptions(config.twoFactor)));
      if (!verified) {
        verified = await repos.backupCode.consumeIfUnused(user.id, hashBackupCode(code));
      }
      if (!verified) {
        // An unreadable secret keeps its 500 once the backup code missed too:
        // answering `invalid_code` would tell a user holding a correct TOTP
        // code that the code is wrong, and would hide the fault entirely.
        if (secret === null) return authError('totp_secret_unreadable');
        // Leave the pending cookie in place: the user may retry within the TTL,
        // and the rate limiter (not cookie invalidation) bounds brute force.
        return authError('invalid_code');
      }

      // Success: the request hands back the one slot it took — a shared address
      // is braked by wrong codes only. One slot and not a reset, because this
      // limiter is the whole defence of a 10⁶-code space: an attacker who can
      // complete a verify on an account of his own must not be able to clear
      // the budget he spent guessing at someone else's (two-factor.test.ts).
      await rateLimiter?.refund(getClientAddress());
      // Drop the pending cookie and start the real session (tagged with device
      // metadata for the session list).
      clearPending2faCookie(cookies, config);
      const established = await establishSession(
        cookies,
        user,
        config,
        repos,
        resolveSessionMeta(event, config)
      );
      if (!established) return authError('two_factor_challenge_expired');

      const safeUser = sanitizeUser(user);
      // Post-commit: the session is established and the pending cookie is gone
      // — there is no second attempt to fall back to.
      await notifyHook(deps, { site: 'two-factor', subject: user.id }, 'onLoginSuccess', safeUser);

      return Response.json({ user: safeUser });
    }
  };
}
