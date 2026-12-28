import './server-only.js';
import type { Cookies } from '@sveltejs/kit';
import type { JwtConfig } from '../types.js';
import { assertCookieSameSiteSecure } from './cookie-policy.js';

const COOKIE_NAME = 'urbicon_browser_session';

/**
 * Note what the reader answered to "Remember me", before their session is
 * issued. `false` lets the session end with the browser, anything else leaves
 * the configured lifetimes alone.
 *
 * The note is a cookie that ends with the browser itself, next to the two it
 * speaks for. So the second-factor step, every rotation and a password change
 * keep to the answer without being told it. It is no secret and guards nothing:
 * changing it only changes how long one's own browser keeps a cookie.
 */
export function noteStaySignedIn(cookies: Cookies, config: JwtConfig, answer: unknown): void {
  if (answer !== false) {
    forgetStaySignedIn(cookies);
    return;
  }
  const sameSite = config.cookieSameSite ?? 'lax';
  cookies.set(COOKIE_NAME, '1', {
    path: '/',
    httpOnly: true,
    // As the session cookie, so that no request to this host carries one
    // without the other.
    secure: assertCookieSameSiteSecure('jwt', sameSite, config.cookieSecure),
    sameSite
  });
}

export function forgetStaySignedIn(cookies: Cookies): void {
  if (cookies.get(COOKIE_NAME)) cookies.delete(COOKIE_NAME, { path: '/' });
}

/** The `maxAge` of a session cookie: `ttl`, or none where it ends with the browser. */
export function sessionMaxAge(cookies: Cookies, ttl: number): number | undefined {
  return cookies.get(COOKIE_NAME) ? undefined : ttl;
}
