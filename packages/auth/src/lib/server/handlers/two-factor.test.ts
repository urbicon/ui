import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, type Mock, vi } from 'vitest';
import type { AuthConfig } from '../../types.js';
import type { AuthDeps } from '../deps.js';
import { hashPassword } from '../password.js';
import { setSessionCookie } from '../session.js';
import {
  createMockAuthDeps,
  createMockBackupCodeRepository,
  createMockUser,
  mockPostEvent
} from '../test-utils.js';
import { base32Decode, encryptSecret, generateTotpSecret, totp } from '../totp.js';
import { createPending2faToken, hashBackupCode, setPending2faCookie } from '../two-factor.js';
import { createTwoFactorHandlers } from './two-factor.js';

const ENC_KEY = 'test-2fa-encryption-key-0123456789';
/** Stands in for an operator having rotated `twoFactor.encryptionKey`. */
const ROTATED_KEY = 'rotated-2fa-encryption-key-987654';
const SECRET = generateTotpSecret();

const PASSWORD = 'The-current-password-1';
const PASSWORD_HASH = hashPassword(PASSWORD, { pbkdf2Iterations: 1000 });

/** A currently-valid TOTP code for SECRET. */
function currentCode(): Promise<string> {
  return totp(base32Decode(SECRET), { algorithm: 'SHA-1', digits: 6, period: 30 });
}

/** Build an authenticated POST event whose session cookie matches `deps`. */
async function authed<R extends string>(deps: AuthDeps<R>, body: unknown) {
  const ev = mockPostEvent(body);
  await setSessionCookie(
    ev.cookies as unknown as Cookies,
    { userId: 'user-1', email: 'test@test.com', role: 'admin' as R, tokenVersion: 0 },
    deps.config.jwt
  );
  return ev;
}

const as = (ev: ReturnType<typeof mockPostEvent>) => ev as unknown as RequestEvent;

describe('createTwoFactorHandlers — setup', () => {
  it('returns 401 when not authenticated', async () => {
    const deps = createMockAuthDeps({ config: { twoFactor: { encryptionKey: ENC_KEY } } });
    const res = await createTwoFactorHandlers(deps).setup.POST(as(mockPostEvent({})));
    expect(res.status).toBe(401);
  });

  it('returns 400 when 2FA is already enabled', async () => {
    const user = createMockUser({ totpEnabled: true });
    const deps = createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) }
    });
    const res = await createTwoFactorHandlers(deps).setup.POST(as(await authed(deps, {})));
    expect(res.status).toBe(400);
    expect(deps.repos.user.setTotpSecret).not.toHaveBeenCalled();
  });

  it('stages an encrypted secret and returns the otpauth URI', async () => {
    const user = createMockUser({ totpEnabled: false });
    const deps = createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) }
    });
    const res = await createTwoFactorHandlers(deps).setup.POST(as(await authed(deps, {})));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.secret).toMatch(/^[A-Z2-7]+$/);
    expect(data.otpauthUri).toContain('otpauth://totp/');
    expect(data.otpauthUri).toContain(`secret=${data.secret}`);
    // Stored value is encrypted, never the plaintext secret.
    const stored = (deps.repos.user.setTotpSecret as ReturnType<typeof vi.fn>).mock.calls[0][1];
    expect(stored).not.toBe(data.secret);
    expect(stored).toContain(':'); // iv:ciphertext
  });
});

describe('createTwoFactorHandlers — enable', () => {
  /** An account whose setup is waiting for its confirmation. */
  async function stagedUser(overrides: Parameters<typeof createMockUser>[0] = {}) {
    return createMockUser({
      totpEnabled: false,
      totpSecret: await encryptSecret(SECRET, ENC_KEY),
      passwordHash: await PASSWORD_HASH,
      ...overrides
    });
  }

  function enableDeps(
    user: Awaited<ReturnType<typeof stagedUser>>,
    { rateLimit, findById }: { rateLimit?: AuthConfig['rateLimit']; findById?: Mock } = {}
  ) {
    return createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY }, rateLimit },
      user: { findById: findById ?? vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository()
    });
  }

  async function enable<R extends string>(deps: AuthDeps<R>, body: unknown, ip?: string) {
    const ev = await authed(deps, body);
    if (ip) ev.getClientAddress = () => ip;
    const res = await createTwoFactorHandlers(deps).enable.POST(as(ev));
    return { status: res.status, headers: res.headers, json: await res.json() };
  }

  function expectNothingWritten<R extends string>(deps: AuthDeps<R>) {
    expect(deps.repos.user.enableTotp).not.toHaveBeenCalled();
    expect(deps.repos.backupCode?.deleteAll).not.toHaveBeenCalled();
    expect(deps.repos.backupCode?.createMany).not.toHaveBeenCalled();
  }

  it('returns 400 when no setup is in progress', async () => {
    const deps = enableDeps(await stagedUser({ totpSecret: null }));
    const res = await enable(deps, { code: '123456', currentPassword: PASSWORD });
    expect(res).toMatchObject({ status: 400, json: { code: 'two_factor_setup_required' } });
    expectNothingWritten(deps);
  });

  it('returns 400 when already enabled', async () => {
    const deps = enableDeps(await stagedUser({ totpEnabled: true }));
    const res = await enable(deps, { code: await currentCode(), currentPassword: PASSWORD });
    expect(res).toMatchObject({ status: 400, json: { code: 'two_factor_already_enabled' } });
    expectNothingWritten(deps);
  });

  it('enables 2FA and returns backup codes on a valid code with the current password', async () => {
    const deps = enableDeps(await stagedUser());
    const res = await enable(deps, { code: await currentCode(), currentPassword: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.json.backupCodes).toHaveLength(10);
    // Old codes cleared before new ones issued; then the flag flips.
    const { user, backupCode } = deps.repos;
    expect(backupCode?.deleteAll).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(backupCode?.createMany).toHaveBeenCalledExactlyOnceWith('user-1', expect.any(Array));
    expect(user.enableTotp).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(user.disableTotp).not.toHaveBeenCalled();
  });

  it.each([
    { missing: 'the password', body: { code: '123456' }, fields: ['currentPassword'] },
    { missing: 'the code', body: { currentPassword: PASSWORD }, fields: ['code'] },
    { missing: 'both', body: {}, fields: ['code', 'currentPassword'] }
  ])('answers validation_error/400 without $missing', async ({ body, fields }) => {
    const deps = enableDeps(await stagedUser());
    const res = await enable(deps, body);
    expect(res).toMatchObject({ status: 400, json: { code: 'validation_error' } });
    expect(res.json.errors.map((e: { field: string }) => e.field)).toEqual(fields);
    expectNothingWritten(deps);
  });

  it('answers two_factor_setup_code_invalid/400 on a wrong code, whatever the password', async () => {
    const deps = enableDeps(await stagedUser());
    for (const currentPassword of [PASSWORD, 'Not-the-password-1']) {
      const res = await enable(deps, { code: '000000', currentPassword });
      // Enrolment authenticates nobody — the caller already is — so a wrong code
      // is a rejected request (400), not a refused credential. It must NOT reuse
      // the sign-in code: `invalid_code` answers 401 and would tell the client
      // this session had failed to authenticate.
      expect(res).toMatchObject({ status: 400, json: { code: 'two_factor_setup_code_invalid' } });
    }
    expectNothingWritten(deps);
  });

  it('answers current_password_incorrect/403 on a valid code with a wrong password', async () => {
    const deps = enableDeps(await stagedUser());
    const res = await enable(deps, {
      code: await currentCode(),
      currentPassword: 'Not-the-password-1'
    });
    expect(res).toMatchObject({ status: 403, json: { code: 'current_password_incorrect' } });
    expectNothingWritten(deps);
  });

  // The account is read for the session, for the password, before the codes are
  // replaced, right before the factor is switched on and right after.
  it.each([
    { when: 'before the codes are', reads: 2, deleted: 0, switchedOff: 0 },
    { when: 'before the factor is switched on', reads: 3, deleted: 2, switchedOff: 0 },
    { when: 'while it is being switched on', reads: 4, deleted: 2, switchedOff: 1 }
  ])('refuses the code of a setup that another one replaced $when', async (c) => {
    const user = await stagedUser();
    const other = { ...user, totpSecret: await encryptSecret(generateTotpSecret(), ENC_KEY) };
    const findById = vi.fn().mockResolvedValue(other);
    for (let i = 0; i < c.reads; i++) findById.mockResolvedValueOnce(user);
    const deps = enableDeps(user, { findById });

    const res = await enable(deps, { code: await currentCode(), currentPassword: PASSWORD });

    expect(res).toMatchObject({ status: 400, json: { code: 'two_factor_setup_code_invalid' } });
    expect(findById).toHaveBeenCalledTimes(c.reads + 1);
    expect(deps.repos.user.enableTotp).toHaveBeenCalledTimes(c.switchedOff);
    expect(deps.repos.user.disableTotp).toHaveBeenCalledTimes(c.switchedOff);
    // Once before the new codes, once to take them back.
    expect(deps.repos.backupCode?.deleteAll).toHaveBeenCalledTimes(c.deleted);
  });

  describe('rateLimit.twoFactorEnable', () => {
    it('stops the sixth password, the right one included', async () => {
      const deps = enableDeps(await stagedUser());
      const code = await currentCode();
      for (let i = 0; i < 5; i++) {
        const res = await enable(deps, { code, currentPassword: `Wrong-guess-${i}` });
        expect(res.status).toBe(403);
      }
      const res = await enable(deps, { code, currentPassword: PASSWORD });
      expect(res).toMatchObject({ status: 429, json: { code: 'rate_limited' } });
      expect(res.headers.get('Retry-After')).toBeTruthy();
      expectNothingWritten(deps);
    });

    it('counts a success', async () => {
      const deps = enableDeps(await stagedUser());
      const body = { code: await currentCode(), currentPassword: PASSWORD };
      for (let i = 0; i < 5; i++) expect((await enable(deps, body)).status).toBe(200);
      expect((await enable(deps, body)).status).toBe(429);
    });

    it('does not count a wrong code', async () => {
      const deps = enableDeps(await stagedUser());
      for (let i = 0; i < 10; i++) {
        const res = await enable(deps, { code: '000000', currentPassword: PASSWORD });
        expect(res.status).toBe(400);
      }
      const res = await enable(deps, { code: await currentCode(), currentPassword: PASSWORD });
      expect(res.status).toBe(200);
    });

    it('counts per account, not per address', async () => {
      const code = await currentCode();
      const deps = enableDeps(await stagedUser());
      for (let i = 0; i < 5; i++) {
        await enable(deps, { code, currentPassword: 'Not-the-password-1' }, `203.0.113.${i}`);
      }
      const address = '203.0.113.99';
      const same = await enable(deps, { code, currentPassword: PASSWORD }, address);
      expect(same.status).toBe(429);
      // Another account at that address still has its own budget.
      const other = enableDeps(await stagedUser({ id: 'user-2' }));
      const colleague = await enable(other, { code, currentPassword: PASSWORD }, address);
      expect(colleague.status).toBe(200);
    });

    it('null opts out', async () => {
      const deps = enableDeps(await stagedUser(), { rateLimit: { twoFactorEnable: null } });
      const code = await currentCode();
      for (let i = 0; i < 6; i++) {
        const res = await enable(deps, { code, currentPassword: 'Not-the-password-1' });
        expect(res.status).toBe(403);
      }
    });
  });

  // The report is deduped by user id, so each of these tests owns one — a
  // shared id would have the first test swallow the others' line.
  const STALE = { code: '000000', currentPassword: PASSWORD };
  const staleSecretDeps = async (userId: string) =>
    enableDeps(
      await stagedUser({ id: userId, totpSecret: await encryptSecret(SECRET, ROTATED_KEY) })
    );

  it('reports the unreadable staged secret once per user, not once per attempt', async () => {
    // The request ends before `rateLimit.twoFactorEnable` counts it, so
    // per-occurrence logging would be an unbounded write into the operator's
    // sink from one authenticated caller. Ten is twice that limit.
    const deps = await staleSecretDeps('stale-repeat');
    for (let i = 0; i < 10; i++) {
      expect((await enable(deps, STALE)).status).toBe(500);
    }

    expect(deps.logger.error).toHaveBeenCalledTimes(1);
  });

  it('holds the cap when the consumer rebuilds its config per request', async () => {
    // A serverless handler assembling `createAuthDeps` per invocation hands out
    // a fresh `twoFactor` object every time; the cap must not depend on that.
    const logger = { warn: vi.fn(), error: vi.fn() };
    for (let i = 0; i < 5; i++) {
      const deps = await staleSecretDeps('stale-rebuilt');
      deps.logger = logger;
      await enable(deps, STALE);
    }

    expect(logger.error).toHaveBeenCalledTimes(1);
  });

  it('reports each affected user, so the line count is the population', async () => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    for (const userId of ['stale-alice', 'stale-bob', 'stale-carol']) {
      const deps = await staleSecretDeps(userId);
      deps.logger = logger;
      await enable(deps, STALE);
    }

    expect(logger.error).toHaveBeenCalledTimes(3);
  });

  it('logs the decryption failure behind the 500', async () => {
    const deps = await staleSecretDeps('stale-named');
    const res = await enable(deps, { code: await currentCode(), currentPassword: PASSWORD });
    expect(res).toMatchObject({ status: 500, json: { code: 'totp_secret_unreadable' } });
    expect(deps.repos.user.enableTotp).not.toHaveBeenCalled();
    expect(deps.logger.error).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.logger.error).mock.calls[0][0]).toContain('stale-named');
  });
});

describe('createTwoFactorHandlers — disable', () => {
  it('returns 403 (re-auth) when the password is wrong', async () => {
    const user = createMockUser({
      totpEnabled: true,
      passwordHash: await hashPassword('correct')
    });
    const backupCode = createMockBackupCodeRepository();
    const deps = createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode
    });
    const res = await createTwoFactorHandlers(deps).disable.POST(
      as(await authed(deps, { currentPassword: 'WRONG' }))
    );
    expect(res.status).toBe(403);
    expect(deps.repos.user.disableTotp).not.toHaveBeenCalled();
  });

  it('disables 2FA and clears backup codes after re-auth', async () => {
    const user = createMockUser({
      totpEnabled: true,
      passwordHash: await hashPassword('correct')
    });
    const backupCode = createMockBackupCodeRepository();
    const deps = createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode
    });
    const res = await createTwoFactorHandlers(deps).disable.POST(
      as(await authed(deps, { currentPassword: 'correct' }))
    );
    expect(res.status).toBe(200);
    expect(deps.repos.user.disableTotp).toHaveBeenCalledWith('user-1');
    expect(backupCode.deleteAll).toHaveBeenCalledWith('user-1');
  });
});

describe('createTwoFactorHandlers — verify', () => {
  function verifyDeps(user = createMockUser({ totpEnabled: true })) {
    return createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository()
    });
  }

  async function withPending<R extends string>(
    deps: AuthDeps<R>,
    body: unknown,
    passwordStep = { id: 'user-1', tokenVersion: 0 }
  ) {
    const ev = mockPostEvent(body);
    setPending2faCookie(
      ev.cookies as unknown as Cookies,
      await createPending2faToken(passwordStep, deps.config),
      deps.config
    );
    return ev;
  }

  it('returns 400 when there is no pending cookie', async () => {
    const deps = verifyDeps();
    const res = await createTwoFactorHandlers(deps).verify.POST(
      as(mockPostEvent({ code: '123456' }))
    );
    expect(res.status).toBe(400);
  });

  it('verifies a TOTP code and establishes a session', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    const deps = verifyDeps(user);
    const ev = await withPending(deps, { code: await currentCode() });
    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.user.id).toBe('user-1');
    expect(data.user).not.toHaveProperty('totpSecret');
    expect(ev._cookieStore.get('session')).toBeTruthy();
  });

  it('keeps a completed 2FA login a 200 when the onLoginSuccess hook throws', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    const deps = createMockAuthDeps({
      config: {
        twoFactor: { encryptionKey: ENC_KEY },
        hooks: { onLoginSuccess: vi.fn().mockRejectedValue(new Error('consumer hook exploded')) }
      },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository()
    });
    const ev = await withPending(deps, { code: await currentCode() });

    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));

    // The session is established and the single-use pending cookie is spent.
    expect(res.status).toBe(200);
    expect(ev._cookieStore.get('session')).toBeTruthy();
    expect(deps.logger.error).toHaveBeenCalledWith(
      expect.stringContaining('onLoginSuccess'),
      expect.any(Error)
    );
  });

  it('redeems a backup code when the TOTP code does not match', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    const deps = createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository({
        consumeIfUnused: vi.fn().mockResolvedValue(true)
      })
    });
    const ev = await withPending(deps, { code: 'ABCD-EFGH-IJKL-MNOP' });
    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));
    expect(res.status).toBe(200);
    expect(deps.repos.backupCode!.consumeIfUnused).toHaveBeenCalledWith(
      'user-1',
      hashBackupCode('ABCD-EFGH-IJKL-MNOP')
    );
    expect(ev._cookieStore.get('session')).toBeTruthy();
  });

  it('rejects an invalid code without establishing a session and keeps the pending cookie', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    const deps = verifyDeps(user);
    const ev = await withPending(deps, { code: '000000' });
    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));
    // The sign-in half keeps `invalid_code`: this request is an authentication
    // attempt and the second factor refused the credential, so it is a 401 —
    // unlike its three neighbours on this same handler (no_2fa_challenge,
    // two_factor_challenge_expired, validation_error), which answer 400 because
    // they reject the request rather than the secret.
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('invalid_code');
    expect(ev._cookieStore.get('session')).toBeUndefined();
    // The pending cookie survives a wrong attempt so the user can retry.
    expect([...ev._cookieStore.keys()].some((k) => k.includes('urbicon_2fa'))).toBe(true);
  });

  it('returns 429 once the rate limit is exceeded', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    const deps = createMockAuthDeps({
      config: {
        twoFactor: { encryptionKey: ENC_KEY },
        rateLimit: { twoFactor: { windowMs: 60_000, max: 2 } }
      },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository()
    });
    const handler = createTwoFactorHandlers(deps).verify;
    const run = async () => handler.POST(as(await withPending(deps, { code: '000000' })));
    expect((await run()).status).toBe(401);
    expect((await run()).status).toBe(401);
    expect((await run()).status).toBe(429);
  });

  it('a correct code refunds its slot: successes behind one IP never spend the budget', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    const deps = createMockAuthDeps({
      config: {
        twoFactor: { encryptionKey: ENC_KEY },
        rateLimit: { twoFactor: { windowMs: 60_000, max: 2 } }
      },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository()
    });
    const handler = createTwoFactorHandlers(deps).verify;
    const run = async (code: string) =>
      (await handler.POST(as(await withPending(deps, { code })))).status;
    const statuses: number[] = [];
    for (let i = 0; i < 3; i++) statuses.push(await run(await currentCode()));
    expect(statuses, 'three correct codes at max 2').toEqual([200, 200, 200]);
    // A success gives back its own slot and nothing else: wrong, right, wrong
    // sits at the max, the next wrong one is over it. This is what keeps the
    // 10⁶-code brute force hopeless for an attacker who can produce successes
    // on an account of his own behind the same address.
    expect(await run('000000')).toBe(401);
    expect(await run(await currentCode())).toBe(200);
    expect(await run('000000')).toBe(401);
    expect(await run('000000')).toBe(429);
  });

  it('redeems a backup code while the stored secret is unreadable', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ROTATED_KEY)
    });
    const deps = createMockAuthDeps({
      config: { twoFactor: { encryptionKey: ENC_KEY } },
      user: { findById: vi.fn().mockResolvedValue(user) },
      backupCode: createMockBackupCodeRepository({
        consumeIfUnused: vi.fn().mockResolvedValue(true)
      })
    });
    const ev = await withPending(deps, { code: 'ABCD-EFGH-IJKL-MNOP' });
    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));

    expect(res.status).toBe(200);
    expect(ev._cookieStore.get('session')).toBeTruthy();
    expect(deps.repos.backupCode!.consumeIfUnused).toHaveBeenCalledWith(
      'user-1',
      hashBackupCode('ABCD-EFGH-IJKL-MNOP')
    );
    expect(deps.logger.error).toHaveBeenCalledTimes(1);
  });

  it('does not let an unreadable secret pass a wrong backup code', async () => {
    const user = createMockUser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ROTATED_KEY)
    });
    const deps = verifyDeps(user); // consumeIfUnused resolves false by default
    const ev = await withPending(deps, { code: 'WRNG-CODE-WRNG-CODE' });
    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));

    expect(res.status).toBe(500);
    expect((await res.json()).code).toBe('totp_secret_unreadable');
    expect(ev._cookieStore.get('session')).toBeUndefined();
    expect(deps.logger.error).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.logger.error).mock.calls[0][0]).toContain('user-1');
  });

  it('clears a stale pending cookie when 2FA was disabled since the password step', async () => {
    const user = createMockUser({ totpEnabled: false });
    const deps = verifyDeps(user);
    const ev = await withPending(deps, { code: await currentCode() });
    const res = await createTwoFactorHandlers(deps).verify.POST(as(ev));
    expect(res.status).toBe(400);
    expect([...ev._cookieStore.keys()].some((k) => k.includes('urbicon_2fa'))).toBe(false);
  });
});

describe('createTwoFactorHandlers — disable rate limit (R4)', () => {
  it('enforces the twoFactorDisable limit before touching re-auth', async () => {
    // Pins the KEY wiring: the disable handler must read `twoFactorDisable`,
    // not the verify handler's `twoFactor` — with both being RateLimitConfig a
    // swap would compile silently and leave the endpoint unlimited.
    const user = createMockUser({ totpEnabled: true });
    const deps = createMockAuthDeps({
      config: {
        twoFactor: { encryptionKey: ENC_KEY },
        rateLimit: { twoFactorDisable: { windowMs: 60_000, max: 2 } }
      },
      user: { findById: vi.fn().mockResolvedValue(user) }
    });
    const handler = createTwoFactorHandlers(deps).disable;

    const r1 = await handler.POST(as(await authed(deps, { currentPassword: 'wrong' })));
    const r2 = await handler.POST(as(await authed(deps, { currentPassword: 'wrong' })));
    const r3 = await handler.POST(as(await authed(deps, { currentPassword: 'wrong' })));

    expect(r1.status).toBe(403); // wrong password, but within budget
    expect(r2.status).toBe(403);
    expect(r3.status).toBe(429); // budget spent — brute force cut off
  });
});
