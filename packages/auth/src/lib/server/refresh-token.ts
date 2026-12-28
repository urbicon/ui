import { randomUUID } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import type { AuthConfig, JwtConfig, RefreshTokenConfig } from '../types.js';
import type { FullAuthUser, RefreshTokenRecord, RefreshTokenRepository } from './adapters/types.js';
import { generateSecureToken, hashToken } from './auth.js';
import { assertCookieSameSiteSecure } from './cookie-policy.js';
import { parseDurationSeconds } from './duration.js';
import { sessionMaxAge } from './stay-signed-in.js';

const DEFAULT_ACCESS_TTL = '15m';
const DEFAULT_REFRESH_TTL = '30d';
const DEFAULT_COOKIE_NAME = 'refresh';
// Default to `/` so the handle hook can rotate transparently on any
// request. The cookie is httpOnly + secure + sameSite=lax, so same-origin
// scope is the right trade-off between scope-hardening and DX. Consumers
// can narrow to `/api/auth` via `cookiePath` — they then have to call
// `createRefreshHandler` explicitly instead of relying on the hook.
const DEFAULT_COOKIE_PATH = '/';

// Window in which a just-rotated predecessor is still accepted as "the
// loser of a concurrent rotation" instead of being flagged as a reuse. Real
// browsers fire parallel requests the moment the access cookie expires; two
// of them racing through the handle hook would otherwise revoke the whole
// family and log the user out. The window only ever applies while the token
// that replaced it leads to a live one — see `successorState`.
const ROTATION_GRACE_MS = 10_000;

// How many successors a spent token is followed through. Far more than parallel
// tabs rotate within the grace window; it bounds what one request can cost.
const MAX_SUCCESSOR_STEPS = 20;

/**
 * Whether the rotation that spent `spent` leads to a live token: `replacedById`
 * from row to row until one is live. A rotation race can only be lost against a
 * living session, and a token revoked by anything but a rotation (`revokeFamily`,
 * `revokeAllForUser`, a logout) names no successor, so the chain ends there.
 *
 * A live row in the same family is not the same thing. A rotation stores its
 * successor before it spends the predecessor, so one that loses to a kill
 * leaves a live row nobody holds the token of, until it takes it back.
 *
 * Without the optional `findById` only the first link can be checked. A family
 * that is live through some other row is then `unknown`: rotated on since, or
 * killed with such a leftover in it. So is a chain longer than
 * {@link MAX_SUCCESSOR_STEPS}.
 *
 * Wherever it is called it is the **last read before the mint**: a kill can
 * land between any two awaits, and the read that decides has to be the one
 * that sees it. With `findUser` after it, a bump + `revokeAllForUser` landing
 * in between hands `findUser` the new `tokenVersion`, and the session minted
 * from that survives the generation check for the whole access-token TTL
 * (measured over the handle: follow-up request authenticated). With `findUser`
 * before it, the worst a late kill leaves is a session on the old generation,
 * which the next request's generation check refuses.
 */
async function successorState(
  repo: RefreshTokenRepository,
  spent: RefreshTokenRecord
): Promise<'live' | 'dead' | 'unknown'> {
  if (repo.findById) {
    let row: RefreshTokenRecord | null = spent;
    for (let step = 0; step < MAX_SUCCESSOR_STEPS && row?.revokedAt; step++) {
      row = row.replacedById ? await repo.findById(row.replacedById) : null;
    }
    if (row?.revokedAt && row.replacedById) return 'unknown';
    return row && !row.revokedAt && row.expiresAt.getTime() > Date.now() ? 'live' : 'dead';
  }
  if (!spent.replacedById) return 'dead';
  const live = await repo.listActiveByUser(spent.userId);
  if (live.some(({ id }) => id === spent.replacedById)) return 'live';
  return live.some(({ family }) => family === spent.family) ? 'unknown' : 'dead';
}

/**
 * Resolve the effective JWT config when refresh-token rotation is opted in:
 * shortens the access-token TTL to `refreshToken.accessTokenTtl` (default 15m)
 * unless the caller has explicitly overridden `jwt.expiresIn`.
 */
export function resolveJwtConfig<R extends string>(config: AuthConfig<R>): JwtConfig {
  if (!config.refreshToken) return config.jwt;
  return {
    ...config.jwt,
    expiresIn: config.jwt.expiresIn ?? config.refreshToken.accessTokenTtl ?? DEFAULT_ACCESS_TTL
  };
}

function cookieOpts(config: RefreshTokenConfig, maxAge: number | undefined) {
  const sameSite = config.cookieSameSite ?? 'lax';
  // Defense in depth: assertAuthConfigValid catches this pair at wiring time,
  // but setRefreshCookie is reachable through establishSession with a
  // hand-built config that never passed a wiring entry point.
  const secure = assertCookieSameSiteSecure('refreshToken', sameSite, config.cookieSecure);
  return {
    path: config.cookiePath ?? DEFAULT_COOKIE_PATH,
    httpOnly: true,
    secure,
    sameSite,
    maxAge
  } as const;
}

export function refreshCookieName(config: RefreshTokenConfig): string {
  return config.cookieName ?? DEFAULT_COOKIE_NAME;
}

/**
 * Optional per-session metadata captured at issue time and carried forward
 * across rotations — surfaced by the session-listing feature so a user can
 * tell their devices apart. `ip` is only populated when the consumer opts in
 * via `config.sessions.storeIp`.
 */
export interface SessionMeta {
  userAgent?: string;
  ip?: string;
}

/**
 * Issue a brand-new refresh token (new family). Called from login / register /
 * passkey-auth after the access-token cookie has been set. Returns the raw
 * token so callers can write it to the cookie themselves — the hash is the
 * only thing stored server-side. `meta` (user-agent / ip) is persisted on the
 * row for session listing and is backward-compatible — omit it for the prior
 * behaviour.
 */
export async function issueRefreshToken(
  repo: RefreshTokenRepository,
  userId: string,
  config: RefreshTokenConfig,
  meta?: SessionMeta
): Promise<{ token: string; record: RefreshTokenRecord }> {
  const token = generateSecureToken();
  const ttl = parseDurationSeconds(config.refreshTokenTtl ?? DEFAULT_REFRESH_TTL);
  const record = await repo.create({
    userId,
    tokenHash: hashToken(token),
    family: randomUUID(),
    expiresAt: new Date(Date.now() + ttl * 1000),
    userAgent: meta?.userAgent,
    ip: meta?.ip
  });
  return { token, record };
}

export function setRefreshCookie(
  cookies: Cookies,
  token: string,
  config: RefreshTokenConfig
): void {
  const ttl = parseDurationSeconds(config.refreshTokenTtl ?? DEFAULT_REFRESH_TTL);
  cookies.set(refreshCookieName(config), token, cookieOpts(config, sessionMaxAge(cookies, ttl)));
}

export function clearRefreshCookie(cookies: Cookies, config: RefreshTokenConfig): void {
  cookies.delete(refreshCookieName(config), { path: config.cookiePath ?? DEFAULT_COOKIE_PATH });
}

export function readRefreshCookie(cookies: Cookies, config: RefreshTokenConfig): string | null {
  return cookies.get(refreshCookieName(config)) ?? null;
}

export type RotateOutcome<R extends string = string> =
  | { kind: 'rotated'; user: FullAuthUser<R>; token: string; record: RefreshTokenRecord }
  | { kind: 'race_ok'; user: FullAuthUser<R> }
  | { kind: 'superseded' }
  | { kind: 'reused'; userId: string }
  | { kind: 'expired' }
  | { kind: 'revoked' }
  | { kind: 'not_found' };

/**
 * Validate a refresh token and — if it's the current one in its family —
 * rotate it. Any of the following invalidate the attempt:
 *
 *   - token not found                           → `not_found`
 *   - token already revoked, outside grace      → `reused` (full family is revoked)
 *   - token already revoked, inside grace, its successors lead to a live token
 *                                               → `race_ok` (concurrent rotation)
 *   - the same, but they lead nowhere           → `reused` (a killed family has no race to lose)
 *   - the same, but that cannot be told         → `superseded` (no `findById` and rotated more than
 *                                                 once, or too many rotations to follow)
 *   - token past `expiresAt`                    → `expired`
 *
 * On success the old token is marked revoked with `replacedById` pointing at
 * the newly-issued successor, and both the raw token and its DB record are
 * returned so the caller can set the new cookie.
 *
 * Callers are responsible for (a) reading the user with `findUserById` and
 * passing it in, (b) clearing the cookie on any other failure outcome, and (c)
 * setting the new cookie on `rotated`. On `race_ok`, callers should re-issue
 * the access token but leave the refresh cookie untouched — the winner of
 * the race has already written the successor cookie to the same browser jar.
 * On `superseded` they refuse the request and leave both cookies untouched, for
 * the same reason.
 */
export async function rotateRefreshToken<R extends string = string>(
  repo: RefreshTokenRepository,
  rawToken: string,
  findUser: (userId: string) => Promise<FullAuthUser<R> | null>,
  config: RefreshTokenConfig
): Promise<RotateOutcome<R>> {
  const tokenHash = hashToken(rawToken);
  const existing = await repo.findByHash(tokenHash);
  if (!existing) return { kind: 'not_found' };

  if (existing.revokedAt) {
    // Concurrent-rotation grace: a real browser fires parallel requests the
    // moment the access cookie expires. The winner rotates; the loser reads
    // the predecessor as revoked-with-replacedById. If the revoke is within
    // the grace window we treat it as a race, not a replay.
    const age = Date.now() - existing.revokedAt.getTime();
    if (existing.replacedById && age <= ROTATION_GRACE_MS) {
      const user = await findUser(existing.userId);
      if (!user) return { kind: 'revoked' };
      // Last read before the mint — after `findUser`, see `successorState`.
      const state = await successorState(repo, existing);
      if (state === 'live') return { kind: 'race_ok', user };
      if (state === 'unknown') return { kind: 'superseded' };
    }
    // Outside grace, or no live successor left: genuine reuse → compromise the
    // entire family. After a kill this revokes nothing further, but it keeps
    // the two rejections on one path.
    await repo.revokeFamily(existing.family);
    return { kind: 'reused', userId: existing.userId };
  }

  if (existing.expiresAt.getTime() < Date.now()) {
    await repo.revoke(existing.id);
    return { kind: 'expired' };
  }

  const user = await findUser(existing.userId);
  if (!user) {
    await repo.revoke(existing.id);
    return { kind: 'revoked' };
  }

  const successorToken = generateSecureToken();
  const ttl = parseDurationSeconds(config.refreshTokenTtl ?? DEFAULT_REFRESH_TTL);
  const successor = await repo.create({
    userId: existing.userId,
    tokenHash: hashToken(successorToken),
    family: existing.family,
    expiresAt: new Date(Date.now() + ttl * 1000),
    // Carry the device metadata across rotation so the session keeps its
    // identity (the live row in a family is what the session list shows).
    userAgent: existing.userAgent ?? undefined,
    ip: existing.ip ?? undefined
  });

  let won: boolean;
  try {
    // CAS revoke of the predecessor: succeeds only while it is still live.
    // Two concurrent first-rotations of the same token both reach here, each
    // having created a successor — but exactly one `revoke` returns true.
    won = await repo.revoke(existing.id, successor.id);
  } catch (err) {
    // Revoke threw (store error). A live successor with a non-revoked
    // predecessor would leave the family with two live tokens — a zombie that
    // defeats reuse-detection. Best-effort rollback: revoke the just-created
    // successor so the family is only the original (still-live) token. The
    // caller will see this as an error and retry.
    try {
      await repo.revoke(successor.id);
    } catch {
      // Both the predecessor-revoke AND the successor-rollback failed. We can
      // no longer guarantee a single live token, so fail safe: burn the whole
      // family. A defeated reuse-detection (two live tokens) is worse than
      // forcing this device to re-authenticate. If even this throws, there's
      // nothing more we can do — surface the original error regardless.
      await repo.revokeFamily(existing.family).catch(() => {});
    }
    throw err;
  }

  if (!won) {
    // Lost the rotation race: a concurrent request already revoked the
    // predecessor and wrote the real successor cookie to the browser jar.
    // Roll back our orphan successor so only one live token remains, then
    // report a race — the caller reissues just the access token and leaves
    // the refresh cookie alone (the winner's value stands).
    await repo.revoke(successor.id).catch(() => {});
    // Unless nothing revoked it *for* a successor: a kill that landed between
    // our read and the CAS names none, and the token that was live a moment ago
    // is now simply revoked — not raced. Last read before the mint (`user` was
    // read above).
    const spent = await repo.findByHash(tokenHash);
    const state = spent ? await successorState(repo, spent) : 'dead';
    if (state === 'unknown') return { kind: 'superseded' };
    return state === 'live' ? { kind: 'race_ok', user } : { kind: 'revoked' };
  }

  return { kind: 'rotated', user, token: successorToken, record: successor };
}

// Plenty for a client that has to wait for its answer before it rotates again,
// few enough that a store whose listing never empties cannot hold the request.
const MAX_REVOKE_ROUNDS = 20;

/**
 * Revoke every live refresh token of an account, the ones rotations hand out in
 * the meantime included. Throws when the store failed or tokens were still live
 * after {@link MAX_REVOKE_ROUNDS} rounds, or after two in a row in which every
 * revoke failed: the request is waiting, and a store that is down stays down.
 *
 * `revokeAllForUser` alone does not reach them. In a database it is one
 * statement over the rows it saw when it started, and a rotation that inserts
 * its successor and spends the predecessor while that statement runs leaves the
 * successor live. An empty listing proves that no token anyone holds is left: a
 * successor is stored before its predecessor is spent, so one of the two is
 * always in it. A rotation that read its token before the revoke can still
 * store a successor afterwards; it finds the token spent, keeps the successor
 * to itself, and `successorState` does not take it for a session.
 */
export async function revokeAllSessions(
  repo: RefreshTokenRepository,
  userId: string
): Promise<void> {
  // A write that fails must not spare the tokens the others still reach, but it
  // is reported either way.
  const failures: unknown[] = [];
  const attempt = async (write: () => Promise<unknown>) => {
    try {
      await write();
      return true;
    } catch (err) {
      failures.push(err);
      return false;
    }
  };

  await attempt(() => repo.revokeAllForUser(userId));
  let failedRounds = 0;
  for (let round = 0; round < MAX_REVOKE_ROUNDS; round++) {
    const live = await repo.listActiveByUser(userId);
    if (live.length === 0) {
      if (failures.length > 0) throw failures[0];
      return;
    }
    let reached = false;
    for (const { id } of live) if (await attempt(() => repo.revoke(id))) reached = true;
    failedRounds = reached ? 0 : failedRounds + 1;
    if (failedRounds === 2) throw failures[0];
  }
  throw new Error(
    `refresh tokens still listed as live after ${MAX_REVOKE_ROUNDS} rounds of revoking: check that the adapter's listActiveByUser leaves out revoked rows`,
    { cause: failures[0] }
  );
}

/**
 * Revoke the refresh token sitting in the request cookie (if any). Used by
 * logout to invalidate the current device's token without touching other
 * active sessions. No-ops when the cookie is absent or the DB row is missing.
 *
 * A token that is already revoked — before the read, or between the read and
 * the revoke — takes its whole family with it. Either a stolen copy is being
 * presented, as on the rotation path, or a parallel request of this browser
 * has just rotated it, and the successor belongs to the session being ended.
 */
export async function revokeRefreshFromCookie(
  cookies: Cookies,
  repo: RefreshTokenRepository,
  config: RefreshTokenConfig
): Promise<void> {
  const raw = readRefreshCookie(cookies, config);
  if (!raw) return;
  const record = await repo.findByHash(hashToken(raw));
  if (!record) return;
  if (record.revokedAt || !(await repo.revoke(record.id))) {
    await repo.revokeFamily(record.family);
  }
}
