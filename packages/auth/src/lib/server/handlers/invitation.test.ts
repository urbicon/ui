import type { RequestHandler } from '@sveltejs/kit';
import type { Mock } from 'vitest';
import { describe, expect, it, vi } from 'vitest';
import type { AuthConfig, AuthUser } from '../../types.js';
import { createInMemoryRepos } from '../adapters/in-memory.js';
import type { InvitationRepository, UserRepository } from '../adapters/types.js';
import type { AuthDeps } from '../deps.js';
import type { EmailTransport } from '../email/types.js';
import { createSessionToken } from '../jwt.js';
import { createMockAuthDeps, createMockInvitation, createMockUser } from '../test-utils.js';
import { createInvitationHandlers } from './invitation.js';
import { createRegisterHandler } from './register.js';

type Event = Parameters<RequestHandler>[0];

const ROLES = ['member', 'admin'];

function makeEvent(opts: {
  token?: string;
  body?: unknown;
  params?: Record<string, string>;
  method?: string;
}): Event {
  const store = new Map<string, string>();
  if (opts.token) store.set('session', opts.token);
  const hasBody = opts.body !== undefined;
  return {
    request: new Request('http://localhost/api/invitations', {
      method: opts.method ?? (hasBody ? 'POST' : 'GET'),
      ...(hasBody
        ? { body: JSON.stringify(opts.body), headers: { 'Content-Type': 'application/json' } }
        : {})
    }),
    cookies: {
      get: (n: string) => store.get(n),
      set: (n: string, v: string) => store.set(n, v),
      delete: (n: string) => store.delete(n),
      getAll: () => [],
      serialize: () => ''
    },
    url: new URL('http://localhost/api/invitations'),
    params: opts.params ?? {},
    locals: {},
    getClientAddress: () => '127.0.0.1'
  } as unknown as Event;
}

function setup(opts?: {
  user?: Partial<Parameters<typeof createMockUser>[0]>;
  authorize?: (u: AuthUser) => boolean | Promise<boolean>;
  invitation?: Partial<InvitationRepository>;
  userRepo?: Partial<UserRepository>;
  email?: EmailTransport;
  /** A deployment with no `deps.email` at all — the copy-link configuration. */
  noTransport?: boolean;
  inviteEmail?: InvitationHandlerInviteEmail;
  hooks?: AuthConfig['hooks'];
  from?: string;
  invitationTtlMs?: number;
}) {
  const user = createMockUser(opts?.user ?? {});
  const deps = createMockAuthDeps({
    config: {
      ...(opts?.hooks ? { hooks: opts.hooks } : {}),
      ...(opts?.from ? { email: { from: opts.from } } : {})
    },
    user: {
      findById: vi.fn().mockResolvedValue(user),
      findByEmail: vi.fn().mockResolvedValue(null),
      ...opts?.userRepo
    },
    invitation: {
      list: vi.fn().mockResolvedValue([]),
      findByEmail: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(createMockInvitation()),
      markEmailed: vi.fn().mockResolvedValue(undefined),
      delete: vi.fn().mockResolvedValue(undefined),
      ...opts?.invitation
    },
    email: opts?.email
  });
  // `createMockAuthDeps` always fills a transport, so the no-transport
  // deployment has to be produced by taking it back off.
  if (opts?.noTransport) deps.email = undefined;
  const handlers = createInvitationHandlers(deps, {
    authorize: opts?.authorize ?? ((u) => u.role === 'admin'),
    roles: ROLES,
    inviteEmail: opts?.inviteEmail,
    ...(opts?.invitationTtlMs === undefined ? {} : { invitationTtlMs: opts.invitationTtlMs })
  });
  return { deps, user, handlers };
}

type InvitationHandlerInviteEmail = Parameters<typeof createInvitationHandlers>[1]['inviteEmail'];

function tokenFor(deps: AuthDeps, user: ReturnType<typeof createMockUser>) {
  return createSessionToken(
    { userId: user.id, email: user.email, role: user.role, tokenVersion: user.tokenVersion },
    deps.config.jwt
  );
}

describe('createInvitationHandlers — authorization', () => {
  it('GET returns 401 without a session', async () => {
    const { handlers } = setup();
    const res = await handlers.GET(makeEvent({}));
    expect(res.status).toBe(401);
  });

  it('GET returns 401 when the token version is stale', async () => {
    const { deps, user, handlers } = setup({ user: { tokenVersion: 5 } });
    // Token minted at version 0, but the stored user is now at version 5.
    const token = await createSessionToken(
      { userId: user.id, email: user.email, role: user.role, tokenVersion: 0 },
      deps.config.jwt
    );
    const res = await handlers.GET(makeEvent({ token }));
    expect(res.status).toBe(401);
  });

  it('GET returns 403 for an authenticated non-admin', async () => {
    const { deps, user, handlers } = setup({ user: { role: 'member' } });
    const res = await handlers.GET(makeEvent({ token: await tokenFor(deps, user) }));
    expect(res.status).toBe(403);
  });

  it('POST returns 403 for an authenticated non-admin', async () => {
    const { deps, user, handlers } = setup({ user: { role: 'member' } });
    const res = await handlers.POST(
      makeEvent({ token: await tokenFor(deps, user), body: { email: 'a@b.com', role: 'member' } })
    );
    expect(res.status).toBe(403);
    expect(deps.repos.invitation.create).not.toHaveBeenCalled();
  });

  it('fails closed when authorize throws (no mutation, no listing)', async () => {
    const { deps, user, handlers } = setup({
      authorize: () => {
        throw new Error('authz boom');
      }
    });
    await expect(handlers.GET(makeEvent({ token: await tokenFor(deps, user) }))).rejects.toThrow(
      'authz boom'
    );
    expect(deps.repos.invitation.list).not.toHaveBeenCalled();
  });
});

describe('createInvitationHandlers — GET', () => {
  it('lists invitations for an admin', async () => {
    const { deps, user, handlers } = setup({
      invitation: { list: vi.fn().mockResolvedValue([createMockInvitation({ id: 'inv-9' })]) }
    });
    const res = await handlers.GET(makeEvent({ token: await tokenFor(deps, user) }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.invitations).toHaveLength(1);
    expect(data.invitations[0].id).toBe('inv-9');
  });

  it('marks the admin PII list no-store', async () => {
    const { deps, user, handlers } = setup();
    const res = await handlers.GET(makeEvent({ token: await tokenFor(deps, user) }));
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });
});

describe('createInvitationHandlers — POST', () => {
  it('rejects an invalid email with 400', async () => {
    const { deps, user, handlers } = setup();
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'not-an-email', role: 'member' }
      })
    );
    expect(res.status).toBe(400);
    expect(deps.repos.invitation.create).not.toHaveBeenCalled();
  });

  it('rejects a role outside the allow-list with 400 (privilege escalation guard)', async () => {
    const { deps, user, handlers } = setup();
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'superadmin' }
      })
    );
    expect(res.status).toBe(400);
    expect(deps.repos.invitation.create).not.toHaveBeenCalled();
  });

  it('returns 409 when the email already has a user', async () => {
    const { deps, user, handlers } = setup({
      userRepo: { findByEmail: vi.fn().mockResolvedValue(createMockUser({ id: 'existing' })) }
    });
    const res = await handlers.POST(
      makeEvent({ token: await tokenFor(deps, user), body: { email: 'a@b.com', role: 'member' } })
    );
    expect(res.status).toBe(409);
    expect(deps.repos.invitation.create).not.toHaveBeenCalled();
  });

  it('returns 409 when the email is already invited', async () => {
    const { deps, user, handlers } = setup({
      invitation: { findByEmail: vi.fn().mockResolvedValue(createMockInvitation()) }
    });
    const res = await handlers.POST(
      makeEvent({ token: await tokenFor(deps, user), body: { email: 'a@b.com', role: 'member' } })
    );
    expect(res.status).toBe(409);
    expect(deps.repos.invitation.create).not.toHaveBeenCalled();
  });

  it('creates the invitation with invitedById = caller and returns 201', async () => {
    const { deps, user, handlers } = setup();
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'New@B.com', role: 'member', sendEmail: false }
      })
    );
    expect(res.status).toBe(201);
    expect(deps.repos.invitation.create).toHaveBeenCalledWith({
      email: 'new@b.com', // normalized
      role: 'member',
      invitedById: user.id,
      // Hashed on the way in — the raw token exists only in the response below.
      tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      expiresAt: expect.any(Date)
    });
    const data = await res.json();
    expect(data.invitation).toBeDefined();
    expect(data.emailSent).toBe(false);
    // #68: without a mail transport this URL is the ONLY way the invitation
    // reaches anyone, so it has to come back even when nothing was sent.
    expect(data.inviteUrl).toContain('/auth/register?token=');
  });

  it('defaults the invitation to a 7-day life, and honours an override', async () => {
    const { deps, user, handlers } = setup();
    const before = Date.now();
    await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'ttl@b.com', role: 'member', sendEmail: false }
      })
    );
    const { expiresAt } = (deps.repos.invitation.create as Mock).mock.calls[0][0];
    const sevenDays = 7 * 24 * 60 * 60 * 1000;
    expect(expiresAt.getTime() - before).toBeGreaterThan(sevenDays - 5000);
    expect(expiresAt.getTime() - before).toBeLessThan(sevenDays + 5000);

    const short = setup({ invitationTtlMs: 60_000 });
    await short.handlers.POST(
      makeEvent({
        token: await tokenFor(short.deps, short.user),
        body: { email: 'short@b.com', role: 'member', sendEmail: false }
      })
    );
    const shortExpiry = (short.deps.repos.invitation.create as Mock).mock.calls[0][0].expiresAt;
    expect(shortExpiry.getTime() - Date.now()).toBeLessThan(61_000);
  });

  it('withholds inviteUrl when the invitation was emailed', async () => {
    // The invitee holds the token; handing the admin a second copy would put the
    // credential in a second place for nothing — and an admin could redeem it as
    // the invitee, landing a pre-verified account under `autoVerifyInvited`.
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({ email: { send } });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'mailed@b.com', role: 'member', sendEmail: true }
      })
    );

    const data = await res.json();
    expect(data.emailSent).toBe(true);
    expect(data.inviteUrl).toBeUndefined();
    expect(data.invitation.emailedAt).not.toBeNull();
  });

  it('reports the truth when the mail went out but recording it failed', async () => {
    // `markEmailed` used to sit inside the send's try/catch, so a database
    // failure after a successful send was reported as "the email failed" — the
    // response claimed emailSent: true with emailedAt set, while the row said
    // null, and a resend queue on onInvitationEmailFailed would post a SECOND
    // mail carrying the same live token.
    const send = vi.fn().mockResolvedValue(undefined);
    const onInvitationEmailFailed = vi.fn();
    const { deps, user, handlers } = setup({
      email: { send },
      hooks: { onInvitationEmailFailed },
      invitation: { markEmailed: vi.fn().mockRejectedValue(new Error('deadlock')) }
    });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'halfway@b.com', role: 'member', sendEmail: true }
      })
    );

    const data = await res.json();
    expect(send, 'the mail did go out').toHaveBeenCalledTimes(1);
    expect(data.emailSent, 'and is reported as sent').toBe(true);
    // The delivery record is what failed, so THAT is what the response reflects.
    expect(data.invitation.emailedAt, 'but the record is missing').toBeNull();
    // Not a mail failure — the resend hook must not fire and mail it twice.
    expect(onInvitationEmailFailed).not.toHaveBeenCalled();
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('refuses a TTL that cannot bound anything', () => {
    // `Infinity` produced an Invalid Date, whose getTime() is NaN, and
    // `NaN <= Date.now()` is false — every invitation lived forever, silently.
    // Fail-open on the one value that bounds the credential's life.
    for (const bad of [Number.POSITIVE_INFINITY, Number.NaN, 0, -1]) {
      expect(() => setup({ invitationTtlMs: bad }), `ttl ${bad}`).toThrow(/invitationTtlMs/);
    }
  });

  it('records emailedAt only when the mail actually went out', async () => {
    // `emailedAt` is what lets `autoVerifyInvited` skip verification, so it has
    // to mean "the mail went out", not "we tried" (#149/#68).
    const failing = vi.fn().mockRejectedValue(new Error('smtp down'));
    const { deps, user, handlers } = setup({ email: { send: failing } });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'nomail@b.com', role: 'member', sendEmail: true }
      })
    );

    expect((await res.json()).emailSent).toBe(false);
    expect(deps.repos.invitation.markEmailed).not.toHaveBeenCalled();
  });

  it('sends the invite email when sendEmail is true', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({ email: { send } });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(res.status).toBe(201);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toMatchObject({ to: 'a@b.com' });
    expect((await res.json()).emailSent).toBe(true);
  });

  it('does not send an email when sendEmail is omitted/false', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({ email: { send } });
    const res = await handlers.POST(
      makeEvent({ token: await tokenFor(deps, user), body: { email: 'a@b.com', role: 'member' } })
    );
    expect(res.status).toBe(201);
    expect(send).not.toHaveBeenCalled();
    expect((await res.json()).emailSent).toBe(false);
  });

  it('still succeeds (emailSent:false) and logs when the invite email fails', async () => {
    const send = vi.fn().mockRejectedValue(new Error('smtp down'));
    const { deps, user, handlers } = setup({ email: { send } });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    // The durable effect (the invitation row) still committed.
    expect(deps.repos.invitation.create).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(201);
    expect((await res.json()).emailSent).toBe(false);
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('refuses sendEmail: true without a transport, naming the wiring, not an outage', async () => {
    const { deps, user, handlers } = setup({ noTransport: true });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.emailSent).toBe(false);
    // The invitation is still usable — which is why this is a per-request
    // refusal and not a throw at mount.
    expect(data.inviteUrl).toContain('/auth/register?token=');
    expect(deps.logger.error).toHaveBeenCalledTimes(1);
    expect(deps.logger.error).toHaveBeenCalledWith(
      expect.stringContaining('deps.email is not configured')
    );
    // The two causes have to stay tellable apart in a log: this one is not the
    // send-failure line, and it carries no error object to attach a stack to.
    expect(deps.logger.error).not.toHaveBeenCalledWith(
      expect.stringContaining('failed to send'),
      expect.anything()
    );
  });

  it('mints a copy-link invitation without a transport and logs nothing', async () => {
    const { deps, user, handlers } = setup({ noTransport: true });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member' }
      })
    );
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.emailSent).toBe(false);
    expect(data.inviteUrl).toContain('/auth/register?token=');
    expect(deps.logger.error).not.toHaveBeenCalled();
    expect(deps.repos.invitation.markEmailed).not.toHaveBeenCalled();
  });

  it('propagates a throwing inviteEmail builder instead of masking it as a send failure', async () => {
    const { deps, user, handlers } = setup({
      email: { send: vi.fn() },
      inviteEmail: () => {
        throw new Error('builder boom');
      }
    });
    await expect(
      handlers.POST(
        makeEvent({
          token: await tokenFor(deps, user),
          body: { email: 'a@b.com', role: 'member', sendEmail: true }
        })
      )
    ).rejects.toThrow('builder boom');
    // The durable row still committed before the (programming-error) throw.
    expect(deps.repos.invitation.create).toHaveBeenCalledTimes(1);
  });

  it('propagates a failing invitation.create rather than returning a misleading 201', async () => {
    const { deps, user, handlers } = setup({
      invitation: { create: vi.fn().mockRejectedValue(new Error('unique violation')) }
    });
    await expect(
      handlers.POST(
        makeEvent({ token: await tokenFor(deps, user), body: { email: 'a@b.com', role: 'member' } })
      )
    ).rejects.toThrow('unique violation');
  });

  it('reports a send failure to the onInvitationEmailFailed hook', async () => {
    const onInvitationEmailFailed = vi.fn().mockResolvedValue(undefined);
    const send = vi.fn().mockRejectedValue(new Error('smtp down'));
    const { deps, user, handlers } = setup({ email: { send }, hooks: { onInvitationEmailFailed } });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(res.status).toBe(201);
    expect(onInvitationEmailFailed).toHaveBeenCalledWith('a@b.com', expect.any(Error));
  });

  it('survives a throwing onInvitationEmailFailed hook (still 201)', async () => {
    const { deps, user, handlers } = setup({
      email: { send: vi.fn().mockRejectedValue(new Error('smtp down')) },
      hooks: { onInvitationEmailFailed: vi.fn().mockRejectedValue(new Error('hook boom')) }
    });
    const res = await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(res.status).toBe(201);
    expect((await res.json()).emailSent).toBe(false);
  });

  it('uses a custom inviteEmail builder when provided', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({
      email: { send },
      inviteEmail: ({ url }) => ({ subject: 'Custom invite', html: `<a href="${url}">join</a>` })
    });
    await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(send.mock.calls[0][0]).toMatchObject({ subject: 'Custom invite' });
  });

  it('threads config.email.from into the invite email (Issue #17)', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({ email: { send }, from: 'Acme <invite@acme.test>' });
    await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(send.mock.calls[0][0].from).toBe('Acme <invite@acme.test>');
    // The builder also receives `from` so a custom template can reuse it.
  });

  it('lets a custom inviteEmail builder override config.email.from', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({
      email: { send },
      from: 'Acme <invite@acme.test>',
      inviteEmail: ({ url, from }) => ({
        subject: 'Custom',
        html: `<a href="${url}">join</a> (default from: ${from})`,
        from: 'Override <noreply@acme.test>'
      })
    });
    await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'a@b.com', role: 'member', sendEmail: true }
      })
    );
    expect(send.mock.calls[0][0].from).toBe('Override <noreply@acme.test>');
    // The default `from` was passed into the builder ctx.
    expect(send.mock.calls[0][0].html).toContain('Acme <invite@acme.test>');
  });

  it('builds the register link with the invitee email prefilled (?email=)', async () => {
    const send = vi.fn().mockResolvedValue(undefined);
    const { deps, user, handlers } = setup({ email: { send } });
    await handlers.POST(
      makeEvent({
        token: await tokenFor(deps, user),
        body: { email: 'Invitee@B.com', role: 'member', sendEmail: true }
      })
    );
    // Default template links to /auth/register?email=<normalized invitee>, the
    // param RegisterPage prefills from (Issue #14).
    // The link now leads with the one-time token — that IS the credential —
    // and keeps the email param RegisterPage prefills from (Issue #14). The
    // separator is `&amp;` because the template escapes for HTML.
    const html = send.mock.calls[0][0].html;
    expect(html).toMatch(/\/auth\/register\?token=[0-9a-f]+&(amp;)?email=invitee%40b\.com/);
  });
});

describe('createInvitationHandlers — inviting an address a second time', () => {
  const EMAIL = 'invitee@b.com';

  /** The real handlers over the in-memory adapter, with an admin who is signed in. */
  async function world() {
    const deps = createMockAuthDeps();
    deps.repos = createInMemoryRepos();
    const admin = await deps.repos.user.create({
      email: 'admin@b.com',
      name: 'Admin',
      passwordHash: 'x',
      role: 'admin'
    });
    const token = await createSessionToken(
      { userId: admin.id, email: admin.email, role: admin.role, tokenVersion: 0 },
      deps.config.jwt
    );
    const invitations = createInvitationHandlers(deps, { authorize: () => true, roles: ROLES });
    const register = createRegisterHandler(deps);
    return {
      repos: deps.repos,
      invite: () =>
        invitations.POST(
          makeEvent({ token, body: { email: EMAIL, role: 'member' } })
        ) as Promise<Response>,
      register: async (inviteUrl: string) =>
        register.POST(
          makeEvent({
            body: {
              email: EMAIL,
              name: 'Invitee',
              password: 'Str0ng-enough!',
              token: new URL(inviteUrl).searchParams.get('token')
            }
          })
        ) as Promise<Response>
    };
  }

  /** {@link world} after somebody was invited and has registered. */
  async function worldWithRegistered() {
    const w = await world();
    const { inviteUrl } = await (await w.invite()).json();
    expect((await w.register(inviteUrl)).status).toBe(201);
    const user = await w.repos.user.findByEmail(EMAIL);
    if (!user) throw new Error('registration left no account');
    return { ...w, user, inviteUrl: inviteUrl as string };
  }

  it('refuses while the account from the first invitation has the address', async () => {
    const w = await worldWithRegistered();
    const before = await w.repos.invitation.list();

    const res = await w.invite();

    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('email_taken');
    expect(await w.repos.invitation.list()).toEqual(before);
  });

  it.each([
    {
      name: 'was deleted',
      leave: (repos: AuthDeps['repos'], id: string) => repos.user.delete(id)
    },
    {
      name: 'has another address now',
      leave: async (repos: AuthDeps['repos'], id: string) => {
        await repos.user.setEmailChangeToken(id, 'new@b.com', 'h', new Date(Date.now() + 60_000));
        await repos.user.consumeEmailChangeToken('h');
      }
    }
  ])('replaces a used invitation once its account $name', async ({ leave }) => {
    const w = await worldWithRegistered();
    await leave(w.repos, w.user.id);
    expect(await w.repos.user.findByEmail(EMAIL)).toBeNull();

    const res = await w.invite();

    expect(res.status).toBe(201);
    const { inviteUrl } = await res.json();
    const rows = await w.repos.invitation.list();
    expect(rows.map(({ email, usedAt }) => ({ email, usedAt }))).toEqual([
      { email: EMAIL, usedAt: null }
    ]);
    // The spent link stays spent, and the new one works.
    expect((await w.register(w.inviteUrl)).status).toBe(403);
    expect((await w.register(inviteUrl)).status).toBe(201);
  });

  it('keeps an unused invitation in the way, expired or not', async () => {
    for (const expiresAt of [new Date(Date.now() + 60_000), new Date(Date.now() - 60_000)]) {
      const w = await world();
      const { id } = await w.repos.invitation.create({
        email: EMAIL,
        role: 'member',
        invitedById: 'admin',
        tokenHash: 'h',
        expiresAt
      });

      const res = await w.invite();

      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('email_invited');
      expect((await w.repos.invitation.list()).map((i) => i.id)).toEqual([id]);
    }
  });

  it('sees the account of a registration that finishes between its two lookups', async () => {
    const w = await world();
    const { inviteUrl } = await (await w.invite()).json();
    // Whichever lookup comes first, the registration completes right before the second.
    let lookups = 0;
    for (const repo of [w.repos.user, w.repos.invitation]) {
      const find = repo.findByEmail.bind(repo) as (email: string) => Promise<never>;
      repo.findByEmail = async (email: string) => {
        if (email === EMAIL && ++lookups === 2) await w.register(inviteUrl);
        return find(email);
      };
    }

    const res = await w.invite();

    expect((await res.json()).code).toBe('email_taken');
    const rows = await w.repos.invitation.list();
    expect(rows).toHaveLength(1);
    expect(rows[0].usedAt).not.toBeNull();
  });

  it('leaves one invitation when two admins replace the used one at once', async () => {
    const w = await worldWithRegistered();
    await w.repos.user.delete(w.user.id);

    const results = await Promise.allSettled([w.invite(), w.invite()]);

    const created = results.filter((r) => r.status === 'fulfilled' && r.value.status === 201);
    expect(created).toHaveLength(1);
    expect(await w.repos.invitation.list()).toHaveLength(1);
  });
});

describe('createInvitationHandlers — DELETE', () => {
  it('returns 400 without an id param', async () => {
    const { deps, user, handlers } = setup();
    const res = await handlers.DELETE(
      makeEvent({ token: await tokenFor(deps, user), method: 'DELETE' })
    );
    expect(res.status).toBe(400);
    expect(deps.repos.invitation.delete).not.toHaveBeenCalled();
  });

  it('deletes by id for an admin', async () => {
    const { deps, user, handlers } = setup();
    const res = await handlers.DELETE(
      makeEvent({ token: await tokenFor(deps, user), method: 'DELETE', params: { id: 'inv-7' } })
    );
    expect(res.status).toBe(200);
    expect(deps.repos.invitation.delete).toHaveBeenCalledWith('inv-7');
  });

  it('returns 403 for a non-admin', async () => {
    const { deps, user, handlers } = setup({ user: { role: 'member' } });
    const res = await handlers.DELETE(
      makeEvent({ token: await tokenFor(deps, user), method: 'DELETE', params: { id: 'inv-7' } })
    );
    expect(res.status).toBe(403);
    expect(deps.repos.invitation.delete).not.toHaveBeenCalled();
  });
});
