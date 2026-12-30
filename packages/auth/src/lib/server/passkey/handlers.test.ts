import type { Cookies, RequestEvent } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import type { Passkey, PasskeyRepository } from '../adapters/types.js';
import type { AuthDeps } from '../deps.js';
import { setSessionCookie } from '../session.js';
import { createMockAuthDeps, createMockUser } from '../test-utils.js';
import { createInMemoryChallengeStore } from './challenge-store.js';
import { createPasskeyHandlers } from './handlers.js';
import type { WebAuthnConfig } from './webauthn.js';
import { buildEs256Assertion } from './webauthn-test-utils.js';

type TestDeps = AuthDeps & {
  webauthn: WebAuthnConfig;
  // Non-optional in the test shape so `vi.mocked(deps.repos.passkey.…)` needs
  // no undefined-guards; the factory itself throws when it is missing.
  repos: AuthDeps['repos'] & { passkey: PasskeyRepository };
};
const passkeyHandlers = (d: TestDeps) => createPasskeyHandlers(d, d.webauthn);

/** base64url-encode (no padding) — clientDataJSON is transported this way. */
const b64url = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function mockPasskeyRepo(): PasskeyRepository {
  return {
    findByUserId: vi.fn().mockResolvedValue([]),
    findByCredentialId: vi.fn().mockResolvedValue(null),
    create: vi.fn(),
    updateCounter: vi.fn(),
    delete: vi.fn(),
    rename: vi.fn()
  };
}

function mkPasskey(overrides: Partial<Passkey> = {}): Passkey {
  return {
    credentialId: 'cred-abc',
    userId: 'real-user-99',
    publicKey: new Uint8Array(0),
    publicKeyAlg: -7,
    counter: 0,
    transports: ['internal'],
    aaguid: '00000000-0000-0000-0000-000000000000',
    name: 'Test Key',
    createdAt: new Date(),
    lastUsedAt: null,
    ...overrides
  };
}

function makeDeps(): TestDeps {
  const base = createMockAuthDeps({
    config: {
      jwt: { secret: 's' },
      rateLimit: { passkeyAuth: { windowMs: 60_000, max: 2 } }
    }
  });
  return {
    ...base,
    repos: { ...base.repos, passkey: mockPasskeyRepo() },
    // A per-test challenge store keeps the ceremony state isolated from the
    // process-wide default (and from sibling tests).
    webauthn: {
      rpId: 'app.test',
      rpName: 'Test',
      origin: 'https://app.test',
      challengeStore: createInMemoryChallengeStore()
    }
  };
}

/** A real (Map-backed) cookie jar so the options→verify round-trip carries the
 *  ceremony cookie exactly as a browser would. */
function makeCookieJar() {
  const store = new Map<string, string>();
  // The set options are kept too: the ceremony cookie's `maxAge` is part of the
  // ceremony's lifetime, and a jar that drops it cannot see the cookie outlive
  // the challenge it points at.
  const setCalls: { name: string; value: string; options: { maxAge?: number } }[] = [];
  const cookies = {
    get: (name: string) => store.get(name),
    set: (name: string, value: string, options: { maxAge?: number } = {}) => {
      store.set(name, value);
      setCalls.push({ name, value, options });
    },
    delete: (name: string) => void store.delete(name),
    getAll: () => [],
    serialize: () => ''
  } as unknown as Cookies;
  return { store, cookies, setCalls };
}

function event(
  body: unknown,
  opts: { ip?: string; jar?: ReturnType<typeof makeCookieJar> } = {}
): RequestEvent {
  const jar = opts.jar ?? makeCookieJar();
  return {
    request: new Request('http://localhost/api/auth/passkey', {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' }
    }),
    cookies: jar.cookies,
    getClientAddress: () => opts.ip ?? '1.2.3.4'
  } as unknown as RequestEvent;
}

describe('createPasskeyHandlers — wiring', () => {
  it('throws at wiring time when deps.repos.passkey is missing (fail-loud, not a latent 500)', () => {
    const deps = makeDeps();
    expect(() =>
      createPasskeyHandlers(
        { ...deps, repos: { ...deps.repos, passkey: undefined } },
        deps.webauthn
      )
    ).toThrow(/repos\.passkey is required/);
  });
});

// The ceremony cookie is the fourth reader of that one lifetime (#294): it
// carries the handle the verify step looks the challenge up by, so a cookie
// that expires later points at nothing, and one that expires earlier throws the
// challenge away while it is still valid.
describe('ceremony cookie lifetime', () => {
  it.each([
    { label: 'default', challengeTimeout: undefined, ms: 300_000 },
    { label: 'configured', challengeTimeout: 61_500, ms: 61_500 }
  ])('expires with the challenge it points at ($label)', async ({ challengeTimeout, ms }) => {
    const deps = makeDeps();
    deps.webauthn.challengeTimeout = challengeTimeout;
    const jar = makeCookieJar();
    const before = Date.now();

    const res = await passkeyHandlers(deps).authenticationOptions.POST(event({}, { jar }));
    const { options } = await res.json();

    // One cookie, and its maxAge is the ceremony lifetime in whole seconds.
    expect(jar.setCalls).toHaveLength(1);
    expect(jar.setCalls[0].options.maxAge).toBe(Math.ceil(ms / 1000));
    expect(options.timeout).toBe(ms);
    // …and the challenge the cookie's handle points at expires no later.
    const entry = await deps.webauthn.challengeStore!.get(jar.setCalls[0].value);
    expect(entry?.expires).toBeGreaterThanOrEqual(before + ms);
    expect(entry?.expires).toBeLessThanOrEqual(Date.now() + ms);
  });
});

describe('passkey login of a TOTP-enrolled user', () => {
  // Nothing on this path reads `totpEnabled`: a passkey assertion establishes
  // the session directly. That absence is what the first two tests hold in place —
  // a gate inserted here, or a lost `establishSession`, is otherwise invisible.
  async function login(
    user: ReturnType<typeof createMockUser>,
    /** The account by the time the session is issued. */
    later = user,
    answers: { rememberMe?: boolean } = {}
  ) {
    const deps = makeDeps();
    const onLoginFailed = vi.fn();
    deps.config.hooks = { onLoginFailed };
    const jar = makeCookieJar();
    const handlers = passkeyHandlers(deps);

    const { options } = await (
      await handlers.authenticationOptions.POST(event({}, { jar }))
    ).json();
    const { credential, publicKey } = await buildEs256Assertion(deps.webauthn, {
      challenge: options.challenge,
      credentialId: 'cred-abc',
      signCount: 5
    });
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(
      mkPasskey({ userId: user.id, publicKey, counter: 0 })
    );
    vi.mocked(deps.repos.user.findById).mockResolvedValue(later).mockResolvedValueOnce(user);
    vi.mocked(deps.repos.passkey.updateCounter).mockResolvedValue(true);

    const res = await handlers.authenticationVerify.POST(
      event({ credential, ...answers }, { jar })
    );
    return { res, jar, onLoginFailed };
  }

  it('establishes the session directly, with no second factor demanded', async () => {
    const { res, jar } = await login(
      createMockUser({ id: 'user-1', totpEnabled: true, totpSecret: 'iv:ct' })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    // Pins that the fixture really was a TOTP user — a green test on a user
    // with 2FA off would prove nothing.
    expect(body.user.totpEnabled).toBe(true);
    expect(jar.store.get('session')).toBeTruthy();
    expect([...jar.store.keys()].some((k) => k.includes('urbicon_2fa'))).toBe(false);
  });

  it.each([
    [false, undefined],
    [true, 7 * 24 * 60 * 60]
  ])('keeps the session as asked: rememberMe %s', async (rememberMe, maxAge) => {
    const user = createMockUser({ id: 'user-1' });
    const { jar } = await login(user, user, { rememberMe });
    expect(jar.setCalls.find(({ name }) => name === 'session')?.options.maxAge).toBe(maxAge);
  });

  it('takes the same path for a user without 2FA', async () => {
    const { res, jar } = await login(createMockUser({ id: 'user-1', totpEnabled: false }));

    expect(res.status).toBe(200);
    expect(jar.store.get('session')).toBeTruthy();
  });

  it('signs nobody in once a password reset has overtaken the ceremony', async () => {
    const user = createMockUser({ id: 'user-1' });
    const { res, jar, onLoginFailed } = await login(user, { ...user, tokenVersion: 1 });

    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('passkey_verification_failed');
    expect(jar.store.has('session')).toBe(false);
    expect(onLoginFailed).toHaveBeenCalledWith('', 'credentials_changed');
  });
});

describe('createPasskeyHandlers — UV/2FA wiring warning', () => {
  function depsWith(twoFactor: boolean, requireUserVerification?: boolean): TestDeps {
    const base = makeDeps();
    return {
      ...base,
      config: {
        ...base.config,
        twoFactor: twoFactor ? { encryptionKey: 'x'.repeat(32) } : undefined
      },
      webauthn: { ...base.webauthn, requireUserVerification }
    };
  }

  it('warns when the UV opt-out meets a configured TOTP second factor', () => {
    const deps = depsWith(true, false);
    passkeyHandlers(deps);

    expect(deps.logger.warn).toHaveBeenCalledTimes(1);
    expect(vi.mocked(deps.logger.warn).mock.calls[0][0]).toMatch(
      /requireUserVerification.*single factor|single factor.*requireUserVerification/s
    );
  });

  it('warns once per webauthn config, not once per factory call', () => {
    const deps = depsWith(true, false);
    passkeyHandlers(deps);
    passkeyHandlers(deps);
    passkeyHandlers(deps);

    expect(deps.logger.warn).toHaveBeenCalledTimes(1);
  });

  it('does not repeat the warning per request', async () => {
    const deps = depsWith(true, false);
    const handlers = passkeyHandlers(deps);

    await handlers.authenticationOptions.POST(event({}));
    await handlers.authenticationOptions.POST(event({}));

    expect(deps.logger.warn).toHaveBeenCalledTimes(1);
  });

  it('warns once for each distinct config', () => {
    const a = depsWith(true, false);
    const b = depsWith(true, false);
    b.logger = a.logger;

    passkeyHandlers(a);
    passkeyHandlers(b);

    expect(a.logger.warn).toHaveBeenCalledTimes(2);
  });

  it('stays silent under the UV default', () => {
    const deps = depsWith(true);
    passkeyHandlers(deps);

    expect(deps.logger.warn).not.toHaveBeenCalled();
  });

  it('stays silent on the UV opt-out without a configured second factor', () => {
    const deps = depsWith(false, false);
    passkeyHandlers(deps);

    expect(deps.logger.warn).not.toHaveBeenCalled();
  });
});

describe('passkey auth rate limiting', () => {
  // Review finding (Cluster A): the options + verify handlers must share ONE
  // per-IP budget, not get an independent one each (which would double the
  // effective allowance for the single login flow they implement).
  it('shares one rate-limit budget across the options + verify handlers', async () => {
    const deps = makeDeps();
    const options = passkeyHandlers(deps).authenticationOptions;
    const verify = passkeyHandlers(deps).authenticationVerify;

    expect((await options.POST(event({}))).status).toBe(200);
    expect((await options.POST(event({}))).status).toBe(200);
    // max=2 is now spent; the verify handler shares the same counter → 429
    // before it ever parses the credential.
    expect((await verify.POST(event({ credential: { id: 'x' } }))).status).toBe(429);
  });

  it('a completed ceremony refunds both of its calls: successes never spend the budget', async () => {
    // makeDeps caps passkeyAuth at 2 per window — exactly one ceremony. Three
    // successful logins in a row from one address prove the refund; the
    // fourth ceremony's options call then still fits because nothing was spent.
    const deps = makeDeps();
    const handlers = passkeyHandlers(deps);
    const user = createMockUser({ id: 'user-1' });
    vi.mocked(deps.repos.user.findById).mockResolvedValue(user);
    vi.mocked(deps.repos.passkey.updateCounter).mockResolvedValue(true);

    const ceremony = async (signCount: number) => {
      const jar = makeCookieJar();
      const optionsRes = await handlers.authenticationOptions.POST(event({}, { jar }));
      if (optionsRes.status !== 200) return optionsRes.status;
      const { options } = await optionsRes.json();
      const { credential, publicKey } = await buildEs256Assertion(deps.webauthn, {
        challenge: options.challenge,
        credentialId: 'cred-abc',
        signCount
      });
      vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(
        mkPasskey({ userId: user.id, publicKey, counter: 0 })
      );
      return (await handlers.authenticationVerify.POST(event({ credential }, { jar }))).status;
    };

    expect([await ceremony(1), await ceremony(2), await ceremony(3)]).toEqual([200, 200, 200]);
    expect((await handlers.authenticationOptions.POST(event({}))).status).toBe(200);
    // Positive control on the same limiter: that options call plus one more
    // abandoned ceremony is the budget, so the next call is refused.
    expect((await handlers.authenticationOptions.POST(event({}))).status).toBe(200);
    expect((await handlers.authenticationOptions.POST(event({}))).status).toBe(429);
  });

  it('keeps budgets separate per client IP', async () => {
    const options = passkeyHandlers(makeDeps()).authenticationOptions;
    expect((await options.POST(event({}, { ip: 'ip-a' }))).status).toBe(200);
    expect((await options.POST(event({}, { ip: 'ip-a' }))).status).toBe(200);
    expect((await options.POST(event({}, { ip: 'ip-a' }))).status).toBe(429);
    // A different IP has its own budget.
    expect((await options.POST(event({}, { ip: 'ip-b' }))).status).toBe(200);
  });

  it('does not rate-limit when passkeyAuth is unconfigured', async () => {
    const deps = makeDeps();
    deps.config.rateLimit = undefined;
    const options = passkeyHandlers(deps).authenticationOptions;
    for (let i = 0; i < 5; i++) {
      expect((await options.POST(event({}))).status).toBe(200);
    }
  });
});

// Cluster G.1 (Finding M4): the authentication challenge must be bound to a
// per-ceremony handle carried in a cookie — NOT to a user id, which made the
// discoverable ("usernameless") flow impossible (the challenge was stored under
// '__passkey_login__' / the email-user but consumed under the credential's
// owner id, so it was never found).
describe('passkey auth — ceremony-handle binding (G.1)', () => {
  it('options stores the challenge under the ceremony cookie value', async () => {
    const deps = makeDeps();
    const options = passkeyHandlers(deps).authenticationOptions;
    const jar = makeCookieJar();

    const res = await options.POST(event({}, { jar }));
    expect(res.status).toBe(200);
    const { options: opts } = await res.json();

    // Exactly one cookie was set; its value keys the stored challenge.
    expect(jar.store.size).toBe(1);
    const ceremonyId = [...jar.store.values()][0];
    expect(ceremonyId).toBeTruthy();
    const entry = await deps.webauthn.challengeStore!.get(ceremonyId);
    expect(entry?.challenge).toBe(opts.challenge);
  });

  it('options uses the __Host- prefixed cookie name on a secure (HTTPS) config', async () => {
    const deps = makeDeps(); // jwt.cookieSecure unset → secure default
    const jar = makeCookieJar();
    await passkeyHandlers(deps).authenticationOptions.POST(event({}, { jar }));
    expect([...jar.store.keys()][0]).toMatch(/^__Host-/);
  });

  it('options falls back to the bare cookie name when cookieSecure is false (dev)', async () => {
    const deps = makeDeps();
    deps.config.jwt.cookieSecure = false;
    const jar = makeCookieJar();
    await passkeyHandlers(deps).authenticationOptions.POST(event({}, { jar }));
    expect([...jar.store.keys()][0]).not.toMatch(/^__Host-/);
  });

  // The non-HTTPS signal is the deployment's, not the session cookie's: an
  // operator who declared it through csrf or refreshToken used to get a
  // __Host-+Secure ceremony cookie the browser discards, and every passkey login
  // then failed with "Challenge expired or not found".
  it.each(['csrf', 'refreshToken'] as const)(
    'options falls back to the bare cookie name when %s.cookieSecure is false',
    async (slice) => {
      const deps = makeDeps();
      deps.config[slice] = { cookieSecure: false };
      const jar = makeCookieJar();
      await passkeyHandlers(deps).authenticationOptions.POST(event({}, { jar }));
      expect([...jar.store.keys()][0]).not.toMatch(/^__Host-/);
    }
  );

  // The ceremony core is deps-free, so the factory hands it the resolved sink;
  // otherwise its one operational report ("challenge may be replayable until
  // TTL") lands on bare console, outside the consumer's log seam.
  it('routes ceremony-core failures to the deps logger', async () => {
    const deps = makeDeps();
    const map = new Map<string, { challenge: string; expires: number }>();
    deps.webauthn.challengeStore = {
      get: (key) => map.get(key),
      set: (key, entry) => void map.set(key, entry),
      delete: () => {
        throw new Error('store offline');
      }
    };
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(
      mkPasskey({ credentialId: 'x' })
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const jar = makeCookieJar();
    await passkeyHandlers(deps).authenticationOptions.POST(event({}, { jar }));
    await passkeyHandlers(deps).authenticationVerify.POST(
      event({ credential: { id: 'x', response: {} } }, { jar })
    );
    expect(deps.logger.error).toHaveBeenCalledWith(
      expect.stringContaining('challenge may be replayable until TTL'),
      expect.any(Error)
    );
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('verify reads back the bare cookie name under the same signal', async () => {
    const deps = makeDeps();
    deps.config.csrf = { cookieSecure: false };
    const jar = makeCookieJar();
    await passkeyHandlers(deps).authenticationOptions.POST(event({}, { jar }));
    // The verify handler must look under the SAME name — a mismatch reads as a
    // missing ceremony handle and answers 401 before touching the store. So
    // the store lookup running, and its own answer coming back, is the proof
    // that the handle was found.
    const res = await passkeyHandlers(deps).authenticationVerify.POST(
      event({ credential: { id: 'x' } }, { jar })
    );
    expect(deps.repos.passkey.findByCredentialId).toHaveBeenCalledWith('x');
    expect((await res.clone().json()).code).toBe('passkey_credential_deleted');
    expect(jar.store.size).toBe(0); // single-use handle consumed
  });

  it('email-first: scopes allowCredentials to the user, an unknown address gets none', async () => {
    const deps = makeDeps();
    vi.mocked(deps.repos.user.findByEmail).mockResolvedValue(createMockUser({ id: 'u1' }));
    vi.mocked(deps.repos.passkey.findByUserId).mockResolvedValue([
      mkPasskey({ credentialId: 'c1', transports: ['usb'] }),
      mkPasskey({ credentialId: 'c2', transports: [] })
    ]);
    const options = passkeyHandlers(deps).authenticationOptions;

    const { options: opts } = await (await options.POST(event({ email: 'u1@test.com' }))).json();
    expect(opts.allowCredentials).toEqual([
      { type: 'public-key', id: 'c1', transports: ['usb'] },
      { type: 'public-key', id: 'c2' }
    ]);

    // The discoverable flow. That it differs is the documented price (AUTH.md).
    vi.mocked(deps.repos.user.findByEmail).mockResolvedValue(null);
    const { options: opts2 } = await (
      await options.POST(event({ email: 'ghost@test.com' }))
    ).json();
    expect(opts2.allowCredentials).toEqual([]);
  });

  it('email-first: finds the account however the address is typed', async () => {
    const deps = makeDeps();
    const options = passkeyHandlers(deps).authenticationOptions;
    await options.POST(event({ email: 'Max@Example.COM' }));
    expect(deps.repos.user.findByEmail).toHaveBeenCalledWith('max@example.com');
  });

  it.each([{ email: { $ne: null } }, { email: 'no address' }, null])(
    'email-first: takes %j for no address',
    async (body) => {
      const deps = makeDeps();
      const res = await passkeyHandlers(deps).authenticationOptions.POST(event(body));
      expect(res.status).toBe(200);
      expect(deps.repos.user.findByEmail).not.toHaveBeenCalled();
    }
  );

  it('discoverable verify resolves the challenge under the ceremony handle, not the credential owner id', async () => {
    const deps = makeDeps();
    // Credential owned by an id unrelated to any ceremony handle. The OLD code
    // consumed the challenge under stored.userId and would always 400 with
    // "Challenge expired or not found"; the fix consumes it under the cookie's
    // handle, so the ceremony advances PAST the challenge gate.
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(mkPasskey());
    const options = passkeyHandlers(deps).authenticationOptions;
    const verify = passkeyHandlers(deps).authenticationVerify;
    const jar = makeCookieJar();

    const { options: opts } = await (await options.POST(event({}, { jar }))).json();

    const clientDataJSON = b64url(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: opts.challenge,
        origin: deps.webauthn.origin
      })
    );
    const res = await verify.POST(
      event(
        {
          credential: {
            id: 'cred-abc',
            rawId: 'cred-abc',
            type: 'public-key',
            response: { clientDataJSON, authenticatorData: 'AA', signature: 'AA' }
          }
        },
        { jar }
      )
    );

    expect(res.status).toBe(401);
    // Got past the challenge gate (found AND matched under the handle); fails
    // later on the junk authenticatorData. The defining regression assertion:
    // it is NOT a challenge-resolution failure. Every ceremony failure answers
    // with the same generic prose now, so the cause is read off the log.
    const logged = vi.mocked(deps.logger.warn).mock.calls.flat().join(' ');
    expect(logged, 'the WebAuthn cause reaches the log').not.toBe('');
    expect(logged).not.toMatch(/Challenge/i);
  });

  it('a wrong challenge under a valid ceremony handle reports a mismatch (handle was resolved)', async () => {
    const deps = makeDeps();
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(mkPasskey());
    const options = passkeyHandlers(deps).authenticationOptions;
    const verify = passkeyHandlers(deps).authenticationVerify;
    const jar = makeCookieJar();

    await options.POST(event({}, { jar }));

    const clientDataJSON = b64url(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: 'not-the-issued-one',
        origin: deps.webauthn.origin
      })
    );
    const res = await verify.POST(
      event(
        {
          credential: {
            id: 'cred-abc',
            rawId: 'cred-abc',
            type: 'public-key',
            response: { clientDataJSON, authenticatorData: 'AA', signature: 'AA' }
          }
        },
        { jar }
      )
    );
    expect((await res.json()).code).toBe('passkey_verification_failed');
    // "mismatch" (not "expired or not found") proves the challenge WAS located
    // under the ceremony handle — asserted on the log, which is where the
    // WebAuthn cause lives now that the wire prose is uniform.
    expect(vi.mocked(deps.logger.warn).mock.calls.flat().join(' ')).toMatch(/mismatch/i);
  });

  // The one place the WebAuthn cause of a refused login is observable: the
  // wire carries the bare code and the hook a collapsed reason, so this log
  // line is what an operator greps for (AUTH.md → upgrade note quotes it).
  it("logs '[auth] passkey assertion rejected:' with the WebAuthn cause for a UP-only assertion", async () => {
    const deps = makeDeps();
    const options = passkeyHandlers(deps).authenticationOptions;
    const verify = passkeyHandlers(deps).authenticationVerify;
    const jar = makeCookieJar();
    const { options: opts } = await (await options.POST(event({}, { jar }))).json();
    // A tap without PIN/biometric, against the UV-by-default config.
    const { credential, publicKey } = await buildEs256Assertion(deps.webauthn, {
      challenge: opts.challenge,
      flags: 0x01
    });
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(
      mkPasskey({ credentialId: credential.id, publicKey, publicKeyAlg: -7, counter: 0 })
    );

    const res = await verify.POST(event({ credential }, { jar }));

    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('passkey_verification_failed');
    expect(deps.logger.warn).toHaveBeenCalledWith(
      '[auth] passkey assertion rejected:',
      'User verification required but not performed'
    );
  });

  it('verify without a ceremony cookie fails closed', async () => {
    const deps = makeDeps();
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(mkPasskey());
    const verify = passkeyHandlers(deps).authenticationVerify;

    // No options call → no cookie in the jar.
    const res = await verify.POST(
      event({
        credential: {
          id: 'cred-abc',
          rawId: 'cred-abc',
          type: 'public-key',
          response: { clientDataJSON: b64url('{}'), authenticatorData: 'AA', signature: 'AA' }
        }
      })
    );
    expect(res.status).toBe(401);
    const challengeBody = await res.json();
    expect(challengeBody.code, 'append-only machine code contract').toBe(
      'passkey_verification_failed'
    );
    // The wire says nothing about the ceremony: a missing cookie, an unknown
    // credential and a counter regression are indistinguishable to the browser.
    // The audit reason (`challenge_missing`) is pinned in handlers.hooks.test.ts.
    expect(challengeBody.error).not.toMatch(/challenge/i);
    // It must fail before touching the credential store.
    expect(deps.repos.passkey.findByCredentialId).not.toHaveBeenCalled();
  });

  it('verify consumes the ceremony cookie (single-use)', async () => {
    const deps = makeDeps();
    vi.mocked(deps.repos.passkey.findByCredentialId).mockResolvedValue(mkPasskey());
    const options = passkeyHandlers(deps).authenticationOptions;
    const verify = passkeyHandlers(deps).authenticationVerify;
    const jar = makeCookieJar();

    await options.POST(event({}, { jar }));
    expect(jar.store.size).toBe(1);

    await verify.POST(
      event(
        {
          credential: {
            id: 'cred-abc',
            rawId: 'cred-abc',
            type: 'public-key',
            response: { clientDataJSON: b64url('{}'), authenticatorData: 'AA', signature: 'AA' }
          }
        },
        { jar }
      )
    );
    // Cookie cleared regardless of the verify outcome → no replay.
    expect(jar.store.size).toBe(0);
  });

  it('burns the ceremony cookie even on a malformed verify body (no replay after bad input)', async () => {
    const deps = makeDeps();
    const options = passkeyHandlers(deps).authenticationOptions;
    const verify = passkeyHandlers(deps).authenticationVerify;
    const jar = makeCookieJar();

    await options.POST(event({}, { jar }));
    expect(jar.store.size).toBe(1);

    // No `credential` field → 400, but the single-use handle must still be
    // burned so a follow-up can't reuse the same ceremony.
    const res = await verify.POST(event({}, { jar }));
    expect(res.status).toBe(400);
    expect(jar.store.size).toBe(0);
  });
});

// The self-service handlers resolve the caller from the session cookie
// (requireSessionUser, R5) — an authenticated event carries a real signed
// session cookie plus a matching findById row.
async function sessionEvent(
  deps: TestDeps,
  extra: { params?: Record<string, string>; body?: unknown } = {}
): Promise<RequestEvent> {
  const user = createMockUser({ id: 'real-user-99' });
  vi.mocked(deps.repos.user.findById).mockResolvedValue(user);
  const jar = makeCookieJar();
  await setSessionCookie(
    jar.cookies,
    { userId: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion },
    deps.config.jwt
  );
  return {
    cookies: jar.cookies,
    params: extra.params ?? {},
    request: new Request('http://localhost/api/auth/passkey/cred-abc', {
      method: 'PATCH',
      body: JSON.stringify(extra.body ?? {}),
      headers: { 'Content-Type': 'application/json' }
    })
  } as unknown as RequestEvent;
}

describe('createPasskeyHandlers — list.GET', () => {
  it('returns 401 when unauthenticated', async () => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).list.GET({
      cookies: makeCookieJar().cookies
    } as unknown as RequestEvent);
    expect(res.status).toBe(401);
    expect(deps.repos.passkey.findByUserId).not.toHaveBeenCalled();
  });

  it("lists the session user's passkeys projected to the display shape", async () => {
    const deps = makeDeps();
    const stored = mkPasskey({
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 42,
      lastUsedAt: new Date('2026-06-01T00:00:00Z')
    });
    deps.repos.passkey.findByUserId = vi.fn().mockResolvedValue([stored]);

    const res = await passkeyHandlers(deps).list.GET(await sessionEvent(deps));
    expect(res.status).toBe(200);
    expect(deps.repos.passkey.findByUserId).toHaveBeenCalledWith('real-user-99');

    const { passkeys } = await res.json();
    expect(passkeys).toHaveLength(1);
    // Display fields only — the COSE public key and the sign counter are
    // server-internal verification state and must never reach the client.
    expect(Object.keys(passkeys[0]).sort()).toEqual([
      'aaguid',
      'createdAt',
      'credentialId',
      'lastUsedAt',
      'name'
    ]);
    expect(passkeys[0].credentialId).toBe('cred-abc');
    expect(passkeys[0].name).toBe('Test Key');
  });
});

describe('createPasskeyHandlers — item.DELETE', () => {
  it('returns 401 when unauthenticated', async () => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).item.DELETE({
      cookies: makeCookieJar().cookies,
      params: { credentialId: 'cred-abc' }
    } as unknown as RequestEvent);
    expect(res.status).toBe(401);
    expect(deps.repos.passkey.delete).not.toHaveBeenCalled();
  });

  it('returns 400 without a credentialId param', async () => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).item.DELETE(await sessionEvent(deps));
    expect(res.status).toBe(400);
    expect(deps.repos.passkey.delete).not.toHaveBeenCalled();
  });

  it('deletes owner-scoped: (userId, credentialId) in that order', async () => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).item.DELETE(
      await sessionEvent(deps, { params: { credentialId: 'cred-abc' } })
    );
    expect(res.status).toBe(200);
    // Argument order is the IDOR guard: the repo no-ops unless the row
    // belongs to this user.
    expect(deps.repos.passkey.delete).toHaveBeenCalledWith('real-user-99', 'cred-abc');
  });
});

describe('createPasskeyHandlers — item.PATCH (rename)', () => {
  /** A signed-in rename of `cred-abc`, with `stored` as what the store holds. */
  const renameEvent = (deps: TestDeps, name: unknown) =>
    sessionEvent(deps, { params: { credentialId: 'cred-abc' }, body: { name } });

  it('returns 401 when unauthenticated, without touching the store', async () => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).item.PATCH({
      cookies: makeCookieJar().cookies,
      params: { credentialId: 'cred-abc' },
      request: new Request('http://localhost/x', { method: 'PATCH', body: '{"name":"X"}' })
    } as unknown as RequestEvent);
    expect(res.status).toBe(401);
    expect(deps.repos.passkey.rename).not.toHaveBeenCalled();
    expect(deps.repos.passkey.findByCredentialId).not.toHaveBeenCalled();
  });

  it('returns 400 without a credentialId param', async () => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).item.PATCH(
      await sessionEvent(deps, { body: { name: 'X' } })
    );
    expect(res.status).toBe(400);
    expect(deps.repos.passkey.rename).not.toHaveBeenCalled();
  });

  // The name is user input rendered back to its owner on every page view, so
  // the bound is the package's display-name rule (`validateDisplayName`), the
  // same one the profile name and registration answer to.
  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['whitespace only', '   '],
    ['not a string', 42],
    ['one over the 256-character bound', 'x'.repeat(257)]
  ])('refuses a %s name with 400 and writes nothing', async (_label, name) => {
    const deps = makeDeps();
    const res = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, name));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('validation_error');
    expect(deps.repos.passkey.rename).not.toHaveBeenCalled();
  });

  it('accepts a name exactly at the bound', async () => {
    const deps = makeDeps();
    deps.repos.passkey.findByCredentialId = vi.fn().mockResolvedValue(mkPasskey());
    const name = 'x'.repeat(256);
    const res = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, name));
    expect(res.status).toBe(200);
    expect(deps.repos.passkey.rename).toHaveBeenCalledWith('real-user-99', 'cred-abc', name);
  });

  // THE IDOR GUARD. `rename` is contractually owner-scoped, so a store that
  // honours the contract no-ops here anyway — which is exactly why the handler
  // must not rely on it: calling an owner-scoped write and answering 200 is
  // indistinguishable from a write that happened. The assertion is that the
  // handler refuses BEFORE the write, so the answer does not depend on the
  // adapter being correct.
  it('refuses a passkey owned by someone else with 404, and does not call rename', async () => {
    const deps = makeDeps();
    deps.repos.passkey.findByCredentialId = vi
      .fn()
      .mockResolvedValue(mkPasskey({ userId: 'someone-else' }));

    const res = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, 'Hijacked'));

    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('passkey_not_found');
    expect(deps.repos.passkey.rename).not.toHaveBeenCalled();
  });

  it('answers a foreign credential exactly as it answers an unknown one (no existence oracle)', async () => {
    const deps = makeDeps();
    deps.repos.passkey.findByCredentialId = vi
      .fn()
      .mockResolvedValue(mkPasskey({ userId: 'someone-else' }));
    const foreign = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, 'Hijacked'));

    const deps2 = makeDeps();
    deps2.repos.passkey.findByCredentialId = vi.fn().mockResolvedValue(null);
    const unknown = await passkeyHandlers(deps2).item.PATCH(await renameEvent(deps2, 'Hijacked'));

    expect(foreign.status).toBe(unknown.status);
    expect(await foreign.json()).toEqual(await unknown.json());
  });

  it('renames owner-scoped: (userId, credentialId, name) in that order', async () => {
    const deps = makeDeps();
    deps.repos.passkey.findByCredentialId = vi.fn().mockResolvedValue(mkPasskey());

    const res = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, 'My laptop'));

    expect(res.status).toBe(200);
    expect(deps.repos.passkey.rename).toHaveBeenCalledWith('real-user-99', 'cred-abc', 'My laptop');
  });

  it('stores and echoes the trimmed name, so the panel cannot show a name the store lacks', async () => {
    const deps = makeDeps();
    deps.repos.passkey.findByCredentialId = vi.fn().mockResolvedValue(mkPasskey());

    const res = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, '  My laptop  '));

    expect(deps.repos.passkey.rename).toHaveBeenCalledWith('real-user-99', 'cred-abc', 'My laptop');
    expect((await res.json()).passkey.name).toBe('My laptop');
  });

  it('echoes the row in the same display shape `list` returns', async () => {
    const deps = makeDeps();
    const stored = mkPasskey({
      publicKey: new Uint8Array([1, 2, 3]),
      counter: 42,
      lastUsedAt: new Date('2026-06-01T00:00:00Z')
    });
    deps.repos.passkey.findByCredentialId = vi.fn().mockResolvedValue(stored);
    deps.repos.passkey.findByUserId = vi.fn().mockResolvedValue([stored]);

    const renamed = await passkeyHandlers(deps).item.PATCH(await renameEvent(deps, 'Renamed'));
    const listed = await passkeyHandlers(deps).list.GET(await sessionEvent(deps));

    const one = (await renamed.json()).passkey;
    const [fromList] = (await listed.json()).passkeys;
    // The panel swaps one row for this object: a field only `list` carries
    // would blank itself on every rename.
    expect(Object.keys(one).sort()).toEqual(Object.keys(fromList).sort());
    // Nothing server-internal rides along.
    expect(Object.keys(one)).not.toContain('publicKey');
    expect(Object.keys(one)).not.toContain('counter');
    expect(Object.keys(one)).not.toContain('userId');
    expect(one.name).toBe('Renamed');
  });
});

describe('passkey self-service — session revalidation (R5)', () => {
  it('rejects a stale tokenVersion with 401 ("log out everywhere" covers passkey management)', async () => {
    // The R5 selling point: cookie resolution re-validates tokenVersion, so a
    // JWT-only drift (trusting the claims without findById) must fail here.
    const deps = makeDeps();
    const user = createMockUser({ id: 'real-user-99', tokenVersion: 5 });
    vi.mocked(deps.repos.user.findById).mockResolvedValue(user);
    const jar = makeCookieJar();
    await setSessionCookie(
      jar.cookies,
      { userId: user.id, email: user.email, role: user.role, tokenVersion: 4 }, // stale
      deps.config.jwt
    );

    const res = await passkeyHandlers(deps).list.GET({
      cookies: jar.cookies
    } as unknown as RequestEvent);
    expect(res.status).toBe(401);
    expect(deps.repos.passkey.findByUserId).not.toHaveBeenCalled();
  });
});
