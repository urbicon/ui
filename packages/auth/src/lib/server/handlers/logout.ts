import type { RequestHandler } from '@sveltejs/kit';
import { endAllSessions } from '../credential-generation.js';
import type { AuthDeps } from '../deps.js';
import { revokeRefreshFromCookie } from '../refresh-token.js';
import { endSession } from '../session.js';
import { privateEndpoints, requireSessionUser } from './_shared.js';

export interface LogoutHandlerOptions {
  /**
   * End **every** session of the account on logout, not just this browser's:
   * bump the user's `tokenVersion`, so the generation check `createAuthHandle`
   * runs on each request refuses every access token minted before it, and —
   * with `config.refreshToken` configured — revoke every refresh family, so
   * nothing can rotate back in.
   *
   * Without it, logout revokes the refresh token the cookie carries and clears
   * both cookies — which ends the session in *this* browser, while a copy of
   * the access JWT taken beforehand (a `curl` session, a shared machine) keeps
   * verifying until `jwt.expiresIn` elapses. Nothing about that token is stored
   * server-side, so nothing local can refuse it.
   *
   * The price is that both writes are per user, not per session. Another
   * device is signed out until someone signs in again, and the refusals clear
   * its cookies as they go: the guard's `401` carries the clear for whichever
   * cookie it was refused on, so a still-valid access cookie goes on the first
   * request and the revoked refresh token on the next. From there the device
   * sends no session cookie and a refusal costs no repository write. Sign a
   * *specific* device out with `createSessionsHandlers`' `revoke` /
   * `revokeOthers` instead; that path leaves `tokenVersion` alone.
   *
   * Defaults to `false`: no write beyond this browser's own refresh token.
   */
  invalidateAccessTokens?: boolean;
}

/**
 * End the caller's session: revoke the refresh token their cookie carries
 * (when rotation is configured) and clear both cookies. It requires no valid
 * session — a request whose access token has already expired still answers
 * `{ success: true }` with the cookies dropped.
 *
 * What it cannot end is an access token that left the browser: pass
 * `{ invalidateAccessTokens: true }` to end every session of the account
 * instead, at the price of signing the user's other devices out. See
 * docs/AUTH.md → Logout.
 */
export function createLogoutHandler<R extends string>(
  deps: AuthDeps<R>,
  options: LogoutHandlerOptions = {}
): { POST: RequestHandler } {
  return privateEndpoints({
    POST: async ({ cookies }) => {
      // Resolves the user from the session cookie, so this runs before the
      // `finally` below clears it. Every write is best-effort, and bump and
      // revoke are reported separately: an operator has to be able to tell a
      // bump that landed without its family revoke — access tokens dead
      // everywhere, refresh families alive, so every other device rotates back
      // in on its next page navigation — from a logout that invalidated nothing.
      if (options.invalidateAccessTokens) {
        const { user, refreshToken } = deps.repos;
        const reports = {
          'token-version bump': '[auth] logout: token-version bump failed',
          'refresh-token revoke': '[auth] logout: refresh-family revoke failed'
        };
        try {
          const caller = await requireSessionUser(deps, cookies);
          const failures = caller
            ? await endAllSessions(
                { user, refreshToken: deps.config.refreshToken && refreshToken },
                caller.id
              )
            : [];
          for (const { step, error } of failures) deps.logger.error(reports[step], error);
        } catch (err) {
          deps.logger.error(reports['token-version bump'], err);
        }
      }

      // Revoke first (cookies still carry the token), then clear in a finally
      // so a transient repo failure cannot leave the client with a valid
      // refresh cookie. Repo errors are logged but not propagated — from the
      // user's perspective logout has already happened once cookies are gone.
      try {
        if (deps.config.refreshToken && deps.repos.refreshToken) {
          await revokeRefreshFromCookie(cookies, deps.repos.refreshToken, deps.config.refreshToken);
        }
      } catch (err) {
        deps.logger.error('[auth] logout: refresh-token revoke failed', err);
      } finally {
        endSession(cookies, deps.config);
      }
      return Response.json({ success: true });
    }
  });
}
