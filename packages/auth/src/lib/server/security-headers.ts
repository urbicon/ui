import './server-only.js';

/**
 * Response security headers applied by `createAuthHandle`.
 *
 * There is a default for `X-Content-Type-Options`, `X-Frame-Options`,
 * `Referrer-Policy`, `Permissions-Policy`, CSP and — over HTTPS — HSTS. The
 * defaults fill gaps: a header the app put on the response itself (a route's
 * `setHeaders`, a handle further in, SvelteKit's own `csp` option) stays as it
 * is. Two things override it: a policy string configured here, and
 * `X-Content-Type-Options`, whose only value is `nosniff`.
 *
 * Configurable (via {@link SecurityHeadersConfig}, exposed as
 * `AuthConfig.securityHeaders`): HSTS and CSP.
 */
export interface SecurityHeadersConfig {
  /**
   * `Strict-Transport-Security` policy value. Emitted only in a secure
   * deployment (HTTPS — see the `secure` flag passed by `createAuthHandle`,
   * derived from `isSecureDeployment`); over plain HTTP browsers ignore the
   * header anyway and emitting it during local dev would pin `localhost` to
   * HTTPS. Behind a TLS-terminating proxy keep `cookieSecure` truthy on all
   * three cookie configs (the standard setup) so HSTS stays enabled.
   *
   * - omitted → default `max-age=63072000; includeSubDomains` (2 years), unless
   *   the response already carries the header.
   * - string → used verbatim (e.g. add `; preload` once you are sure), over any
   *   value the response carries.
   * - `false` → add nothing; a header the app sets itself stays.
   */
  hsts?: string | false;
  /**
   * `Content-Security-Policy` value. A full policy is app-specific (its
   * `script-src`/`style-src`/… depend on what the app loads), so this is a
   * hook rather than a complete policy.
   *
   * - omitted → safe baseline `frame-ancestors 'none'`, which blocks framing
   *   (clickjacking) — the modern complement to `X-Frame-Options: DENY` —
   *   without restricting the app's own resources. A response that carries a
   *   CSP keeps it, and one that carries `X-Frame-Options: DENY` or `SAMEORIGIN`
   *   gets no baseline: browsers follow `frame-ancestors` over that header, so
   *   adding it would overrule the app's framing decision. Any other value of
   *   the header has no effect in a browser, so the baseline stays.
   * - string → used verbatim, over any policy the response carries. For a policy
   *   with nonces or hashes use SvelteKit's `csp` option and leave this unset.
   * - `false` → add nothing; a policy the app sets itself stays.
   */
  csp?: string | false;
}

const DEFAULT_HSTS = 'max-age=63072000; includeSubDomains';
const DEFAULT_CSP = "frame-ancestors 'none'";

/**
 * The `X-Frame-Options` values browsers act on; they ignore the header for any
 * other. One that is set twice reads as a comma-separated list.
 */
const EFFECTIVE_FRAME_OPTIONS = /(^|,)\s*(deny|sameorigin)\s*(,|$)/i;

export interface ApplySecurityHeadersOptions extends SecurityHeadersConfig {
  /**
   * Whether the deployment serves over HTTPS. Gates HSTS (default `true`).
   * `createAuthHandle` derives this from `isSecureDeployment(config)` — an
   * explicit `cookieSecure: false` on the session, CSRF or refresh cookie.
   */
  secure?: boolean;
}

export function applySecurityHeaders(
  response: Response,
  options?: ApplySecurityHeadersOptions
): Response {
  const headers = new Headers(response.headers);
  const appDecidesFraming = EFFECTIVE_FRAME_OPTIONS.test(headers.get('X-Frame-Options') ?? '');
  const fill = (name: string, value: string) => {
    if (!headers.has(name)) headers.set(name, value);
  };
  headers.set('X-Content-Type-Options', 'nosniff');
  fill('X-Frame-Options', 'DENY');
  fill('Referrer-Policy', 'strict-origin-when-cross-origin');
  fill('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

  // HSTS — only meaningful over HTTPS. A consumer can opt out with `hsts: false`.
  if (options?.secure !== false) {
    if (options?.hsts) headers.set('Strict-Transport-Security', options.hsts);
    else if (options?.hsts !== false) fill('Strict-Transport-Security', DEFAULT_HSTS);
  }

  // CSP — safe framing baseline by default; opt out with `csp: false`.
  if (options?.csp) headers.set('Content-Security-Policy', options.csp);
  else if (options?.csp !== false && !appDecidesFraming) {
    fill('Content-Security-Policy', DEFAULT_CSP);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}
