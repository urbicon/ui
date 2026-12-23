import type { Cookies } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import type { AuthConfig, RefreshTokenConfig } from '../types.js';
import { createInMemoryRefreshTokenRepository, createInMemoryStore } from './adapters/in-memory.js';
import type { FullAuthUser, RefreshTokenRepository } from './adapters/types.js';
import { hashToken } from './auth.js';
import { parseDurationSeconds } from './duration.js';
import {
  clearRefreshCookie,
  issueRefreshToken,
  type RotateOutcome,
  readRefreshCookie,
  resolveJwtConfig,
  revokeAllSessions,
  revokeRefreshFromCookie,
  rotateRefreshToken,
  setRefreshCookie
} from './refresh-token.js';

function makeUser(overrides?: Partial<FullAuthUser>): FullAuthUser {
  return {
    id: 'user-1',
    email: 'test@test.com',
    name: 'Test',
    role: 'user',
    emailVerified: true,
    totpEnabled: false,
    passwordHash: 'hash',
    tokenVersion: 0,
    failedLoginAttempts: 0,
    lockedUntil: null,
    lastFailedLogin: null,
    verificationToken: null,
    verificationTokenExpires: null,
    passwordResetToken: null,
    passwordResetTokenExpires: null,
    pendingEmail: null,
    emailChangeToken: null,
    emailChangeTokenExpires: null,
    totpSecret: null,
    totpConfirmedAt: null,
    ...overrides
  };
}

function makeCookies(initial: Record<string, string> = {}): Cookies {
  const store = new Map(Object.entries(initial));
  return {
    get: (name: string) => store.get(name) ?? undefined,
    set: (name: string, value: string) => {
      store.set(name, value);
    },
    delete: (name: string) => {
      store.delete(name);
    },
    getAll: () => [],
    serialize: () => ''
  } as unknown as Cookies;
}

const config: RefreshTokenConfig = {
  accessTokenTtl: '15m',
  refreshTokenTtl: '30d'
};

describe('parseDurationSeconds', () => {
  it('parses seconds/minutes/hours/days', () => {
    expect(parseDurationSeconds('30s')).toBe(30);
    expect(parseDurationSeconds('15m')).toBe(15 * 60);
    expect(parseDurationSeconds('2h')).toBe(2 * 3600);
    expect(parseDurationSeconds('7d')).toBe(7 * 86400);
  });

  it('throws on invalid format', () => {
    expect(() => parseDurationSeconds('15x')).toThrow();
    expect(() => parseDurationSeconds('abc')).toThrow();
    expect(() => parseDurationSeconds('')).toThrow();
  });
});

describe('resolveJwtConfig', () => {
  it('returns the JWT config unchanged when refresh-token rotation is disabled', () => {
    const auth: AuthConfig = { appUrl: 'https://app.test', jwt: { secret: 's', expiresIn: '7d' } };
    expect(resolveJwtConfig(auth)).toEqual(auth.jwt);
  });

  it('shortens the access-token TTL to accessTokenTtl when refresh rotation is enabled', () => {
    const auth: AuthConfig = {
      appUrl: 'https://app.test',
      jwt: { secret: 's' },
      refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' }
    };
    expect(resolveJwtConfig(auth).expiresIn).toBe('15m');
  });

  it('honours explicit jwt.expiresIn even when refresh rotation is on', () => {
    const auth: AuthConfig = {
      appUrl: 'https://app.test',
      jwt: { secret: 's', expiresIn: '5m' },
      refreshToken: { accessTokenTtl: '15m' }
    };
    expect(resolveJwtConfig(auth).expiresIn).toBe('5m');
  });

  it('defaults accessTokenTtl to 15m when not specified', () => {
    const auth: AuthConfig = { appUrl: 'https://app.test', jwt: { secret: 's' }, refreshToken: {} };
    expect(resolveJwtConfig(auth).expiresIn).toBe('15m');
  });
});

describe('issueRefreshToken', () => {
  it('returns a raw token whose hash matches the stored record', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token, record } = await issueRefreshToken(repo, 'user-1', config);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(record.tokenHash).toBe(hashToken(token));
    expect(record.userId).toBe('user-1');
  });

  it('sets expiresAt based on refreshTokenTtl', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const before = Date.now();
    const { record } = await issueRefreshToken(repo, 'user-1', { refreshTokenTtl: '1h' });
    const delta = record.expiresAt.getTime() - before;
    expect(delta).toBeGreaterThanOrEqual(3600 * 1000 - 50);
    expect(delta).toBeLessThanOrEqual(3600 * 1000 + 50);
  });

  it('creates a fresh family on every call', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const a = await issueRefreshToken(repo, 'user-1', config);
    const b = await issueRefreshToken(repo, 'user-1', config);
    expect(a.record.family).not.toBe(b.record.family);
  });
});

describe('rotateRefreshToken', () => {
  const findUser = async (id: string) => (id === 'user-1' ? makeUser() : null);

  it('returns not_found when the token is unknown', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const outcome = await rotateRefreshToken(repo, 'not-a-token', findUser, config);
    expect(outcome.kind).toBe('not_found');
  });

  it('rotates a valid token and revokes the predecessor with replacedById', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token, record: original } = await issueRefreshToken(repo, 'user-1', config);

    const outcome = await rotateRefreshToken(repo, token, findUser, config);
    expect(outcome.kind).toBe('rotated');
    if (outcome.kind !== 'rotated') return;

    expect(outcome.token).not.toBe(token);
    expect(outcome.record.family).toBe(original.family);

    const afterRevoke = await repo.findByHash(hashToken(token));
    expect(afterRevoke?.revokedAt).toBeInstanceOf(Date);
    expect(afterRevoke?.replacedById).toBe(outcome.record.id);
  });

  it('detects reuse of a rotated token outside the grace window and revokes the whole family', async () => {
    // Fake timers to age the revoke past the grace window: repo reads return
    // detached copies, so mutating a returned record no longer reaches the
    // store — the clock itself has to move.
    vi.useFakeTimers();
    try {
      const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      const { token: t1 } = await issueRefreshToken(repo, 'user-1', config);
      const first = await rotateRefreshToken(repo, t1, findUser, config);
      expect(first.kind).toBe('rotated');

      vi.advanceTimersByTime(11_000); // grace window is 10s

      const reuse = await rotateRefreshToken(repo, t1, findUser, config);
      expect(reuse.kind).toBe('reused');

      // The successor that was valid a moment ago must now also be revoked
      if (first.kind === 'rotated') {
        const successor = await repo.findByHash(hashToken(first.token));
        expect(successor?.revokedAt).toBeInstanceOf(Date);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats a replay inside the grace window as a concurrent-rotation race, not reuse', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token: t1 } = await issueRefreshToken(repo, 'user-1', config);
    const first = await rotateRefreshToken(repo, t1, findUser, config);
    expect(first.kind).toBe('rotated');

    // Immediately replay (within grace window) — the loser of a concurrent
    // rotation. Must NOT revoke the family; the successor stays live.
    const race = await rotateRefreshToken(repo, t1, findUser, config);
    expect(race.kind).toBe('race_ok');

    if (first.kind === 'rotated') {
      const successor = await repo.findByHash(hashToken(first.token));
      expect(successor?.revokedAt).toBeNull();
    }
  });

  // The grace exists for two tabs rotating the same *living* family. A family
  // killed after the rotation (theft response, "sign out everywhere") keeps the
  // predecessor's rotation stamp and successor pointer — `revokeFamily` and
  // `revokeAllForUser` only touch live rows — so the stamp alone reads exactly
  // like a lost race.
  it.each([
    {
      label: 'revokeFamily',
      kill: (repo: RefreshTokenRepository, family: string) => repo.revokeFamily(family)
    },
    {
      label: 'revokeAllForUser',
      kill: (repo: RefreshTokenRepository) => repo.revokeAllForUser('user-1')
    }
  ])('refuses a replay inside the grace window once $label killed the family', async ({ kill }) => {
    vi.useFakeTimers();
    try {
      const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      const { token: t1, record } = await issueRefreshToken(repo, 'user-1', config);
      expect((await rotateRefreshToken(repo, t1, findUser, config)).kind).toBe('rotated');
      await kill(repo, record.family);

      vi.advanceTimersByTime(1_000); // well inside the 10 s grace
      expect((await rotateRefreshToken(repo, t1, findUser, config)).kind).toBe('reused');

      // Control: past the window the answer was never in doubt.
      vi.advanceTimersByTime(10_000);
      expect((await rotateRefreshToken(repo, t1, findUser, config)).kind).toBe('reused');
    } finally {
      vi.useRealTimers();
    }
  });

  it('reports a live token whose family is killed mid-rotation as revoked, not as a race', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token: t1, record } = await issueRefreshToken(repo, 'user-1', config);
    // The kill lands between the read and the CAS revoke — `findUser` is the
    // await in between — so the CAS fails exactly as it would to a real loser.
    const killingFindUser = async (id: string) => {
      await repo.revokeFamily(record.family);
      return findUser(id);
    };

    const outcome = await rotateRefreshToken(repo, t1, killingFindUser, config);
    expect(outcome.kind).toBe('revoked');
    expect(await repo.listActiveByUser('user-1'), 'no orphan successor survives').toEqual([]);
  });

  it.each([
    { rotations: 20, kind: 'race_ok', after: 'nothing' },
    { rotations: 21, kind: 'superseded', after: 'nothing' },
    // The last row the walk reaches is spent and names no successor.
    { rotations: 20, kind: 'reused', after: 'revokeAllForUser' }
  ])(
    'follows a spent token through $rotations rotations, then $after: $kind',
    async ({ rotations, kind, after }) => {
      const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      const first = await issueRefreshToken(repo, 'user-1', config);
      let token = first.token;
      for (let i = 0; i < rotations; i++) {
        const next = await rotateRefreshToken(repo, token, findUser, config);
        if (next.kind !== 'rotated') throw new Error(next.kind);
        token = next.token;
      }
      const revoked = after === 'revokeAllForUser';
      if (revoked) await repo.revokeAllForUser('user-1');

      expect((await rotateRefreshToken(repo, first.token, findUser, config)).kind).toBe(kind);
      expect(await repo.listActiveByUser('user-1')).toHaveLength(revoked ? 0 : 1);
    }
  );

  describe.each([
    { adapter: 'with findById', chain: true },
    { adapter: 'without findById', chain: false }
  ])('a session rotated twice inside the grace window, $adapter', ({ chain }) => {
    async function rotatedTwice() {
      const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      if (!chain) repo.findById = undefined;
      const rotate = (token: string) => rotateRefreshToken(repo, token, findUser, config);
      const first = await issueRefreshToken(repo, 'user-1', config);
      const second = await rotate(first.token);
      if (second.kind !== 'rotated') throw new Error(second.kind);
      return { repo, rotate, first, second };
    }

    it('survives a late request with its first token', async () => {
      const { repo, rotate, first, second } = await rotatedTwice();
      const third = await rotate(second.token);
      if (third.kind !== 'rotated') throw new Error(third.kind);

      // Several tabs calling the refresh endpoint: this answer was slow.
      expect((await rotate(first.token)).kind).toBe(chain ? 'race_ok' : 'superseded');

      expect((await repo.listActiveByUser('user-1')).map((t) => t.id)).toEqual([third.record.id]);
      expect((await rotate(third.token)).kind).toBe('rotated');
    });

    it('survives two rotations overtaking a third request with the same token', async () => {
      const { repo, rotate, second } = await rotatedTwice();
      let third: RotateOutcome | undefined;
      const late = await rotateRefreshToken(
        repo,
        second.token,
        async (id) => {
          third = await rotate(second.token);
          if (third.kind !== 'rotated') throw new Error(third.kind);
          third = await rotate(third.token);
          return findUser(id);
        },
        config
      );
      if (third?.kind !== 'rotated') throw new Error(third?.kind);

      expect(late.kind).toBe(chain ? 'race_ok' : 'superseded');
      expect((await repo.listActiveByUser('user-1')).map((t) => t.id)).toEqual([third.record.id]);
    });

    // A rotation that read its token before the kill stores its successor
    // after it, and takes it back once it finds the token spent.
    it('stays killed while a rotation is still taking back its successor', async () => {
      const { repo, rotate, first, second } = await rotatedTwice();
      const leftover = holdCreate(repo);
      const overtaken = rotateRefreshToken(repo, second.token, killThenFindUser(repo), config);
      await leftover.stored;
      expect(await repo.listActiveByUser('user-1'), 'the leftover is listed').toHaveLength(1);

      expect((await rotate(first.token)).kind).toBe(chain ? 'reused' : 'superseded');

      leftover.release();
      expect((await overtaken).kind).toBe('revoked');
      expect(await repo.listActiveByUser('user-1')).toEqual([]);
    });

    it('stays killed for two late rotations of its last token', async () => {
      const { repo, second } = await rotatedTwice();
      const leftover = holdCreate(repo);
      // Both read the token while it was live; the kill lands after the reads.
      const slow = rotateRefreshToken(repo, second.token, killThenFindUser(repo), config);
      const beside = rotateRefreshToken(
        repo,
        second.token,
        async (id) => {
          await leftover.stored;
          return findUser(id);
        },
        config
      );

      expect((await beside).kind).toBe('revoked');

      leftover.release();
      expect((await slow).kind).toBe('revoked');
      expect(await repo.listActiveByUser('user-1')).toEqual([]);
    });

    const killThenFindUser = (repo: RefreshTokenRepository) => async (id: string) => {
      await repo.revokeAllForUser('user-1');
      return findUser(id);
    };

    /** Hold the next rotation between storing its successor and spending its token. */
    function holdCreate(repo: RefreshTokenRepository) {
      const stored = Promise.withResolvers<void>();
      const goOn = Promise.withResolvers<void>();
      const create = repo.create.bind(repo);
      vi.spyOn(repo, 'create').mockImplementationOnce(async (data) => {
        const record = await create(data);
        stored.resolve();
        await goOn.promise;
        return record;
      });
      return { stored: stored.promise, release: goOn.resolve };
    }
  });

  it('returns expired for tokens past their expiresAt', async () => {
    // Fake timers instead of sleeping (reads are detached copies — revising
    // the returned record's expiresAt would not reach the store).
    vi.useFakeTimers();
    try {
      const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      const { token } = await issueRefreshToken(repo, 'user-1', { refreshTokenTtl: '1s' });
      vi.advanceTimersByTime(2000);

      const outcome = await rotateRefreshToken(repo, token, findUser, config);
      expect(outcome.kind).toBe('expired');
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns revoked when the user has been deleted', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token } = await issueRefreshToken(repo, 'user-1', config);
    const outcome = await rotateRefreshToken(repo, token, async () => null, config);
    expect(outcome.kind).toBe('revoked');
  });

  // Root finding D.1: before the CAS-revoke, two concurrent first-rotations of
  // the same token both read it as live, both created a successor, and both
  // revoked the predecessor as a no-op → the family ended up with two live
  // tokens, silently defeating reuse-detection. JS is single-threaded, but the
  // awaits inside rotateRefreshToken interleave the two calls, so Promise.all
  // reproduces the race deterministically.
  it('serializes two concurrent rotations of the same token to exactly one winner', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token: t1 } = await issueRefreshToken(repo, 'user-1', config);

    const [a, b] = await Promise.all([
      rotateRefreshToken(repo, t1, findUser, config),
      rotateRefreshToken(repo, t1, findUser, config)
    ]);

    // Exactly one winner; the loser is a benign race, never a second 'rotated'.
    expect([a.kind, b.kind].sort()).toEqual(['race_ok', 'rotated']);

    // The predecessor is revoked, and the single winner's successor is live.
    const predecessor = await repo.findByHash(hashToken(t1));
    expect(predecessor?.revokedAt).toBeInstanceOf(Date);

    const winner = a.kind === 'rotated' ? a : b.kind === 'rotated' ? b : null;
    expect(winner).not.toBeNull();
    if (winner?.kind === 'rotated') {
      const successor = await repo.findByHash(hashToken(winner.token));
      expect(successor?.revokedAt).toBeNull();
      // And the winner's token must itself still rotate — proving it is the one
      // live token, not a zombie sibling.
      const next = await rotateRefreshToken(repo, winner.token, findUser, config);
      expect(next.kind).toBe('rotated');
    }
  });

  it('keeps exactly one winner under a 5-way concurrent rotation burst', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token: t1 } = await issueRefreshToken(repo, 'user-1', config);

    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () => rotateRefreshToken(repo, t1, findUser, config))
    );

    const rotated = outcomes.filter((o) => o.kind === 'rotated');
    expect(rotated).toHaveLength(1);
    // Everyone else loses gracefully as a race, never as a family-burning reuse.
    expect(outcomes.every((o) => o.kind === 'rotated' || o.kind === 'race_ok')).toBe(true);
  });
});

describe('cookie helpers', () => {
  it('setRefreshCookie / readRefreshCookie / clearRefreshCookie round-trip', () => {
    const cookies = makeCookies();
    setRefreshCookie(cookies, 'abc', config);
    expect(readRefreshCookie(cookies, config)).toBe('abc');
    clearRefreshCookie(cookies, config);
    expect(readRefreshCookie(cookies, config)).toBe(null);
  });

  it('honours a custom cookieName', () => {
    const cfg = { ...config, cookieName: 'my_refresh' };
    const cookies = makeCookies();
    setRefreshCookie(cookies, 'abc', cfg);
    expect(readRefreshCookie(cookies, cfg)).toBe('abc');
    expect(readRefreshCookie(cookies, config)).toBe(null);
  });
});

describe('revokeRefreshFromCookie', () => {
  it('revokes the token sitting in the cookie', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token } = await issueRefreshToken(repo, 'user-1', config);
    const cookies = makeCookies();
    setRefreshCookie(cookies, token, config);

    await revokeRefreshFromCookie(cookies, repo, config);

    const record = await repo.findByHash(hashToken(token));
    expect(record?.revokedAt).toBeInstanceOf(Date);
  });

  it('is a no-op when the cookie is missing', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const cookies = makeCookies();
    await expect(revokeRefreshFromCookie(cookies, repo, config)).resolves.toBeUndefined();
  });

  it('revokes the whole family when the cookie carries an already-revoked token (replay)', async () => {
    // Logout presenting a stolen+replayed token is the same threat model as
    // rotation replay — burn the whole family so the attacker is locked out.
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token, record } = await issueRefreshToken(repo, 'user-1', config);
    // A same-family sibling (a rotation successor), created through the
    // contract API — reads/creates return detached copies, so reassigning a
    // returned record's family would not reach the store.
    const siblingHash = hashToken('sibling-token');
    await repo.create({
      userId: 'user-1',
      tokenHash: siblingHash,
      family: record.family,
      expiresAt: new Date(Date.now() + 60_000)
    });
    await repo.revoke(record.id);

    const cookies = makeCookies();
    setRefreshCookie(cookies, token, config);
    await revokeRefreshFromCookie(cookies, repo, config);

    const sibling = await repo.findByHash(siblingHash);
    expect(sibling?.revokedAt).toBeInstanceOf(Date);
  });

  it('ends the session when a parallel request rotates the token first', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token } = await issueRefreshToken(repo, 'user-1', config);
    const cookies = makeCookies();
    setRefreshCookie(cookies, token, config);
    // Another tab's request rotates between the read and the revoke below.
    const findByHash = repo.findByHash.bind(repo);
    vi.spyOn(repo, 'findByHash').mockImplementationOnce(async (hash) => {
      const record = await findByHash(hash);
      const outcome = await rotateRefreshToken(repo, token, async () => makeUser(), config);
      expect(outcome.kind).toBe('rotated');
      return record;
    });

    await revokeRefreshFromCookie(cookies, repo, config);

    expect(await repo.listActiveByUser('user-1')).toEqual([]);
  });

  it('leaves the other sessions of the account alone', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token } = await issueRefreshToken(repo, 'user-1', config);
    const { record: elsewhere } = await issueRefreshToken(repo, 'user-1', config);
    const cookies = makeCookies();
    setRefreshCookie(cookies, token, config);

    await revokeRefreshFromCookie(cookies, repo, config);

    const live = await repo.listActiveByUser('user-1');
    expect(live.map((t) => t.family)).toEqual([elsewhere.family]);
  });
});

describe('revokeAllSessions', () => {
  async function twoSessions() {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    await issueRefreshToken(repo, 'user-1', config);
    await issueRefreshToken(repo, 'user-1', config);
    return repo;
  }
  const dbDown = async () => {
    throw new Error('db down');
  };

  it.each(['revokeAllForUser', 'revoke'] as const)(
    'reaches every token although one %s fails, and reports the failure',
    async (method) => {
      const repo = await twoSessions();
      // Without the statement that covers them all, every token is revoked singly.
      if (method === 'revoke') repo.revokeAllForUser = async () => {};
      vi.spyOn(repo, method).mockImplementationOnce(dbDown);

      await expect(revokeAllSessions(repo, 'user-1')).rejects.toThrow('db down');

      expect(await repo.listActiveByUser('user-1')).toEqual([]);
    }
  );

  it('gives up after two rounds in which every revoke fails', async () => {
    const repo = await twoSessions();
    repo.revokeAllForUser = dbDown;
    const revoke = vi.spyOn(repo, 'revoke').mockImplementation(dbDown);

    await expect(revokeAllSessions(repo, 'user-1')).rejects.toThrow('db down');

    expect(revoke, 'two sessions, two rounds').toHaveBeenCalledTimes(4);
  });

  it('goes on past a failed round as long as the next one gets through', async () => {
    const repo = await twoSessions();
    repo.revokeAllForUser = dbDown;
    vi.spyOn(repo, 'revoke').mockImplementationOnce(dbDown).mockImplementationOnce(dbDown);

    await expect(revokeAllSessions(repo, 'user-1')).rejects.toThrow('db down');

    expect(await repo.listActiveByUser('user-1')).toEqual([]);
  });

  it('says when the listing never empties', async () => {
    const repo = await twoSessions();
    const listed = await repo.listActiveByUser('user-1');
    repo.listActiveByUser = async () => listed;
    await expect(revokeAllSessions(repo, 'user-1')).rejects.toThrow(/still listed as live/);
  });
});

describe('InMemoryRefreshTokenRepository', () => {
  it('revokeAllForUser revokes every non-revoked token for the user', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token: aliceA } = await issueRefreshToken(repo, 'user-1', config);
    const { token: aliceB } = await issueRefreshToken(repo, 'user-1', config);
    const { token: bob } = await issueRefreshToken(repo, 'user-2', config);

    await repo.revokeAllForUser('user-1');

    const aliceARecord = await repo.findByHash(hashToken(aliceA));
    const aliceBRecord = await repo.findByHash(hashToken(aliceB));
    const bobRecord = await repo.findByHash(hashToken(bob));

    expect(aliceARecord?.revokedAt).toBeInstanceOf(Date);
    expect(aliceBRecord?.revokedAt).toBeInstanceOf(Date);
    expect(bobRecord?.revokedAt).toBeNull();
  });

  it('deleteExpired removes only expired rows and returns the count', async () => {
    const repo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { record: fresh } = await issueRefreshToken(repo, 'user-1', config);
    // Create the stale row through the contract API with a past expiry —
    // reads are detached copies, so backdating a returned record would not
    // reach the store.
    const staleHash = hashToken('stale-token');
    await repo.create({
      userId: 'user-1',
      tokenHash: staleHash,
      family: 'fam-stale',
      expiresAt: new Date(Date.now() - 1000)
    });

    const deleted = await repo.deleteExpired();
    expect(deleted).toBe(1);
    expect(await repo.findByHash(fresh.tokenHash)).not.toBeNull();
    expect(await repo.findByHash(staleHash)).toBeNull();
  });
});
