import '../server-only.js';

/**
 * SSRF guard for Web-Push endpoints.
 *
 * An authenticated user supplies the push `endpoint` URL, and the server later
 * does `fetch(endpoint, …)` to deliver notifications (see `push.ts`). Without a
 * guard a user could point the endpoint at an internal address
 * (`https://169.254.169.254/…` for cloud metadata, `https://127.0.0.1/…`,
 * RFC 1918 ranges) and turn the push sender into an SSRF probe.
 *
 * The baseline guard is: HTTPS only, and reject literal private / loopback /
 * link-local / unspecified IP hosts (v4 and v6) plus localhost names. An
 * optional host allowlist narrows further to known push services.
 *
 * The sender follows no redirect, or a public host could hand the request on to
 * an internal one after this check.
 *
 * Note: this checks the URL host, not a resolved IP — it is not a defense
 * against DNS rebinding (a public name resolving to a private IP). Pair with an
 * egress firewall / `allowedHosts` allowlist where that matters.
 */

function isPrivateIPv4(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const octets = m.slice(1).map((o) => Number(o));
  if (octets.some((o) => o > 255)) return false; // not a valid IPv4 literal
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8 "this" network
  if (a === 10) return true; // 10/8 private
  if (a === 127) return true; // 127/8 loopback
  if (a === 169 && b === 254) return true; // 169.254/16 link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16/12 private
  if (a === 192 && b === 168) return true; // 192.168/16 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64/10 CGNAT
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18/15 benchmarking
  if (a >= 224) return true; // multicast, reserved, broadcast
  return false;
}

/**
 * Everything outside 2000::/3, the only block handed out for global unicast:
 * loopback, link-local, unique-local, multicast, and the ranges that carry an
 * IPv4 address in them (mapped, translated, NAT64). Inside it, Teredo
 * (2001::/32) and 6to4 (2002::/16) carry one as well.
 */
function isNonPublicIPv6(host: string): boolean {
  if (!host.startsWith('[')) return false;
  // The URL parser has written the address in its shortest form, so an empty
  // group is the start of a run of zeros.
  const [first, second] = host.slice(1, -1).split(':');
  const high = Number.parseInt(first || '0', 16);
  if ((high & 0xe000) !== 0x2000) return true;
  return high === 0x2002 || (high === 0x2001 && Number.parseInt(second || '0', 16) === 0);
}

function isLocalHostname(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'localhost' || h.endsWith('.localhost');
}

/**
 * True when `endpoint` is a syntactically valid HTTPS URL to a host that is not
 * a private/loopback/link-local IP literal or a localhost name.
 */
export function isPublicHttpsEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== 'string' || endpoint.length === 0 || endpoint.length > 2048) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  // Strip a trailing dot: `localhost.` / `127.0.0.1.` are FQDN forms that still
  // resolve locally but would slip past the name/IP checks otherwise.
  const host = url.hostname.replace(/\.$/, '');
  if (isLocalHostname(host)) return false;
  if (isPrivateIPv4(host)) return false;
  if (isNonPublicIPv6(host)) return false;
  return true;
}

/**
 * Full acceptance check for a push endpoint: the baseline {@link
 * isPublicHttpsEndpoint} guard plus, when `allowedHosts` is non-empty, a
 * suffix-match allowlist (`'push.apple.com'` matches `web.push.apple.com`).
 */
export function isAllowedPushEndpoint(endpoint: unknown, allowedHosts?: string[]): boolean {
  if (!isPublicHttpsEndpoint(endpoint)) return false;
  if (!allowedHosts || allowedHosts.length === 0) return true;
  const host = new URL(endpoint as string).hostname.toLowerCase();
  return allowedHosts.some((raw) => {
    const allowed = raw.toLowerCase().replace(/^\./, '');
    return host === allowed || host.endsWith(`.${allowed}`);
  });
}
