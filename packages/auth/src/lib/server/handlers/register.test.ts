import type { RequestEvent } from '@sveltejs/kit';
import type { Mock } from 'vitest';
import { describe, expect, it, vi } from 'vitest';
import { de } from '../../i18n/de.js';
import { registerAuthLocale } from '../../i18n/index.js';
import type { AuthConfig } from '../../types.js';
import type { EmailTransport } from '../email/types.js';
import {
  createMockAuthDeps,
  createMockInvitation,
  createMockUser,
  mockPostEvent
} from '../test-utils.js';
import { createRegisterHandler } from './register.js';

const event = (body: unknown) => mockPostEvent(body) as unknown as RequestEvent;
const validBody = {
  email: 'new@test.com',
  name: 'New User',
  password: 'a-good-password',
  // Registration is gated on holding this, and on nothing else (#149).
  token: 'raw-invitation-token'
};

/**
 * An invitation for the address `validBody` registers with. The handler now
 * cross-checks the two, so a fixture whose email does not match `validBody`
 * would be rejected for the wrong reason and hide whatever the test is about.
 */
const invited = (overrides: Parameters<typeof createMockInvitation>[0] = {}) =>
  createMockInvitation({ email: validBody.email, ...overrides });

describe('createRegisterHandler', () => {
  it('returns 400 on invalid input', async () => {
    const deps = createMockAuthDeps();
    const res = await createRegisterHandler(deps).POST(event({ email: 'x' }));
    expect(res.status).toBe(400);
  });

  it('returns 400 when the password is too weak', async () => {
    const deps = createMockAuthDeps({ config: { password: { minLength: 12 } } });
    const res = await createRegisterHandler(deps).POST(event({ ...validBody, password: 'short' }));
    expect(res.status).toBe(400);
  });

  it('returns 403 without an invitation', async () => {
    const deps = createMockAuthDeps({
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(null) }
    });
    const res = await createRegisterHandler(deps).POST(event(validBody));
    expect(res.status).toBe(403);
    // Carries BOTH the English prose (back-compat) and a machine code (Issue #18).
    const body = await res.json();
    expect(body.error).toBe('An invitation is required to register.');
    expect(body.code).toBe('invitation_required');
  });

  it('returns 403 when the invitation is already used', async () => {
    const deps = createMockAuthDeps({
      invitation: {
        findByTokenHash: vi.fn().mockResolvedValue(invited({ usedAt: new Date() }))
      }
    });
    const res = await createRegisterHandler(deps).POST(event(validBody));
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('invitation_used');
  });

  it('returns 409 when the email is already registered', async () => {
    const deps = createMockAuthDeps({
      user: { findByEmail: vi.fn().mockResolvedValue(createMockUser()) },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invited()) }
    });
    const res = await createRegisterHandler(deps).POST(event(validBody));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('email_taken');
    // Must not consume the invitation when rejecting an existing email.
    expect(deps.repos.invitation.markUsedIfUnused).not.toHaveBeenCalled();
  });

  // Cluster G.2 (Finding M2): registration is invitation-gated, and that gate
  // IS the enumeration defense — a non-invited request gets the SAME 403
  // whether or not the email is already registered, so status never leaks to
  // an attacker who doesn't already hold an admin-minted invitation.
  it('does not leak registration status to a non-invited request', async () => {
    const unregistered = createMockAuthDeps({
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(null) },
      user: { findByEmail: vi.fn().mockResolvedValue(null) }
    });
    const registered = createMockAuthDeps({
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(null) },
      user: { findByEmail: vi.fn().mockResolvedValue(createMockUser()) }
    });

    const r1 = await createRegisterHandler(unregistered).POST(event(validBody));
    const r2 = await createRegisterHandler(registered).POST(event(validBody));

    expect(r1.status).toBe(403);
    expect(r2.status).toBe(403);
    expect(await r1.json()).toEqual(await r2.json());
    // The gate short-circuits before the user table is ever consulted.
    expect(registered.repos.user.findByEmail).not.toHaveBeenCalled();
  });

  it('does not burn the invitation when user creation fails (Issue 1)', async () => {
    const deps = createMockAuthDeps({
      user: {
        findByEmail: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockRejectedValue(new Error('unique constraint violation'))
      },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invited()) }
    });
    // The create throws; the handler propagates it (→ 500 at the framework
    // level). The point is the invitation must NOT have been consumed.
    await expect(createRegisterHandler(deps).POST(event(validBody))).rejects.toThrow();
    expect(deps.repos.invitation.markUsedIfUnused).not.toHaveBeenCalled();
  });

  it('completes with a warning if the invitation was consumed concurrently after create', async () => {
    const findByEmail = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(createMockUser({ id: 'u-new' }));
    const deps = createMockAuthDeps({
      user: {
        findByEmail,
        create: vi.fn().mockResolvedValue({
          id: 'u-new',
          email: 'new@test.com',
          name: 'New User',
          role: 'admin',
          emailVerified: false
        })
      },
      invitation: {
        findByTokenHash: vi.fn().mockResolvedValue(invited()),
        markUsedIfUnused: vi.fn().mockResolvedValue(false)
      }
    });
    const res = await createRegisterHandler(deps).POST(event(validBody));
    // The account already exists, so the request succeeds, but the anomaly is
    // surfaced loudly.
    expect(res.status).toBe(201);
    expect(deps.logger.warn).toHaveBeenCalled();
  });

  it('claims the invitation and creates the user on success', async () => {
    const onUserCreated = vi.fn();
    const findByEmail = vi
      .fn()
      .mockResolvedValueOnce(null) // existing-user check
      .mockResolvedValueOnce(createMockUser({ id: 'u-new', email: 'new@test.com' })); // re-read
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = createMockAuthDeps({
      config: { hooks: { onUserCreated } },
      user: {
        findByEmail,
        create: vi.fn().mockResolvedValue({
          id: 'u-new',
          email: 'new@test.com',
          name: 'New User',
          role: 'admin',
          emailVerified: false
        })
      },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invited()) },
      email: { send: send as unknown as EmailTransport['send'] }
    });

    const res = await createRegisterHandler(deps).POST(event(validBody));

    expect(res.status).toBe(201);
    expect(deps.repos.invitation.markUsedIfUnused).toHaveBeenCalledWith('inv-1');
    expect(deps.repos.user.create).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(onUserCreated).toHaveBeenCalledWith(expect.objectContaining({ id: 'u-new' }));
    const data = await res.json();
    expect(data.user).not.toHaveProperty('passwordHash');
  });

  it('keeps a completed registration a 201 when the onUserCreated hook throws', async () => {
    const findByEmail = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(createMockUser({ id: 'u-new', email: 'new@test.com' }));
    const deps = createMockAuthDeps({
      config: {
        hooks: { onUserCreated: vi.fn().mockRejectedValue(new Error('consumer hook exploded')) }
      },
      user: {
        findByEmail,
        create: vi.fn().mockResolvedValue({
          id: 'u-new',
          email: 'new@test.com',
          name: 'New User',
          role: 'admin',
          emailVerified: false
        })
      },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invited()) }
    });

    const ev = mockPostEvent(validBody);
    const res = await createRegisterHandler(deps).POST(ev as unknown as RequestEvent);

    // The row exists and the single-use invitation is spent, so a 500 would send
    // the user into a retry that answers `invitation_used` 403 — locked out of a
    // registration they completed.
    expect(res.status).toBe(201);
    expect(deps.repos.invitation.markUsedIfUnused).toHaveBeenCalledWith('inv-1');
    // The hook runs before auto-login, so the session must still be established.
    expect(ev._cookieStore.get('session')).toBeTruthy();
    expect(deps.logger.error).toHaveBeenCalledWith(
      expect.stringContaining('onUserCreated'),
      expect.any(Error)
    );
  });

  it('returns 500 if the user vanishes between create and re-read', async () => {
    const deps = createMockAuthDeps({
      user: {
        findByEmail: vi.fn().mockResolvedValue(null), // existing check AND re-read both null
        create: vi.fn().mockResolvedValue({
          id: 'u-new',
          email: 'new@test.com',
          name: 'New User',
          role: 'admin',
          emailVerified: false
        })
      },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invited()) }
    });
    const res = await createRegisterHandler(deps).POST(event(validBody));
    expect(res.status).toBe(500);
  });

  // Cluster J: each handler must read its OWN rate-limit key. A typo (e.g.
  // wiring register to the wrong slice) would silently disable the limit, so we
  // assert the `register` key specifically activates it.
  it('returns 429 with a Retry-After header once the register rate limit is exceeded', async () => {
    const deps = createMockAuthDeps({
      config: { rateLimit: { register: { windowMs: 60_000, max: 1 } } },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(null) }
    });
    const handler = createRegisterHandler(deps);
    // The first request spends the per-IP budget (its 403 outcome is irrelevant
    // — the limiter runs before any handler logic); the second is refused.
    await handler.POST(event(validBody));
    const limited = await handler.POST(event(validBody));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  // --- Issue #15: localized default verification mail + builder hook ---

  // Deps wired for a successful registration (so the verification mail is sent).
  // `emailedAt` decides whether `autoVerifyInvited` may skip verification, so it
  // is a parameter here rather than a fixed fixture.
  function successDeps(send: Mock, config?: Partial<AuthConfig>, emailedAt: Date | null = null) {
    return createMockAuthDeps({
      config,
      user: {
        findByEmail: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(createMockUser({ id: 'u-new', email: 'new@test.com' })),
        create: vi.fn().mockResolvedValue(createMockUser({ id: 'u-new', email: 'new@test.com' }))
      },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invited({ emailedAt })) },
      email: { send: send as unknown as EmailTransport['send'] }
    });
  }

  /** An invitation that actually went out by mail — the mailbox-ownership proof. */
  const emailed = new Date('2026-08-01T10:00:00Z');

  it('sends a localized verification mail with an html + text part by default', async () => {
    // The German mail exists for this handler only once `de` is registered:
    // `email.locale` selects a bundle out of the registry, and only `en` is
    // built in. The registration is module state that outlives this test — an
    // "unregistered → English" test in this file needs a fresh module graph
    // (`vi.resetModules()` + dynamic import).
    registerAuthLocale('de', de);
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = successDeps(send, { email: { locale: 'de', appName: 'Cookery' } });
    await createRegisterHandler(deps).POST(event(validBody));

    const mail = send.mock.calls[0][0];
    expect(mail.subject).toContain('Cookery');
    expect(mail.subject).toMatch(/Bestätige/); // German default
    expect(mail.html).toContain('/auth/verify-email?token=');
    expect(typeof mail.text).toBe('string');
    expect(mail.text.length).toBeGreaterThan(0);
  });

  it('honours a verificationEmail builder hook (overriding the default)', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = successDeps(send);
    const handler = createRegisterHandler(deps, {
      verificationEmail: ({ url, appName }) => ({
        subject: 'Custom verify',
        html: `<a href="${url}">go</a>`,
        text: `go ${url} (${appName})`
      })
    });
    await handler.POST(event(validBody));

    const mail = send.mock.calls[0][0];
    expect(mail.subject).toBe('Custom verify');
    expect(mail.html).toContain('/auth/verify-email?token=');
  });

  // --- Issue #24: autoVerifyInvited — an EMAILED invite proves mailbox
  // ownership, so the account is created pre-verified and no mail is sent.
  // #149/#68: a copied link proves nothing, so it must not qualify. ---

  it('with autoVerifyInvited: creates the account pre-verified and sends no mail', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = successDeps(send, undefined, emailed);
    const res = await createRegisterHandler(deps, { autoVerifyInvited: true }).POST(
      event(validBody)
    );

    expect(res.status).toBe(201);
    // emailVerified: true at creation, and NOT a single verification artifact.
    const createArg = (deps.repos.user.create as Mock).mock.calls[0][0];
    expect(createArg.emailVerified).toBe(true);
    expect(createArg.verificationToken).toBeUndefined();
    expect(createArg.verificationTokenExpires).toBeUndefined();
    // No "please verify your email" mail.
    expect(send).not.toHaveBeenCalled();
  });

  it('without autoVerifyInvited (default): issues a token and sends the mail', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = successDeps(send);
    const res = await createRegisterHandler(deps).POST(event(validBody));

    expect(res.status).toBe(201);
    const createArg = (deps.repos.user.create as Mock).mock.calls[0][0];
    expect(createArg.emailVerified).toBeUndefined();
    expect(typeof createArg.verificationToken).toBe('string');
    expect(send).toHaveBeenCalledTimes(1);
  });

  // #294: the verification window was an inline literal, so an operator with a
  // policy on it had nothing to set.
  it('expires the verification token 24h out by default', async () => {
    const deps = successDeps(vi.fn().mockResolvedValue(undefined));
    const before = Date.now();
    await createRegisterHandler(deps).POST(event(validBody));

    const expires: Date = (deps.repos.user.create as Mock).mock.calls[0][0]
      .verificationTokenExpires;
    expect(expires.getTime() - before).toBeGreaterThanOrEqual(24 * 60 * 60 * 1000);
    expect(expires.getTime() - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  it('honours config.tokenTtl.emailVerification', async () => {
    const deps = successDeps(vi.fn().mockResolvedValue(undefined), {
      tokenTtl: { emailVerification: '30m' }
    });
    const before = Date.now();
    await createRegisterHandler(deps).POST(event(validBody));

    const expires: Date = (deps.repos.user.create as Mock).mock.calls[0][0]
      .verificationTokenExpires;
    expect(expires.getTime() - before).toBeGreaterThanOrEqual(30 * 60_000);
    expect(expires.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60_000);
  });

  it('rejects a malformed tokenTtl at wiring time, not on the first signup', () => {
    const deps = successDeps(vi.fn(), { tokenTtl: { emailVerification: '24 hours' } });
    expect(() => createRegisterHandler(deps)).toThrow(/Invalid duration format/);
  });

  it('still claims the invitation when autoVerifyInvited is on', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = successDeps(send, undefined, emailed);
    await createRegisterHandler(deps, { autoVerifyInvited: true }).POST(event(validBody));
    // Pre-verifying must not short-circuit the one-invitation-one-account claim.
    expect(deps.repos.invitation.markUsedIfUnused).toHaveBeenCalledTimes(1);
  });

  it('with autoVerifyInvited but a NEVER-EMAILED invitation: verifies normally', async () => {
    // The copy-link path (#68). The admin handed the URL over some channel the
    // package knows nothing about, so nothing here proves the registrant reads
    // the address — `autoVerifyInvited` must not skip verification, whatever
    // the option says.
    const send = vi.fn().mockResolvedValue(undefined);
    const deps = successDeps(send, undefined, null);
    const res = await createRegisterHandler(deps, { autoVerifyInvited: true }).POST(
      event(validBody)
    );

    expect(res.status).toBe(201);
    const createArg = (deps.repos.user.create as Mock).mock.calls[0][0];
    expect(createArg.emailVerified).toBeUndefined();
    expect(typeof createArg.verificationToken).toBe('string');
    expect(send).toHaveBeenCalledTimes(1);
  });
});

// #149: the gate is possession of the token, and nothing else.
describe('createRegisterHandler — invitation token gate', () => {
  function depsWith(invitation: unknown) {
    return createMockAuthDeps({
      user: {
        findByEmail: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(createMockUser({ id: 'u-new', email: validBody.email })),
        create: vi.fn().mockResolvedValue(createMockUser({ id: 'u-new', email: validBody.email }))
      },
      invitation: { findByTokenHash: vi.fn().mockResolvedValue(invitation) }
    });
  }

  it('rejects a request with no token at all', async () => {
    const deps = depsWith(invited());
    const { token: _dropped, ...noToken } = validBody;
    const res = await createRegisterHandler(deps).POST(event(noToken));

    // 400, not 403: a missing token is a malformed request, and the shape check
    // runs before anything is looked up — so this leaks nothing either way.
    expect(res.status).toBe(400);
    expect(deps.repos.invitation.findByTokenHash).not.toHaveBeenCalled();
  });

  it('rejects an expired invitation even though it is unused', async () => {
    const deps = depsWith(invited({ expiresAt: new Date(Date.now() - 1000) }));
    const res = await createRegisterHandler(deps).POST(event(validBody));

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('invitation_expired');
    expect(deps.repos.user.create).not.toHaveBeenCalled();
  });

  it('accepts an invitation expiring one second from now', async () => {
    // The boundary in the direction that must NOT reject — an off-by-one here
    // would silently shorten every invitation's life.
    const deps = depsWith(invited({ expiresAt: new Date(Date.now() + 1000) }));
    const res = await createRegisterHandler(deps).POST(event(validBody));

    expect(res.status).toBe(201);
  });

  it('refuses to redirect an invitation to a different address', async () => {
    // The token names its invitee. Registering with someone else's address
    // would let a leaked link be redeemed onto an attacker-chosen account.
    const deps = depsWith(invited({ email: 'someone-else@test.com' }));
    const res = await createRegisterHandler(deps).POST(event(validBody));

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('invitation_required');
    expect(deps.repos.user.create).not.toHaveBeenCalled();
  });

  it('knowing an invited address is no longer enough to register', async () => {
    // THE regression guard for #149. Before, the gate was `findByEmail`, so
    // anyone who guessed an address with an open invitation got an account on
    // it — and `markUsedIfUnused` then locked the genuine invitee out. With a
    // wrong token the lookup simply misses.
    const deps = depsWith(null);
    const res = await createRegisterHandler(deps).POST(
      event({ ...validBody, token: 'a-guessed-token' })
    );

    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('invitation_required');
    expect(deps.repos.user.create).not.toHaveBeenCalled();
    expect(deps.repos.invitation.markUsedIfUnused).not.toHaveBeenCalled();
  });
});

describe('createRegisterHandler — a verification mail that fails', () => {
  function failingDeps(err: unknown, hook = vi.fn().mockResolvedValue(undefined)) {
    const deps = createMockAuthDeps({
      config: { hooks: { onVerificationEmailFailed: hook } },
      invitation: {
        findByTokenHash: vi.fn().mockResolvedValue(invited()),
        markUsedIfUnused: vi.fn().mockResolvedValue(true)
      },
      user: {
        findByEmail: vi
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValue(createMockUser({ email: validBody.email, emailVerified: false })),
        create: vi.fn().mockResolvedValue({ id: 'user-1' }),
        findById: vi
          .fn()
          .mockResolvedValue(createMockUser({ email: validBody.email, emailVerified: false }))
      }
    });
    vi.mocked(deps.email as EmailTransport).send = vi.fn().mockRejectedValue(err);
    return { deps, hook };
  }

  it('keeps the account and the session, logs it and hands the mail to the hook', async () => {
    const err = new Error('SMTP 451');
    const { deps, hook } = failingDeps(err);
    const ev = mockPostEvent(validBody);
    const res = await createRegisterHandler(deps).POST(ev as unknown as RequestEvent);

    expect(res.status).toBe(201);
    expect(ev._cookieStore.get('session')).toBeTruthy();
    expect(vi.mocked(deps.logger.error).mock.calls.flat()).toContain(err);
    expect(hook).toHaveBeenCalledTimes(1);
    const [user, reason, mail] = hook.mock.calls[0];
    expect(user).toMatchObject({ email: validBody.email });
    expect(user).not.toHaveProperty('passwordHash');
    expect(reason).toBe(err);
    // Complete, so it can be sent as it is.
    expect(mail).toEqual(vi.mocked((deps.email as EmailTransport).send).mock.calls[0][0]);
    expect(mail).toMatchObject({ to: validBody.email });
    expect(mail.text).toContain('/auth/verify-email?token=');
  });

  it('survives a mail builder and a hook that throw', async () => {
    const hook = vi.fn().mockRejectedValue(new Error('queue down'));
    const { deps } = failingDeps(new Error('unused'), hook);
    const res = await createRegisterHandler(deps, {
      verificationEmail: () => {
        throw new Error('template');
      }
    }).POST(event(validBody));
    expect(res.status).toBe(201);
    expect(hook.mock.calls[0][2]).toBeNull();
  });
});
