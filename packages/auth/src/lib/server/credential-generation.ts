import './server-only.js';
import type { FullAuthUser, UserRepository } from './adapters/types.js';
import { generateSecureToken, hashToken } from './auth.js';
import type { AuthDeps } from './deps.js';
import { revokeAllSessions } from './refresh-token.js';

/**
 * What a new password ends, and how a request already under way finds out.
 *
 * `tokenVersion` is the account's credential generation: every session, every
 * pending second-factor step, every pending address change and every
 * re-authentication belongs to the generation its account row was read in. A
 * handler that checks a password spends tens of milliseconds between that read
 * and its write, so both sides follow an order:
 *
 * - **Ending a generation** ({@link endCredentialGeneration}): store the new
 *   hash, bump, revoke, bump again, void the pending address change. The hash
 *   comes first, so no row pairs the new generation with the old password. The
 *   first bump precedes the revoke, so a sign-in whose session is stored too
 *   late to be revoked is caught by the check below. The second bump is for a
 *   refresh rotation that read the row between the first one and the revoke:
 *   its refresh token is revoked, but its access token carries the generation
 *   in between.
 * - **Issuing in one** (`establishSession`, {@link mailedTokenStands}, a passkey
 *   registration, switching on a second factor): store, re-read, and only then
 *   hand out. A check before the store narrows the race; the one after it closes
 *   it. A passkey needs no handing out, it signs in once it is stored. So one
 *   that fails the check is deleted, and then {@link endAllSessions} ends what
 *   was opened with it. That holds because a passkey sign-in reads its account
 *   before it redeems the assertion. A second factor that fails it is switched
 *   off again; it opens no session, so none has to end.
 *
 * A password-reset link belongs to the mailbox instead: it stands until it is
 * used, replaced or expired, or until the account moves to another address.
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

type SessionStep = 'token-version bump' | 'refresh-token revoke';

/** A teardown step that did not go through. */
export interface Failure<Step extends string> {
  step: Step;
  error: unknown;
}

/** Run one step and note its failure instead of throwing, so the next one still runs. */
export async function attempt<Step extends string>(
  failures: Failure<Step>[],
  step: Step,
  run: () => Promise<unknown>
): Promise<void> {
  try {
    await run();
  } catch (error) {
    failures.push({ step, error });
  }
}

/**
 * End every session of an account: bump, revoke, bump (the order is explained
 * at the top of this module). Never throws; returns the steps that failed.
 */
export async function endAllSessions<R extends string>(
  repos: Pick<AuthDeps<R>['repos'], 'user' | 'refreshToken'>,
  userId: string
): Promise<Failure<SessionStep>[]> {
  const failures: Failure<SessionStep>[] = [];
  const bump = () =>
    attempt(failures, 'token-version bump', () => repos.user.incrementTokenVersion(userId));
  const { refreshToken } = repos;
  await bump();
  if (refreshToken) {
    await attempt(failures, 'refresh-token revoke', () => revokeAllSessions(refreshToken, userId));
    await bump();
  }
  return failures;
}

/**
 * End everything issued under the account's previous password. Call it right
 * after the new hash is stored. Returns the account in its new generation, or
 * `null` when it is gone or could not be read.
 *
 * Never throws. The new password is stored by now, and neither a reset link
 * nor the old password works a second time, so an error answer would tell the
 * user the opposite of what happened and offer a retry that cannot succeed.
 * What failed goes to the operator instead, who can act on it.
 */
export async function endCredentialGeneration<R extends string>(
  { repos, logger }: Pick<AuthDeps<R>, 'repos' | 'logger'>,
  userId: string
): Promise<FullAuthUser<R> | null> {
  const failures: Failure<SessionStep | 'address-change void'>[] = await endAllSessions(
    repos,
    userId
  );
  let row: FullAuthUser<R> | null = null;
  await attempt(failures, 'address-change void', async () => {
    row = await repos.user.findById(userId);
    if (row) await voidEmailChange(repos.user, row);
  });
  if (failures.length > 0) {
    logger.error(
      `[auth] the new password of user ${userId} is stored, but ending what the previous one started failed (${failures.map(({ step }) => step).join(', ')}). Sessions or an address change from before may still be live. Have the user set a new password once more, which repeats every step, or do it by hand: raise tokenVersion, revoke the refresh tokens, clear the pending address change.`,
      ...failures.map(({ error }) => error)
    );
  }
  return row;
}

/**
 * Whether the token just stored in `field` may be mailed: the account is still
 * at the address the request read, and for an address change also in the same
 * generation. If not, the token is void and must not be sent.
 */
export async function mailedTokenStands<R extends string>(
  users: UserRepository<R>,
  user: Generation & Pick<FullAuthUser<R>, 'email'>,
  field: 'passwordResetToken' | 'emailChangeToken',
  tokenHash: string
): Promise<boolean> {
  const row = await users.findById(user.id);
  const isReset = field === 'passwordResetToken';
  if (row?.email === user.email && (isReset || row.tokenVersion === user.tokenVersion)) return true;
  // A newer request may have replaced it already; that one is not ours to void.
  if (row?.[field] === tokenHash) {
    await (isReset ? voidResetToken : voidEmailChange)(users, row);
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
