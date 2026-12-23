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
import { createLogoutHandler } from './handlers/logout.js';
import { createRefreshHandler } from './handlers/refresh.js';
import { createResetPasswordHandler } from './handlers/reset-password.js';
import { createTwoFactorHandlers } from './handlers/two-factor.js';
import { createVerifyEmailChangeHandler } from './handlers/verify-email-change.js';
import { createInMemoryChallengeStore } from './passkey/challenge-store.js';
import { createPasskeyHandlers } from './passkey/handlers.js';
import { createSoftwarePasskey } from './passkey/webauthn-test-utils.js';
import { hashPassword } from './password.js';
import { createMockCookies } from './test-utils.js';
import { base32Decode, totp } from './totp.js';
import { hashBackupCode } from './two-factor.js';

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
const SITE = { rpId: 'app.test', origin: 'https://app.test' };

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
  const { refreshToken, passkey } = repos;
  if (!refreshToken || !passkey) {
    throw new Error('these flows need the refresh-token and passkey repositories');
  }
  return {
    deps,
    repos: { ...repos, refreshToken, passkey },
    passkeys: createPasskeyHandlers(deps, { ...SITE, rpName: 'App' }),
    mails,
    failures,
    backupCodes: [] as string[]
  };
}
type Setup = ReturnType<typeof setup>;
type SoftwarePasskey = Awaited<ReturnType<typeof createSoftwarePasskey>>;

async function seed({ repos }: Setup) {
  return repos.user.create({
    email: EMAIL,
    name: 'Owner',
    role: 'user',
    emailVerified: true,
    passwordHash: await hashPassword(OLD, FAST)
  });
}

/** A body given as a promise is still on its way while the handler already runs. */
const payload = (body: unknown) =>
  body instanceof Promise
    ? new ReadableStream({
        async start(controller) {
          controller.enqueue(new TextEncoder().encode(JSON.stringify(await body)));
          controller.close();
        }
      })
    : JSON.stringify(body);

/** One device: a cookie jar that outlives the requests made from it. */
function device(jar = new Map<string, string>()) {
  const event = (path: string, body?: unknown) => {
    const url = new URL(path, 'https://app.test');
    return {
      request: new Request(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { 'content-type': 'application/json' },
        ...(body === undefined ? {} : { body: payload(body), duplex: 'half' })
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

/** Confirm with the password and answer the creation options, up to the request that stores. */
async function confirmedPasskey(s: Setup, d: Device, passkey?: SoftwarePasskey) {
  const { status, json } = await d.post(s.passkeys.registrationOptions, { currentPassword: OLD });
  expect(status).toBe(200);
  const laptop = passkey ?? (await createSoftwarePasskey(SITE, 'laptop'));
  return laptop.create(json.options as { challenge: string });
}

const storePasskey = (s: Setup, d: Device, credential: unknown) =>
  d.post(s.passkeys.registrationVerify, { credential });

async function signInWithPasskey(s: Setup, d: Device, passkey: SoftwarePasskey) {
  const { json } = await d.post(s.passkeys.authenticationOptions);
  const credential = await passkey.get(json.options as { challenge: string });
  return d.post(s.passkeys.authenticationVerify, { credential });
}

const storedPasskeys = async (s: Setup) =>
  (await s.repos.passkey.findByUserId((await account(s)).id)).length;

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

/** Set up a second factor on a signed-in device, up to the request that switches it on. */
async function confirmedTwoFactor(s: Setup) {
  const d = device();
  await signIn(s, d);
  const tfa = createTwoFactorHandlers(s.deps);
  const secret = (await d.post(tfa.setup)).json.secret as string;
  const code = await totp(base32Decode(secret));
  const body = { code, currentPassword: OLD };
  return ({ deps = s.deps, arrives }: { deps?: Setup['deps']; arrives?: Promise<void> } = {}) =>
    d.post(createTwoFactorHandlers(deps).enable, arrives ? arrives.then(() => body) : body);
}

/** Counts the backup codes issued from here on that could still be redeemed, spending them. */
function watchBackupCodes({ repos: { user, backupCode } }: Setup) {
  if (!backupCode) throw new Error('these flows need the backup-code repository');
  const issued: { userId: string; hash: string }[] = [];
  const { createMany } = backupCode;
  backupCode.createMany = async (userId, hashes) => {
    issued.push(...hashes.map((hash) => ({ userId, hash })));
    return createMany(userId, hashes);
  };
  return {
    repos: [user, backupCode],
    backupCode,
    async redeemable() {
      let count = 0;
      for (const { userId, hash } of issued) {
        if (await backupCode.consumeIfUnused(userId, hash)) count += 1;
      }
      return count;
    }
  };
}

async function enrolTwoFactor(s: Setup) {
  const enabled = await (await confirmedTwoFactor(s))();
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

/**
 * Run `request`, and once it has made its `nth` call on `repos`, let `other`
 * finish before it gets the answer. `calls` are the ones it made up to there,
 * so an `nth` it never reaches lists every place it waits for a repository.
 */
async function overtakenAfter<T>(
  repos: object[],
  nth: number,
  request: () => Promise<T>,
  other: () => Promise<unknown>
): Promise<{ result: T; calls: string[] }> {
  const calls: string[] = [];
  for (const repo of repos) {
    for (const [method, original] of Object.entries(repo)) {
      if (typeof original !== 'function') continue;
      Object.assign(repo, {
        [method]: async (...args: unknown[]) => {
          const result = await original.apply(repo, args);
          // `other` calls the same repositories, and so does what the test checks.
          if (calls.length < nth && calls.push(method) === nth) await other();
          return result;
        }
      });
    }
  }
  const result = await request();
  const made = [...calls];
  nth = 0;
  return { result, calls: made };
}

/**
 * Run `request` twice at once, in every order the calls of the two on `repos`
 * can have, and `check` what each order ends in. The first `free` calls of each
 * are made before the orders branch.
 */
async function inEveryOrder<T>(
  { repos, free }: { repos: object[]; free: number },
  request: (repos: object[]) => Promise<T>,
  prepare: () => Promise<void>,
  check: (results: T[], order: string) => Promise<void>
): Promise<void> {
  let turns: number[] = [];
  do {
    await prepare();
    const results: T[] = [];
    const waiting = new Map<number, { call: string; go: () => void }>();
    let paused = Promise.withResolvers<void>();
    // One of the two runs at a time, up to its next call or to its end.
    const run = (go: () => void) => {
      paused = Promise.withResolvers<void>();
      go();
      return paused.promise;
    };
    const start = async (index: number) => {
      let made = 0;
      const own = repos.map((repo) => {
        const calls = Object.entries(repo).map(([method, original]) => [
          method,
          async (...args: unknown[]) => {
            made += 1;
            if (made <= free) return original.apply(repo, args);
            const turn = Promise.withResolvers<void>();
            waiting.set(index, { call: `${index}.${method}`, go: turn.resolve });
            paused.resolve();
            await turn.promise;
            return original.apply(repo, args);
          }
        ]);
        return Object.fromEntries(calls);
      });
      results[index] = await request(own);
      paused.resolve();
    };
    await run(() => void start(0));
    await run(() => void start(1));

    const taken: { turn: number; last: boolean; call: string }[] = [];
    while (waiting.size > 0) {
      const turn = turns[taken.length] ?? 0;
      const [index, { call, go }] = [...waiting][turn]!;
      taken.push({ turn, last: turn === waiting.size - 1, call });
      waiting.delete(index);
      await run(go);
    }
    await check(results, taken.map(({ call }) => call).join(' '));

    // The next order differs at the last call where the other one could have gone.
    while (taken.at(-1)?.last) taken.pop();
    turns = taken.map(({ turn }, i) => (i === taken.length - 1 ? turn + 1 : turn));
  } while (turns.length > 0);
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

  it('ends a passkey registration that was confirmed before it', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);

    await setNewPassword(s);

    // Signed in again, so the session is not what refuses it.
    expect((await signIn(s, d, NEW)).status).toBe(200);
    expect((await storePasskey(s, d, credential)).status).toBe(400);
    expect(await storedPasskeys(s)).toBe(0);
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
  it('a reset link after a password change: it belongs to the mailbox', async () => {
    const s = setup();
    await seed(s);
    const token = await requestReset(s);
    const other = device();
    await signIn(s, other);
    expect((await requestPasswordChange(s, other, 'Another-password-3')).status).toBe(200);

    expect((await redeemReset(s, token)).status).toBe(200);

    expect((await signIn(s, device(), NEW)).status).toBe(200);
    expect((await signIn(s, device(), 'Another-password-3')).status).toBe(401);
    expect(await other.signedInAs(s)).toBeNull();
    expect(await other.signedInAs(s)).toBeNull();
    // Used once, like every reset link.
    expect((await redeemReset(s, token, 'Another-password-3')).status).toBe(400);
  });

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

  it('an account deletion whose archive hook ends the sessions itself', async () => {
    const repos = createInMemoryRepos<Role>();
    const s = setup(
      { hooks: { onBeforeAccountDelete: ({ id }) => repos.user.incrementTokenVersion(id) } },
      repos
    );
    await seed(s);
    const d = device();
    await signIn(s, d);
    const res = await d.post(createDeleteAccountHandler(s.deps), { currentPassword: OLD });
    expect(res.status).toBe(200);
    expect(await s.repos.user.findByEmail(EMAIL)).toBeNull();
  });

  it('a second-factor step finished under the password that started it', async () => {
    const s = setup();
    await seed(s);
    await enrolTwoFactor(s);
    const d = device();
    expect((await signIn(s, d)).status).toBe(200);
    expect(await d.signedInAs(s)).toBe(EMAIL);
  });

  it.each([
    { event: 'a password reset', setNewPassword: resetPassword },
    { event: 'a password change', setNewPassword: changePassword }
  ])('a passkey added before $event', async ({ setNewPassword }) => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const laptop = await createSoftwarePasskey(SITE, 'laptop');
    expect((await storePasskey(s, d, await confirmedPasskey(s, d, laptop))).status).toBe(201);

    await setNewPassword(s);

    expect(await storedPasskeys(s)).toBe(1);
    const other = device();
    expect((await signInWithPasskey(s, other, laptop)).status).toBe(200);
    expect(await other.signedInAs(s)).toBe(EMAIL);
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

  it('takes along the notice about a passkey that is being added', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);
    const change = await pendingEmailChange(s);
    s.mails.length = 0;

    const res = await overtaken(
      s.repos.passkey,
      'create',
      () => storePasskey(s, d, credential),
      () => confirmEmailChange(s, change)
    );

    expect(res.status).toBe(201);
    expect(s.mails.map(({ to }) => to)).toEqual([NEXT_EMAIL]);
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

  it('forgot-password: the link still reaches the mailbox, and works once', async () => {
    const s = setup();
    await seed(s);

    await acrossReset(s, 'findByEmail', () =>
      device().post(createForgotPasswordHandler(s.deps), { email: EMAIL })
    );

    expect(s.mails.map(({ to }) => to)).toEqual([EMAIL]);
    const token = linkToken(s, EMAIL);
    expect((await redeemReset(s, token, 'Another-password-3')).status).toBe(200);
    expect((await redeemReset(s, token)).status).toBe(400);
    expect((await signIn(s, device(), 'Another-password-3')).status).toBe(200);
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

  it('delete-account, while the archive hook runs: the account stays', async () => {
    const archive = { reached: Promise.withResolvers<void>(), done: Promise.withResolvers<void>() };
    const s = setup({
      hooks: {
        onBeforeAccountDelete: async () => {
          archive.reached.resolve();
          await archive.done.promise;
        }
      }
    });
    await seed(s);
    const d = device();
    await signIn(s, d);
    const token = await requestReset(s);

    const deletion = d.post(createDeleteAccountHandler(s.deps), { currentPassword: OLD });
    await archive.reached.promise;
    expect((await redeemReset(s, token)).status).toBe(200);
    archive.done.resolve();

    expect(await deletion).toMatchObject({
      status: 403,
      json: { code: 'current_password_incorrect' }
    });
    expect((await signIn(s, device(), NEW)).status).toBe(200);
  });

  it.each([
    { when: 'before it is stored', repo: 'user', method: 'findById' },
    { when: 'right after', repo: 'passkey', method: 'create' }
  ] as const)('adding a passkey, $when: it does not stay', async ({ repo, method }) => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);
    const token = await requestReset(s);
    s.mails.length = 0;

    const res = await overtaken(
      s.repos[repo],
      method,
      () => storePasskey(s, d, credential),
      async () => expect((await redeemReset(s, token)).status).toBe(200)
    );

    expect(res).toMatchObject({ status: 401, json: { code: 'not_authenticated' } });
    expect(await storedPasskeys(s)).toBe(0);
    expect(s.mails).toEqual([]);
  });

  it('adding a passkey: one that is overtaken before the store is never stored', async () => {
    const challengeStore = createInMemoryChallengeStore();
    const base = setup();
    const s = {
      ...base,
      passkeys: createPasskeyHandlers(base.deps, { ...SITE, rpName: 'App', challengeStore })
    };
    await seed(s);
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);
    const token = await requestReset(s);
    const fresh = device();
    let stored = 0;
    const create = s.repos.passkey.create;
    s.repos.passkey.create = async (...args) => {
      stored += 1;
      return create(...args);
    };

    // The last thing the request waits for before it stores.
    const res = await overtaken(
      challengeStore,
      'take',
      () => storePasskey(s, d, credential),
      async () => {
        expect((await redeemReset(s, token)).status).toBe(200);
        expect((await signIn(s, fresh, NEW)).status).toBe(200);
      }
    );

    expect(res).toMatchObject({ status: 401, json: { code: 'not_authenticated' } });
    expect(stored).toBe(0);
    expect(await fresh.signedInAs(s)).toBe(EMAIL);
    expect(await d.signedInAs(s)).toBeNull();
  });

  it('adding a passkey: a session opened with it does not stay either', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const laptop = await createSoftwarePasskey(SITE, 'laptop');
    const credential = await confirmedPasskey(s, d, laptop);
    const token = await requestReset(s);
    const other = device();
    // The last sign-in the passkey can give, so the sessions have to end after it.
    let last: { status: number } | undefined;
    const remove = s.repos.passkey.delete;
    s.repos.passkey.delete = async (...args) => {
      last = await signInWithPasskey(s, other, laptop);
      return remove(...args);
    };

    const res = await overtaken(
      s.repos.passkey,
      'create',
      () => storePasskey(s, d, credential),
      async () => expect((await redeemReset(s, token)).status).toBe(200)
    );

    expect(res.status).toBe(401);
    expect(last?.status).toBe(200);
    expect(await other.signedInAs(s)).toBeNull();
    expect(await other.signedInAs(s)).toBeNull();
    expect(await liveSessions(s)).toBe(0);
  });

  it('adding a passkey: a sign-in with it that is still under way is refused', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const laptop = await createSoftwarePasskey(SITE, 'laptop');
    const credential = await confirmedPasskey(s, d, laptop);
    const token = await requestReset(s);
    const other = device();
    const passkeys = s.repos.passkey as unknown as Record<string, unknown>;

    const storing = holdNext(passkeys, 'create');
    const registration = storePasskey(s, d, credential);
    await storing.reached;
    expect((await redeemReset(s, token)).status).toBe(200);
    const signing = holdNext(passkeys, 'updateCounter');
    const signingIn = signInWithPasskey(s, other, laptop);
    await signing.reached;
    storing.release();
    expect((await registration).status).toBe(401);
    signing.release();

    expect(await signingIn).toMatchObject({
      status: 401,
      json: { code: 'passkey_verification_failed' }
    });
    expect(other.jar.size).toBe(0);
    expect(await liveSessions(s)).toBe(0);
    expect(s.failures).toEqual(['credentials_changed']);
  });

  it('confirming a passkey registration with the password: no creation options', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);

    const res = await acrossReset(s, 'findById', () =>
      d.post(s.passkeys.registrationOptions, { currentPassword: OLD })
    );

    expect(res.json.code).toBe('current_password_incorrect');
  });

  it('confirming one with a passkey: the creation options register nothing', async () => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const laptop = await createSoftwarePasskey(SITE, 'laptop');
    const first = await d.post(s.passkeys.registrationOptions, { currentPassword: OLD });
    await storePasskey(s, d, await laptop.create(first.json.options as { challenge: string }));
    const { json } = await d.post(s.passkeys.registrationOptions, { confirmWith: 'passkey' });
    const assertion = await laptop.get(json.confirmOptions as { challenge: string });
    const token = await requestReset(s);

    const res = await overtaken(
      s.repos.passkey,
      'updateCounter',
      () => d.post(s.passkeys.registrationOptions, { credential: assertion }),
      () => redeemReset(s, token)
    );

    const phone = await createSoftwarePasskey(SITE, 'phone');
    const credential = await phone.create(res.json.options as { challenge: string });
    expect((await signIn(s, d, NEW)).status).toBe(200);
    expect((await storePasskey(s, d, credential)).status).toBe(400);
    expect(await storedPasskeys(s)).toBe(1);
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

describe('switching on a second factor that the end of its generation overtakes', () => {
  /** Overtake the request after its `nth` repository call, then let the reset finish. */
  async function enableAcross(
    land: (s: Setup, token: string, other: Device) => Promise<() => Promise<unknown>>,
    nth: number
  ) {
    const s = setup();
    await seed(s);
    const enable = await confirmedTwoFactor(s);
    const token = await requestReset(s);
    const other = device();
    await signIn(s, other);
    const codes = watchBackupCodes(s);

    let finish: () => Promise<unknown> = async () => {};
    const { result, calls } = await overtakenAfter(codes.repos, nth, enable, async () => {
      finish = await land(s, token, other);
    });
    await finish();

    const { totpEnabled, totpConfirmedAt } = await account(s);
    const redeemable = await codes.redeemable();
    return { s, result, calls, totpEnabled, totpConfirmedAt, redeemable };
  }

  it.each([
    {
      landing: 'a finished reset',
      password: NEW,
      land: async (s: Setup, token: string) => {
        expect((await redeemReset(s, token)).status).toBe(200);
        return async () => {};
      }
    },
    {
      landing: 'a reset that has only stored its hash',
      password: NEW,
      land: async (s: Setup, token: string) => {
        const held = holdNext(s.repos.user as unknown as Record<string, unknown>, 'updatePassword');
        const reset = redeemReset(s, token);
        await held.reached;
        return async () => {
          held.release();
          expect((await reset).status).toBe(200);
        };
      }
    },
    {
      // A new generation without a new password.
      landing: 'a sign-out of every device',
      password: OLD,
      land: async (s: Setup, _token: string, other: Device) => {
        await other.post(createLogoutHandler(s.deps, { invalidateAccessTokens: true }));
        return async () => {};
      }
    }
  ])('leaves it off and no codes behind, wherever $landing lands', async ({ land, password }) => {
    const undisturbed = await enableAcross(land, Number.POSITIVE_INFINITY);
    expect(undisturbed).toMatchObject({
      result: { status: 200 },
      totpEnabled: true,
      redeemable: 10
    });
    const { calls } = undisturbed;
    expect(calls).toEqual(expect.arrayContaining(['deleteAll', 'createMany', 'enableTotp']));

    for (let nth = 1; nth < calls.length; nth++) {
      const at = `after call ${nth}, ${calls[nth - 1]}`;
      const { s, ...outcome } = await enableAcross(land, nth);
      expect(outcome, at).toMatchObject({
        result: { status: 403, json: { code: 'current_password_incorrect' } },
        totpEnabled: false,
        totpConfirmedAt: null,
        redeemable: 0
      });
      expect(await signIn(s, device(), password), at).toMatchObject({
        status: 200,
        json: { user: { email: EMAIL } }
      });
    }

    // Its last read was still of the old generation: it counts as the earlier one.
    expect(await enableAcross(land, calls.length)).toMatchObject({
      result: { status: 200 },
      totpEnabled: true,
      redeemable: 10
    });
  });

  it.each(['findById', 'deleteAll', 'createMany'])(
    'never switches it on when the reset lands after the first %s',
    async (method) => {
      const s = setup();
      await seed(s);
      const enable = await confirmedTwoFactor(s);
      const token = await requestReset(s);
      let switchedOn = 0;
      const { enableTotp } = s.repos.user;
      s.repos.user.enableTotp = async (id) => {
        switchedOn += 1;
        return enableTotp(id);
      };

      const res = await overtaken(
        method === 'findById' ? s.repos.user : (s.repos.backupCode as object),
        method,
        enable,
        () => redeemReset(s, token)
      );

      expect(res.status).toBe(403);
      expect(switchedOn).toBe(0);
    }
  );
});

describe('switching on a second factor twice', () => {
  const alreadyEnabled = { status: 400, json: { code: 'two_factor_already_enabled' } };

  it.each([
    { read: 'session', nth: 1 },
    { read: 'password', nth: 2 }
  ])('keeps the codes of the one that went through since the $read was read', async ({ nth }) => {
    const s = setup();
    await seed(s);
    const enable = await confirmedTwoFactor(s);
    const { repos, redeemable } = watchBackupCodes(s);

    const { result } = await overtakenAfter(repos, nth, enable, async () => {
      expect((await enable()).status).toBe(200);
    });

    expect(result).toMatchObject(alreadyEnabled);
    expect((await account(s)).totpEnabled).toBe(true);
    expect(await redeemable()).toBe(10);
  });

  it('keeps them when the body of the other one arrives only then', async () => {
    const s = setup();
    await seed(s);
    const enable = await confirmedTwoFactor(s);
    const { redeemable } = watchBackupCodes(s);
    const read = holdNext(s.repos.user, 'findById');
    const body = Promise.withResolvers<void>();

    const late = enable({ arrives: body.promise });
    await read.reached;
    read.release();
    expect((await enable()).status).toBe(200);
    body.resolve();

    expect(await late).toMatchObject(alreadyEnabled);
    expect((await account(s)).totpEnabled).toBe(true);
    expect(await redeemable()).toBe(10);
  });

  it('leaves it on, with a list of codes that was shown and works, in every order', async () => {
    const s = setup();
    await seed(s);
    const enable = await confirmedTwoFactor(s);
    const { id, totpSecret } = await account(s);
    const { user, backupCode } = s.repos;
    if (!backupCode || !totpSecret) throw new Error('these flows need a staged second factor');
    const isRedeemable = async (codes: unknown) => {
      for (const code of codes as string[]) {
        if (!(await backupCode.consumeIfUnused(id, hashBackupCode(code)))) return false;
      }
      return true;
    };

    const outcomes = new Set<string>();
    await inEveryOrder(
      // Free are the reads for the session and the password: they end an `enable`
      // or change nothing.
      { repos: [user, backupCode], free: 2 },
      ([users, codes]) =>
        enable({
          deps: {
            ...s.deps,
            repos: {
              ...s.repos,
              user: users as typeof user,
              backupCode: codes as typeof backupCode
            }
          }
        }),
      () => user.setTotpSecret(id, totpSecret),
      async (results, order) => {
        const shown = results.flatMap(({ json }) => (json.backupCodes ? [json.backupCodes] : []));
        const working = (await Promise.all(shown.map(isRedeemable))).filter(Boolean).length;
        expect((await account(s)).totpEnabled, order).toBe(true);
        expect(working, order).toBeGreaterThan(0);
        outcomes.add(`${shown.length} shown, ${working} working`);
      }
    );
    // The orders do differ: one refused, one that replaced the other's codes, neither.
    expect([...outcomes].sort()).toEqual([
      '1 shown, 1 working',
      '2 shown, 1 working',
      '2 shown, 2 working'
    ]);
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

  // A rotation that read its token before the reset stores a successor after
  // it. Nobody receives that token, and it does not vouch for anyone else.
  it.each([
    { beside: 'the token before it', spent: true },
    { beside: 'the same token', spent: false }
  ])('leaves no session for two requests, the other with $beside', async ({ spent }) => {
    const s = setup();
    await seed(s);
    const d = device();
    await signIn(s, d);
    const copy = () => {
      const c = device(new Map(d.jar));
      c.jar.delete('session');
      return c;
    };
    const previous = copy();
    expect((await d.post(createRefreshHandler(s.deps))).status).toBe(200);
    const slow = copy();
    const other = spent ? previous : copy();
    const token = await requestReset(s);
    const tokens = s.repos.refreshToken as unknown as Record<string, unknown>;
    const refresh = (from: Device) => from.post(createRefreshHandler(s.deps));

    const slowRead = holdNext(tokens, 'findByHash');
    const slowRequest = refresh(slow);
    await slowRead.reached;
    const otherRead = spent ? null : holdNext(tokens, 'findByHash');
    const otherRequest = otherRead && refresh(other);
    await otherRead?.reached;
    expect((await redeemReset(s, token)).status).toBe(200);
    const slowStore = holdNext(tokens, 'create');
    slowRead.release();
    await slowStore.reached;
    otherRead?.release();

    expect((await (otherRequest ?? refresh(other))).status).toBe(401);
    slowStore.release();
    expect((await slowRequest).status).toBe(401);
    for (const each of [slow, other]) expect(await each.signedInAs(s)).toBeNull();
    expect(await liveSessions(s)).toBe(0);
  });

  it('still completes, and says so, on a store that keeps listing revoked tokens', async () => {
    const errors: unknown[][] = [];
    const s = setup({ logger: { warn: () => {}, error: (...args) => void errors.push(args) } });
    await seed(s);
    const d = device();
    await signIn(s, d);
    const stuck = await s.repos.refreshToken.listActiveByUser((await account(s)).id);
    const token = await requestReset(s);
    s.repos.refreshToken.listActiveByUser = async () => stuck;

    expect((await redeemReset(s, token)).status).toBe(200);

    expect(errors).toEqual([
      [
        expect.stringContaining('(refresh-token revoke)'),
        expect.objectContaining({ message: expect.stringContaining('still listed as live') })
      ]
    ]);
    expect(await d.signedInAs(s)).toBeNull();
  });
});

describe('a store failure while a new password ends the old generation', () => {
  /** Two foreign holds on the account: a signed-in device and an address link. */
  async function withForeignHolds() {
    const errors: unknown[][] = [];
    const s = setup({ logger: { warn: () => {}, error: (...args) => void errors.push(args) } });
    await seed(s);
    const link = await pendingEmailChange(s);
    const elsewhere = device();
    await signIn(s, elsewhere);
    return { s, errors, link, elsewhere };
  }

  function failOnce(repo: object, method: string, after = 0) {
    const target = repo as Record<string, (...args: unknown[]) => Promise<unknown>>;
    const original = target[method]!;
    let calls = 0;
    target[method] = async (...args) => {
      if (calls++ === after) throw new Error('db down');
      return original.apply(repo, args);
    };
  }

  const FAILURES = [
    { repo: 'user', method: 'incrementTokenVersion', after: 0, step: 'token-version bump' },
    { repo: 'user', method: 'incrementTokenVersion', after: 1, step: 'token-version bump' },
    { repo: 'refreshToken', method: 'revokeAllForUser', after: 0, step: 'refresh-token revoke' },
    { repo: 'refreshToken', method: 'listActiveByUser', after: 0, step: 'refresh-token revoke' },
    { repo: 'user', method: 'setEmailChangeToken', after: 0, step: 'address-change void' }
  ] as const;

  it.each(FAILURES)(
    'a reset answers 200 and still takes every other step: $method, call $after',
    async ({ repo, method, after, step }) => {
      const { s, errors, link, elsewhere } = await withForeignHolds();
      const token = await requestReset(s);
      failOnce(s.repos[repo], method, after);

      expect((await redeemReset(s, token)).status).toBe(200);

      expect(errors).toEqual([[expect.stringContaining(`(${step})`), new Error('db down')]]);
      expect((await signIn(s, device(), NEW)).status).toBe(200);
      expect((await signIn(s, device(), OLD)).status).toBe(401);
      expect(await elsewhere.signedInAs(s)).toBeNull();
      expect(await elsewhere.signedInAs(s)).toBeNull();
      const confirmed = await confirmEmailChange(s, link);
      expect(confirmed.status).toBe(step === 'address-change void' ? 200 : 400);
    }
  );

  it.each(FAILURES)(
    'a password change answers 200 and keeps its device: $method, call $after',
    async ({ repo, method, after, step }) => {
      const { s, errors, elsewhere } = await withForeignHolds();
      const own = device();
      await signIn(s, own);
      failOnce(s.repos[repo], method, after);

      expect((await requestPasswordChange(s, own)).status).toBe(200);

      expect(errors).toEqual([[expect.stringContaining(`(${step})`), new Error('db down')]]);
      expect(await own.signedInAs(s)).toBe(EMAIL);
      expect(await elsewhere.signedInAs(s)).toBeNull();
      expect(await elsewhere.signedInAs(s)).toBeNull();
    }
  );

  it('a passkey whose account cannot be read again is not kept, and every session ends', async () => {
    const { s, errors, elsewhere } = await withForeignHolds();
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);
    // The session, the check before the store, the check after it.
    failOnce(s.repos.user, 'findById', 2);

    await expect(storePasskey(s, d, credential)).rejects.toThrow('db down');

    expect(await storedPasskeys(s)).toBe(0);
    expect(await elsewhere.signedInAs(s)).toBeNull();
    expect(await elsewhere.signedInAs(s)).toBeNull();
    expect(errors).toEqual([]);
  });

  it.each([
    { repo: 'passkey', method: 'delete', step: 'passkey delete' },
    { repo: 'user', method: 'incrementTokenVersion', step: 'token-version bump' },
    { repo: 'refreshToken', method: 'revokeAllForUser', step: 'refresh-token revoke' }
  ] as const)(
    'taking a refused passkey back names what failed and still takes every other step: $method',
    async ({ repo, method, step }) => {
      const { s, errors } = await withForeignHolds();
      const d = device();
      await signIn(s, d);
      const laptop = await createSoftwarePasskey(SITE, 'laptop');
      const credential = await confirmedPasskey(s, d, laptop);
      const token = await requestReset(s);
      const other = device();

      const res = await overtaken(
        s.repos.passkey,
        'create',
        () => storePasskey(s, d, credential),
        async () => {
          await redeemReset(s, token);
          await signInWithPasskey(s, other, laptop);
          failOnce(s.repos[repo], method);
        }
      );

      expect(res.status).toBe(401);
      expect(errors).toEqual([[expect.stringContaining(`(${step})`), new Error('db down')]]);
      expect(errors[0]?.[0]).toMatch(
        new RegExp(
          `Delete credential ${credential.id} .* every later passkey .* end the user's sessions`
        )
      );
      expect(await storedPasskeys(s)).toBe(method === 'delete' ? 1 : 0);
      expect(await other.signedInAs(s)).toBeNull();
      expect(await other.signedInAs(s)).toBeNull();
    }
  );

  it('a refused passkey is named in the log when the store is down altogether', async () => {
    const { s, errors } = await withForeignHolds();
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);
    const down = async () => {
      throw new Error('db down');
    };

    const request = overtaken(
      s.repos.passkey,
      'create',
      () => storePasskey(s, d, credential),
      async () => {
        Object.assign(s.repos.user, { findById: down, incrementTokenVersion: down });
        Object.assign(s.repos.passkey, { delete: down });
        Object.assign(s.repos.refreshToken, { revokeAllForUser: down, listActiveByUser: down });
      }
    );

    await expect(request).rejects.toThrow('db down');
    expect(errors).toHaveLength(1);
    expect(errors[0]?.[0]).toContain(
      '(passkey delete, token-version bump, refresh-token revoke, token-version bump)'
    );
    expect(errors[0]?.[0]).toContain(credential.id);
  });

  it('a refused passkey of an account deleted meanwhile leaves nobody anything to do', async () => {
    const { s, errors } = await withForeignHolds();
    const d = device();
    await signIn(s, d);
    const credential = await confirmedPasskey(s, d);
    const { id } = await account(s);

    const res = await overtaken(
      s.repos.passkey,
      'create',
      () => storePasskey(s, d, credential),
      async () => {
        await s.repos.user.delete(id);
        // The contract asks for a no-op here; an adapter of an app's own may throw.
        s.repos.user.incrementTokenVersion = async () => {
          throw new Error('no such account');
        };
      }
    );

    expect(res.status).toBe(401);
    expect(errors).toEqual([]);
  });

  it.each([
    {
      failing: 'account cannot be read again',
      // The session, the password, the checks before the codes and the switch, the one after.
      fail: (s: Setup) => failOnce(s.repos.user, 'findById', 4)
    },
    {
      failing: 'switch is stored but reported as failed',
      fail: (s: Setup) => {
        const { enableTotp } = s.repos.user;
        s.repos.user.enableTotp = async (id) => {
          await enableTotp(id);
          throw new Error('db down');
        };
      }
    }
  ])('a second factor whose $failing is switched off', async ({ fail }) => {
    const { s, errors } = await withForeignHolds();
    const enable = await confirmedTwoFactor(s);
    const { redeemable } = watchBackupCodes(s);
    fail(s);

    await expect(enable()).rejects.toThrow('db down');

    expect((await account(s)).totpEnabled).toBe(false);
    expect(await redeemable()).toBe(0);
    expect((await signIn(s, device())).json).toMatchObject({ user: { email: EMAIL } });
    expect(errors).toEqual([]);
  });

  it.each([
    {
      method: 'disableTotp',
      failed: 'repos.user.disableTotp',
      done: 'repos.backupCode.deleteAll',
      left: { on: true, codes: 0 }
    },
    {
      method: 'deleteAll',
      failed: 'repos.backupCode.deleteAll',
      done: 'repos.user.disableTotp',
      left: { on: false, codes: 10 }
    }
  ] as const)(
    'switching a refused second factor off names what failed and still takes the other step: $method',
    async ({ method, failed, done, left }) => {
      const { s, errors } = await withForeignHolds();
      const enable = await confirmedTwoFactor(s);
      const token = await requestReset(s);
      const { backupCode, redeemable } = watchBackupCodes(s);

      const res = await overtaken(s.repos.user, 'enableTotp', enable, async () => {
        expect((await redeemReset(s, token)).status).toBe(200);
        failOnce(method === 'disableTotp' ? s.repos.user : backupCode, method);
      });

      expect(res).toMatchObject({ status: 403, json: { code: 'current_password_incorrect' } });
      expect(errors).toEqual([[expect.stringContaining(failed), new Error('db down')]]);
      const { id, totpEnabled, totpConfirmedAt } = await account(s);
      const line = errors[0]?.[0] as string;
      expect(line).toContain(id);
      expect(line).not.toContain(done);
      // Told apart from the lines that count the users of a rotated key.
      expect(line).not.toContain('2fa-enable');
      // The factor the line is about is not the later one it says to leave alone.
      const time = Date.parse(
        /totpConfirmedAt is more than a minute later than (\S+Z)/.exec(line)?.[1] ?? ''
      );
      expect(time).toBeGreaterThanOrEqual(totpConfirmedAt?.getTime() ?? 0);
      expect({ on: totpEnabled, codes: await redeemable() }).toEqual(left);
    }
  );

  it('a password change answers 200 when only its own new session cannot be stored', async () => {
    const { s, errors, elsewhere } = await withForeignHolds();
    const own = device();
    await signIn(s, own);
    failOnce(s.repos.refreshToken, 'create');

    expect((await requestPasswordChange(s, own)).status).toBe(200);

    expect(errors).toEqual([
      [expect.stringContaining('could not be signed in again'), new Error('db down')]
    ]);
    expect(await own.signedInAs(s)).toBeNull();
    expect(await elsewhere.signedInAs(s)).toBeNull();
    expect((await signIn(s, own, NEW)).status).toBe(200);
  });

  it('a further new password makes up for what failed', async () => {
    const { s, link } = await withForeignHolds();
    const token = await requestReset(s);
    failOnce(s.repos.user, 'setEmailChangeToken');
    expect((await redeemReset(s, token)).status).toBe(200);
    expect((await account(s)).pendingEmail).toBe(NEXT_EMAIL);

    await redeemReset(s, await requestReset(s), 'Another-password-3');

    expect((await confirmEmailChange(s, link)).status).toBe(400);
  });
});

describe('logout({ invalidateAccessTokens: true })', () => {
  it.each([
    { repo: 'user', method: 'incrementTokenVersion' },
    { repo: 'refreshToken', method: 'revokeAllForUser' }
  ] as const)(
    'ends the session of a device whose rotation lands after $method',
    async ({ repo, method }) => {
      const s = setup();
      await seed(s);
      const own = device();
      const elsewhere = device();
      await signIn(s, own);
      await signIn(s, elsewhere);
      elsewhere.jar.delete('session');

      const res = await overtaken(
        s.repos[repo],
        method,
        () => own.post(createLogoutHandler(s.deps, { invalidateAccessTokens: true })),
        () => elsewhere.post(createRefreshHandler(s.deps))
      );

      expect(res.status).toBe(200);
      expect(await elsewhere.signedInAs(s)).toBeNull();
      expect(await elsewhere.signedInAs(s)).toBeNull();
      expect(await liveSessions(s)).toBe(0);
    }
  );
});
