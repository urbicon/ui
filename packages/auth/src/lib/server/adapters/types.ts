/**
 * The persistence contract every adapter implements.
 *
 * ## Ids are opaque strings, and a value your store cannot represent is a miss
 *
 * The package never generates or parses an id — it stores what an adapter
 * returned and hands it back verbatim. That keeps every id scheme usable:
 * `uuid`, cuid2, ULID, an integer key rendered as a string.
 *
 * The consequence is that ids arrive from outside — a URL segment, a request
 * body — and they are **not** guaranteed to fit the column. A native Postgres
 * `uuid` (or `bigint`) column rejects a value it cannot parse with SQLSTATE
 * 22P02, and it does so on the **read** as much as on the write, where a `text`
 * column would simply match nothing:
 *
 * ```sql
 * SELECT … WHERE id = 'not-an-id'   -- text: 0 rows · uuid: ERROR 22P02
 * ```
 *
 * So: **on any method that can express a miss, an id value your store cannot
 * represent MUST behave exactly like an id that is merely absent** — return
 * `null`, return `false`, no-op. An adapter over a typed id column has to catch
 * that error and turn it into the miss. Otherwise a malformed id — which any
 * caller can send — becomes a way to make those endpoints 500 on demand.
 *
 * "Can express a miss" is the whole scope: lookups, and mutations scoped to an
 * owner. It does **not** cover inserts (`create`, `createMany`,
 * `linkFederatedAccount`), which return the created row and have no miss value
 * to give — an insert carrying an id the column cannot hold is a real defect
 * and must throw. Nor does it override a method whose own documentation
 * requires a throw; `linkFederatedAccount` refusing a re-link is a conflict,
 * not a miss.
 *
 * Narrow in the other direction too: catch *that* error, on *that* argument.
 * Every other database error must keep propagating — most of all the one that
 * says stored data no longer fits its column, which is a broken migration
 * announcing itself and must never read as "nothing here".
 *
 * ## Scoped mutations are no-ops, not throws
 *
 * A mutation scoped to an owner (`markAsRead(userId, id)`, `delete(userId, …)`)
 * that matches no row MUST no-op or return `false` — never throw. This is the
 * same rule seen from the other side: "not yours" and "not there" are both
 * misses. What the layer above does with a miss varies — the session revoke
 * answers 404 because `revokeFamilyForUser` returns a boolean; the notification
 * and invitation routes are idempotent and answer 200 either way — but none of
 * them can turn a throw into anything but a 500. In Prisma terms: use
 * `updateMany`/`deleteMany`, whose zero-match result is a count, not the
 * P2025 that `update`/`delete` raise.
 *
 * Both rules are executable — see the conformance suite in `conformance.ts`.
 *
 * ## The contract describes a complete auth store, not only what this package drives
 *
 * A handful of methods have no caller anywhere in `src` and every adapter still
 * implements them. That is deliberate, and it is the answer to the question the
 * two readings of this file pose: the interface describes the store an
 * authentication system needs, not the subset today's handlers happen to reach.
 * A method the package does not drive is therefore **marked consumer-facing at
 * its declaration**, saying what makes the way instead, so an adapter author can
 * tell "nobody calls this yet" from "you are wiring it wrong":
 * {@link UserRepository.setEmailVerified},
 * {@link UserRepository.setVerificationToken},
 * {@link RefreshTokenRepository.deleteExpired} and all of
 * {@link FederatedAccountRepository}.
 *
 * The rule for the next one: a new method needs either an in-package caller or
 * that marking. Dropping such a method from the required surface is the option
 * this contract does not take — it would break every adapter already written
 * against it, to save work only the adapter author pays.
 *
 * ## Other cross-cutting conventions
 *
 * - **Owner-first parameters**: the owning user id is the first argument of
 *   every scoped method.
 * - **Pre-normalized emails**: emails arrive trimmed and lowercased; match and
 *   store them verbatim.
 */
import '../server-only.js';
import type { AuthUser } from '../../types.js';

export interface FullAuthUser<R extends string = string> extends AuthUser<R> {
  passwordHash: string;
  tokenVersion: number;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  lastFailedLogin: Date | null;
  verificationToken: string | null;
  verificationTokenExpires: Date | null;
  passwordResetToken: string | null;
  passwordResetTokenExpires: Date | null;
  /**
   * Address a pending email change will switch to once confirmed. Set by
   * `setEmailChangeToken`, cleared by `consumeEmailChangeToken`; null when no
   * change is in flight. One pending change per user is supported.
   */
  pendingEmail: string | null;
  emailChangeToken: string | null;
  emailChangeTokenExpires: Date | null;
  /**
   * The user's TOTP secret, **encrypted at rest** (AES-256-GCM, see
   * `server/totp.ts` `encryptSecret`). Set during 2FA setup (with
   * `totpEnabled: false`), kept after enable, and cleared by `disableTotp`. Never
   * decrypt it outside the verify path, and never expose it through
   * `sanitizeUser`. `null` when 2FA was never set up.
   */
  totpSecret: string | null;
  /** When the user confirmed (enabled) TOTP. `null` until enable; cleared on disable. */
  totpConfirmedAt: Date | null;
}

export interface CreateUserData<R extends string = string> {
  email: string;
  name: string;
  passwordHash: string;
  role: R;
  emailVerified?: boolean;
  verificationToken?: string;
  verificationTokenExpires?: Date;
}

/**
 * The public invitation shape. `create()`/`list()`/`findByEmail()` results are
 * serialized straight into the admin HTTP response by
 * `createInvitationHandlers`, so adapters MUST project rows down to exactly
 * these fields (see `mapInvitation` in the Prisma adapter; enforced by the
 * conformance suite). `invitedById` is deliberately NOT part of the contract —
 * it is a persistence/audit detail, and exposing it would link the inviting
 * admin's user id into an API response.
 */
export interface Invitation {
  id: string;
  email: string;
  role: string;
  usedAt: Date | null;
  createdAt: Date;
  /**
   * When the invitation stops being redeemable. Registration rejects an expired
   * one even though `usedAt` is still null: without it the window between
   * minting an invitation and someone using it never closes (#149).
   */
  expiresAt: Date;
  /**
   * When this invitation was actually delivered BY EMAIL, or `null` if it was
   * only handed out as a copied link.
   *
   * This is the difference between two very different proofs. A mail accepted
   * by a transport for the invited address is at least evidence aimed at that
   * mailbox; a link the admin copies out of the panel is evidence of nothing —
   * it travelled whatever channel the admin chose. `autoVerifyInvited` may only
   * skip verification for the first kind, which is why the distinction is
   * persisted rather than inferred (#68).
   *
   * Precisely: this records that `email.send` did not throw. It is as strong as
   * the configured transport, and no stronger — a console transport sets it too.
   *
   * Deliberately NOT a boolean: a timestamp says when, which an audit needs and
   * a flag cannot answer.
   */
  emailedAt: Date | null;
}

export interface CreateInvitationData {
  email: string;
  role: string;
  invitedById: string;
  /** SHA-256 of the raw token; the raw value is never stored. */
  tokenHash: string;
  expiresAt: Date;
}

/**
 * The lock `recordFailedLogin` sets once the new count reaches `maxAttempts`.
 * Both values arrive resolved from the login handler — the threshold with its
 * default applied, `lockedUntil` already computed as `now + durationMinutes` —
 * so an adapter compares against one and stores the other. It holds no
 * threshold and no duration of its own: the conformance suite hands in values
 * the shipped defaults cannot reproduce and expects them back verbatim.
 */
export interface FailedLoginLock {
  maxAttempts: number;
  lockedUntil: Date;
}

/**
 * **Missing-target semantics:** unless a method documents otherwise, every
 * write method MUST treat a missing user as a silent no-op — never a throw.
 * The account can be deleted concurrently between a handler's session check
 * and its write (TOCTOU); a throwing adapter turns that harmless race into a
 * 500. The claim methods (`consume*`) signal "nothing claimed" via their
 * `null`/`false` return instead. Enforced by the conformance suite.
 *
 * **Email normalization:** every email reaching this repository — as a lookup
 * argument or inside `CreateUserData` — arrives pre-normalized (trimmed,
 * lowercased) by the package's input validation. Adapters MUST NOT normalize
 * again and MUST match/store the value verbatim; whether the underlying store
 * compares case-sensitively is therefore irrelevant to the contract.
 *
 * **A null expiry never expires:** the three `consume*` claims compare the
 * token's stored expiry against now, and a `null` there means *no deadline* in
 * both shipped adapters — a verification, reset or email-change token whose
 * expiry column was never written stays claimable forever. Every setter takes
 * the expiry as a required argument and the shipped handlers always pass one,
 * so only an adapter that drops the column on write can produce it: store what
 * you were given, and let the claim decide.
 *
 * **Feature tiers:** the interface is one repository (the columns live on one
 * user row), but its sections below map to features. `findById`…`delete` up to
 * the lockout group serve the core password flow; the email-change trio only
 * runs when `createChangeEmailHandler` is mounted; the TOTP trio only when
 * `config.twoFactor` is wired (alongside the separate, optional
 * {@link BackupCodeRepository}). An adapter for an app that will never mount a
 * feature may stub that section with throwing methods — nothing in the package
 * calls a section whose feature is not mounted — but the shipped adapters
 * implement everything.
 *
 * **The account shows its tokens:** a new password voids a pending address
 * change, a confirmed address change voids an outstanding reset link, and both
 * find the token on the row {@link UserRepository.findById} returns. An adapter
 * that leaves `passwordResetToken` or `emailChangeToken` out of that row keeps
 * those links alive. Enforced by the conformance suite.
 *
 * **Reads are snapshots:** `findById` and `findByEmail` return a copy, never an
 * object a later write or a later read changes. The handlers compare the account
 * they read with the account as it is now, and an object that follows the store
 * always matches. Two kinds of adapter need care: one over a `Map` that hands
 * out the stored object, and one over an ORM session that keeps a single
 * instance per row and refreshes it on every read. Enforced by the conformance
 * suite.
 *
 * **Reads see every finished write:** `findById` here, and `findById`,
 * `findByHash` and `listActiveByUser` on {@link RefreshTokenRepository}, read
 * from the primary, never from a replica that may lag. They decide whether a
 * sign-in was overtaken by a new password and whether a session is still alive.
 */
export interface UserRepository<R extends string = string> {
  // ---- Identity & credentials (core) ----
  findById(id: string): Promise<FullAuthUser<R> | null>;
  findByEmail(email: string): Promise<FullAuthUser<R> | null>;
  create(data: CreateUserData<R>): Promise<AuthUser<R>>;
  updatePassword(id: string, passwordHash: string): Promise<void>;
  /**
   * Store a new hash only while the stored one is still `expectedHash`, compared
   * verbatim, as one conditional write. Returns whether it was stored; a
   * missing user is `false`.
   *
   * The password change and the login's hash upgrade write a hash derived from
   * a password they verified a moment earlier, and a reset can land in between.
   * **Optional, and worth implementing**: without it the package re-reads the
   * account right before {@link UserRepository.updatePassword}, which narrows
   * that window to one round trip and cannot close it.
   */
  updatePasswordIfCurrent?(
    id: string,
    expectedHash: string,
    passwordHash: string
  ): Promise<boolean>;
  /**
   * Mark a user's email as verified outright. **Consumer-facing**: nothing in
   * this package calls it. The built-in flow never needs it — registration
   * that requires no verification passes `emailVerified: true` to
   * {@link UserRepository.create}, and the verification round-trip flips the
   * flag inside
   * {@link UserRepository.consumeVerificationToken}'s conditional write, which
   * is what makes a double claim impossible. It stays in the contract for the
   * consumer's own out-of-band paths (an admin action, a migration, an
   * identity provider that already proved the mailbox).
   */
  setEmailVerified(id: string): Promise<void>;

  // ---- Email verification ----
  /**
   * Store a fresh verification-token hash with its expiry. **Consumer-facing**:
   * nothing in this package calls it. Registration writes the first token
   * through {@link UserRepository.create} (`verificationToken` +
   * `verificationTokenExpires`) so the row and its token are one write, and
   * verification consumes it through
   * {@link UserRepository.consumeVerificationToken}. The package ships no
   * resend endpoint, so this exists for a consumer that adds one.
   */
  setVerificationToken(id: string, tokenHash: string, expires: Date): Promise<void>;
  /**
   * Atomically claim an email-verification token: mark the matching user as
   * verified **and** clear the token in a single conditional write, so two
   * concurrent verify requests cannot both succeed. Returns the user (in its
   * post-claim state: `emailVerified: true`, token cleared) on a successful
   * claim, or `null` when the token is unknown, already consumed, or expired.
   * Implementations MUST clear an expired token's hash on a failed claim so no
   * reusable artifact remains in the store.
   */
  consumeVerificationToken(tokenHash: string): Promise<FullAuthUser<R> | null>;

  // ---- Password reset ----
  setPasswordResetToken(id: string, tokenHash: string, expires: Date): Promise<void>;
  /**
   * Atomically claim a password-reset token: clear it in a single conditional
   * write and return the owning user, or `null` when the token is unknown,
   * already consumed, or expired. The single-use guarantee is enforced here —
   * a second concurrent reset attempt with the same token MUST return `null`.
   * Implementations MUST clear an expired token's hash on a failed claim.
   */
  consumeResetToken(tokenHash: string): Promise<FullAuthUser<R> | null>;
  /**
   * The user whose reset token this is, or `null` when the token is unknown,
   * consumed, or expired. A read: the token stays as it is, an expired one too.
   *
   * **Optional.** Only `findResetTokenEmail` calls it, which throws without it.
   */
  findByResetToken?(tokenHash: string): Promise<FullAuthUser<R> | null>;

  // ---- Session invalidation & lockout (core) ----
  /**
   * Atomically increment the user's token version (invalidates every issued
   * access token). MUST be a single atomic `increment`, not a read-modify-write,
   * so parallel "log out everywhere" calls cannot lose an increment.
   */
  incrementTokenVersion(id: string): Promise<void>;

  /**
   * Read the lockout state: the running count, the active lock (`null` when
   * none), and `lastFailedAt` — the timestamp `recordFailedLogin` wrote for the
   * newest counted failure, back to `null` once `resetFailedLogins` cleared it.
   *
   * `lastFailedAt` is what dates the count, and `createLoginHandler` reads it:
   * a count whose last failure is older than `lockout.decayMinutes` is reset
   * before the next failure is recorded, so attempts spread over weeks cannot
   * add up to a lockout. An adapter that does not keep the column returns
   * `null` and gets no decay — never a substitute timestamp, which would date
   * an old count as current.
   */
  getFailedLoginAttempts(
    id: string
  ): Promise<{ count: number; lockedUntil: Date | null; lastFailedAt: Date | null }>;
  /**
   * Atomically increment the failed-login counter (single `increment`, never a
   * read-modify-write — under credential stuffing a lost update would let the
   * lockout under-count) and stamp the attempt's time. When `lock` is supplied
   * and the new count reaches `lock.maxAttempts`, also store `lock.lockedUntil`
   * — the value as handed in, guarded on the stored count rather than on the
   * count just read. Without `lock`, only the counter is bumped (lockout off).
   */
  recordFailedLogin(id: string, lock?: FailedLoginLock): Promise<void>;
  /**
   * Clear the counter, the lock and `lastFailedAt` unconditionally — the
   * password was right, so whatever was counted is settled.
   */
  resetFailedLogins(id: string): Promise<void>;
  /**
   * The same clear, but **guarded on the store side**: write it only where the
   * newest counted failure is at or before `cutoff` — `UPDATE … WHERE id = ?
   * AND lastFailedLogin <= ?`, one conditional statement. A row without a
   * `lastFailedAt` matches nothing.
   *
   * `createLoginHandler` calls this to decay a count it has read as stale,
   * and its write can land arbitrarily late — after other requests have
   * counted failures and set a lock. Every one of those re-dates the row past
   * the cutoff, so the guard is what keeps a late reset from erasing their
   * count and ending their lock; an adapter that applies the clear regardless
   * of the condition turns the decay into a way to wipe a live lockout, and
   * fails the conformance check for this method.
   */
  resetFailedLoginsIfStale(id: string, cutoff: Date): Promise<void>;

  // ---- Profile & account lifecycle (core) ----
  /**
   * Patch mutable profile fields. v1 mutates only `name`; the object shape keeps
   * the contract extensible (more package-owned profile fields later) without an
   * interface break. Implementations MUST only write the keys present in `data`
   * — an absent key leaves its column untouched — and treat a missing user as a
   * no-op. Email is changed only through the verified
   * `setEmailChangeToken`/`consumeEmailChangeToken` flow; `role` is never
   * self-service and is intentionally not patchable here.
   */
  updateProfile(id: string, data: { name?: string }): Promise<void>;

  // ---- Email change (createChangeEmailHandler) ----
  /**
   * Stage a pending email change: store `pendingEmail` plus the SHA-256 token
   * hash and its expiry on the user, overwriting any in-flight change (one
   * pending change per user). The token is verified later via
   * `consumeEmailChangeToken`. No-op on a missing user.
   */
  setEmailChangeToken(
    id: string,
    pendingEmail: string,
    tokenHash: string,
    expires: Date
  ): Promise<void>;

  /**
   * Atomically confirm a pending email change: in a single conditional write,
   * set `email = pendingEmail`, mark `emailVerified: true` (the new address was
   * proven controlled by clicking the link sent to it), and clear the pending
   * fields — but only if the token still matches and has not expired. Returns
   * the post-claim user on the winning call, or `null` when the token is
   * unknown/already-consumed/expired **or** when the target address was claimed
   * by another account between request and confirm (the `email` uniqueness must
   * be respected: a collision is reported as a failed claim, never a duplicate
   * email). Single-use under concurrency: exactly one of N concurrent confirms
   * may win. Implementations MUST clear an expired token's artifacts on a failed
   * claim.
   */
  consumeEmailChangeToken(tokenHash: string): Promise<FullAuthUser<R> | null>;

  /**
   * Hard-delete the user (GDPR erasure — no soft-delete flag). Implementations
   * MUST also remove rows that would otherwise be orphaned: a relational
   * adapter relies on `onDelete: Cascade` for passkeys/refresh-tokens/
   * notifications/push-subscriptions/preferences/federated-accounts, but MUST
   * additionally delete the invitations this user *sent* by hand — ideally in
   * one transaction with the user delete so the two cannot diverge. The
   * reference schema cascades `invitedBy` as well; an adapter must not depend
   * on that, because a schema without it would silently orphan those rows.
   * A missing user is a safe no-op. Fire `onBeforeAccountDelete` *before* calling
   * this (the row, and the data to archive, must still exist).
   */
  delete(id: string): Promise<void>;

  // ---- TOTP two-factor (config.twoFactor; see also BackupCodeRepository) ----
  /**
   * Stage a TOTP secret during 2FA setup: store the **encrypted** secret and
   * force `totpEnabled: false` / `totpConfirmedAt: null`, overwriting any prior
   * (pending or active) secret. Two-factor is not yet in effect — `enableTotp`
   * activates it after the user proves possession with a valid code. No-op on a
   * missing user.
   */
  setTotpSecret(id: string, encryptedSecret: string): Promise<void>;

  /**
   * Activate TOTP after the setup code verified: set `totpEnabled: true` and
   * `totpConfirmedAt: now`, leaving the staged `totpSecret` in place. No-op on a
   * missing user. The caller is responsible for (re)generating backup codes; the
   * secret must already be staged via `setTotpSecret`.
   */
  enableTotp(id: string): Promise<void>;

  /**
   * Turn TOTP off: clear `totpSecret`, set `totpEnabled: false` and
   * `totpConfirmedAt: null` in one write. The user's backup codes are a separate
   * table — the caller MUST also call `BackupCodeRepository.deleteAll` (a disable
   * with orphaned codes is still safe because the verify path is gated on
   * `totpEnabled`, but they should not linger). No-op on a missing user.
   */
  disableTotp(id: string): Promise<void>;
}

/**
 * Single-use TOTP backup (recovery) codes, stored as SHA-256 hashes — never in
 * the clear. A user is shown 8–10 codes once at enable; each can be redeemed
 * exactly once if they lose their authenticator. Backed by its own table
 * (`TwoFactorBackupCode`) with a cascade on the user.
 */
export interface BackupCodeRepository {
  /**
   * Insert a fresh batch of code hashes for the user. The caller generates the
   * plaintext codes, shows them once, and passes only their hashes here.
   * Implementations MUST NOT deduplicate against existing rows — `enableTotp`
   * clears the old set first (see `deleteAll`), so this is always a clean batch.
   */
  createMany(userId: string, codeHashes: string[]): Promise<void>;
  /**
   * Atomically redeem one backup code: flip a matching **unused** row to used in
   * a single conditional write, scoped to `userId`. Returns `true` iff this call
   * performed the transition (the code existed, belonged to the user, and was
   * unused), else `false`. The single-use guarantee lives here — two concurrent
   * redemptions of the same code yield exactly one `true`. Implement as a single
   * `updateMany({ where: { userId, codeHash, usedAt: null }, … })` and return
   * `count === 1`; never `SELECT` then `UPDATE` across an `await`.
   */
  consumeIfUnused(userId: string, codeHash: string): Promise<boolean>;
  /** Remove every backup code for the user (on disable, or before re-issuing at enable). */
  deleteAll(userId: string): Promise<void>;
}

/**
 * A link between a federated identity — an IdP's `(issuer, subject)` pair —
 * and a LOCAL user id in this app's own store. Lives in the **consumer** app
 * of a federation setup (`createFederatedAuthHandle`): the consumer's
 * `resolveUser` looks the link up by the token's `sub` and loads its own user
 * from it. The IdP session token carries no `iss` claim (a consumer trusts
 * exactly one JWKS it chose), so `issuer` is the consumer's own stable label
 * for that IdP — canonically its origin, e.g. `'https://auth.example.com'` —
 * kept in the key to stay unambiguous if a second IdP ever joins. The
 * surrogate row id is a persistence detail and deliberately not part of the
 * contract (same rationale as `Invitation.invitedById`).
 */
export interface FederatedAccount {
  issuer: string;
  subject: string;
  /** The LOCAL user id this federated identity maps to. */
  userId: string;
  createdAt: Date;
}

/**
 * Optional repository backing account links for `createFederatedAuthHandle`'s
 * `resolveUser`. Nothing in this package's own handlers calls it — it is a
 * building block for consumer apps (which may equally implement `resolveUser`
 * without it, e.g. by email allow-list or their own mapping).
 */
export interface FederatedAccountRepository {
  /** Look up the account link for `(issuer, subject)`. `null` when unlinked. */
  findByFederatedId(issuer: string, subject: string): Promise<FederatedAccount | null>;
  /**
   * Link a local user to a federated identity. Idempotent for the identical
   * `(issuer, subject, userId)` triple (returns the existing link). A pair
   * already linked to a **different** user MUST throw — silently re-pointing
   * the link would hand the existing local account to whoever presents the
   * identity next (account-takeover primitive); the explicit path is
   * {@link unlinkFederatedAccount}, the consumer's own, deliberate operation.
   */
  linkFederatedAccount(
    userId: string,
    identity: { issuer: string; subject: string }
  ): Promise<FederatedAccount>;
  /**
   * Remove the link for `(issuer, subject)` — the explicit unlink the
   * link-conflict error message points to. **Owner-scoped**: the row is
   * removed only when it exists AND belongs to `userId`, in one conditional
   * write (never SELECT-then-DELETE across an `await`). Returns `true` iff
   * this call removed the link, else `false` (no link, or held by a different
   * user). The scoping is load-bearing: an unscoped delete would let any
   * caller free a foreign identity and immediately re-link it to themselves —
   * the same account-takeover primitive {@link linkFederatedAccount} refuses,
   * laundered through two steps.
   */
  unlinkFederatedAccount(
    userId: string,
    identity: { issuer: string; subject: string }
  ): Promise<boolean>;
}

export interface InvitationRepository {
  /**
   * Look an invitation up by the SHA-256 of its token. This is the registration
   * gate: holding the token is the proof, and it is the ONLY proof.
   *
   * Returns the row whatever its state — expired and already-used rows come
   * back too, because the handler distinguishes them in its response and a
   * `null` here would collapse three cases into one.
   */
  findByTokenHash(tokenHash: string): Promise<Invitation | null>;
  /**
   * Emails arrive pre-normalized (see {@link UserRepository}); match verbatim.
   *
   * NOT a registration gate — knowing an invited address is not proof of
   * anything, which is exactly the hole #149 closed. This exists for the
   * duplicate check on the create path and for the admin listing.
   */
  findByEmail(email: string): Promise<Invitation | null>;
  /**
   * Atomically claim an invitation: flip `usedAt` from null to now in a single
   * conditional write. Returns `true` when this call performed the transition
   * (the caller "won"), `false` when the invitation was already used or does
   * not exist. Used to gate registration so one invitation creates one user.
   */
  markUsedIfUnused(id: string): Promise<boolean>;
  create(data: CreateInvitationData): Promise<Invitation>;
  /**
   * Record that this invitation went out by email. Silent no-op for a missing
   * id, per the missing-target convention below.
   */
  markEmailed(id: string, at: Date): Promise<void>;
  list(): Promise<Invitation[]>;
  delete(id: string): Promise<void>;
}

/**
 * **Owner-scope convention:** every method that mutates a single owned row
 * takes the owner first — `(userId, id)` — matching the rest of the adapter
 * surface (pushSubscription, backupCode, refreshToken `*ForUser`). With two
 * `string` parameters a swapped call still compiles; one fixed order across
 * all repositories is what keeps such a swap greppable and reviewable.
 */
export interface NotificationRepository {
  create(data: CreateNotificationData): Promise<NotificationRecord>;
  findByUser(
    userId: string,
    options?: { limit?: number; unreadOnly?: boolean }
  ): Promise<NotificationRecord[]>;
  /**
   * Scoped to the owner: a non-owner's call MUST NOT flip the read state.
   *
   * The first stamp stands. The route is deliberately idempotent, so a repeat
   * — a second open tab, a retry — is the normal case, and `readAt` reaches
   * the client as *when the user read this*. Guard the write on `readAt: null`
   * the way {@link NotificationRepository.markAllAsRead} does, so a repeat
   * cannot move a three-day-old timestamp to now.
   */
  markAsRead(userId: string, id: string): Promise<void>;
  markAllAsRead(userId: string): Promise<void>;
  /** Scoped to the owner: a non-owner's call MUST NOT delete the row. */
  delete(userId: string, id: string): Promise<void>;
  getUnreadCount(userId: string): Promise<number>;
}

/**
 * What `PushSubscriptionRepository.create` did with the write:
 * - `'created'` — no row existed for the endpoint; a new one was inserted.
 * - `'updated'` — the caller already owned the row; keys updated in place
 *   (the browser's normal re-subscribe).
 * - `'reassigned'` — the row belonged to another user and the submitted keys
 *   matched the stored ones, proving possession of the browser subscription:
 *   ownership moved to the caller (the user-switch-in-the-same-browser case).
 * - `'rejected'` — the row belongs to another user and the keys do NOT match:
 *   nothing was written. The handler surfaces this as `409`.
 */
export type PushSubscriptionWriteOutcome = 'created' | 'updated' | 'reassigned' | 'rejected';

export interface PushSubscriptionRepository {
  findByUser(userId: string): Promise<PushSubscriptionData[]>;
  /**
   * Create the subscription — or, when a row with the same `endpoint` already
   * exists, update that row in place (upsert-by-endpoint). The endpoint URL is
   * the natural key of a browser push subscription: re-enabling notifications
   * re-sends the browser's *existing* subscription, so a duplicate POST is the
   * normal case and MUST NOT fail on the unique endpoint.
   *
   * Ownership on conflict is gated on key possession: when the existing row
   * belongs to a **different** user, reassign it to the caller **only if** the
   * submitted `keys` equal the stored ones (compare the decoded bytes,
   * constant-time — see `pushKeysEqual`), and MUST return `'rejected'`
   * without writing otherwise. The keys are what distinguishes holding the
   * browser subscription (the legitimate user-switch case re-sends endpoint
   * *and* keys) from merely knowing the endpoint URL (e.g. from a log) —
   * ungated, the latter would let any authenticated account take the row
   * over and mute the previous owner's push channel. Same-owner writes always
   * update in place. Endpoint URLs are still worth keeping out of logs (they
   * are the push target), but takeover no longer rides on them alone.
   *
   * Enforced by the conformance suite for all four outcomes.
   */
  create(userId: string, subscription: PushSubscriptionData): Promise<PushSubscriptionWriteOutcome>;
  /**
   * Delete a subscription scoped to a specific user. Scoping by user-id
   * prevents an authenticated attacker from deleting another user's
   * subscription (and thereby silencing security notifications) just by
   * knowing the endpoint URL. MUST no-op when no row matches — the handler
   * (`push-subscription.ts`) does not catch, so a throw is a 500.
   */
  delete(userId: string, endpoint: string): Promise<void>;
}

export interface NotificationPreferenceRepository {
  findByUser(userId: string): Promise<NotificationPreference[]>;
  upsert(userId: string, typeKey: string, prefs: PreferenceData): Promise<void>;
}

export interface CreateNotificationData {
  userId: string;
  typeKey: string;
  title: string;
  body?: string;
  url?: string;
  icon?: string;
}

export interface NotificationRecord {
  id: string;
  userId: string;
  typeKey: string;
  title: string;
  body: string | null;
  url: string | null;
  icon: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export interface PushSubscriptionData {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
}

export interface NotificationPreference {
  typeKey: string;
  sse: boolean;
  push: boolean;
  /**
   * Reserved: there is currently no email delivery channel (see
   * `NotificationTypeDefinition.channels`). The flag is persisted and
   * round-tripped so existing schemas/rows stay valid and a future email
   * channel can honour stored preferences, but nothing reads it today.
   */
  email: boolean;
}

export interface PreferenceData {
  sse?: boolean;
  push?: boolean;
  /** Reserved — see {@link NotificationPreference.email}. */
  email?: boolean;
}

export interface Passkey {
  credentialId: string;
  userId: string;
  publicKey: Uint8Array;
  publicKeyAlg: number;
  counter: number;
  transports: string[];
  aaguid: string;
  name: string;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface CreatePasskeyData {
  credentialId: string;
  publicKey: Uint8Array;
  publicKeyAlg: number;
  counter: number;
  /** Left out, it is stored so that {@link Passkey.transports} reads `[]`, never `null`. */
  transports?: string[];
  aaguid: string;
  name?: string;
}

export interface PasskeyRepository {
  findByUserId(userId: string): Promise<Passkey[]>;
  findByCredentialId(credentialId: string): Promise<Passkey | null>;
  /**
   * Throws for a `credentialId` that is stored already, whoever owns it. An
   * upsert would hand the account's passkey to whoever registers that id again.
   */
  create(userId: string, passkey: CreatePasskeyData): Promise<Passkey>;
  /**
   * Compare-and-set the signature counter: bump it to `counter` **only if the
   * stored value is strictly lower** (`where: { credentialId, counter: { lt } }`),
   * also touching `lastUsedAt`. Returns `true` on a successful bump, `false`
   * when no row advanced — which, after a passed assertion, signals a
   * concurrent replay the caller should reject (cloned-authenticator window).
   * A reported `counter` of 0 means the authenticator keeps no counter; in that
   * case implementations only refresh `lastUsedAt` and return `true` — or
   * `false` if the credential no longer exists (deleted concurrently, between
   * assertion-verify and this touch), which the caller rejects like any other
   * non-advance rather than surfacing a store-level fault.
   */
  updateCounter(credentialId: string, counter: number): Promise<boolean>;
  /** Scoped to the owner (owner-first, see {@link NotificationRepository}). */
  delete(userId: string, credentialId: string): Promise<void>;
  /**
   * Scoped to the owner (owner-first, see {@link NotificationRepository}).
   *
   * Driven by `createPasskeyHandlers`' `item.PATCH` behind `<PasskeyManager>`'s
   * rename control. That handler resolves the row and refuses a foreign one
   * before calling this, so the owner scope here is the second gate rather than
   * the only one — implement it anyway: a consumer route calling the repository
   * directly has no other.
   */
  rename(userId: string, credentialId: string, name: string): Promise<void>;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  family: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  createdAt: Date;
  /** Client user-agent captured at issue (device recognition in session lists). */
  userAgent: string | null;
  /** Client IP — only persisted when the consumer opts in via `sessions.storeIp`. */
  ip: string | null;
}

export interface CreateRefreshTokenData {
  userId: string;
  tokenHash: string;
  family: string;
  expiresAt: Date;
  userAgent?: string;
  ip?: string;
}

export interface RefreshTokenRepository {
  create(data: CreateRefreshTokenData): Promise<RefreshTokenRecord>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * The row with this id, revoked and expired ones included, or `null`.
   *
   * The rotation follows `replacedById` through it: a spent token presented
   * inside the ten-second grace window passes as the loser of a concurrent
   * rotation only when its successors lead to a live one. **Optional, and worth
   * implementing**: without it only the direct successor can be checked, so a
   * request that arrives after its session has rotated twice within those ten
   * seconds (several tabs calling the refresh endpoint) is refused. The session
   * stays, but a page navigation refused this way lands on the login page.
   */
  findById?(id: string): Promise<RefreshTokenRecord | null>;
  /**
   * Compare-and-set revoke of a single token: flip `revokedAt` from null to now
   * (optionally recording the successor) **only if the token is still live**.
   * Returns `true` when this call performed the transition, `false` when the
   * token was already revoked. This is the atomicity primitive that makes
   * rotation race-safe — two concurrent rotations of the same token both create
   * a successor, but only the one whose `revoke` returns `true` may keep it;
   * the loser rolls its successor back. Implement via a conditional
   * `updateMany({ where: { id, revokedAt: null }, … })` and return `count === 1`.
   */
  revoke(id: string, replacedById?: string | null): Promise<boolean>;
  /** Revoke every non-revoked token in a family (used on reuse detection). */
  revokeFamily(family: string): Promise<void>;
  /** Revoke every non-revoked token for a user (used on logout-everywhere). */
  revokeAllForUser(userId: string): Promise<void>;
  /**
   * Remove expired tokens. Returns the number deleted. **Consumer-facing**:
   * nothing in this package calls it, and nothing has to — expiry is enforced
   * on read (rotation rejects a token past `expiresAt`, and
   * {@link RefreshTokenRepository.listActiveByUser} filters them out), so this
   * is retention rather than correctness and its schedule belongs to the
   * consumer's own job.
   */
  deleteExpired(): Promise<number>;

  /**
   * List a user's currently-active refresh tokens — non-revoked and unexpired,
   * in any order. Rotation keeps exactly one live token per family, so each row
   * corresponds to one active session. Three readers: the session-listing feature
   * (`createSessionsHandlers().list`, which sorts by `createdAt` itself); ending
   * all sessions of an account, which revokes until this lists nothing; and,
   * without {@link RefreshTokenRepository.findById}, the rotation's race
   * tolerance. A revoked or expired row reported live would have a password
   * reset revoking for nothing, and without `findById` keep a "sign out
   * everywhere" open for ten seconds.
   */
  listActiveByUser(userId: string): Promise<RefreshTokenRecord[]>;
  /**
   * Ownership-scoped family revoke: revoke every live token in `family` **only
   * if it belongs to `userId`**. Returns `true` iff this call revoked at least
   * one token (the family was the user's and still live), else `false`. Unlike
   * the unscoped {@link RefreshTokenRepository.revokeFamily}, the `userId` guard
   * is mandatory — it stops one user from revoking (DoS'ing) another's session
   * just by knowing/guessing a family id (IDOR). Implement as a single
   * `updateMany({ where: { userId, family, revokedAt: null }, … })` and return
   * `count > 0`.
   */
  revokeFamilyForUser(userId: string, family: string): Promise<boolean>;
  /**
   * Revoke every live token for `userId` **except** those in `keepFamily`
   * (the "sign out all other sessions" action). Scope by `userId` so it can
   * never touch another user. A single
   * `updateMany({ where: { userId, family: { not: keepFamily }, revokedAt: null }, … })`.
   */
  revokeOtherFamiliesForUser(userId: string, keepFamily: string): Promise<void>;
}

export interface Repositories<R extends string = string> {
  user: UserRepository<R>;
  invitation: InvitationRepository;
  notification?: NotificationRepository;
  pushSubscription?: PushSubscriptionRepository;
  notificationPreference?: NotificationPreferenceRepository;
  passkey?: PasskeyRepository;
  refreshToken?: RefreshTokenRepository;
  /** Optional — required only when `config.twoFactor` (TOTP 2FA) is wired. */
  backupCode?: BackupCodeRepository;
  /**
   * Optional — consumer-side federation building block for
   * `createFederatedAuthHandle`'s `resolveUser`; no package handler calls it.
   */
  federatedAccount?: FederatedAccountRepository;
}
