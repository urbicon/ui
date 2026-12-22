import './server-only.js';
import type { FullAuthUser, UserRepository } from './adapters/types.js';
import { generateSecureToken, hashToken } from './auth.js';
import type { AuthDeps } from './deps.js';
import { revokeAllSessions } from './refresh-token.js';

/**
 * What a new password ends, and how a request already under way finds out.
 *
 * `tokenVersion` is the account's credential generation: every session, every
 * pending second-factor step, every mailed link and every re-authentication
 * belongs to the generation its account row was read in. A handler that checks
 * a password spends tens of milliseconds between that read and its write, so
 * both sides follow an order:
 *
 * - **Ending a generation** ({@link endCredentialGeneration}): store the new
 *   hash, bump, revoke, bump again, void the mailed tokens. The hash comes
 *   first, so no row pairs the new generation with the old password. The first
 *   bump precedes the revoke, so a sign-in whose session is stored too late to
 *   be revoked is caught by the check below. The second bump is for a refresh
 *   rotation that read the row between the first one and the revoke: its
 *   refresh token is revoked, but its access token carries the generation in
 *   between.
 * - **Issuing in one** (`establishSession`, {@link mailedTokenStands}): store,
 *   re-read, and only then hand out. A check before the store narrows the
 *   race; the one after it closes it.
 */

/** The account row an issuer or a re-authentication started from. */
type Generation = Pick<FullAuthUser, 'id' | 'tokenVersion'>;

/**
 * The account as it is now, or `null` when it is gone or no longer in the
 * generation `user` was read in.
 */
export async function readIfSameGeneration<R extends string>(
  users: Pick<UserRepository<R>, 'findById'>,
  user: Generation
): Promise<FullAuthUser<R> | null> {
  const row = await users.findById(user.id);
  return row?.tokenVersion === user.tokenVersion ? row : null;
}

/**
 * Store a new hash over the one `user` was read with, and only over that one.
 * `false` means another password was stored in the meantime, and nothing was
 * written.
 *
 * Compares the hash rather than the generation, because a new password stores
 * its hash before it bumps: in between, the generation still matches.
 */
export async function replacePasswordHash<R extends string>(
  users: UserRepository<R>,
  user: Pick<FullAuthUser<R>, 'id' | 'passwordHash'>,
  passwordHash: string
): Promise<boolean> {
  if (users.updatePasswordIfCurrent) {
    return users.updatePasswordIfCurrent(user.id, user.passwordHash, passwordHash);
  }
  // An adapter without the compare-and-set keeps a window of one round trip.
  const row = await users.findById(user.id);
  if (row?.passwordHash !== user.passwordHash) return false;
  await users.updatePassword(user.id, passwordHash);
  return true;
}

/**
 * End everything issued under the account's previous password. Call it right
 * after the new hash is stored. Returns the account in its new generation, or
 * `null` when it is gone.
 */
export async function endCredentialGeneration<R extends string>(
  { repos, logger }: Pick<AuthDeps<R>, 'repos' | 'logger'>,
  userId: string
): Promise<FullAuthUser<R> | null> {
  await repos.user.incrementTokenVersion(userId);
  if (repos.refreshToken) {
    if (!(await revokeAllSessions(repos.refreshToken, userId))) {
      logger.error(
        `[auth] a new password left refresh tokens live (user ${userId}): revoke them by hand, and check that the adapter's listActiveByUser leaves out revoked rows`
      );
    }
    await repos.user.incrementTokenVersion(userId);
  }
  const row = await repos.user.findById(userId);
  if (row) {
    await voidResetToken(repos.user, row);
    await voidEmailChange(repos.user, row);
  }
  return row;
}

/**
 * Whether the token just stored in `field` may be mailed: the account is still
 * in the generation, and at the address, the request read. If not, the token
 * is void and must not be sent.
 */
export async function mailedTokenStands<R extends string>(
  users: UserRepository<R>,
  user: Generation & Pick<FullAuthUser<R>, 'email'>,
  field: 'passwordResetToken' | 'emailChangeToken',
  tokenHash: string
): Promise<boolean> {
  const row = await users.findById(user.id);
  if (row?.tokenVersion === user.tokenVersion && row.email === user.email) return true;
  // A newer request may have replaced it already; that one is not ours to void.
  if (row?.[field] === tokenHash) {
    await (field === 'passwordResetToken' ? voidResetToken : voidEmailChange)(users, row);
  }
  return false;
}

// Both voids act only on a token `row` shows. The contract lets an adapter
// throw from the methods of a feature its app never mounts, and an account
// that shows a token has the feature mounted.

/** Void the account's outstanding password-reset link: claiming it clears it. */
export async function voidResetToken<R extends string>(
  users: UserRepository<R>,
  row: FullAuthUser<R>
): Promise<void> {
  if (row.passwordResetToken) await users.consumeResetToken(row.passwordResetToken);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Void the account's pending address change. Claiming its token would apply the
 * change, so it is replaced by one nobody holds and that has expired, and the
 * claim of an expired token clears the columns. A day back rather than the
 * epoch: MySQL's TIMESTAMP cannot store the epoch.
 */
async function voidEmailChange<R extends string>(
  users: UserRepository<R>,
  row: FullAuthUser<R>
): Promise<void> {
  if (!row.emailChangeToken) return;
  const nobodys = hashToken(generateSecureToken());
  await users.setEmailChangeToken(row.id, row.email, nobodys, new Date(Date.now() - DAY_MS));
  await users.consumeEmailChangeToken(nobodys);
}
