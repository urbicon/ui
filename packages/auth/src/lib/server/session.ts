import type { Cookies } from '@sveltejs/kit';
import type { AuthConfig, AuthLogger, AuthSession, JwtConfig } from '../types.js';
import type { FullAuthUser, RefreshTokenRepository, UserRepository } from './adapters/types.js';
import { assertCookieSameSiteSecure } from './cookie-policy.js';
import { readIfSameGeneration } from './credential-generation.js';
import { assertReposMatchConfig } from './deps.js';
import { parseDurationSeconds } from './duration.js';
import { createSessionToken, verifySessionToken } from './jwt.js';
import {
  clearRefreshCookie,
  issueRefreshToken,
  type RotateOutcome,
  resolveJwtConfig,
  type SessionMeta,
  setRefreshCookie
} from './refresh-token.js';
import { forgetStaySignedIn, sessionMaxAge } from './stay-signed-in.js';

/**
 * Build the per-session metadata (user-agent + optional IP) from a request
 * event. The IP is captured only when the consumer opts in via
 * `config.sessions.storeIp` (it's personal data). Pass the result to
 * {@link establishSession} so login/register/passkey sessions appear in the
 * session list with a recognisable device.
 */
export function resolveSessionMeta(
  event: { request: Request; getClientAddress: () => string },
  config: { sessions?: { storeIp?: boolean } }
): SessionMeta {
  return {
    userAgent: event.request.headers.get('user-agent') ?? undefined,
    ip: config.sessions?.storeIp ? event.getClientAddress() : undefined
  };
}

function cookieName(config: JwtConfig): string {
  return config.cookieName ?? 'session';
}

/**
 * Resolve the session cookie's Domain attribute (`jwt.cookieDomain`). A
 * `__Host-`-prefixed cookie name REQUIRES a host-scoped cookie, so a browser
 * rejects the combination with a Domain attribute wholesale — the session
 * would silently never be set (nor cleared). Fail loudly instead, in the same
 * spirit as {@link assertCookieSameSiteSecure}. One helper shared by
 * {@link setSessionCookie} and {@link clearSessionCookie} so set and clear can
 * never drift apart.
 */
function resolveCookieDomain(config: JwtConfig): string | undefined {
  if (!config.cookieDomain) return undefined;
  if (cookieName(config).startsWith('__Host-')) {
    throw new Error(
      '[auth] jwt.cookieDomain cannot be combined with a "__Host-"-prefixed cookieName — browsers reject a __Host- cookie that carries a Domain attribute, so the session cookie would silently never be set (or cleared).'
    );
  }
  return config.cookieDomain;
}

export async function setSessionCookie<R extends string>(
  cookies: Cookies,
  payload: AuthSession<R>,
  config: JwtConfig
): Promise<void> {
  const domain = resolveCookieDomain(config);
  const token = await createSessionToken(payload, config);
  const maxAge = sessionMaxAge(cookies, parseDurationSeconds(config.expiresIn ?? '7d'));
  const sameSite = config.cookieSameSite ?? 'lax';
  cookies.set(cookieName(config), token, {
    path: '/',
    httpOnly: true,
    // Defense in depth: assertJwtConfigValid catches this pair at wiring time,
    // but setSessionCookie is reachable through establishSession with a
    // hand-built config that never passed a wiring entry point.
    secure: assertCookieSameSiteSecure('jwt', sameSite, config.cookieSecure),
    sameSite,
    maxAge,
    ...(domain !== undefined ? { domain } : {})
  });
}

/**
 * Delete the session cookie, mirroring {@link setSessionCookie}'s Path AND
 * Domain attributes. The symmetry is load-bearing: a delete whose Domain does
 * not match the set targets a *different* cookie as far as the browser is
 * concerned, and the session would survive logout.
 */
export function clearSessionCookie(cookies: Cookies, config: JwtConfig): void {
  const domain = resolveCookieDomain(config);
  cookies.delete(cookieName(config), {
    path: '/',
    ...(domain !== undefined ? { domain } : {})
  });
}

export async function getSessionFromCookie<R extends string>(
  cookies: Cookies,
  config: JwtConfig,
  // Sink for verify-path misconfiguration warnings (broken previousSecrets /
  // key material). Default console; the handle hook and requireSessionUser
  // thread the configured AuthLogger through.
  logger?: AuthLogger
): Promise<AuthSession<R> | null> {
  const token = cookies.get(cookieName(config));
  if (!token) return null;
  return verifySessionToken<R>(token, config, logger);
}

/**
 * Build the JWT session payload from a user row. One copy on purpose — this
 * literal existed five times (handle hook ×2, refresh handler ×2, here): a
 * field drifting in one copy (say, a forgotten `tokenVersion`) would mint
 * sessions that bypass the "log out everywhere" revocation check.
 */
export function sessionPayload<R extends string>(
  user: Pick<FullAuthUser<R>, 'id' | 'email' | 'role' | 'tokenVersion'>
): AuthSession<R> {
  return {
    userId: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion
  };
}

/**
 * Apply a refresh-rotation outcome to the response cookies — the single
 * policy shared by the transparent handle-hook path and the explicit refresh
 * endpoint (previously two full copies):
 *
 * - `'rotated'` — fresh access token AND the successor refresh cookie.
 * - `'race_ok'` — concurrent-rotation loser: fresh access token only. The
 *   winner's response is already writing the successor refresh cookie to the
 *   same browser jar; touching it here would clobber the winner's value.
 * - `'superseded'` — nobody is signed in on this request, and both cookies stay:
 *   a later rotation of the same session may have written them.
 * - anything else (`reused`/`expired`/`not_found`/`revoked`) — drop both
 *   cookies.
 *
 * Returns the authenticated user (for `locals` / the response body), or
 * `null` when the outcome signs nobody in.
 */
export async function applyRotationOutcome<R extends string>(
  cookies: Cookies,
  outcome: RotateOutcome<R>,
  config: AuthConfig<R>
): Promise<FullAuthUser<R> | null> {
  if (outcome.kind === 'rotated') {
    // A rotation can only have happened with refresh tokens configured; fail
    // loud on a caller violating that rather than silently skipping the cookie.
    if (!config.refreshToken) {
      throw new Error('[auth] applyRotationOutcome: rotated outcome without config.refreshToken');
    }
    await setSessionCookie(cookies, sessionPayload(outcome.user), resolveJwtConfig(config));
    setRefreshCookie(cookies, outcome.token, config.refreshToken);
    return outcome.user;
  }
  if (outcome.kind === 'race_ok') {
    await setSessionCookie(cookies, sessionPayload(outcome.user), resolveJwtConfig(config));
    return outcome.user;
  }
  if (outcome.kind === 'superseded') return null;
  endSession(cookies, config);
  return null;
}

/**
 * Issue the full client-side session state after authentication: sets the
 * access-token cookie and — when refresh-token rotation is configured —
 * additionally issues and persists a fresh refresh token. Handlers should
 * prefer this over calling `setSessionCookie` directly so the refresh
 * semantics stay in one place.
 *
 * Returns whether the session stands. With `repos.user` present (the bundle an
 * adapter returns has it), `false` means the account's `tokenVersion` moved on
 * since `user` was read, or the account is gone: a password reset overtook
 * this sign-in. No cookie is set then and the refresh family is revoked, so
 * answer the request as a failed sign-in. Without `repos.user` nothing is
 * checked and the result is always `true`.
 */
export async function establishSession<R extends string>(
  cookies: Cookies,
  user: FullAuthUser<R>,
  config: AuthConfig<R>,
  repos: {
    user?: Pick<UserRepository<R>, 'findById'>;
    refreshToken?: RefreshTokenRepository;
  },
  meta?: SessionMeta
): Promise<boolean> {
  // Defense-in-depth: establishSession is a public export, so a consumer could
  // reach it (or hand-build AuthDeps) without going through the
  // createAuthDeps/createAuthHandle wiring that normally asserts this. Re-assert
  // here — negligible cost — so config.refreshToken can never silently skip the
  // refresh cookie regardless of the call path.
  assertReposMatchConfig(config, repos);

  // Stored first, checked second, handed out last (credential-generation.ts).
  // config.refreshToken now implies repos.refreshToken (asserted above); the `&&`
  // is the type-narrowing form of that invariant, not a degradation path.
  const refresh =
    config.refreshToken && repos.refreshToken
      ? await issueRefreshToken(repos.refreshToken, user.id, config.refreshToken, meta)
      : null;
  if (repos.user && !(await readIfSameGeneration(repos.user, user))) {
    if (refresh) await repos.refreshToken?.revokeFamily(refresh.record.family);
    return false;
  }

  await setSessionCookie(cookies, sessionPayload(user), resolveJwtConfig(config));
  if (refresh && config.refreshToken) setRefreshCookie(cookies, refresh.token, config.refreshToken);
  return true;
}

/**
 * Tear down the full session: clears the access-token cookie and, when
 * refresh-token rotation is configured, additionally clears the refresh
 * cookie. Callers are responsible for revoking the matching `RefreshToken`
 * row if they want to invalidate server-side — see
 * `revokeRefreshFromCookie` for that.
 */
export function endSession<R extends string>(cookies: Cookies, config: AuthConfig<R>): void {
  clearSessionCookie(cookies, config.jwt);
  if (config.refreshToken) clearRefreshCookie(cookies, config.refreshToken);
  forgetStaySignedIn(cookies);
}
