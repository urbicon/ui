import { randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { AuthConfig, TwoFactorConfig } from '../types.js';
import type { FullAuthUser } from './adapters/types.js';
import { hashToken } from './auth.js';
import { isSecureDeployment } from './cookie-policy.js';
import { parseDurationSeconds } from './duration.js';
import { createSignedToken, verifySignedToken } from './jwt.js';
import { base32Encode, type TotpAlgorithm } from './totp.js';

/**
 * Server-side plumbing for the TOTP two-factor flow that sits *between* the
 * crypto core (`totp.ts`) and the route handlers: the short-lived pending-2FA
 * token + its cookie (the bridge between the password step and the code step),
 * the config-defaults resolver, and backup-code generation. All zero-dep.
 */

const DEFAULT_PENDING_TTL = '5m';
const DEFAULT_BACKUP_CODE_COUNT = 10;

// ---- Pending-2FA cookie ---------------------------------------------------
//
// The pending token rides in its own cookie, NOT the session cookie — the
// handle hook only reads the session cookie, so a pending token never opens a
// protected route (it only lets the verify handler finish the login). Mirrors
// the passkey ceremony handle.

const PENDING_2FA_COOKIE = 'urbicon_2fa';

// `__Host-` blocks a sibling/parent subdomain from shadowing the cookie. It
// mandates Secure + Path=/ + no Domain, so a browser drops it over plain HTTP —
// use it only on HTTPS (`isSecureDeployment`) and fall back to the bare name for
// non-HTTPS dev. Set and read derive `secure` from the same predicate, so the
// name always agrees — across all three cookie configs, not just `jwt`.
function pending2faCookieName(secure: boolean): string {
  return secure ? `__Host-${PENDING_2FA_COOKIE}` : PENDING_2FA_COOKIE;
}

function pendingTtlSeconds(config: TwoFactorConfig | undefined): number {
  return parseDurationSeconds(config?.pendingTokenTtl ?? DEFAULT_PENDING_TTL);
}

/** Write the pending-2FA cookie (HttpOnly, SameSite=Strict, short-lived). */
export function setPending2faCookie<R extends string>(
  cookies: Cookies,
  token: string,
  config: AuthConfig<R>
): void {
  const secure = isSecureDeployment(config);
  cookies.set(pending2faCookieName(secure), token, {
    path: '/',
    httpOnly: true,
    secure,
    // The whole ceremony (login → verify) is same-origin fetch with no
    // navigation in between, so the tightest SameSite applies at no UX cost.
    sameSite: 'strict',
    maxAge: pendingTtlSeconds(config.twoFactor)
  });
}

export function readPending2faCookie<R extends string>(
  cookies: Cookies,
  config: AuthConfig<R>
): string | null {
  return cookies.get(pending2faCookieName(isSecureDeployment(config))) ?? null;
}

export function clearPending2faCookie<R extends string>(
  cookies: Cookies,
  config: AuthConfig<R>
): void {
  cookies.delete(pending2faCookieName(isSecureDeployment(config)), { path: '/' });
}

// ---- Pending-2FA token ----------------------------------------------------

/**
 * The `purpose` claim of the pending-2FA token — stamped at mint and required
 * verbatim by the verify (see `createSignedToken`'s purpose binding). Wire
 * contract for in-flight tokens; renaming it invalidates pending logins for
 * up to `pendingTokenTtl` (5 min default).
 */
const PENDING_2FA_TOKEN_PURPOSE = '2fa-pending';

interface Pending2faClaims extends Record<string, unknown> {
  /** Domain marker — must be exactly `true`, distinguishing this from a session token. */
  pending2fa: true;
  /** The user who passed the password step and now owes a second factor. */
  sub: string;
  /** The account's `tokenVersion` when the password was checked. */
  tokenVersion: number;
}

/** Whose password step a pending-2FA token stands for, and in which generation. */
export type Pending2fa = Pick<FullAuthUser, 'id' | 'tokenVersion'>;

/**
 * Mint the signed pending-2FA token issued after a correct password when the
 * account has 2FA on. Purpose-bound (`'2fa-pending'`) — `verifySessionToken`
 * rejects it in the primitive (its purpose is not `'session'`), so it can
 * never act as a session; the claim shape (`{ pending2fa: true, sub,
 * tokenVersion }`, no email/role) stays as defense in depth. Short-lived
 * (`twoFactor.pendingTokenTtl`, default 5 min). Signed with the existing
 * `jwt.secret`.
 */
export function createPending2faToken<R extends string>(
  user: Pending2fa,
  config: AuthConfig<R>
): Promise<string> {
  return createSignedToken(
    {
      pending2fa: true,
      sub: user.id,
      tokenVersion: user.tokenVersion
    } satisfies Pending2faClaims,
    config.jwt.secret,
    pendingTtlSeconds(config.twoFactor),
    PENDING_2FA_TOKEN_PURPOSE
  );
}

/**
 * Verify a pending-2FA token and return the user id and `tokenVersion` it was
 * minted for, or `null` when it is missing/expired/forged or not actually a
 * pending-2FA token. The caller compares the version with the account's: a new
 * password ends the step. The purpose binding in `verifySignedToken` rejects
 * any token minted for another purpose (session tokens included); the strict
 * claim-shape check stays on top as the domain-shape guard.
 */
export async function verifyPending2faToken<R extends string>(
  token: string,
  config: AuthConfig<R>
): Promise<Pending2fa | null> {
  const claims = await verifySignedToken<Pending2faClaims>(
    token,
    config.jwt.secret,
    PENDING_2FA_TOKEN_PURPOSE
  );
  if (!claims) return null;
  if (claims.pending2fa !== true) return null;
  if (typeof claims.sub !== 'string' || claims.sub.length === 0) return null;
  if (typeof claims.tokenVersion !== 'number') return null;
  return { id: claims.sub, tokenVersion: claims.tokenVersion };
}

// ---- TOTP option resolution -----------------------------------------------

export interface ResolvedTotpOptions {
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
  window: number;
}

/** Resolve the TOTP parameters from config, applying the RFC-6238 defaults. */
export function resolveTotpOptions(config: TwoFactorConfig): ResolvedTotpOptions {
  return {
    algorithm: config.algorithm ?? 'SHA-1',
    digits: config.digits ?? 6,
    period: config.period ?? 30,
    window: config.window ?? 1
  };
}

/**
 * The issuer label embedded in the otpauth URI (what the authenticator app
 * shows as the account's provider). Defaults to the host of `appUrl`; falls back
 * to a stable literal if `appUrl` can't be parsed.
 */
export function resolveIssuer<R extends string>(config: AuthConfig<R>): string {
  if (config.twoFactor?.issuer) return config.twoFactor.issuer;
  try {
    return new URL(config.appUrl).host;
  } catch {
    return 'Urbicon';
  }
}

// ---- Backup codes ---------------------------------------------------------

/** Normalise a user-entered (or generated) backup code to its hashing form. */
function normalizeBackupCode(code: string): string {
  // Strip the readability separators/spaces and upper-case, so the stored hash
  // matches whether the user types `ABCD-EFGH` or `abcdefgh`.
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** SHA-256 hash of a backup code (after normalisation). Stored, never the plaintext. */
export function hashBackupCode(code: string): string {
  return hashToken(normalizeBackupCode(code));
}

/**
 * Generate a fresh batch of backup codes. Returns the **plaintext** (shown to
 * the user exactly once) and their SHA-256 `hashes` (the only thing persisted).
 * Each code is 80 bits of entropy (10 random bytes → 16 Base32 chars), grouped
 * `XXXX-XXXX-XXXX-XXXX` for legibility — high enough that the SHA-256 hashes are
 * not offline-brute-forceable even on a DB leak.
 */
export function generateBackupCodes(count = DEFAULT_BACKUP_CODE_COUNT): {
  plain: string[];
  hashes: string[];
} {
  const plain: string[] = [];
  const hashes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = base32Encode(randomBytes(10));
    const code = raw.match(/.{1,4}/g)?.join('-') ?? raw;
    plain.push(code);
    hashes.push(hashBackupCode(code));
  }
  return { plain, hashes };
}

export function resolveBackupCodeCount(config: TwoFactorConfig): number {
  return config.backupCodeCount ?? DEFAULT_BACKUP_CODE_COUNT;
}
