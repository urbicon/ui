import type { RequestEvent } from '@sveltejs/kit';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetRateLimiters } from '../../secret-registry.js';
import type { AuthConfig } from '../../types.js';
import { createInMemoryRepos } from '../adapters/in-memory.js';
import { createAuthDeps } from '../deps.js';
import type { EmailTransport } from '../email/types.js';
import { hashPassword } from '../password.js';
import { sessionPayload, setSessionCookie } from '../session.js';
import { createMockCookies } from '../test-utils.js';
import { type ChallengeStore, createInMemoryChallengeStore } from './challenge-store.js';
import { createPasskeyHandlers, type PasskeyHandlerOptions } from './handlers.js';
import type { WebAuthnConfig } from './webauthn.js';
import { createSoftwarePasskey } from './webauthn-test-utils.js';

/**
 * Adding a passkey, driven through the real handlers, the in-memory adapter and
 * a software authenticator: who may, and what the account's owner hears of it.
 */

type Role = 'admin' | 'user';
type Json = Record<string, unknown>;
type Options = { challenge: string; allowCredentials: { id: string }[]; userVerification: string };

const PASSWORD = 'The-current-password-1';
const SITE = { rpId: 'app.test', origin: 'https://app.test' };

interface SetupOptions {
  config?: Partial<AuthConfig<Role>>;
  webauthn?: Partial<WebAuthnConfig>;
  handlers?: PasskeyHandlerOptions;
  email?: EmailTransport | null;
}

function setup({ config, webauthn, handlers, email }: SetupOptions = {}) {
  const repos = createInMemoryRepos<Role>();
  const mails: Parameters<EmailTransport['send']>[0][] = [];
  const logger = { warn: vi.fn(), error: vi.fn() };
  const hooks = {
    onPasskeyAdded: vi.fn(async () => {}),
    onLoginSuccess: vi.fn(async () => {}),
    onLoginFailed: vi.fn(async () => {})
  };
  const deps = createAuthDeps<Role>({
    config: {
      appUrl: SITE.origin,
      jwt: { secret: 'add-passkey-test-secret-0123456789-0123456789' },
      password: { pbkdf2Iterations: 1000 },
      email: { from: 'app@app.test', appName: 'Test App' },
      logger,
      hooks,
      ...config
    },
    repos,
    ...(email === null
      ? {}
      : { email: email ?? { send: async (mail) => void mails.push({ ...mail }) } })
  });
  const challengeStore = webauthn?.challengeStore ?? createInMemoryChallengeStore();
  const routes = createPasskeyHandlers(
    deps,
    { ...SITE, rpName: 'Test App', ...webauthn, challengeStore },
    handlers
  );
  // The work factor above is reported at wiring time.
  logger.warn.mockClear();
  if (!repos.passkey) throw new Error('these flows need the passkey repository');
  return {
    deps,
    repos: { ...repos, passkey: repos.passkey },
    routes,
    mails,
    logger,
    hooks,
    challengeStore
  };
}
type Setup = ReturnType<typeof setup>;

/** An account and one signed-in browser of it. */
async function signedIn(s: Setup, email = 'owner@app.test') {
  await s.repos.user.create({
    email,
    name: 'Owner',
    role: 'user',
    emailVerified: true,
    passwordHash: await hashPassword(PASSWORD, { pbkdf2Iterations: 1000 })
  });
  const user = await s.repos.user.findByEmail(email);
  if (!user) throw new Error(`no account at ${email}`);
  const url = new URL('/api/auth/passkey/x', SITE.origin);
  const jar = new Map<string, string>();
  const cookies = createMockCookies(jar, url);
  await setSessionCookie(cookies, sessionPayload(user), s.deps.config.jwt);

  async function post(route: { POST: (event: RequestEvent) => unknown }, body?: unknown) {
    const res = (await route.POST({
      request: new Request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        ...(body === undefined
          ? {}
          : { body: typeof body === 'string' ? body : JSON.stringify(body) })
      }),
      url,
      cookies,
      getClientAddress: () => '203.0.113.7'
    } as unknown as RequestEvent)) as Response;
    return { status: res.status, headers: res.headers, json: (await res.json()) as Json };
  }
  const options = (body?: unknown) => post(s.routes.registrationOptions, body);
  const verify = (credential: unknown, name?: string) =>
    post(s.routes.registrationVerify, { credential, ...(name === undefined ? {} : { name }) });

  return {
    user,
    jar,
    options,
    verify,
    post,
    /** Creation options, confirmed with the password. */
    async confirmed() {
      const { status, json } = await options({ currentPassword: PASSWORD });
      expect(status).toBe(200);
      return json.options as Options;
    },
    /** Request options for confirming with a passkey. */
    async toSign() {
      const { status, json } = await options({ confirmWith: 'passkey' });
      expect(status).toBe(200);
      return json.confirmOptions as Options;
    },
    /** Add a passkey the regular way and hand back the authenticator holding it. */
    async withPasskey(id: string, name?: string) {
      const passkey = await createSoftwarePasskey(SITE, id);
      const res = await verify(await passkey.create(await this.confirmed()), name);
      expect(res.status).toBe(201);
      return passkey;
    },
    passkeys: async () => (await s.repos.passkey.findByUserId(user.id)).map((p) => p.credentialId)
  };
}

beforeEach(() => {
  // One process-wide limiter per secret and key, so a test would otherwise
  // start on what its predecessors spent.
  resetRateLimiters();
});

describe('confirming before a passkey is added', () => {
  it('the current password opens the ceremony, and the passkey is stored', async () => {
    const s = setup();
    const browser = await signedIn(s);
    const laptop = await browser.withPasskey('laptop');
    expect(await browser.passkeys()).toEqual([laptop.id]);
  });

  it.each([
    ['no body', undefined],
    ['an empty object', {}],
    ['null', 'null'],
    ['broken JSON', '{'],
    ['an unknown way', { confirmWith: 'email' }]
  ])('%s gets no creation options', async (_label, body) => {
    const browser = await signedIn(setup());
    const { status, json } = await browser.options(body);
    expect(status).toBe(403);
    expect(json).toEqual({ code: 'passkey_confirmation_required', error: expect.any(String) });
  });

  it('a wrong password gets no creation options', async () => {
    const browser = await signedIn(setup());
    const { status, json } = await browser.options({ currentPassword: 'Not-the-password-1' });
    expect(status).toBe(403);
    expect(json.code).toBe('current_password_incorrect');
    expect(json.options).toBeUndefined();
  });

  it.each([
    ['an empty password', ''],
    ['a password past the length bound', 'x'.repeat(257)],
    ['a password that is no string', 42]
  ])('%s is a field error', async (_label, currentPassword) => {
    const browser = await signedIn(setup());
    const { status, json } = await browser.options({ currentPassword });
    expect(status).toBe(400);
    expect(json.code).toBe('validation_error');
  });

  it('an existing passkey of the account opens the ceremony', async () => {
    const s = setup();
    const browser = await signedIn(s);
    const laptop = await browser.withPasskey('laptop');

    const toSign = await browser.toSign();
    expect(toSign.allowCredentials.map(({ id }) => id)).toEqual([laptop.id]);
    expect(toSign.userVerification).toBe('required');
    const { status, json } = await browser.options({ credential: await laptop.get(toSign) });
    expect(status).toBe(200);

    const phone = await createSoftwarePasskey(SITE, 'phone');
    expect((await browser.verify(await phone.create(json.options as Options))).status).toBe(201);
    expect((await browser.passkeys()).sort()).toEqual([laptop.id, phone.id].sort());
  });

  it('confirming with a passkey signs nobody in', async () => {
    const s = setup({ config: { refreshToken: {} } });
    const browser = await signedIn(s);
    const laptop = await browser.withPasskey('laptop');
    const before = new Map(browser.jar);

    await browser.options({ credential: await laptop.get(await browser.toSign()) });
    await browser.options({ credential: await laptop.get({ challenge: 'made-up' }) });

    expect(browser.jar).toEqual(before);
    expect(await s.repos.refreshToken?.listActiveByUser(browser.user.id)).toEqual([]);
    expect(s.hooks.onLoginSuccess).not.toHaveBeenCalled();
    expect(s.hooks.onLoginFailed).not.toHaveBeenCalled();
  });

  it('an account without a passkey is offered no passkey confirmation', async () => {
    const browser = await signedIn(setup());
    const { status, json } = await browser.options({ confirmWith: 'passkey' });
    expect(status).toBe(403);
    expect(json.code).toBe('passkey_confirmation_required');
  });

  it("another account's passkey confirms nothing", async () => {
    const s = setup();
    const other = await signedIn(s, 'other@app.test');
    const foreign = await other.withPasskey('foreign');
    const browser = await signedIn(s);
    await browser.withPasskey('laptop');

    const { status, json } = await browser.options({
      credential: await foreign.get(await browser.toSign())
    });
    expect(status).toBe(403);
    expect(json.code).toBe('passkey_confirmation_failed');
  });

  it('an assertion confirms once', async () => {
    const browser = await signedIn(setup());
    const laptop = await browser.withPasskey('laptop');
    const credential = await laptop.get(await browser.toSign());
    expect((await browser.options({ credential })).status).toBe(200);
    expect((await browser.options({ credential })).json.code).toBe('passkey_confirmation_failed');
  });

  it.each([
    ['a tampered signature', { tamper: true }],
    ['no advance of the sign counter', { signCount: 1 }]
  ])('an assertion with %s is refused, and the reason logged', async (_label, opts) => {
    const s = setup();
    const browser = await signedIn(s);
    const laptop = await browser.withPasskey('laptop');
    expect(
      (await browser.options({ credential: await laptop.get(await browser.toSign()) })).status
    ).toBe(200);
    s.logger.warn.mockClear();

    const { status, json } = await browser.options({
      credential: await laptop.get(await browser.toSign(), opts)
    });
    expect(status).toBe(403);
    expect(json.code).toBe('passkey_confirmation_failed');
    expect(s.logger.warn).toHaveBeenCalledTimes(1);
  });

  // Flag byte UP without UV: present, but nobody checked who is holding it.
  it.each([true, false])(
    'an assertion without user verification is refused under requireUserVerification: %s',
    async (requireUserVerification) => {
      const browser = await signedIn(setup({ webauthn: { requireUserVerification } }));
      const key = await browser.withPasskey('security-key');
      const credential = await key.get(await browser.toSign(), { flags: 0x01 });
      expect((await browser.options({ credential })).json.code).toBe('passkey_confirmation_failed');
      // The password is the way in for such a key.
      await browser.withPasskey('second-key');
    }
  );
});

describe('which challenge a passkey can be registered against', () => {
  const rejected = { status: 400, json: { code: 'passkey_registration_verification_failed' } };

  it('not one that was handed out to be signed', async () => {
    const browser = await signedIn(setup());
    await browser.withPasskey('laptop');
    const phone = await createSoftwarePasskey(SITE, 'phone');

    expect(await browser.verify(await phone.create(await browser.toSign()))).toMatchObject(
      rejected
    );
    // The ceremony the challenge was meant for is untouched.
    await browser.withPasskey('phone');
  });

  it('not one that is stored under the user id alone', async () => {
    const s = setup();
    const browser = await signedIn(s);
    s.challengeStore.set(browser.user.id, { challenge: 'unbound', expires: Date.now() + 60_000 });
    const phone = await createSoftwarePasskey(SITE, 'phone');
    expect(await browser.verify(await phone.create({ challenge: 'unbound' }))).toMatchObject(
      rejected
    );
  });

  it('a login ceremony is no confirmation', async () => {
    const s = setup();
    const browser = await signedIn(s);
    const laptop = await browser.withPasskey('laptop');
    const login = await browser.post(s.routes.authenticationOptions, {});
    const credential = await laptop.get(login.json.options as Options);
    expect((await browser.options({ credential })).json.code).toBe('passkey_confirmation_failed');
  });

  /** What a store looks like that implements the required methods only. */
  function storeWithoutTake(): ChallengeStore {
    const { get, set, delete: remove } = createInMemoryChallengeStore();
    return { get, set, delete: remove };
  }

  it.each([
    ['with', createInMemoryChallengeStore],
    ['without', storeWithoutTake]
  ])('of two confirmed ceremonies the later, on a store %s take', async (_label, store) => {
    const browser = await signedIn(setup({ webauthn: { challengeStore: store() } }));
    const [first, second] = [await browser.confirmed(), await browser.confirmed()];
    const laptop = await createSoftwarePasskey(SITE, 'laptop');
    const phone = await createSoftwarePasskey(SITE, 'phone');

    // Unconfirmed requests in between change nothing.
    await browser.options({});
    await browser.options({ currentPassword: 'Not-the-password-1' });

    expect((await browser.verify(await laptop.create(second))).status).toBe(201);
    expect(await browser.verify(await phone.create(first))).toMatchObject(rejected);
    expect(await browser.verify(await phone.create(second))).toMatchObject(rejected);
    expect(await browser.passkeys()).toEqual([laptop.id]);
  });
});

describe('rateLimit.passkeyConfirm', () => {
  it('stops the sixth confirmation, the right password included', async () => {
    const browser = await signedIn(setup());
    for (let i = 0; i < 5; i++) {
      expect((await browser.options({ currentPassword: `Wrong-guess-${i}` })).status).toBe(403);
    }
    const { status, headers, json } = await browser.options({ currentPassword: PASSWORD });
    expect(status).toBe(429);
    expect(headers.get('Retry-After')).toBeTruthy();
    expect(json.code).toBe('rate_limited');
  });

  it('counts passkey confirmations in the same budget', async () => {
    const browser = await signedIn(setup());
    const laptop = await browser.withPasskey('laptop'); // the first of five
    for (let i = 0; i < 4; i++) {
      expect((await browser.options({ credential: { id: 'made-up' } })).status).toBe(403);
    }
    const credential = await laptop.get(await browser.toSign());
    expect((await browser.options({ credential })).status).toBe(429);
  });

  it('counts per account, not per address', async () => {
    const s = setup();
    const [one, other] = [await signedIn(s), await signedIn(s, 'other@app.test')];
    for (let i = 0; i < 6; i++) await one.options({ currentPassword: 'Wrong-guess-1' });
    expect((await one.options({ currentPassword: PASSWORD })).status).toBe(429);
    await other.confirmed();
  });

  it('does not count requests that carry no confirmation', async () => {
    const browser = await signedIn(setup());
    await browser.withPasskey('laptop');
    for (let i = 0; i < 10; i++) {
      await browser.options({});
      await browser.toSign();
    }
    await browser.confirmed();
  });

  it('null opts out', async () => {
    const browser = await signedIn(setup({ config: { rateLimit: { passkeyConfirm: null } } }));
    for (let i = 0; i < 6; i++) await browser.confirmed();
  });
});

describe('what the owner hears of it', () => {
  it('a mail to the account address, naming the passkey and the time', async () => {
    const s = setup();
    const browser = await signedIn(s);
    await browser.withPasskey('laptop', 'Office laptop');

    const [stored] = await s.repos.passkey.findByUserId(browser.user.id);
    expect(s.mails).toEqual([
      {
        from: 'app@app.test',
        to: 'owner@app.test',
        subject: 'Passkey added — Test App',
        html: expect.stringContaining('Office laptop'),
        text: expect.stringContaining('Office laptop')
      }
    ]);
    const year = String(stored?.createdAt.getUTCFullYear());
    expect(s.mails[0]?.text).toContain(year);
    expect(s.mails[0]?.text).toContain('UTC');
    // In this order: removing a passkey ends no session, the new password does.
    expect(s.mails[0]?.text).toMatch(/remove the passkey.*, then set a new password/);
    expect(s.hooks.onPasskeyAdded.mock.calls).toEqual([
      [
        browser.user.id,
        {
          credentialId: stored?.credentialId,
          name: 'Office laptop',
          createdAt: stored?.createdAt,
          emailSent: true
        }
      ]
    ]);
    expect(s.logger.warn).not.toHaveBeenCalled();
  });

  it('a mail an app builds itself', async () => {
    const passkeyAddedEmail = vi.fn(() => ({ subject: 'Own', html: '<p>own</p>', text: 'own' }));
    const s = setup({ handlers: { passkeyAddedEmail } });
    await (await signedIn(s)).withPasskey('laptop', 'Office laptop');

    expect(passkeyAddedEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Owner',
        passkeyName: 'Office laptop',
        addedAt: expect.any(Date),
        locale: 'en',
        appName: 'Test App'
      })
    );
    expect(s.mails).toMatchObject([{ to: 'owner@app.test', subject: 'Own', text: 'own' }]);
  });

  it('goes to the account address whatever recipient the builder names', async () => {
    const passkeyAddedEmail = () => ({
      subject: 'Own',
      html: '<p>own</p>',
      text: 'own',
      to: 'elsewhere@app.test'
    });
    const s = setup({ handlers: { passkeyAddedEmail } });
    await (await signedIn(s)).withPasskey('laptop');
    expect(s.mails.map(({ to }) => to)).toEqual(['owner@app.test']);
  });

  it('without a transport: a log line, and the hook', async () => {
    const s = setup({ email: null });
    await (await signedIn(s)).withPasskey('laptop');
    expect(s.logger.warn.mock.calls.flat().join(' ')).toContain('deps.email is not configured');
    expect(s.hooks.onPasskeyAdded).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ emailSent: false })
    );
  });

  const failing = () => {
    throw new Error('out of order');
  };
  it.each<[string, SetupOptions]>([
    ['the transport', { email: { send: async () => failing() } }],
    ['the builder', { handlers: { passkeyAddedEmail: failing } }]
  ])('%s failing leaves the passkey stored, a log line, and the hook', async (_label, options) => {
    const s = setup(options);
    const browser = await signedIn(s);
    const laptop = await browser.withPasskey('laptop');
    expect(await browser.passkeys()).toEqual([laptop.id]);
    expect(s.logger.error.mock.calls).toEqual([
      [
        expect.stringContaining('could not be mailed'),
        expect.objectContaining({ message: 'out of order' })
      ]
    ]);
    expect(s.hooks.onPasskeyAdded).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ emailSent: false })
    );
  });

  it('a hook that throws fails nothing', async () => {
    const s = setup();
    s.hooks.onPasskeyAdded.mockRejectedValue(new Error('hook down'));
    await (await signedIn(s)).withPasskey('laptop');
    expect(s.logger.error).toHaveBeenCalledTimes(1);
  });

  it('nothing about a registration that was refused', async () => {
    const s = setup();
    const browser = await signedIn(s);
    const laptop = await createSoftwarePasskey(SITE, 'laptop');
    await browser.verify(await laptop.create({ challenge: 'made-up' }));
    expect(s.mails).toEqual([]);
    expect(s.hooks.onPasskeyAdded).not.toHaveBeenCalled();
  });
});
