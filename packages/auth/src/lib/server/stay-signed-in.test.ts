import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryRefreshTokenRepository, createInMemoryStore } from './adapters/in-memory.js';
import { createAuthHandle } from './handle.js';
import { createChangePasswordHandler } from './handlers/change-password.js';
import { createLoginHandler } from './handlers/login.js';
import { createLogoutHandler } from './handlers/logout.js';
import { createRefreshHandler } from './handlers/refresh.js';
import { createTwoFactorHandlers } from './handlers/two-factor.js';
import { hashPassword } from './password.js';
import {
  createMockAuthDeps,
  createMockBackupCodeRepository,
  createMockCookies,
  createMockUser
} from './test-utils.js';
import { base32Decode, encryptSecret, generateTotpSecret, totp } from './totp.js';

const PASSWORD = 'The-current-password-1';
const PASSWORD_HASH = hashPassword(PASSWORD, { pbkdf2Iterations: 1000 });
const ENC_KEY = 'test-2fa-encryption-key-0123456789';
const SECRET = generateTotpSecret();
const URL_ = new URL('https://app.test/api/auth');

/** One browser: the cookies it holds, and how long it was told to keep each. */
async function browser(user: Parameters<typeof createMockUser>[0] = {}) {
  const row = createMockUser({ passwordHash: await PASSWORD_HASH, ...user });
  const deps = createMockAuthDeps({
    config: {
      refreshToken: {},
      password: { pbkdf2Iterations: 1000 },
      twoFactor: { encryptionKey: ENC_KEY },
      rateLimit: null
    },
    user: {
      findByEmail: vi.fn().mockResolvedValue(row),
      findById: vi.fn().mockResolvedValue(row),
      updatePasswordIfCurrent: vi.fn().mockResolvedValue(true)
    },
    backupCode: createMockBackupCodeRepository()
  });
  deps.repos.refreshToken = createInMemoryRefreshTokenRepository(createInMemoryStore());

  const store = new Map<string, string>();
  const kept = new Map<string, number | undefined>();
  const jar = createMockCookies(store, URL_);
  const set: Cookies['set'] = (name, value, options) => {
    jar.set(name, value, options);
    if (store.has(name)) kept.set(name, options?.maxAge);
    else kept.delete(name);
  };
  const cookies: Cookies = {
    ...jar,
    set,
    delete: (name, options) => set(name, '', { ...options, maxAge: 0 })
  };

  const event = (url: URL, init?: RequestInit) =>
    ({
      request: new Request(url, init),
      cookies,
      url,
      locals: {},
      route: { id: url.pathname },
      getClientAddress: () => '127.0.0.1'
    }) as unknown as RequestEvent;

  const post = (handler: { POST: (event: RequestEvent) => unknown }, body: unknown = {}) =>
    handler.POST(
      event(URL_, {
        method: 'POST',
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' }
      })
    ) as Promise<Response>;

  /** Open a page through the hook, which rotates where the access token is gone. */
  const visit = () =>
    createAuthHandle(deps)({
      event: event(new URL('https://app.test/dashboard')),
      resolve: async () => new Response('OK')
    });

  const signIn = (rememberMe?: unknown) =>
    post(createLoginHandler(deps), { email: row.email, password: PASSWORD, rememberMe });

  /** The two session cookies: how long each is kept, `undefined` until the browser closes. */
  const session = () => {
    expect([...store.keys()]).toEqual(expect.arrayContaining(['session', 'refresh']));
    return { session: kept.get('session'), refresh: kept.get('refresh') };
  };
  return { deps, store, post, visit, signIn, session };
}

// `expiresIn` of the mock config, and the default of `refreshTokenTtl`.
const LASTING = { session: 60 * 60, refresh: 30 * 24 * 60 * 60 };
const UNTIL_CLOSED = { session: undefined, refresh: undefined };

describe('rememberMe', () => {
  it.each([
    ['true', true, LASTING],
    ['nothing', undefined, LASTING],
    ['something else', 'false', LASTING],
    ['false', false, UNTIL_CLOSED]
  ])('sign-in that sends %s', async (_, answer, expected) => {
    const { signIn, session } = await browser();
    expect((await signIn(answer)).status).toBe(200);
    expect(session()).toEqual(expected);
  });

  it('holds through a rotation and a password change', async () => {
    const { deps, post, visit, signIn, session, store } = await browser();
    await signIn(false);
    const first = store.get('refresh');
    expect((await post(createRefreshHandler(deps))).status).toBe(200);
    expect(store.get('refresh')).not.toBe(first);
    expect(session()).toEqual(UNTIL_CLOSED);

    store.delete('session');
    expect((await visit()).status).toBe(200);
    expect(session()).toEqual(UNTIL_CLOSED);

    const changed = await post(createChangePasswordHandler(deps), {
      currentPassword: PASSWORD,
      newPassword: 'The-next-password-22'
    });
    expect(changed.status).toBe(200);
    expect(session()).toEqual(UNTIL_CLOSED);
  });

  it('holds through the second factor, whose request does not carry it', async () => {
    const { deps, post, signIn, session } = await browser({
      totpEnabled: true,
      totpSecret: await encryptSecret(SECRET, ENC_KEY)
    });
    expect(await (await signIn(false)).json()).toEqual({ twoFactorRequired: true });
    const code = await totp(base32Decode(SECRET), { algorithm: 'SHA-1', digits: 6, period: 30 });
    expect((await post(createTwoFactorHandlers(deps).verify, { code })).status).toBe(200);
    expect(session()).toEqual(UNTIL_CLOSED);
  });

  it('is asked anew with every sign-in, and gone after signing out', async () => {
    const { deps, post, signIn, session, store } = await browser();
    await signIn(false);
    await signIn(true);
    expect(session()).toEqual(LASTING);

    await signIn(false);
    await post(createLogoutHandler(deps));
    expect([...store.keys()]).toEqual([]);
  });
});
