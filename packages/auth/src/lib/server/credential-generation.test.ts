import { isRedirect, type RequestEvent } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import type { AuthConfig } from '../types.js';
import { createInMemoryRepos } from './adapters/in-memory.js';
import { createAuthDeps } from './deps.js';
import { createAuthHandle } from './handle.js';
import { createChangeEmailHandler } from './handlers/change-email.js';
import { createChangePasswordHandler } from './handlers/change-password.js';
import { createDeleteAccountHandler } from './handlers/delete-account.js';
import { createForgotPasswordHandler } from './handlers/forgot-password.js';
import { createLoginHandler } from './handlers/login.js';
import { createRefreshHandler } from './handlers/refresh.js';
import { createResetPasswordHandler } from './handlers/reset-password.js';
import { createTwoFactorHandlers } from './handlers/two-factor.js';
import { createVerifyEmailChangeHandler } from './handlers/verify-email-change.js';
import { hashPassword } from './password.js';
import { createMockCookies } from './test-utils.js';
import { base32Decode, totp } from './totp.js';

/**
 * Whole flows over the real handlers and the in-memory adapter, because the
 * property spans them: a new password ends what any other handler issued.
 */

type Role = 'admin' | 'user';
type Handler = { POST: (event: RequestEvent) => unknown };

const EMAIL = 'owner@app.test';
const NEXT_EMAIL = 'next@app.test';
const OLD = 'The-old-password-1';
const NEW = 'The-new-password-2';
/** Cheap work factor: these tests order requests, they do not time them. */
const FAST = { pbkdf2Iterations: 1000 };

function setup(config: Partial<AuthConfig<Role>> = {}, repos = createInMemoryRepos<Role>()) {
  const mails: { to: string; text: string }[] = [];
  const failures: string[] = [];
  const deps = createAuthDeps<Role>({
    config: {
      appUrl: 'https://app.test',
      jwt: { secret: 'credential-generation-test-secret-0123456789', expiresIn: '15m' },
      refreshToken: {},
      password: FAST,
      rateLimit: null,
      lockout: null,
      twoFactor: { encryptionKey: 'credential-generation-test-2fa-key-0123456789' },
      logger: { warn: () => {}, error: () => {} },
      hooks: {
        onLoginFailed: async (_email, reason) => {
          failures.push(reason);
        }
      },
      ...config
    },
    repos,
    email: { send: async (mail) => void mails.push({ to: mail.to, text: mail.text ?? '' }) }
  });
  const { refreshToken } = repos;
  if (!refreshToken) throw new Error('these flows need the refresh-token repository');
  return { deps, repos: { ...repos, refreshToken }, mails, failures, backupCodes: [] as string[] };
}
type Setup = ReturnType<typeof setup>;

async function seed({ repos }: Setup) {
  return repos.user.create({
    email: EMAIL,
    name: 'Owner',
    role: 'user',
    emailVerified: true,
    passwordHash: await hashPassword(OLD, FAST)
  });
}

/** One device: a cookie jar that outlives the requests made from it. */
function device(jar = new Map<string, string>()) {
  const event = (path: string, body?: unknown) => {
    const url = new URL(path, 'https://app.test');
    return {
      request: new Request(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      }),
      url,
      locals: {} as { user?: { email: string } | null },
      cookies: createMockCookies(jar, url),
      getClientAddress: () => '203.0.113.7'
    } as unknown as RequestEvent & { locals: { user?: { email: string } | null } };
  };
  return {
    jar,
    async post(handler: Handler, body: unknown = {}) {
      const res = (await handler.POST(event('/api/auth/x', body))) as Response;
      return { status: res.status, json: (await res.json()) as Record<string, unknown> };
    },
    /** Who `createAuthHandle` says is signed in on a page view, rotation included. */
    async signedInAs({ deps }: Setup) {
      const e = event('/account');
      const resolve = async () => new Response('ok');
      try {
        await createAuthHandle(deps)({ event: e, resolve });
      } catch (thrown) {
        // The route guard sends a signed-out visitor to the login page.
        if (!isRedirect(thrown)) throw thrown;
      }
      return e.locals.user?.email ?? null;
    }
  };
}
type Device = ReturnType<typeof device>;

/** Sign in, second factor included once {@link enrolTwoFactor} has run. */
async function signIn(s: Setup, d: Device, password = OLD, email = EMAIL) {
  const first = await d.post(createLoginHandler(s.deps), { email, password });
  if (first.json.twoFactorRequired !== true) return first;
  return d.post(createTwoFactorHandlers(s.deps).verify, { code: s.backupCodes.pop() });
}

/** The detached mail work of `forgot-password` and `change-email` runs off the request. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function linkToken({ mails }: Setup, to: string): string {
  const mail = mails.filter((m) => m.to === to).at(-1);
  const token = /[?&]token=([\w-]+)/.exec(mail?.text ?? '')?.[1];
  if (!token) throw new Error(`no link was mailed to ${to}`);
  return token;
}

async function requestReset(s: Setup, email = EMAIL) {
  await device().post(createForgotPasswordHandler(s.deps), { email });
  await settle();
  return linkToken(s, email);
}

const redeemReset = (s: Setup, token: string, password = NEW) =>
  device().post(createResetPasswordHandler(s.deps), { token, password });

async function resetPassword(s: Setup) {
  expect((await redeemReset(s, await requestReset(s))).status).toBe(200);
}

const requestPasswordChange = (s: Setup, d: Device, newPassword = NEW) =>
  d.post(createChangePasswordHandler(s.deps), { currentPassword: OLD, newPassword });

async function changePassword(s: Setup) {
  const d = device();
  expect((await signIn(s, d)).status).toBe(200);
  expect((await requestPasswordChange(s, d)).status).toBe(200);
}

const requestEmailChange = (s: Setup, d: Device) =>
  d.post(createChangeEmailHandler(s.deps), { newEmail: NEXT_EMAIL, currentPassword: OLD });

async function pendingEmailChange(s: Setup) {
  const d = device();
  await signIn(s, d);
  expect((await requestEmailChange(s, d)).status).toBe(200);
  await settle();
  return linkToken(s, NEXT_EMAIL);
}

const confirmEmailChange = (s: Setup, token: string) =>
  device().post(createVerifyEmailChangeHandler(s.deps), { token });

async function enrolTwoFactor(s: Setup) {
  const d = device();
  await signIn(s, d);
  const tfa = createTwoFactorHandlers(s.deps);
  const secret = (await d.post(tfa.setup)).json.secret as string;
  const enabled = await d.post(tfa.enable, { code: await totp(base32Decode(secret)) });
  expect(enabled.status).toBe(200);
  s.backupCodes = enabled.json.backupCodes as string[];
}

/**
 * Hold the next call of `method` on `repo` after it has read or written, so
 * other requests can run to completion before it returns: an order any
 * database allows. Later calls pass through.
 */
function holdNext<T extends object>(repo: T, method: keyof T & string) {
  const original = repo[method] as (...args: unknown[]) => Promise<unknown>;
  const reached = Promise.withResolvers<void>();
  const open = Promise.withResolvers<void>();
  Object.assign(repo, {
    [method]: async (...args: unknown[]) => {
      Object.assign(repo, { [method]: original });
      const result = await original.apply(repo, args);
      reached.resolve();
      await open.promise;
      return result;
    }
  });
  return { reached: reached.promise, release: open.resolve };
}

/** Run `request` as far as `method`, let `other` finish, then let it go on. */
async function overtaken<T>(
  repo: object,
  method: string,
  request: () => Promise<T>,
  other: () => Promise<unknown>
): Promise<T> {
  const held = holdNext(repo as Record<string, unknown>, method);
  const running = request();
  await held.reached;
  await other();
  held.release();
  const result = await running;
  await settle();
  return result;
}

async function account(s: Setup, email = EMAIL) {
  const user = await s.repos.user.findByEmail(email);
  if (!user) throw new Error(`no account at ${email}`);
  return user;
}

const liveSessions = async (s: Setup) =>
  (await s.repos.refreshToken.listActiveByUser((await account(s)).id)).length;

describe.each([
  { event: 'a password reset', setNewPassword: resetPassword },
  { event: 'a password change', setNewPassword: changePassword }
])('$event', ({ setNewPassword }) => {
  it('ends a pending address change', async () => {
    const s = setup();
    await seed(s);
    const token = await pendingEmailChange(s);

    await setNewPassword(s);

    expect(await account(s)).toMatchObject({
      pendingEmail: null,
      emailChangeToken: null,
      emailChangeTokenExpires: null
    });
    expect((await confirmEmailChange(s, token)).status).toBe(400);
    expect((await account(s)).email).toBe(EMAIL);
  });

  it('ends an outstanding reset link', async () => {
    const s = setup();
    await seed(s);
    const token = await requestReset(s);

    // A reset asks for a link of its own, which replaces the outstanding one.
    await setNewPassword(s);

    expect((await redeemReset(s, token, 'Another-password-3')).status).toBe(400);
    expect((await signIn(s, device(), NEW)).status).toBe(200);
  });

  it('ends a sign-in waiting for its second factor', async () => {
    const s = setup();
    await seed(s);
    await enrolTwoFactor(s);
    const waiting = device();
    const first = await waiting.post(createLoginHandler(s.deps), { email: EMAIL, password: OLD });
    expect(first.json).toEqual({ twoFactorRequired: true });

    await setNewPassword(s);

    const res = await waiting.post(createTwoFactorHandlers(s.deps).verify, {
      code: s.backupCodes.pop()
    });
    expect(res.json.code).toBe('two_factor_challenge_expired');
    expect(waiting.jar.size).toBe(0);
  });

  it('ends every other session', async () => {
    const s = setup();
    await seed(s);
    const elsewhere = device();
    await signIn(s, elsewhere);
    expect(await elsewhere.signedInAs(s)).toBe(EMAIL);

    await setNewPassword(s);

    expect(await elsewhere.signedInAs(s)).toBeNull();
    // Twice: the first view may only have lost the access token.
    expect(await elsewhere.signedInAs(s)).toBeNull();
  });
});

describe('what stays usable', () => {
  it('an address change with no new password in between', async () => {
    const s = setup();
    await seed(s);
    expect((await confirmEmailChange(s, await pendingEmailChange(s))).status).toBe(200);
    expect((await account(s, NEXT_EMAIL)).emailVerified).toBe(true);
  });

  it('the device that changed the password', async () => {
    const s = setup();
    await seed(s);
    const own = device();
    await signIn(s, own);
    expect((await requestPasswordChange(s, own)).status).toBe(200);

    expect(await own.signedInAs(s)).toBe(EMAIL);
    // And on the refresh cookie alone, once the access token has run out.
    own.jar.delete('session');
    expect(await own.signedInAs(s)).toBe(EMAIL);
    expect(await liveSessions(s)).toBe(1);
  });

  it('a second-factor step finished under the password that started it', async () => {
    const s = setup();
    await seed(s);
    await enrolTwoFactor(s);
    const d = device();
    expect((await signIn(s, d)).status).toBe(200);
    expect(await d.signedInAs(s)).toBe(EMAIL);
  });

  it('every flow of an app without refresh tokens', async () => {
    const s = setup({ refreshToken: undefined });
    await seed(s);
    const own = device();
    const elsewhere = device();
    await signIn(s, own);
    await signIn(s, elsewhere);
    expect((await requestPasswordChange(s, own)).status).toBe(200);
    expect(await own.signedInAs(s)).toBe(EMAIL);
    expect(await elsewhere.signedInAs(s)).toBeNull();
  });
});

describe('a confirmed address change', () => {
  it('ends a reset link sent to the previous address', async () => {
    const s = setup();
    await seed(s);
    const reset = await requestReset(s);

    expect((await confirmEmailChange(s, await pendingEmailChange(s))).status).toBe(200);

    expect((await redeemReset(s, reset)).status).toBe(400);
    expect((await signIn(s, device(), OLD, NEXT_EMAIL)).status).toBe(200);
  });

  it('withholds a reset link still being issued for the previous address', async () => {
    const s = setup();
    await seed(s);
    const change = await pendingEmailChange(s);
    s.mails.length = 0;

    await overtaken(
      s.repos.user,
      'findByEmail',
      () => device().post(createForgotPasswordHandler(s.deps), { email: EMAIL }),
      () => confirmEmailChange(s, change)
    );

    expect(s.mails).toEqual([]);
    expect((await account(s, NEXT_EMAIL)).passwordResetToken).toBeNull();
  });
});

describe('a request a password reset overtakes', () => {
  /** Hold `request` where it reads the account, reset the password, let it finish. */
  async function acrossReset<T>(s: Setup, method: string, request: () => Promise<T>) {
    const token = await requestReset(s);
    s.mails.length = 0;
    return overtaken(s.repos.user, method, request, async () => {
      expect((await redeemReset(s, token)).status).toBe(200);
    });
  }

  it('login: no session', async () => {
    const s = setup();
    await seed(s);
    const d = device();

    const res = await acrossReset(s, 'findByEmail', () => signIn(s, d));

    expect(res).toMatchObject({ status: 401, json: { code: 'invalid_credentials' } });
    expect(d.jar.size).toBe(0);
    expect(await liveSessions(s)).toBe(0);
    expect(s.failures).toEqual(['credentials_changed']);
  });

  it('login: a hash upgrade does not bring the previous password back', async () => {
    const s = setup({ password: { pbkdf2Iterations: 2 * FAST.pbkdf2Iterations } });
    await seed(s);

    await acrossReset(s, 'findByEmail', () => signIn(s, device()));

    expect((await signIn(s, device(), NEW)).status).toBe(200);
    expect((await signIn(s, device(), OLD)).status).toBe(401);
  });

  it('login with a second factor: the pending step is refused', async () => {
    const s = setup();
    await seed(s);
    await enrolTwoFactor(s);
    const d = device();

    const res = await acrossReset(s, 'findByEmail', () => signIn(s, d));

    expect(res.json.code).toBe('two_factor_challenge_expired');
    expect(d.jar.size).toBe(0);
  });

  it('second-factor step: no session', async () => {
    const s = setup();
    await seed(s);
    await enrolTwoFactor(s);
    const d = device();
    await d.post(createLoginHandler(s.deps), { email: EMAIL, password: OLD });

    const res = await acrossReset(s, 'findById', () =>
      d.post(createTwoFactorHandlers(s.deps).verify, { code: s.backupCodes.pop() })
    );

    expect(res.json.code).toBe('two_factor_challenge_expired');
    expect(d.jar.size).toBe(0);
    expect(await liveSessions(s)).toBe(0);
  });

  it.each([
    { when: 'before it stores its hash', at: 'findById', status: 403 },
    { when: 'right after', at: 'updatePasswordIfCurrent', status: 200 }
  ])('change-password, $when: the password of the reset stands', async ({ at, status }) => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);

    const res = await acrossReset(s, at, () => requestPasswordChange(s, d, 'Another-password-3'));

    expect(res.status).toBe(status);
    expect((await signIn(s, device(), NEW)).status).toBe(200);
    expect((await signIn(s, device(), 'Another-password-3')).status).toBe(401);
    // The device that asked for the change belongs to what the reset ended.
    expect(await d.signedInAs(s)).toBeNull();
    expect(await d.signedInAs(s)).toBeNull();
  });

  it('change-email: nothing staged, nothing mailed', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);

    const res = await acrossReset(s, 'findById', () => requestEmailChange(s, d));

    expect(res.json.code).toBe('current_password_incorrect');
    expect(s.mails).toEqual([]);
    expect((await account(s)).pendingEmail).toBeNull();
  });

  it.each(['findByEmail', 'setEmailChangeToken'])(
    'change-email, held at %s after the response: nothing stays staged or is mailed',
    async (at) => {
      const s = setup();
      await seed(s);
      const d = device();
      await signIn(s, d);
      const token = await requestReset(s);
      s.mails.length = 0;

      // The request answers before the staging it left behind is through.
      const held = holdNext(s.repos.user as unknown as Record<string, unknown>, at);
      expect((await requestEmailChange(s, d)).status).toBe(200);
      await held.reached;
      expect((await redeemReset(s, token)).status).toBe(200);
      held.release();
      await settle();

      expect(s.mails).toEqual([]);
      expect(await account(s)).toMatchObject({ pendingEmail: null, emailChangeToken: null });
    }
  );

  it('forgot-password: no second link outlives it', async () => {
    const s = setup();
    await seed(s);

    await acrossReset(s, 'findByEmail', () =>
      device().post(createForgotPasswordHandler(s.deps), { email: EMAIL })
    );

    expect(s.mails).toEqual([]);
    expect((await account(s)).passwordResetToken).toBeNull();
  });

  it('delete-account: the account stays', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);

    const res = await acrossReset(s, 'findById', () =>
      d.post(createDeleteAccountHandler(s.deps), { currentPassword: OLD })
    );

    expect(res.json.code).toBe('current_password_incorrect');
    expect((await signIn(s, device(), NEW)).status).toBe(200);
  });

  it('2fa/disable: the second factor stays', async () => {
    const s = setup();
    await seed(s);
    await enrolTwoFactor(s);
    const d = device();
    await signIn(s, d);

    const res = await acrossReset(s, 'findById', () =>
      d.post(createTwoFactorHandlers(s.deps).disable, { currentPassword: OLD })
    );

    expect(res.json.code).toBe('current_password_incorrect');
    expect((await account(s)).totpEnabled).toBe(true);
  });
});

describe('an adapter without updatePasswordIfCurrent', () => {
  function withoutCompareAndSet(config?: Partial<AuthConfig<Role>>) {
    const repos = createInMemoryRepos<Role>();
    repos.user.updatePasswordIfCurrent = undefined;
    return setup(config, repos);
  }

  it('changes the password and keeps the device signed in', async () => {
    const s = withoutCompareAndSet();
    await seed(s);
    const d = device();
    await signIn(s, d);
    expect((await requestPasswordChange(s, d)).status).toBe(200);
    expect(await d.signedInAs(s)).toBe(EMAIL);
    expect((await signIn(s, device(), OLD)).status).toBe(401);
  });

  it('upgrades a hash at login, but not over a password reset meanwhile', async () => {
    const s = withoutCompareAndSet({ password: { pbkdf2Iterations: 2 * FAST.pbkdf2Iterations } });
    await seed(s);
    const seeded = (await account(s)).passwordHash;
    expect((await signIn(s, device())).status).toBe(200);
    expect((await account(s)).passwordHash).not.toBe(seeded);

    await s.repos.user.updatePassword((await account(s)).id, seeded);
    const token = await requestReset(s);
    await overtaken(
      s.repos.user,
      'findByEmail',
      () => signIn(s, device()),
      () => redeemReset(s, token)
    );
    expect((await signIn(s, device(), NEW)).status).toBe(200);
    expect((await signIn(s, device(), OLD)).status).toBe(401);
  });
});

describe('an adapter that stubs the features the app does not mount', () => {
  it('resets and changes passwords without touching the stubs', async () => {
    const repos = createInMemoryRepos<Role>();
    const notMounted = async () => {
      throw new Error('this app does not mount the feature');
    };
    Object.assign(repos.user, {
      setEmailChangeToken: notMounted,
      consumeEmailChangeToken: notMounted
    });
    const s = setup({}, repos);
    await seed(s);
    await resetPassword(s);

    // And with no reset routes either.
    Object.assign(repos.user, { setPasswordResetToken: notMounted, consumeResetToken: notMounted });
    const d = device();
    expect((await signIn(s, d, NEW)).status).toBe(200);
    const res = await d.post(createChangePasswordHandler(s.deps), {
      currentPassword: NEW,
      newPassword: 'Another-password-3'
    });
    expect(res.status).toBe(200);
    expect(await d.signedInAs(s)).toBe(EMAIL);
  });
});

describe('a refresh rotation during a password reset', () => {
  it.each([
    { repo: 'user', method: 'updatePassword' },
    { repo: 'user', method: 'incrementTokenVersion' },
    { repo: 'refreshToken', method: 'revokeAllForUser' }
  ] as const)('leaves no session when it lands after $method', async ({ repo, method }) => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const token = await requestReset(s);

    await overtaken(
      s.repos[repo],
      method,
      () => redeemReset(s, token),
      () => d.post(createRefreshHandler(s.deps))
    );

    expect(await d.signedInAs(s)).toBeNull();
    expect(await d.signedInAs(s)).toBeNull();
    expect(await liveSessions(s)).toBe(0);
  });

  it('leaves no session when it lands inside the revoke statement', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const token = await requestReset(s);
    // What a database does: the statement covers the rows it saw when it
    // started, and skips the one the rotation has spent by the time it gets there.
    const tokens = s.repos.refreshToken;
    tokens.revokeAllForUser = async (userId) => {
      const seen = await tokens.listActiveByUser(userId);
      expect((await d.post(createRefreshHandler(s.deps))).status).toBe(200);
      for (const { id } of seen) await tokens.revoke(id);
    };

    expect((await redeemReset(s, token)).status).toBe(200);

    expect(await liveSessions(s)).toBe(0);
    expect(await d.signedInAs(s)).toBeNull();
    expect(await d.signedInAs(s)).toBeNull();
  });

  it('still completes, and says so, on a store that keeps listing revoked tokens', async () => {
    const errors: unknown[] = [];
    const s = setup({ logger: { warn: () => {}, error: (...args) => void errors.push(args[0]) } });
    await seed(s);
    const d = device();
    await signIn(s, d);
    const stuck = await s.repos.refreshToken.listActiveByUser((await account(s)).id);
    const token = await requestReset(s);
    s.repos.refreshToken.listActiveByUser = async () => stuck;

    expect((await redeemReset(s, token)).status).toBe(200);

    expect(errors).toEqual([expect.stringContaining('left refresh tokens live')]);
    expect(await d.signedInAs(s)).toBeNull();
  });
});
