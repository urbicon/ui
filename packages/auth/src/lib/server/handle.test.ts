import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { type RequestEvent, redirect } from '@sveltejs/kit';
import { type Handle, sequence } from '@sveltejs/kit/hooks';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_CSRF_COOKIE_NAME } from '../csrf-constants.js';
import { sanitizeRedirect } from '../redirect.js';
import type { AuthConfig, AuthUser } from '../types.js';
import { createInMemoryRefreshTokenRepository, createInMemoryStore } from './adapters/in-memory.js';
import type { Repositories, UserRepository } from './adapters/types.js';
import { hashToken } from './auth.js';
import {
  type AuthHandleOptions,
  createAuthHandle,
  DEFAULT_PUBLIC_ROUTES,
  type PublicRoute
} from './handle.js';
import { createSessionToken } from './jwt.js';
import { issueRefreshToken } from './refresh-token.js';
import { applySecurityHeaders } from './security-headers.js';
import {
  createBrowserJar,
  createKitRuntime,
  createMockCookies,
  createMockInvitationRepository,
  createMockUser,
  createMockUserRepository
} from './test-utils.js';

type MockEvent = ReturnType<typeof createMockEvent>;
// Bridge the mock to a RequestEvent-compatible shape without resorting to
// `as any`; SvelteKit's RequestEvent is generic and bringing the full surface
// into every test would be noise.
const asEvent = (e: MockEvent) => e as unknown as RequestEvent;

/** A browser in front of the handle — see `createBrowserJar` for the two rules it applies. */
const createJar = (initial: Record<string, string>) =>
  createBrowserJar(
    initial,
    (
      cookies,
      options: Parameters<typeof createMockEvent>[0],
      respond?: () => Promise<Response>
    ) => {
      const event = createMockEvent({ ...options, cookies });
      return { event, store: event._cookieStore, written: event._written, respond };
    }
  );

const config: AuthConfig = {
  appUrl: 'https://app.test',
  jwt: { secret: 'test-secret', expiresIn: '1h' }
};

function createMockRepos(overrides: Partial<UserRepository> = {}): Repositories {
  return {
    user: createMockUserRepository({
      findById: vi.fn().mockResolvedValue(createMockUser()),
      ...overrides
    }),
    invitation: createMockInvitationRepository()
  };
}

function createMockEvent(options: {
  path: string;
  method?: string;
  origin?: string;
  /** Every cookie the request carries, by name — what {@link createJar} passes. */
  cookies?: Record<string, string>;
  sessionCookie?: string;
  refreshCookie?: string;
  refreshCookieName?: string;
  isRemoteRequest?: boolean;
  headers?: Record<string, string>;
  /** The route SvelteKit resolved; defaults to the path, `null` is "no route matched". */
  routeId?: string | null;
}) {
  const headers = new Headers(options.headers);
  if (options.origin) headers.set('origin', options.origin);

  const cookieStore = new Map<string, string>(Object.entries(options.cookies ?? {}));
  if (options.sessionCookie) cookieStore.set('session', options.sessionCookie);
  if (options.refreshCookie) {
    cookieStore.set(options.refreshCookieName ?? 'refresh', options.refreshCookie);
  }

  const url = new URL(`http://localhost:3000${options.path}`);
  const written = new Set<string>();
  return {
    request: new Request(url, { method: options.method ?? 'GET', headers }),
    url,
    cookies: createMockCookies(cookieStore, url, { written }),
    _cookieStore: cookieStore,
    _written: written,
    locals: {} as Record<string, unknown>,
    params: {},
    route: { id: options.routeId === undefined ? options.path : options.routeId },
    isDataRequest: false,
    isSubRequest: false,
    isRemoteRequest: options.isRemoteRequest ?? false,
    getClientAddress: () => '127.0.0.1',
    platform: undefined
  };
}

describe('createAuthHandle', () => {
  it('should reject POST without origin header (CSRF)', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({ path: '/api/data', method: 'POST' });
    const resolve = vi.fn();

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(403);
    expect((await response.json()).code, 'unified error shape on the CSRF gate').toBe(
      'csrf_failed'
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it('should allow GET requests to public routes without session', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({ path: '/auth/login' });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    await handle({ event: asEvent(event), resolve });
    expect(resolve).toHaveBeenCalled();
  });

  describe('publicRoutes', () => {
    /** Drive a handle with an unauthenticated request; report what the guard did. */
    const drive = async (
      handle: Handle,
      path: string,
      method?: string,
      routeId?: string | null
    ) => {
      const resolve = vi.fn().mockResolvedValue(new Response('OK'));
      const event = createMockEvent({
        path,
        method,
        origin: method && method !== 'GET' ? 'http://localhost:3000' : undefined,
        routeId
      });
      try {
        const response = await handle({ event: asEvent(event), resolve });
        return resolve.mock.calls.length > 0 ? 'passed-through' : `status-${response.status}`;
      } catch (e) {
        return `redirect-${(e as { status?: number }).status}`;
      }
    };

    const unauthenticated = async (options: {
      publicRoutes?: AuthHandleOptions['publicRoutes'];
      path: string;
      method?: string;
    }) =>
      drive(
        createAuthHandle({
          config,
          repos: createMockRepos(),
          ...(options.publicRoutes ? { publicRoutes: options.publicRoutes } : {})
        }),
        options.path,
        options.method
      );

    it('exempts every DEFAULT_PUBLIC_ROUTES entry when the option is omitted', async () => {
      for (const route of DEFAULT_PUBLIC_ROUTES) {
        expect(await unauthenticated({ path: route }), route).toBe('passed-through');
      }
      // Positive control: a route outside the list is still guarded, so the
      // loop above is not passing because the guard is off.
      expect(await unauthenticated({ path: '/dashboard' })).toBe('redirect-302');
    });

    it('replaces the defaults rather than extending them — an override locks out login', async () => {
      expect(await unauthenticated({ publicRoutes: ['/pricing'], path: '/pricing' })).toBe(
        'passed-through'
      );
      // The half that hurts: '/api/auth/' was in the list the override
      // dropped, so the app's own sign-in endpoint is now guarded.
      expect(
        await unauthenticated({
          publicRoutes: ['/pricing'],
          path: '/api/auth/login',
          method: 'POST'
        })
      ).toBe('status-401');
      // Positive control: the same request passes with the defaults in place.
      expect(await unauthenticated({ path: '/api/auth/login', method: 'POST' })).toBe(
        'passed-through'
      );
    });

    it('restores the auth endpoints when DEFAULT_PUBLIC_ROUTES is spread in', async () => {
      const publicRoutes = [...DEFAULT_PUBLIC_ROUTES, '/pricing'];
      expect(await unauthenticated({ publicRoutes, path: '/pricing' })).toBe('passed-through');
      expect(await unauthenticated({ publicRoutes, path: '/api/auth/login', method: 'POST' })).toBe(
        'passed-through'
      );
      expect(await unauthenticated({ publicRoutes, path: '/dashboard' })).toBe('redirect-302');
    });

    it("'/' is a prefix like any other, so it exempts the entire app", async () => {
      // Not a corner case: '/' is the obvious way to spell "my landing page is
      // public", and startsWith makes it match every route there is.
      expect(await unauthenticated({ publicRoutes: ['/'], path: '/dashboard' })).toBe(
        'passed-through'
      );
      expect(await unauthenticated({ publicRoutes: ['/'], path: '/api/admin/secrets' })).toBe(
        'passed-through'
      );
      // Positive control: the same two routes under a prefix that does not match.
      expect(await unauthenticated({ publicRoutes: ['/pricing'], path: '/dashboard' })).toBe(
        'redirect-302'
      );
      expect(
        await unauthenticated({ publicRoutes: ['/pricing'], path: '/api/admin/secrets' })
      ).toBe('status-401');
    });

    it('an exact entry exempts that pathname and nothing below or beside it', async () => {
      const publicRoutes: PublicRoute[] = [{ path: '/pricing', exact: true }];
      expect(await unauthenticated({ publicRoutes, path: '/pricing' })).toBe('passed-through');
      // The query string is not part of the pathname the guard compares.
      expect(await unauthenticated({ publicRoutes, path: '/pricing?plan=team' })).toBe(
        'passed-through'
      );
      // Everything a prefix would have over-granted stays guarded: a sibling
      // that merely shares the spelling, a sub-route, the trailing-slash twin.
      expect(await unauthenticated({ publicRoutes, path: '/pricing-admin' })).toBe('redirect-302');
      expect(await unauthenticated({ publicRoutes, path: '/pricingsecrets' })).toBe('redirect-302');
      expect(await unauthenticated({ publicRoutes, path: '/pricing/internal' })).toBe(
        'redirect-302'
      );
      expect(await unauthenticated({ publicRoutes, path: '/pricing/' })).toBe('redirect-302');
      // Positive control: the same three routes under the string form, which
      // is the over-grant the object form exists to avoid.
      expect(await unauthenticated({ publicRoutes: ['/pricing'], path: '/pricing-admin' })).toBe(
        'passed-through'
      );
      expect(await unauthenticated({ publicRoutes: ['/pricing'], path: '/pricingsecrets' })).toBe(
        'passed-through'
      );
      expect(await unauthenticated({ publicRoutes: ['/pricing'], path: '/pricing/internal' })).toBe(
        'passed-through'
      );
    });

    it("{ path: '/', exact: true } publishes the landing page alone", async () => {
      const publicRoutes: PublicRoute[] = [{ path: '/', exact: true }];
      expect(await unauthenticated({ publicRoutes, path: '/' })).toBe('passed-through');
      expect(await unauthenticated({ publicRoutes, path: '/?ref=newsletter' })).toBe(
        'passed-through'
      );
      expect(await unauthenticated({ publicRoutes, path: '/dashboard' })).toBe('redirect-302');
      expect(await unauthenticated({ publicRoutes, path: '/api/admin/secrets' })).toBe(
        'status-401'
      );
      // Mixed with the defaults, as the docs snippet spells it.
      const withDefaults: PublicRoute[] = [...DEFAULT_PUBLIC_ROUTES, { path: '/', exact: true }];
      expect(await unauthenticated({ publicRoutes: withDefaults, path: '/' })).toBe(
        'passed-through'
      );
      expect(
        await unauthenticated({
          publicRoutes: withDefaults,
          path: '/api/auth/login',
          method: 'POST'
        })
      ).toBe('passed-through');
      expect(await unauthenticated({ publicRoutes: withDefaults, path: '/dashboard' })).toBe(
        'redirect-302'
      );
    });

    describe("the bare '/' warning", () => {
      const build = (publicRoutes?: readonly PublicRoute[]) => {
        const logger = { warn: vi.fn(), error: vi.fn() };
        const handle = createAuthHandle({
          config: { ...config, logger },
          repos: createMockRepos(),
          ...(publicRoutes ? { publicRoutes } : {})
        });
        return { handle, logger };
      };

      it("warns once, at construction, when a bare '/' turns the guard off", async () => {
        const { handle, logger } = build(['/']);
        expect(logger.warn).toHaveBeenCalledTimes(1);
        expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('exempts every route'));
        expect(logger.warn).toHaveBeenCalledWith(
          expect.stringContaining("{ path: '/', exact: true }")
        );
        // Once: driving requests through the handle does not repeat it.
        await drive(handle, '/dashboard');
        await drive(handle, '/api/admin/secrets');
        expect(logger.warn).toHaveBeenCalledTimes(1);
        // The behaviour itself is unchanged — the warning is the only reaction.
        expect(await drive(handle, '/dashboard')).toBe('passed-through');
      });

      it('stays silent for the exact form, for other prefixes and for the defaults', () => {
        expect(build([{ path: '/', exact: true }]).logger.warn).not.toHaveBeenCalled();
        expect(build(['/pricing']).logger.warn).not.toHaveBeenCalled();
        expect(build().logger.warn).not.toHaveBeenCalled();
        expect(build([]).logger.warn).not.toHaveBeenCalled();
      });
    });

    it('refuses an entry that does not start with a slash, at construction', () => {
      const build = (publicRoutes: readonly PublicRoute[]) => () =>
        createAuthHandle({ config, repos: createMockRepos(), publicRoutes });
      // '' is the silent fail-open twin of '/': startsWith('') is true for
      // every pathname, and no warning names it.
      expect(build([''])).toThrow(/must start with '\/'/);
      expect(build([{ path: '', exact: true }])).toThrow(/must start with '\/'/);
      // A bare name is the silent fail-closed twin: it matches nothing.
      expect(build(['pricing'])).toThrow(/must start with '\/'/);
      // The object form is the exact form; a JS caller leaving `exact` off
      // gets told rather than a silently guessed mode.
      expect(build([{ path: '/pricing' } as unknown as PublicRoute])).toThrow(/exact: true/);
      // Positive control: the legitimate spellings construct.
      expect(build(['/'])).not.toThrow();
      expect(build([{ path: '/', exact: true }, '/pricing'])).not.toThrow();
      expect(build([])).not.toThrow();
    });

    it('guards everything on an empty list, the login page included', async () => {
      expect(await unauthenticated({ publicRoutes: [], path: '/dashboard' })).toBe('redirect-302');
      // The login page redirecting to itself is what an empty list buys — the
      // list is the only thing exempting it.
      expect(await unauthenticated({ publicRoutes: [], path: '/auth/login' })).toBe('redirect-302');
      expect(
        await unauthenticated({ publicRoutes: [], path: '/api/auth/login', method: 'POST' })
      ).toBe('status-401');
    });

    it("reads the list once — a later push into the caller's array does not move the guard", async () => {
      const mine = ['/pricing'];
      const handle = createAuthHandle({ config, repos: createMockRepos(), publicRoutes: mine });
      expect(await drive(handle, '/dashboard')).toBe('redirect-302');
      mine.push('/dashboard');
      expect(await drive(handle, '/dashboard')).toBe('redirect-302');
      // Positive control: a handle built after the push does see the entry, so
      // the array really did change and the snapshot is what held.
      const later = createAuthHandle({ config, repos: createMockRepos(), publicRoutes: mine });
      expect(await drive(later, '/dashboard')).toBe('passed-through');
    });

    it('answers an escaped /api/ address with the JSON 401, like /api/ itself', async () => {
      expect(await unauthenticated({ path: '/%61pi/admin' })).toBe('status-401');
      expect(await unauthenticated({ publicRoutes: [], path: '/%61pi/admin' })).toBe('status-401');
      // An address that does not decode never reaches the guard: the handle
      // answers it first (see `a pathname SvelteKit cannot decode`).
      expect(await unauthenticated({ publicRoutes: [], path: '/api/%E0%A4%A' })).toBe('status-400');
      expect(await unauthenticated({ publicRoutes: [], path: '/%E0%A4%A' })).toBe('status-400');
    });

    it('rejects mutation of DEFAULT_PUBLIC_ROUTES', () => {
      // Exported, and one array backs every handle that omits the option, so a
      // push into it would widen the guard for all of them at once.
      expect(() => (DEFAULT_PUBLIC_ROUTES as string[]).push('/pricing')).toThrow(TypeError);
      // The entry the replacement trap turns on. Every prose mention of it in
      // README/AUTH.md is only as true as this line.
      expect(DEFAULT_PUBLIC_ROUTES).toContain('/api/auth/');
    });

    describe('the predicate form', () => {
      /** A public site with one protected area — the shape a list cannot spell. */
      const defaultPublic = (pathname: string) =>
        !pathname.startsWith('/admin') && !pathname.startsWith('/api/admin');

      it('makes a route public on true and guards it on false', async () => {
        // An unknown address resolves (to the app's 404), not to the login page.
        for (const path of ['/', '/blog/first-post', '/no-such-page', '/auth/login']) {
          expect(await unauthenticated({ publicRoutes: defaultPublic, path }), path).toBe(
            'passed-through'
          );
        }
        expect(
          await unauthenticated({
            publicRoutes: defaultPublic,
            path: '/api/auth/login',
            method: 'POST'
          })
        ).toBe('passed-through');
        expect(await unauthenticated({ publicRoutes: defaultPublic, path: '/admin' })).toBe(
          'redirect-302'
        );
        expect(await unauthenticated({ publicRoutes: defaultPublic, path: '/admin/users' })).toBe(
          'redirect-302'
        );
        expect(
          await unauthenticated({ publicRoutes: defaultPublic, path: '/api/admin/secrets' })
        ).toBe('status-401');
      });

      it('opens a route only on a literal true — a Promise or a truthy non-boolean stays guarded', async () => {
        // A Promise is truthy whatever it settles to, so `async () => false`
        // read by truthiness would publish the very route it rejects.
        const loose = [async () => true, async () => false, () => 1, () => 'true', () => ({})];
        for (const predicate of loose) {
          const publicRoutes = predicate as unknown as (pathname: string) => boolean;
          expect(await unauthenticated({ publicRoutes, path: '/blog' }), String(predicate)).toBe(
            'redirect-302'
          );
          expect(
            await unauthenticated({ publicRoutes, path: '/api/blog' }),
            String(predicate)
          ).toBe('status-401');
        }
      });

      it('keeps the route guarded when the predicate throws, and reports the throw once', async () => {
        const logger = { warn: vi.fn(), error: vi.fn() };
        const boom = new Error('predicate boom');
        const build = () =>
          createAuthHandle({
            config: { ...config, logger },
            repos: createMockRepos(),
            publicRoutes: () => {
              throw boom;
            }
          });
        const handle = build();
        // `drive` reports a throw out of the hook as `redirect-undefined`, so
        // these also show the predicate's throw does not fail the request.
        expect(await drive(handle, '/blog')).toBe('redirect-302');
        expect(await drive(handle, '/api/blog')).toBe('status-401');
        expect(await drive(handle, '/%E2%80%A8%E2%80%AE')).toBe('redirect-302');
        expect(logger.error).toHaveBeenCalledTimes(1);
        expect(logger.error).toHaveBeenCalledWith(
          expect.stringContaining('publicRoutes predicate threw'),
          boom
        );
        // The line carries nothing the client sent.
        expect(logger.error.mock.calls[0]?.[0]).not.toContain('/blog');
        // Once per handle: a second handle reports its own first throw.
        await drive(build(), '/blog');
        expect(logger.error).toHaveBeenCalledTimes(2);
      });

      it("catches an async predicate's rejection, and reports the Promise and the rejection once each", async () => {
        const logger = { warn: vi.fn(), error: vi.fn() };
        const reason = new Error('async predicate rejected');
        const rejecting = async () => {
          throw reason;
        };
        const handle = createAuthHandle({
          config: { ...config, logger },
          repos: createMockRepos(),
          publicRoutes: rejecting as unknown as (pathname: string) => boolean
        });
        expect(await drive(handle, '/blog')).toBe('redirect-302');
        expect(await drive(handle, '/api/blog')).toBe('status-401');
        // Let the rejections settle inside this test: left unhandled, they
        // fail the run (and end a Node process).
        await new Promise((settle) => setTimeout(settle, 0));
        expect(logger.error).toHaveBeenCalledTimes(2);
        expect(logger.error).toHaveBeenCalledWith(
          expect.stringContaining('publicRoutes predicate returned a Promise.')
        );
        expect(logger.error).toHaveBeenCalledWith(
          expect.stringContaining('publicRoutes predicate returned a Promise that rejected'),
          reason
        );
      });

      it('gets no construction warning, even when it makes every route public', () => {
        const logger = { warn: vi.fn(), error: vi.fn() };
        const build = (publicRoutes: AuthHandleOptions['publicRoutes']) =>
          createAuthHandle({
            config: { ...config, logger },
            repos: createMockRepos(),
            publicRoutes
          });
        build(() => true);
        build(defaultPublic);
        expect(logger.warn).not.toHaveBeenCalled();
        // Positive control: the list spelling of `() => true` warns, on the same sink.
        build(['/']);
        expect(logger.warn).toHaveBeenCalledTimes(1);
      });

      it('is consulted only when its answer decides', async () => {
        const publicRoutes = vi.fn((_pathname: string, _event: RequestEvent) => true);
        const handle = createAuthHandle({ config, repos: createMockRepos(), publicRoutes });
        const session = await createSessionToken(
          { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
          config.jwt
        );
        const signedIn = createMockEvent({ path: '/admin', sessionCookie: session });
        const resolve = vi.fn().mockResolvedValue(new Response('OK'));
        await handle({ event: asEvent(signedIn), resolve });
        expect(resolve).toHaveBeenCalledTimes(1);
        // A remote call's pathname is client-controlled: the remote
        // default-deny stands, and a predicate saying `true` cannot open it.
        const remote = createMockEvent({ path: '/blog', isRemoteRequest: true });
        expect((await handle({ event: asEvent(remote), resolve: vi.fn() })).status).toBe(401);
        expect(publicRoutes).not.toHaveBeenCalled();
        // Positive control: an unauthenticated page request does ask it.
        expect(await drive(handle, '/blog')).toBe('passed-through');
        expect(publicRoutes.mock.calls[0]?.[0]).toBe('/blog');
      });

      it('is handed the request event the hook received', async () => {
        const seen: RequestEvent[] = [];
        const handle = createAuthHandle({
          config,
          repos: createMockRepos(),
          publicRoutes: (_, received) => {
            seen.push(received);
            return true;
          }
        });
        const event = createMockEvent({ path: '/blog' });
        await handle({
          event: asEvent(event),
          resolve: vi.fn().mockResolvedValue(new Response('OK'))
        });
        expect(seen).toHaveLength(1);
        expect(seen[0]).toBe(asEvent(event));
      });

      it('guards a route group by event.route.id, whatever address reached it', async () => {
        // Route ids as SvelteKit 3 resolves them before the hook runs: the
        // address keeps paths.base, a reroute's source and a parameter
        // prefix, the route id has none of them.
        // This package has no routes, so its generated RouteId is `never`; an
        // app's is the union of its route ids.
        const resolvedRoute = (event: RequestEvent): string | null => event.route.id;
        const byGroup = (_: string, event: RequestEvent) =>
          !resolvedRoute(event)?.includes('/(admin)');
        const handle = createAuthHandle({
          config,
          repos: createMockRepos(),
          publicRoutes: byGroup
        });
        const page = '/[[lang=locale]]/(admin)/admin';
        const addresses: Array<[string, string | null, string]> = [
          ['/app/admin', page, 'redirect-302'], // paths.base '/app'
          ['/de/admin', page, 'redirect-302'], // the [[lang]] prefix
          ['/%61dmin', page, 'redirect-302'], // an escape
          ['/api/admin', '/(admin)/api/admin', 'status-401'],
          ['/app/blog', '/blog', 'passed-through'],
          // No route matched: SvelteKit's 404, rendered through the root
          // layout alone — nothing of the group is behind it.
          ['/admin/nope', null, 'passed-through']
        ];
        for (const [path, routeId, expected] of addresses) {
          expect(await drive(handle, path, undefined, routeId), path).toBe(expected);
        }
        // Positive control: the address-based spelling lets the base and the
        // prefixed address through — why the docs lead with the route id.
        const byAddress = createAuthHandle({
          config,
          repos: createMockRepos(),
          publicRoutes: defaultPublic
        });
        expect(await drive(byAddress, '/app/admin', undefined, page)).toBe('passed-through');
        expect(await drive(byAddress, '/de/admin', undefined, page)).toBe('passed-through');
      });

      it('decodes the pathname, so a percent-escape cannot step around it', async () => {
        // event.url.pathname keeps the escape; SvelteKit decodes it before
        // matching, so this request is served by the /admin route.
        expect(new URL('http://localhost:3000/%61dmin/users').pathname).toBe('/%61dmin/users');
        expect(await unauthenticated({ publicRoutes: defaultPublic, path: '/%61dmin/users' })).toBe(
          'redirect-302'
        );
        expect(
          await unauthenticated({ publicRoutes: defaultPublic, path: '/api/%61dmin/secrets' })
        ).toBe('status-401');
        // A pathname that does not decode is answered before the guard, so the
        // predicate is never asked about it.
        const asked = vi.fn((_pathname: string) => true);
        expect(await unauthenticated({ publicRoutes: asked, path: '/%E0%A4%A' })).toBe(
          'status-400'
        );
        expect(asked).not.toHaveBeenCalled();
      });

      it('decodes the pathname exactly as SvelteKit does', async () => {
        // The oracle is Kit's own decode_pathname, outside its exports map —
        // reached the way the cookie-runtime oracle in this file reaches its
        // file, so a release that moves it fails here at import.
        const kitPackageJson = createRequire(import.meta.url).resolve('@sveltejs/kit/package.json');
        const { decode_pathname } = (await import(
          /* @vite-ignore */
          new URL('./src/utils/url.js', pathToFileURL(kitPackageJson)).href
        )) as { decode_pathname: (pathname: string) => string };
        const seen: string[] = [];
        const handle = createAuthHandle({
          config,
          repos: createMockRepos(),
          publicRoutes: (pathname) => {
            seen.push(pathname);
            return true;
          }
        });
        // An unreserved escape, an escaped slash, an escaped escape, UTF-8, a
        // space, and nothing to decode.
        for (const path of [
          '/%61dmin',
          '/admin%2Fusers',
          '/%2561dmin',
          '/caf%C3%A9',
          '/a%20b',
          '/plain'
        ]) {
          seen.length = 0;
          await drive(handle, path);
          expect(seen, path).toEqual([
            decode_pathname(new URL(`http://localhost:3000${path}`).pathname)
          ]);
        }
      });
    });
  });

  it('should redirect unauthenticated users to login, preserving the deep link', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({ path: '/dashboard?tab=usage' });
    const resolve = vi.fn();

    try {
      await handle({ event: asEvent(event), resolve });
      expect.fail('Should have redirected');
    } catch (e) {
      const err = e as { status?: number; location?: string };
      expect(err.status).toBe(302);
      // The requested path (incl. query) rides along so the login flow can
      // send the user back — via sanitizeRedirect, which round-trips this.
      expect(err.location).toBe(
        `/auth/login?redirectTo=${encodeURIComponent('/dashboard?tab=usage')}`
      );
      const query = new URL(`http://localhost:3000${err.location}`).searchParams;
      expect(sanitizeRedirect(query.get('redirectTo'), '/')).toBe('/dashboard?tab=usage');
    }
  });

  it('joins redirectTo with & when the configured loginPage already has a query', async () => {
    // Mutation finding (test-coverage review): always joining with '?' kept
    // the suite green while producing '/login?lang=de?redirectTo=…' — a
    // broken query string from which the deep link silently never parses.
    const repos = createMockRepos();
    const handle = createAuthHandle({
      config: { ...config, routes: { loginPage: '/auth/login?lang=de' } },
      repos
    });
    const event = createMockEvent({ path: '/dashboard' });

    try {
      await handle({ event: asEvent(event), resolve: vi.fn() });
      expect.fail('Should have redirected');
    } catch (e) {
      const err = e as { status?: number; location?: string };
      expect(err.status).toBe(302);
      expect(err.location).toBe(
        `/auth/login?lang=de&redirectTo=${encodeURIComponent('/dashboard')}`
      );
      // The param must round-trip through the parser a consumer would use.
      const query = new URL(`http://localhost:3000${err.location}`).searchParams;
      expect(query.get('redirectTo')).toBe('/dashboard');
    }
  });

  it('omits redirectTo for non-GET requests (a POST target must not become a GET)', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({
      path: '/dashboard',
      method: 'POST',
      origin: 'http://localhost:3000'
    });
    const resolve = vi.fn();

    try {
      await handle({ event: asEvent(event), resolve });
      expect.fail('Should have redirected');
    } catch (e) {
      const err = e as { status?: number; location?: string };
      expect(err.status).toBe(302);
      expect(err.location).toBe('/auth/login');
    }
  });

  it('should return 401 for unauthenticated API requests', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({ path: '/api/data' });
    const resolve = vi.fn();

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(401);
    expect((await response.json()).code, 'guard 401 carries the machine code').toBe(
      'not_authenticated'
    );
  });

  it('should set user on event.locals for authenticated requests', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });

    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    );

    const event = createMockEvent({ path: '/dashboard', sessionCookie: token });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    await handle({ event: asEvent(event), resolve });
    expect(event.locals.user).toBeDefined();
    expect((event.locals.user as { id?: string }).id).toBe('user-1');
    expect(event.locals.user as { id?: string }).not.toHaveProperty('passwordHash');
  });

  // The guard answers without calling `resolve`, so SvelteKit flushes nothing
  // it staged — every clear it makes has to ride on the refusal itself. These
  // read the jar, not the staged store: the staged one is exactly the state no
  // browser ever holds.
  describe('the guard 401 carries the cookies the hook staged', () => {
    /** A user row that has moved past the session cookie the jar carries ("log out everywhere"). */
    async function staleSession() {
      const repos = createMockRepos({
        findById: vi.fn().mockResolvedValue(createMockUser({ tokenVersion: 1 }))
      });
      const session = await createSessionToken(
        { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
        config.jwt
      );
      return { handle: createAuthHandle({ config, repos }), jar: createJar({ session }) };
    }

    it('rejects a session whose tokenVersion is stale ("log out everywhere")', async () => {
      // Test-review mutation finding: weakening the tokenVersion gate to a bare
      // `if (user)` kept the whole suite green — the one mechanism that makes
      // incrementTokenVersion revoke live sessions was unpinned.
      const { handle, jar } = await staleSession();

      const first = await jar.send(handle, { path: '/api/data' });
      expect(first.status).toBe(401);
      expect(first.event.locals.user).toBeNull();
      expect(jar.get('session'), 'the browser drops the stale cookie on the 401').toBeUndefined();

      const second = await jar.send(handle, { path: '/api/data' });
      expect(second.status).toBe(401);
      expect(
        second.response?.headers.getSetCookie(),
        'the next request carries none, so there is nothing left to clear'
      ).toEqual([]);
    });

    it('carries the clear on the remote default-deny too', async () => {
      const { handle, jar } = await staleSession();

      const { status } = await jar.send(handle, { path: '/dashboard', isRemoteRequest: true });
      expect(status).toBe(401);
      expect(jar.get('session')).toBeUndefined();
    });

    it('carries the CSRF cookie a resolve would have flushed', async () => {
      const handle = createAuthHandle({
        config: { ...config, csrf: { doubleSubmit: true } },
        repos: createMockRepos()
      });
      const jar = createJar({});

      const { status } = await jar.send(handle, { path: '/api/data' });
      expect(status).toBe(401);
      expect(
        jar.get(DEFAULT_CSRF_COOKIE_NAME),
        'the next request has a token to echo'
      ).toBeDefined();
    });

    it('keeps the headers authError set under the appended cookies', async () => {
      // Two cookies on purpose: with one staged, a comma-joined pair and a pair
      // of headers are the same string, so the rule below could not fail.
      // An unknown refresh token ends the session, which clears both.
      const handle = createAuthHandle({
        config: { ...config, refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' } },
        repos: {
          ...createMockRepos(),
          refreshToken: createInMemoryRefreshTokenRepository(createInMemoryStore())
        }
      });
      const jar = createJar({ refresh: 'not-a-token' });

      const { response } = await jar.send(handle, { path: '/api/data' });
      expect(response?.headers.get('Cache-Control'), 'appending must not drop it').toBe('no-store');
      expect(response?.headers.get('content-type')).toContain('application/json');

      const headers = response?.headers.getSetCookie() ?? [];
      expect(headers, 'one header per cookie, never comma-joined').toHaveLength(2);
      expect(headers.map((header) => header.split('=')[0]).sort()).toEqual(['refresh', 'session']);
    });

    it('writes the headers SvelteKit itself would have written', async () => {
      // The oracle is Kit's own cookie runtime, which its exports map does not
      // name — hence the absolute path off the package.json it does export. A
      // release that moves the file fails this test at import, rather than
      // quietly leaving the suite comparing the mock double to itself.
      const kitPackageJson = createRequire(import.meta.url).resolve('@sveltejs/kit/package.json');
      const { get_cookies, add_cookies_to_headers } = await import(
        /* @vite-ignore */
        new URL('./src/runtime/server/cookie.js', pathToFileURL(kitPackageJson)).href
      );

      const session = await createSessionToken(
        { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
        config.jwt
      );
      const staleRepos = () => ({
        ...createMockRepos({
          findById: vi.fn().mockResolvedValue(createMockUser({ tokenVersion: 1 }))
        }),
        // Empty, so an offered refresh token is unknown and ends the session —
        // the only way to stage the refresh cookie's own path.
        refreshToken: createInMemoryRefreshTokenRepository(createInMemoryStore())
      });

      /** Refuse one request over Kit's real `Cookies`, and ask Kit what it would have emitted. */
      const drive = async (
        cfg: AuthConfig,
        base: string,
        cookieHeader?: string,
        path = '/api/data'
      ) => {
        const url = new URL(`${base}${path}`);
        const request = new Request(url, cookieHeader ? { headers: { cookie: cookieHeader } } : {});
        const { cookies, new_cookies, set_trailing_slash } = get_cookies(request, url);
        // Kit refuses to serialize before the route is resolved; this is what
        // `respond.js` calls to settle it.
        set_trailing_slash('never');
        const response = await createAuthHandle({ config: cfg, repos: staleRepos() })({
          event: {
            request,
            url,
            cookies,
            locals: {},
            params: {},
            route: { id: path },
            isDataRequest: false,
            isSubRequest: false,
            isRemoteRequest: false,
            getClientAddress: () => '127.0.0.1',
            platform: undefined
          } as unknown as RequestEvent,
          resolve: vi.fn()
        });
        const kit = new Headers();
        add_cookies_to_headers(kit, new_cookies.values());
        return {
          status: response.status,
          got: response.headers.getSetCookie(),
          kit: kit.getSetCookie()
        };
      };

      const carrying = `session=${session}`;
      const cases = {
        'a clear over plain-HTTP localhost, where Kit drops Secure': await drive(
          config,
          'http://localhost:3000',
          carrying
        ),
        'a clear over https': await drive(config, 'https://app.test', carrying),
        'a clear carrying the Domain jwt.cookieDomain asks for': await drive(
          { ...config, jwt: { ...config.jwt, cookieDomain: '.app.test' } },
          'https://app.test',
          carrying
        ),
        // `path: '/'` is a fixed point of Kit's resolution, so only a relative
        // cookiePath at a nested route measures that half of the agreement.
        'a clear whose refreshToken.cookiePath is relative to the route': await drive(
          {
            ...config,
            refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d', cookiePath: 'relative' }
          },
          'https://app.test',
          'refresh=not-a-token',
          '/api/deep/nested/page'
        ),
        'the CSRF double-submit set': await drive(
          { ...config, csrf: { doubleSubmit: true } },
          'http://localhost:3000'
        )
      };

      for (const [shape, { status, got, kit }] of Object.entries(cases)) {
        expect(status, shape).toBe(401);
        // Without this an empty-vs-empty comparison would pass for a shape
        // that staged nothing at all.
        expect(kit, `${shape}: Kit staged something to compare`).not.toEqual([]);
        expect(got, shape).toEqual(kit);
      }
    });

    it('answers 401 to a browser that holds a live session afterwards', async () => {
      // The transform throws after the rotation committed, so the hook
      // continues unauthenticated rather than lose the rotated cookies. The
      // guard then refuses this request — while the refusal hands the browser
      // the session the rotation just minted, so the retry is authenticated.
      const refreshRepo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      const { token } = await issueRefreshToken(refreshRepo, 'user-1', { refreshTokenTtl: '30d' });
      let failures = 1;
      const handle = createAuthHandle({
        config: {
          ...config,
          logger: { warn: vi.fn(), error: vi.fn() },
          refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' },
          hooks: {
            transformUser: (user) => {
              if (failures-- > 0) throw new Error('enrichment boom');
              return user;
            }
          }
        },
        repos: { ...createMockRepos(), refreshToken: refreshRepo }
      });
      const jar = createJar({ refresh: token });

      const refused = await jar.send(handle, { path: '/api/data' });
      expect(refused.status).toBe(401);
      expect(await refused.response?.json()).toMatchObject({ code: 'not_authenticated' });
      expect(jar.get('session'), 'the minted access cookie reached the browser').toBeDefined();
      expect(jar.get('refresh'), 'and the successor replaced the spent token').not.toBe(token);

      const retry = await jar.send(handle, { path: '/api/data' });
      expect(retry.status).toBe(200);
      expect(retry.event.locals.user).toMatchObject({ id: 'user-1' });
    });
  });

  // The jar is the oracle behind every cookie assertion above, so its own rule
  // needs a control of its own.
  describe('the browser jar', () => {
    it("keeps the hook's staged write over an endpoint's Set-Cookie for the same name", async () => {
      // SvelteKit appends the staged cookies to the resolved response
      // (`respond.js`), so on a name both wrote, the hook's write is the last
      // header and the one the browser keeps.
      const repos = createMockRepos({
        findById: vi.fn().mockResolvedValue(createMockUser({ tokenVersion: 1 }))
      });
      const handle = createAuthHandle({ config, repos });
      const session = await createSessionToken(
        { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
        config.jwt
      );
      const jar = createJar({ session });

      // A public route, so the stale session is cleared AND the request still
      // reaches the endpoint — the only shape in which both write the cookie.
      const { status } = await jar.send(
        handle,
        { path: '/api/auth/session' },
        async () =>
          new Response('OK', {
            headers: { 'set-cookie': 'session=from-the-endpoint; Path=/' }
          })
      );

      expect(status).toBe(200);
      expect(jar.get('session'), 'the clear the hook staged is the later header').toBeUndefined();
    });
  });

  it('should apply security headers', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });

    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    );

    const event = createMockEvent({ path: '/dashboard', sessionCookie: token });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('X-Frame-Options')).toBe('DENY');
    // Secure config (no cookieSecure override) → HSTS + CSP baseline emitted.
    expect(response.headers.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains'
    );
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  it('omits HSTS in a non-secure (dev) config but still sends CSP', async () => {
    const devConfig: AuthConfig = {
      appUrl: 'http://localhost:3000',
      jwt: { secret: 'test-secret', expiresIn: '1h', cookieSecure: false }
    };
    const repos = createMockRepos();
    const handle = createAuthHandle({ config: devConfig, repos });

    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      devConfig.jwt
    );
    const event = createMockEvent({ path: '/dashboard', sessionCookie: token });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.headers.get('Strict-Transport-Security')).toBeNull();
    expect(response.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  it('threads securityHeaders config through to the response', async () => {
    const customConfig: AuthConfig = {
      appUrl: 'https://app.test',
      jwt: { secret: 'test-secret', expiresIn: '1h' },
      securityHeaders: { hsts: false, csp: "default-src 'self'" }
    };
    const repos = createMockRepos();
    const handle = createAuthHandle({ config: customConfig, repos });

    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      customConfig.jwt
    );
    const event = createMockEvent({ path: '/dashboard', sessionCookie: token });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.headers.get('Strict-Transport-Security')).toBeNull();
    expect(response.headers.get('Content-Security-Policy')).toBe("default-src 'self'");
  });

  it('warns when csrf.useHostPrefix is combined with csrf.cookieSecure:false', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createAuthHandle({
      config: {
        appUrl: 'https://app.test',
        jwt: { secret: 's' },
        csrf: { doubleSubmit: true, useHostPrefix: true, cookieSecure: false }
      },
      repos: createMockRepos()
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('useHostPrefix forces a Secure'));
    warn.mockRestore();
  });

  it('warns when csrf.useHostPrefix is combined with jwt.cookieSecure:false (the dev-flag case)', () => {
    // Regression: the warning must also fire for the package-wide non-HTTPS
    // signal, not only the csrf-specific opt-out. This is the config that
    // previously slipped through and 403-ed every request without a hint.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createAuthHandle({
      config: {
        appUrl: 'http://localhost:3000',
        jwt: { secret: 's', cookieSecure: false },
        csrf: { doubleSubmit: true, useHostPrefix: true }
      },
      repos: createMockRepos()
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('useHostPrefix forces a Secure'));
    warn.mockRestore();
  });

  it('does not warn when useHostPrefix is paired with a secure cookie', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    createAuthHandle({
      config: {
        appUrl: 'https://app.test',
        jwt: { secret: 's' },
        csrf: { doubleSubmit: true, useHostPrefix: true }
      },
      repos: createMockRepos()
    });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});

// Why such a pathname is refused first: `undecodableRefusal`. Only Kit's own
// pipeline shows what a throw does there: with the mock `resolve` above a
// thrown redirect is an answer and any other throw a failed test.
describe('createAuthHandle — a pathname SvelteKit cannot decode', () => {
  const undecodable = ['/%c0', '/%E0%A4%A', '/admin/%C0%80'];
  const request = (
    path: string,
    init: { cookie?: string; headers?: Record<string, string> } = {}
  ) =>
    new Request(`https://app.test${path}`, {
      headers: { ...init.headers, ...(init.cookie ? { cookie: init.cookie } : {}) }
    });
  const signedIn = async () =>
    `session=${await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    )}`;
  const quiet: AuthConfig = { ...config, logger: { warn: vi.fn(), error: vi.fn() } };

  /** The handle's own refusal; Kit's 400 is its error page, rendered through the root layout. */
  async function expectRefusal(response: Response, label: string) {
    expect(response.status, label).toBe(400);
    expect(await response.text(), label).toBe('Bad Request');
    expect(response.headers.get('Cache-Control'), label).toBe('no-store');
    expect(response.headers.get('X-Frame-Options'), label).toBe('DENY');
    expect(response.headers.get('Content-Security-Policy'), label).toBe("frame-ancestors 'none'");
  }

  /**
   * `handle`, recording every cookie it stages on `event.cookies`. Kit writes
   * them onto a response it builds itself (`resolve`, a thrown redirect), never
   * onto one the hook returns, so the refusal's headers cannot show them.
   */
  function recordingStaged(handle: Handle) {
    const staged: string[] = [];
    const recording: Handle = (input) => {
      const { cookies } = input.event;
      const set = cookies.set.bind(cookies);
      cookies.set = (name, value, opts) => {
        staged.push(name);
        set(name, value, opts);
      };
      return handle(input);
    };
    return { handle: recording, staged };
  }

  it('answers it first, with a 400 and the security headers, under every publicRoutes form', async () => {
    const forms: Array<[string, AuthHandleOptions['publicRoutes']]> = [
      ['the defaults', undefined],
      ['an empty list', []],
      ['a predicate', (pathname) => pathname.startsWith('/blog')],
      ['a list that publishes everything', ['/']]
    ];
    for (const [form, publicRoutes] of forms) {
      const kit = await createKitRuntime(
        createAuthHandle({ config: quiet, repos: createMockRepos(), publicRoutes })
      );
      for (const path of undecodable) {
        await expectRefusal(await kit.respond(request(path)), `${form}: ${path}`);
      }
      expect(kit.layoutLoad, form).not.toHaveBeenCalled();
    }
    // Positive control: a pathname that decodes, an escape included, runs the
    // chain to the guard's redirect under the same pipeline.
    const kit = await createKitRuntime(createAuthHandle({ config, repos: createMockRepos() }));
    for (const path of ['/dashboard', '/%61dmin']) {
      const guarded = await kit.respond(request(path));
      expect(guarded.status, path).toBe(302);
      expect(guarded.headers.get('location')).toBe(
        `/auth/login?redirectTo=${encodeURIComponent(path)}`
      );
    }
  });

  it('rejects respond for a hook that throws on such a pathname — the premise', async () => {
    // Also the control that this pipeline lets a rejection out at all, which
    // every `respond` in this block that settles relies on. Where the path
    // decodes, Kit answers the same throw.
    const redirecting = await createKitRuntime(() => redirect(302, '/auth/login'));
    await expect(redirecting.respond(request('/%c0'))).rejects.toMatchObject({
      status: 302,
      location: '/auth/login'
    });
    expect((await redirecting.respond(request('/dashboard'))).status).toBe(302);
    const throwing = await createKitRuntime(() => {
      throw new Error('boom');
    });
    await expect(throwing.respond(request('/%c0'))).rejects.toThrow('boom');
    expect((await throwing.respond(request('/dashboard'))).status).toBe(500);
  });

  it("is the handle's own 400 — Kit's runs the root layout's load", async () => {
    // The control for every `layoutLoad` silence in this block: a hook that
    // hands the request on gets Kit's 400, rendered through the root layout.
    const kit = await createKitRuntime(({ event, resolve }) => resolve(event));
    const response = await kit.respond(request('/%c0'));
    expect(response.status).toBe(400);
    expect(await response.text()).not.toBe('Bad Request');
    expect(kit.layoutLoad).toHaveBeenCalledTimes(1);
  });

  it('answers each runtime through its own manifest while another is alive', async () => {
    // The control that a `layoutLoad` count belongs to the runtime it is read on.
    const pass: Handle = ({ event, resolve }) => resolve(event);
    const first = await createKitRuntime(pass);
    const second = await createKitRuntime(pass);
    await first.respond(request('/%c0'));
    expect(first.layoutLoad).toHaveBeenCalledTimes(1);
    expect(second.layoutLoad).not.toHaveBeenCalled();
  });

  it('leaves locals.user null for a hook sequenced before it', async () => {
    // `outer` goes on after `resolve` and reads `locals.user` the way
    // `App.Locals` types it: the user or `null`.
    const outer: Handle = async ({ event, resolve }) => {
      const response = await resolve(event);
      const { user } = event.locals as { user: { id: string } | null };
      response.headers.set('x-who', user === null ? 'anonymous' : user.id);
      return response;
    };
    const kit = await createKitRuntime(
      sequence(outer, createAuthHandle({ config, repos: createMockRepos() }))
    );
    const cookie = await signedIn();
    for (const [label, init] of [
      ['anonymous', {}],
      ['signed in', { cookie }]
    ] as const) {
      const response = await kit.respond(request('/%c0', init));
      expect(response.status, label).toBe(400);
      expect(response.headers.get('x-who'), label).toBe('anonymous');
    }
    // Positive control: `outer` reads the user where the path decodes.
    const decoded = await kit.respond(request('/dashboard', { cookie }));
    expect(decoded.headers.get('x-who')).toBe('user-1');
  });

  it('answers a signed-in request the same, without reading the session', async () => {
    const findById = vi.fn().mockResolvedValue(createMockUser());
    const kit = await createKitRuntime(
      createAuthHandle({ config, repos: createMockRepos({ findById }) })
    );
    const cookie = await signedIn();
    await expectRefusal(await kit.respond(request('/%c0', { cookie })), 'signed in');
    expect(findById).not.toHaveBeenCalled();
    expect(kit.layoutLoad).not.toHaveBeenCalled();
    // Positive control: the cookie signs the request in where the path decodes.
    await kit.respond(request('/dashboard', { cookie }));
    expect(findById).toHaveBeenCalledTimes(1);
    expect(kit.layoutLoad.mock.calls[0]?.[0].locals.user).toMatchObject({ id: 'user-1' });
  });

  it('rotates no refresh token for it and stages no cookie', async () => {
    const store = createInMemoryStore();
    const refreshToken = createInMemoryRefreshTokenRepository(store);
    const findByHash = vi.spyOn(refreshToken, 'findByHash');
    const { token } = await issueRefreshToken(refreshToken, 'user-1', { refreshTokenTtl: '30d' });
    findByHash.mockClear();
    const { handle, staged } = recordingStaged(
      createAuthHandle({
        config: {
          ...quiet,
          csrf: { doubleSubmit: true },
          refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' }
        },
        repos: { ...createMockRepos(), refreshToken }
      })
    );
    const kit = await createKitRuntime(handle);
    await expectRefusal(
      await kit.respond(request('/%c0', { cookie: `refresh=${token}` })),
      'a valid refresh cookie'
    );
    expect(findByHash).not.toHaveBeenCalled();
    expect(staged).toEqual([]);
    // Positive control: the same cookie rotates where the path decodes, and the
    // CSRF cookie is seeded there too.
    await kit.respond(request('/dashboard', { cookie: `refresh=${token}` }));
    expect(findByHash).toHaveBeenCalled();
    expect([...staged].sort()).toEqual([DEFAULT_CSRF_COOKIE_NAME, 'refresh', 'session'].sort());
  });

  describe('settles with the 400 where a step of the chain would throw', () => {
    const boom = () => {
      throw new Error('boom');
    };
    const down = () => vi.fn().mockRejectedValue(new Error('database unreachable'));
    const cases: Array<[string, () => Promise<{ handle: Handle; cookie?: string }>]> = [
      [
        'a transformUser that throws on the session path',
        async () => ({
          handle: createAuthHandle({
            config: { ...quiet, hooks: { transformUser: boom } },
            repos: createMockRepos()
          }),
          cookie: await signedIn()
        })
      ],
      [
        'a user repository that throws',
        async () => ({
          handle: createAuthHandle({ config: quiet, repos: createMockRepos({ findById: down() }) }),
          cookie: await signedIn()
        })
      ],
      [
        'a refresh-token repository that throws, for any refresh cookie',
        async () => ({
          handle: createAuthHandle({
            config: { ...quiet, refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' } },
            repos: {
              ...createMockRepos(),
              refreshToken: {
                ...createInMemoryRefreshTokenRepository(createInMemoryStore()),
                findByHash: down()
              }
            }
          }),
          cookie: 'refresh=x'
        })
      ],
      [
        'a csrf.exempt predicate that throws',
        async () => ({
          handle: createAuthHandle({
            config: quiet,
            repos: createMockRepos(),
            csrf: { exempt: boom }
          })
        })
      ]
    ];
    for (const [name, build] of cases) {
      it(name, async () => {
        const { handle, cookie } = await build();
        const kit = await createKitRuntime(handle);
        await expectRefusal(await kit.respond(request('/%c0', { cookie })), name);
        // Positive control: the step does throw — Kit turns it into a 500 where
        // the path decodes.
        expect((await kit.respond(request('/dashboard', { cookie }))).status).toBe(500);
      });
    }
  });

  it('answers the API path and both remote-function transports the same', async () => {
    const kit = await createKitRuntime(createAuthHandle({ config, repos: createMockRepos() }));
    await expectRefusal(await kit.respond(request('/api/%c0')), '/api/');
    // A remote call takes its pathname from the client's header.
    await expectRefusal(
      await kit.respond(
        request('/_app/remote/abc/fn', { headers: { 'x-sveltekit-pathname': '/%c0' } })
      ),
      'the /_app/remote/ transport'
    );
    await expectRefusal(
      await kit.respond(
        new Request('https://app.test/%c0?/remote=abc', {
          method: 'POST',
          headers: { origin: 'https://app.test' }
        })
      ),
      'the ?/remote= form fallback'
    );
  });
});

// Under Kit's own pipeline, so what is read is what reaches the wire; the
// reference is a response the same handle hands to `resolve`.
describe('createAuthHandle — security headers on the answers it builds itself', () => {
  // Read off the function rather than copied: every header it sets under the
  // defaults in a secure deployment, which `config` is.
  const names = [...applySecurityHeaders(new Response(), { secure: true }).headers.keys()];
  const securityHeaders = (response: Response) =>
    Object.fromEntries(names.map((name) => [name, response.headers.get(name)]));
  const request = (path: string, init: RequestInit = {}) =>
    new Request(`https://app.test${path}`, init);

  /** What `resolve` gets: a public page, which the empty manifest answers with Kit's 404. */
  async function reference(kit: Awaited<ReturnType<typeof createKitRuntime>>) {
    const resolved = await kit.respond(request('/auth/login'));
    expect(resolved.status).toBe(404);
    expect(kit.layoutLoad, 'Kit rendered it, so it went through resolve').toHaveBeenCalled();
    const expected = securityHeaders(resolved);
    expect(names, 'something to compare').not.toEqual([]);
    expect(Object.values(expected), 'the reference carries every one').not.toContain(null);
    return expected;
  }

  const answers: Array<[string, () => Request, number, string]> = [
    ['the guard 401 on an API path', () => request('/api/data'), 401, 'not_authenticated'],
    [
      'the remote default-deny on /_app/remote/',
      () => request('/_app/remote/abc/fn', { headers: { 'x-sveltekit-pathname': '/auth/login' } }),
      401,
      'not_authenticated'
    ],
    [
      'the remote default-deny on the ?/remote= form fallback',
      () =>
        request('/auth/login?/remote=abc', {
          method: 'POST',
          headers: { origin: 'https://app.test' }
        }),
      401,
      'not_authenticated'
    ],
    ['the CSRF 403', () => request('/api/data', { method: 'POST' }), 403, 'csrf_failed']
  ];
  for (const [label, makeRequest, status, code] of answers) {
    it(`gives ${label} what resolve gets`, async () => {
      const kit = await createKitRuntime(createAuthHandle({ config, repos: createMockRepos() }));
      const expected = await reference(kit);
      const response = await kit.respond(makeRequest());
      expect(response.status).toBe(status);
      expect((await response.json()).code).toBe(code);
      expect(securityHeaders(response)).toEqual(expected);
    });
  }

  it('keeps the cookies on the guard 401, one header each', async () => {
    // An unknown refresh token ends the session, which clears both cookies.
    const kit = await createKitRuntime(
      createAuthHandle({
        config: { ...config, refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' } },
        repos: {
          ...createMockRepos(),
          refreshToken: createInMemoryRefreshTokenRepository(createInMemoryStore())
        }
      })
    );
    const expected = await reference(kit);
    const response = await kit.respond(
      request('/api/data', { headers: { cookie: 'refresh=not-a-token' } })
    );
    expect(response.status).toBe(401);
    expect(securityHeaders(response)).toEqual(expected);
    const cleared = response.headers.getSetCookie();
    expect(cleared.map((header) => header.split('=')[0]).sort()).toEqual(['refresh', 'session']);
    expect(cleared.every((header) => header.includes('Max-Age=0'))).toBe(true);
  });

  it("leaves the guard's login redirect to Kit — cookies on, security headers off", async () => {
    // The redirect is thrown, so Kit builds it: a 302 for a page, a JSON
    // redirect for a data request, the staged clear written onto both. A 302
    // the hook returned would lose that clear on the data request.
    const repos = createMockRepos({
      findById: vi.fn().mockResolvedValue(createMockUser({ tokenVersion: 1 }))
    });
    const kit = await createKitRuntime(createAuthHandle({ config, repos }));
    // The control: the same handle does set them on what it resolves.
    await reference(kit);
    const cookie = `session=${await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    )}`;
    const page = await kit.respond(request('/dashboard', { headers: { cookie } }));
    expect(page.status).toBe(302);
    expect(page.headers.get('location')).toBe('/auth/login?redirectTo=%2Fdashboard');
    const data = await kit.respond(request('/dashboard/__data.json', { headers: { cookie } }));
    expect(data.status).toBe(200);
    expect(await data.json()).toMatchObject({ type: 'redirect', status: 302 });
    for (const [label, response] of [
      ['the data request', data],
      ['the page', page]
    ] as const) {
      expect(response.headers.getSetCookie(), label).toEqual([
        expect.stringMatching(/^session=; Max-Age=0;/)
      ]);
      expect(Object.values(securityHeaders(response)), label).toEqual(names.map(() => null));
    }
  });
});

describe('createAuthHandle — remote-function guard', () => {
  // Regression for the x-sveltekit-pathname spoof (issue #43): for a remote
  // request event.url.pathname is client-controlled (SvelteKit rewrites it from
  // the header before this hook), so a public route in the path must NOT make
  // the request public. The guard keys on the unspoofable event.isRemoteRequest.
  it('rejects an unauthenticated remote request even when the (spoofable) path is public', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({ path: '/auth/login', isRemoteRequest: true });
    const resolve = vi.fn().mockResolvedValue(new Response('leaked'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(401);
    expect((await response.json()).code, 'remote guard shares the unified shape').toBe(
      'not_authenticated'
    );
    expect(resolve).not.toHaveBeenCalled();
  });

  it('returns 401 (not a 302 redirect) for an unauthenticated remote request', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    // A non-public path would 302-redirect a normal browser request; a remote
    // request must get a machine-readable 401 instead of a redirect to HTML.
    const event = createMockEvent({ path: '/dashboard', isRemoteRequest: true });
    const resolve = vi.fn();

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('lets an authenticated remote request through', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    );
    const event = createMockEvent({
      path: '/auth/login',
      sessionCookie: token,
      isRemoteRequest: true
    });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(200);
    expect(resolve).toHaveBeenCalled();
  });

  it('allows unauthenticated remote requests when allowUnauthenticatedRemote is set', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos, allowUnauthenticatedRemote: true });
    const event = createMockEvent({ path: '/dashboard', isRemoteRequest: true });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(200);
    expect(resolve).toHaveBeenCalled();
  });

  // Regression for the second transport (issue #43 follow-up): the no-JS
  // <form action="?/remote=…"> fallback dispatches the remote function from the
  // /remote search param through the page pipeline, with event.isRemoteRequest
  // left false and the *real* (unspoofed) pathname. A public path must not wave
  // it past the guard. POST → needs a same-origin header to clear CSRF (step 1).
  it('rejects an unauthenticated form() no-JS fallback POST (?/remote=) on a public path', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({
      path: '/auth/login?/remote=deleteAccount',
      method: 'POST',
      origin: 'http://localhost:3000',
      isRemoteRequest: false
    });
    const resolve = vi.fn().mockResolvedValue(new Response('leaked'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(401);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('lets an authenticated form() no-JS fallback POST through', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    );
    const event = createMockEvent({
      path: '/dashboard?/remote=updateProfile',
      method: 'POST',
      origin: 'http://localhost:3000',
      sessionCookie: token,
      isRemoteRequest: false
    });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(200);
    expect(resolve).toHaveBeenCalled();
  });

  // Precision of the /remote detection: a normal page action named "remote"
  // serializes to ?/remote with an EMPTY value, which SvelteKit runs as a plain
  // action (get_remote_action is falsy). It must stay on the path guard, so an
  // unauthenticated POST to a public path is not spuriously default-denied.
  it('does not treat a normal action named "remote" (empty ?/remote) as a remote call', async () => {
    const repos = createMockRepos();
    const handle = createAuthHandle({ config, repos });
    const event = createMockEvent({
      path: '/auth/login?/remote',
      method: 'POST',
      origin: 'http://localhost:3000',
      isRemoteRequest: false
    });
    const resolve = vi.fn().mockResolvedValue(new Response('OK'));

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(200);
    expect(resolve).toHaveBeenCalled();
  });
});

describe('createAuthHandle — refresh-token rotation', () => {
  const rotationConfig: AuthConfig = {
    appUrl: 'https://app.test',
    jwt: { secret: 'test-secret', expiresIn: '1h' },
    refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' }
  };

  function reposWithRefresh(): Repositories {
    const refreshRepo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    return { ...createMockRepos(), refreshToken: refreshRepo };
  }

  it('rotates transparently when the access token is missing but the refresh cookie is valid', async () => {
    // Fake timers: the replay step below must land OUTSIDE the 10s grace
    // window, and repo reads return detached copies (backdating a returned
    // record's revokedAt would not reach the store).
    vi.useFakeTimers();
    try {
      const repos = reposWithRefresh();
      const { token } = await issueRefreshToken(repos.refreshToken!, 'user-1', {
        refreshTokenTtl: '30d'
      });
      const handle = createAuthHandle({ config: rotationConfig, repos });

      const event = createMockEvent({ path: '/dashboard', refreshCookie: token });
      const resolve = vi.fn(async () => new Response('OK'));

      await handle({ event: asEvent(event), resolve });

      expect(event.locals.user).toBeDefined();
      expect((event.locals.user as { id?: string }).id).toBe('user-1');
      // A fresh access cookie is written
      expect(
        (event as { _cookieStore: Map<string, string> })._cookieStore.get('session')
      ).toBeDefined();
      // The old refresh token is revoked, the new one is in the cookie
      const stillSameCookie = (event as { _cookieStore: Map<string, string> })._cookieStore.get(
        'refresh'
      );
      expect(stillSameCookie).toBeDefined();
      expect(stillSameCookie).not.toBe(token);

      // Reusing the old (now-revoked) refresh token OUTSIDE the grace window
      // triggers family revoke. Inside the grace window it's treated as a
      // concurrent-rotation race (see the `race_ok` test below).
      vi.advanceTimersByTime(11_000);

      const event2 = createMockEvent({ path: '/api/data', refreshCookie: token });
      const response2 = await handle({ event: asEvent(event2), resolve });
      expect(response2.status).toBe(401);

      // And the freshly-issued successor is now also revoked
      const hash = hashToken(stillSameCookie!);
      const record = await repos.refreshToken!.findByHash(hash);
      expect(record?.revokedAt).toBeInstanceOf(Date);
    } finally {
      vi.useRealTimers();
    }
  });

  it('mints a session cookie that verifies on the next request (payload round-trip)', async () => {
    // Test-review mutation finding: dropping a claim from sessionPayload kept
    // the whole suite green — every rotation "succeeded" while minting dead
    // cookies (verify fails closed on a missing claim), so login would
    // silently produce permanently unauthenticated sessions.
    const repos = reposWithRefresh();
    const { token } = await issueRefreshToken(repos.refreshToken!, 'user-1', {
      refreshTokenTtl: '30d'
    });
    const handle = createAuthHandle({ config: rotationConfig, repos });

    const first = createMockEvent({ path: '/dashboard', refreshCookie: token });
    await handle({ event: asEvent(first), resolve: vi.fn(async () => new Response('OK')) });
    const mintedSession = (first as { _cookieStore: Map<string, string> })._cookieStore.get(
      'session'
    );
    expect(mintedSession).toBeDefined();

    // Feed the freshly minted access cookie into a second request WITHOUT a
    // refresh cookie: it must authenticate on its own.
    const second = createMockEvent({ path: '/dashboard', sessionCookie: mintedSession });
    await handle({ event: asEvent(second), resolve: vi.fn(async () => new Response('OK')) });
    expect(second.locals.user).toBeDefined();
    expect((second.locals.user as { id?: string }).id).toBe('user-1');
  });

  // A killed family keeps the rotated predecessor's stamp; only its live head
  // is gone. Without the family check, the spent cookie stayed a valid key for
  // ten seconds after the kill — measured: `revokeFamily` → the replay minted
  // a session; bump + `revokeAllForUser` → a session carrying the NEW
  // tokenVersion, and the follow-up request with it was authenticated.
  it('refuses a spent refresh cookie inside the grace window once its family was revoked', async () => {
    const repos = reposWithRefresh();
    const { token, record } = await issueRefreshToken(repos.refreshToken!, 'user-1', {
      refreshTokenTtl: '30d'
    });
    const handle = createAuthHandle({ config: rotationConfig, repos });
    const resolve = vi.fn(async () => new Response('OK'));

    const first = createMockEvent({ path: '/dashboard', refreshCookie: token });
    await handle({ event: asEvent(first), resolve });
    expect(first.locals.user, 'T1 rotated to T2').toBeDefined();

    await repos.refreshToken!.revokeFamily(record.family);

    const replay = createMockEvent({ path: '/api/data', refreshCookie: token });
    const response = await handle({ event: asEvent(replay), resolve });
    expect(response.status).toBe(401);
    expect(replay.locals.user).toBeNull();
    expect(replay._cookieStore.get('session'), 'no session minted').toBeUndefined();
    expect(replay._cookieStore.get('refresh'), 'refresh cookie cleared').toBeUndefined();
  });

  it('mints no session for the spent cookie after a tokenVersion bump + revokeAllForUser', async () => {
    // change-password's pair: the bump kills access tokens, revokeAllForUser the
    // refresh families. The user repo has to carry the bump for real here — a
    // minted session would otherwise fail on the generation check by accident.
    let tokenVersion = 0;
    const repos: Repositories = {
      user: createMockUserRepository({
        findById: vi.fn(async () => createMockUser({ tokenVersion })),
        incrementTokenVersion: vi.fn(async () => {
          tokenVersion += 1;
        })
      }),
      invitation: createMockInvitationRepository(),
      refreshToken: createInMemoryRefreshTokenRepository(createInMemoryStore())
    };
    const { token } = await issueRefreshToken(repos.refreshToken!, 'user-1', {
      refreshTokenTtl: '30d'
    });
    const handle = createAuthHandle({ config: rotationConfig, repos });
    const resolve = vi.fn(async () => new Response('OK'));

    const first = createMockEvent({ path: '/dashboard', refreshCookie: token });
    await handle({ event: asEvent(first), resolve });
    expect(first.locals.user, 'T1 rotated to T2').toBeDefined();

    await repos.user.incrementTokenVersion('user-1');
    await repos.refreshToken!.revokeAllForUser('user-1');

    const replay = createMockEvent({ path: '/api/data', refreshCookie: token });
    expect((await handle({ event: asEvent(replay), resolve })).status).toBe(401);
    const minted = replay._cookieStore.get('session');
    expect(minted, 'no session minted for a killed family').toBeUndefined();

    // Whatever the replay left in the jar must not authenticate the next request.
    const followUp = createMockEvent({ path: '/api/data', sessionCookie: minted });
    expect((await handle({ event: asEvent(followUp), resolve })).status).toBe(401);
    expect(followUp.locals.user).toBeNull();
  });

  // The kill can land between any two awaits of the rotation. The invariant is
  // not "the kill is seen" but "no interleaving leaves an authenticated
  // follow-up": either the successor read sees the kill (no session), or the
  // kill is later than every read and the session carries the OLD generation,
  // which the next request's generation check refuses. Measured with that read
  // *before* `findUser`: a kill in between minted a session on the NEW
  // generation, and the follow-up request passed.
  it.each([
    { label: 'before findUser', at: 'findUser' as const },
    { label: 'after the successor read', at: 'findById' as const },
    { label: 'after that read without findById', at: 'listActiveByUser' as const }
  ])(
    'never lets a bump + revokeAllForUser landing $label yield an authenticated follow-up',
    async ({ at }) => {
      let tokenVersion = 0;
      const inner = createInMemoryRefreshTokenRepository(createInMemoryStore());
      let armed = false;
      const kill = async () => {
        if (!armed) return;
        armed = false;
        tokenVersion += 1;
        await inner.revokeAllForUser('user-1');
      };
      const repos: Repositories = {
        user: createMockUserRepository({
          findById: vi.fn(async () => {
            if (at === 'findUser') await kill();
            return createMockUser({ tokenVersion });
          })
        }),
        invitation: createMockInvitationRepository(),
        refreshToken: {
          ...inner,
          findById:
            at === 'listActiveByUser'
              ? undefined
              : async (id) => {
                  const row = (await inner.findById?.(id)) ?? null;
                  if (at === 'findById') await kill();
                  return row;
                },
          listActiveByUser: async (userId) => {
            const rows = await inner.listActiveByUser(userId);
            if (at === 'listActiveByUser') await kill();
            return rows;
          }
        }
      };
      const { token } = await issueRefreshToken(inner, 'user-1', { refreshTokenTtl: '30d' });
      const handle = createAuthHandle({ config: rotationConfig, repos });
      const resolve = vi.fn(async () => new Response('OK'));

      const first = createMockEvent({ path: '/dashboard', refreshCookie: token });
      await handle({ event: asEvent(first), resolve });
      expect(first.locals.user, 'T1 rotated to T2').toBeDefined();

      // The replay inside the grace window, with the kill armed to land at `at`.
      armed = true;
      const replay = createMockEvent({ path: '/api/data', refreshCookie: token });
      await handle({ event: asEvent(replay), resolve });
      expect(armed, 'the kill did land').toBe(false);

      const followUp = createMockEvent({
        path: '/api/data',
        sessionCookie: replay._cookieStore.get('session')
      });
      expect((await handle({ event: asEvent(followUp), resolve })).status).toBe(401);
      expect(followUp.locals.user).toBeNull();
    }
  );

  it('refuses a late request of a session rotated twice without signing its browser out', async () => {
    // Only an adapter without `findById` refuses it at all.
    const repos = reposWithRefresh();
    repos.refreshToken!.findById = undefined;
    const { token } = await issueRefreshToken(repos.refreshToken!, 'user-1', {
      refreshTokenTtl: '30d'
    });
    const handle = createAuthHandle({ config: rotationConfig, repos });
    const resolve = vi.fn(async () => new Response('OK'));
    const send = async (refreshCookie: string | undefined) => {
      const event = createMockEvent({ path: '/api/data', refreshCookie });
      return { event, response: await handle({ event: asEvent(event), resolve }) };
    };
    const first = await send(token);
    const second = await send(first.event._cookieStore.get('refresh'));

    const late = await send(token);

    expect(late.response.status).toBe(401);
    expect(late.response.headers.getSetCookie(), 'touches no cookie').toEqual([]);
    const next = await send(second.event._cookieStore.get('refresh'));
    expect(next.event.locals.user, 'the browser is still signed in').toBeTruthy();
  });

  it('clears both cookies when the refresh cookie is invalid', async () => {
    const repos = reposWithRefresh();
    const handle = createAuthHandle({ config: rotationConfig, repos });

    // Seed a stale access cookie alongside the bad refresh cookie so the
    // "both" in this test's name is actually asserted (test-review gap 3).
    const event = createMockEvent({
      path: '/api/data',
      sessionCookie: 'stale-session',
      refreshCookie: 'not-a-token'
    });
    const resolve = vi.fn();

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(401);
    expect(event.locals.user).toBeNull();
    const store = (event as { _cookieStore: Map<string, string> })._cookieStore;
    expect(store.get('session'), 'access cookie cleared').toBeUndefined();
    expect(store.get('refresh'), 'refresh cookie cleared').toBeUndefined();
  });

  it('falls back to the normal "no session" path when neither cookie is present', async () => {
    const repos = reposWithRefresh();
    const handle = createAuthHandle({ config: rotationConfig, repos });

    const event = createMockEvent({ path: '/api/data' });
    const response = await handle({ event: asEvent(event), resolve: vi.fn() });
    expect(response.status).toBe(401);
    expect(event.locals.user).toBeNull();
  });
});

describe('createAuthHandle — transformUser', () => {
  const ok = () => vi.fn().mockResolvedValue(new Response('OK'));

  async function authedEvent(path = '/dashboard') {
    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    );
    return createMockEvent({ path, sessionCookie: token });
  }

  it('replaces locals.user with the transform result', async () => {
    const handle = createAuthHandle({
      config: { ...config, hooks: { transformUser: (user) => ({ ...user, tenant: 'acme' }) } },
      repos: createMockRepos()
    });
    const event = await authedEvent();

    await handle({ event: asEvent(event), resolve: ok() });
    expect(event.locals.user).toMatchObject({ id: 'user-1', tenant: 'acme' });
  });

  it('passes the sanitized user (no passwordHash) and the event to the transform', async () => {
    const repos = createMockRepos({
      findById: vi.fn().mockResolvedValue(createMockUser({ passwordHash: 'secret-hash' }))
    });
    const transformUser = vi.fn((user: AuthUser, _event: RequestEvent) => user);
    const handle = createAuthHandle({ config: { ...config, hooks: { transformUser } }, repos });
    const event = await authedEvent();

    await handle({ event: asEvent(event), resolve: ok() });

    expect(transformUser).toHaveBeenCalledTimes(1);
    const [userArg, eventArg] = transformUser.mock.calls[0];
    expect(userArg).not.toHaveProperty('passwordHash');
    expect(userArg).toMatchObject({ id: 'user-1', email: 'test@test.com' });
    expect(eventArg).toBe(event);
  });

  it('awaits an async transform', async () => {
    const handle = createAuthHandle({
      config: {
        ...config,
        hooks: { transformUser: async (user) => ({ ...user, plan: await Promise.resolve('pro') }) }
      },
      repos: createMockRepos()
    });
    const event = await authedEvent();

    await handle({ event: asEvent(event), resolve: ok() });
    expect((event.locals.user as { plan?: string }).plan).toBe('pro');
  });

  it('leaves locals.user as the plain AuthUser when no transform is configured', async () => {
    const handle = createAuthHandle({ config, repos: createMockRepos() });
    const event = await authedEvent();

    await handle({ event: asEvent(event), resolve: ok() });
    expect(event.locals.user).toMatchObject({ id: 'user-1', role: 'admin' });
    expect(event.locals.user as object).not.toHaveProperty('passwordHash');
  });

  it('fails the request when the transform throws', async () => {
    const handle = createAuthHandle({
      config: {
        ...config,
        hooks: {
          transformUser: () => {
            throw new Error('enrichment boom');
          }
        }
      },
      repos: createMockRepos()
    });
    const event = await authedEvent();

    await expect(handle({ event: asEvent(event), resolve: ok() })).rejects.toThrow(
      'enrichment boom'
    );
  });

  it('survives a throwing transform on the refresh-rotation path without burning the family', async () => {
    // Fake timers: the second rotation below must land outside the 10s grace.
    vi.useFakeTimers();
    try {
      const refreshRepo = createInMemoryRefreshTokenRepository(createInMemoryStore());
      const revokeFamily = vi.spyOn(refreshRepo, 'revokeFamily');
      const repos = { ...createMockRepos(), refreshToken: refreshRepo };
      const { token } = await issueRefreshToken(refreshRepo, 'user-1', { refreshTokenTtl: '30d' });
      const logger = { warn: vi.fn(), error: vi.fn() };
      const handle = createAuthHandle({
        config: {
          ...config,
          logger,
          refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' },
          hooks: {
            transformUser: () => {
              throw new Error('enrichment boom');
            }
          }
        },
        repos
      });

      // By the time the transform runs, the successor row is written and the
      // predecessor CAS-revoked, with both cookies staged on the event. The
      // guard's 302 is one of the three paths that deliver them; a throw out
      // of the hook leaves by none, and the browser replays the spent token.
      const event = createMockEvent({ path: '/dashboard', refreshCookie: token });
      await expect(handle({ event: asEvent(event), resolve: ok() })).rejects.toMatchObject({
        status: 302
      });

      expect(event.locals.user).toBeNull();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringContaining('transformUser'),
        expect.any(Error)
      );

      const successor = event._cookieStore.get('refresh');
      expect(successor).toBeDefined();
      expect(successor).not.toBe(token);

      // The line is alive: the successor still rotates outside the grace
      // window, and nothing was ever reported as stolen.
      vi.advanceTimersByTime(11_000);
      const next = createMockEvent({ path: '/dashboard', refreshCookie: successor });
      await expect(handle({ event: asEvent(next), resolve: ok() })).rejects.toMatchObject({
        status: 302
      });
      expect(next._cookieStore.get('refresh')).not.toBe(successor);
      expect(revokeFamily).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('applies the transform on the refresh-rotation path', async () => {
    const refreshRepo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const repos = { ...createMockRepos(), refreshToken: refreshRepo };
    const { token } = await issueRefreshToken(refreshRepo, 'user-1', { refreshTokenTtl: '30d' });
    const handle = createAuthHandle({
      config: {
        ...config,
        refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' },
        hooks: { transformUser: (user) => ({ ...user, tenant: 'acme' }) }
      },
      repos
    });
    const event = createMockEvent({ path: '/dashboard', refreshCookie: token });

    await handle({ event: asEvent(event), resolve: ok() });
    expect(event.locals.user).toMatchObject({ id: 'user-1', tenant: 'acme' });
  });
});

describe('createAuthHandle — csrf.exempt (cookieless machine routes)', () => {
  const ok = () => vi.fn().mockResolvedValue(new Response('OK'));
  type Exempt = NonNullable<NonNullable<AuthHandleOptions['csrf']>['exempt']>;
  const build = (exempt: Exempt, extra: Partial<AuthHandleOptions> = {}) => {
    const logger = { warn: vi.fn(), error: vi.fn() };
    const repos = createMockRepos();
    const handle = createAuthHandle({
      config: { ...config, logger },
      repos,
      csrf: { exempt },
      ...extra
    });
    return { handle, logger, repos };
  };
  const machinePost = (path: string, extra: Partial<Parameters<typeof createMockEvent>[0]> = {}) =>
    createMockEvent({ path, method: 'POST', headers: { 'x-cron-secret': 's3cret' }, ...extra });

  it('lets a POST without Origin through on an exempt prefix, as unauthenticated', async () => {
    const { handle, repos } = build(['/api/cron/']);
    const event = machinePost('/api/cron/nightly');
    const resolve = ok();

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(200);
    expect(resolve).toHaveBeenCalledTimes(1);
    // The unauthenticated locals shape is set in full, not left undefined.
    expect(event.locals).toHaveProperty('user', null);
    expect(repos.user.findById).not.toHaveBeenCalled();
  });

  it('ignores a valid session cookie on an exempt route — locals.user stays null', async () => {
    const { handle, repos } = build(['/api/cron/']);
    const token = await createSessionToken(
      { userId: 'user-1', email: 'test@test.com', role: 'admin', tokenVersion: 0 },
      config.jwt
    );
    const event = machinePost('/api/cron/nightly', { sessionCookie: token });
    const resolve = ok();

    await handle({ event: asEvent(event), resolve });
    expect(resolve).toHaveBeenCalledTimes(1);
    expect(event.locals.user).toBeNull();
    // Cookieless means no session lookup at all, not a lookup whose result is dropped.
    expect(repos.user.findById).not.toHaveBeenCalled();
    // Positive control: the same cookie authenticates on a non-exempt route.
    const page = createMockEvent({ path: '/dashboard', sessionCookie: token });
    await handle({ event: asEvent(page), resolve: ok() });
    expect((page.locals.user as { id?: string }).id).toBe('user-1');
  });

  it('runs no refresh rotation for an exempt request', async () => {
    const refreshRepo = createInMemoryRefreshTokenRepository(createInMemoryStore());
    const { token } = await issueRefreshToken(refreshRepo, 'user-1', { refreshTokenTtl: '30d' });
    const handle = createAuthHandle({
      config: { ...config, refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' } },
      repos: { ...createMockRepos(), refreshToken: refreshRepo },
      csrf: { exempt: ['/api/cron/'] }
    });
    const event = machinePost('/api/cron/nightly', { refreshCookie: token });

    await handle({ event: asEvent(event), resolve: ok() });
    expect(event.locals.user).toBeNull();
    expect(event._cookieStore.get('session'), 'no session minted').toBeUndefined();
    expect(event._cookieStore.get('refresh'), 'refresh cookie untouched').toBe(token);
  });

  it('keeps the 403 for a POST without Origin outside the exempt list', async () => {
    const { handle } = build(['/api/cron/']);
    const event = machinePost('/api/orders');
    const resolve = ok();

    const response = await handle({ event: asEvent(event), resolve });
    expect(response.status).toBe(403);
    expect((await response.json()).code).toBe('csrf_failed');
    expect(resolve).not.toHaveBeenCalled();
  });

  it('accepts a predicate over the event', async () => {
    const { handle } = build((event) => event.request.headers.has('x-cron-secret'));
    const withHeader = machinePost('/api/cron/nightly');
    const withHeaderResolve = ok();
    expect((await handle({ event: asEvent(withHeader), resolve: withHeaderResolve })).status).toBe(
      200
    );
    expect(withHeaderResolve).toHaveBeenCalledTimes(1);
    expect(withHeader.locals.user).toBeNull();

    // Same path, header missing: the predicate says no, the Origin gate answers.
    const without = createMockEvent({ path: '/api/cron/nightly', method: 'POST' });
    const withoutResolve = ok();
    expect((await handle({ event: asEvent(without), resolve: withoutResolve })).status).toBe(403);
    expect(withoutResolve).not.toHaveBeenCalled();
  });

  it('a throwing predicate fails the request instead of deciding either way', async () => {
    const { handle } = build(() => {
      throw new Error('predicate boom');
    });
    await expect(
      handle({ event: asEvent(machinePost('/api/cron/nightly')), resolve: ok() })
    ).rejects.toThrow('predicate boom');
  });

  it('an exact entry matches that pathname alone, not a longer one', async () => {
    const { handle } = build([{ path: '/api/cron', exact: true }]);
    const exact = machinePost('/api/cron');
    const exactResolve = ok();
    expect((await handle({ event: asEvent(exact), resolve: exactResolve })).status).toBe(200);
    expect(exactResolve).toHaveBeenCalledTimes(1);

    const longer = machinePost('/api/cron/nightly');
    const longerResolve = ok();
    expect((await handle({ event: asEvent(longer), resolve: longerResolve })).status).toBe(403);
    expect(longerResolve).not.toHaveBeenCalled();
  });

  it('never exempts a remote-function request — its pathname is client-controlled', async () => {
    const { handle } = build(['/api/cron/']);
    // Transport 1: /_app/remote/… with a spoofed public-looking pathname.
    const spoofed = createMockEvent({ path: '/api/cron/nightly', isRemoteRequest: true });
    const spoofedResolve = ok();
    expect((await handle({ event: asEvent(spoofed), resolve: spoofedResolve })).status).toBe(401);
    expect(spoofedResolve).not.toHaveBeenCalled();
    // Transport 2: the no-JS ?/remote= form fallback on the real pathname.
    const fallback = createMockEvent({
      path: '/api/cron/nightly?/remote=runJob',
      method: 'POST',
      origin: 'http://localhost:3000'
    });
    const fallbackResolve = ok();
    expect((await handle({ event: asEvent(fallback), resolve: fallbackResolve })).status).toBe(401);
    expect(fallbackResolve).not.toHaveBeenCalled();
    // The predicate is not even consulted for either.
    const predicate = vi.fn(() => true);
    const { handle: predicated } = build(predicate);
    await predicated({ event: asEvent(spoofed), resolve: ok() });
    expect(predicate).not.toHaveBeenCalled();
  });

  it('still applies the security headers to an exempt response', async () => {
    const { handle } = build(['/api/cron/']);
    const response = await handle({
      event: asEvent(machinePost('/api/cron/nightly')),
      resolve: ok()
    });
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains'
    );
  });

  it('seeds no CSRF cookie on an exempt safe request even with doubleSubmit on', async () => {
    const handle = createAuthHandle({
      config: { ...config, csrf: { doubleSubmit: true } },
      repos: createMockRepos(),
      csrf: { exempt: ['/api/cron/'] }
    });
    const event = createMockEvent({ path: '/api/cron/status' });
    await handle({ event: asEvent(event), resolve: ok() });
    expect(event._cookieStore.size, 'cookieless in both directions').toBe(0);
    // Positive control: a public page request does get the cookie.
    const page = createMockEvent({ path: '/auth/login' });
    await handle({ event: asEvent(page), resolve: ok() });
    expect(page._cookieStore.size).toBe(1);
  });

  it("refuses a bare '/' at construction — nothing would be left on", () => {
    expect(() => build(['/'])).toThrow(
      /csrf\.exempt contains '\/' as a prefix, which exempts every route/
    );
    expect(() => build(['/'])).toThrow(/exempt: \(\) => true/);
    // The exact landing page and a real machine prefix construct, silently.
    expect(build([{ path: '/', exact: true }]).logger.warn).not.toHaveBeenCalled();
    expect(build(['/api/cron/']).logger.warn).not.toHaveBeenCalled();
    // Positive control: publicRoutes keeps its warning for the same entry.
    const logger = { warn: vi.fn(), error: vi.fn() };
    createAuthHandle({
      config: { ...config, logger },
      repos: createMockRepos(),
      publicRoutes: ['/']
    });
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining("publicRoutes contains '/' as a prefix, which exempts every route")
    );
  });

  it("refuses an entry that covers the package's own /api/auth/ routes", () => {
    // Every shipped handler resolves its user from the session cookie itself,
    // so an exemption here would be a cookie-authorised route with the gate off.
    const covering: PublicRoute[][] = [
      ['/api/'],
      ['/api'],
      ['/api/auth/'],
      ['/api/auth'],
      ['/api/auth/login'],
      ['/a'],
      [{ path: '/api/auth/login', exact: true }],
      ['/api/cron/', '/api/']
    ];
    for (const list of covering) {
      expect(() => build(list), JSON.stringify(list)).toThrow(
        /csrf\.exempt entry .* covers \/api\/auth\//
      );
    }
    const clear: PublicRoute[][] = [
      ['/api/cron/'],
      ['/api/authz/'],
      ['/oauth/token'],
      [{ path: '/api/auth', exact: true }],
      [{ path: '/', exact: true }],
      []
    ];
    for (const list of clear) {
      expect(() => build(list), JSON.stringify(list)).not.toThrow();
    }
    // publicRoutes is not subject to it: '/api/' is a legitimate public prefix there.
    expect(() =>
      createAuthHandle({ config, repos: createMockRepos(), publicRoutes: ['/api/'] })
    ).not.toThrow();
  });

  it('an async predicate or a truthy non-true return exempts nothing', async () => {
    const predicates = [async () => true, () => 1] as unknown as Array<
      (event: RequestEvent) => boolean
    >;
    for (const predicate of predicates) {
      const { handle } = build(predicate);
      const event = machinePost('/api/cron/nightly');
      const resolve = ok();
      expect((await handle({ event: asEvent(event), resolve })).status).toBe(403);
      expect(resolve).not.toHaveBeenCalled();
    }
  });

  it("catches an async predicate's rejection, and reports the Promise and the rejection once each", async () => {
    const reason = new Error('async exempt rejected');
    const rejecting = async () => {
      throw reason;
    };
    const { handle, logger } = build(rejecting as unknown as (event: RequestEvent) => boolean);
    for (const path of ['/api/cron/nightly', '/api/cron/hourly']) {
      const resolve = ok();
      expect((await handle({ event: asEvent(machinePost(path)), resolve })).status).toBe(403);
      expect(resolve).not.toHaveBeenCalled();
    }
    // Let the rejections settle inside this test: left unhandled, they fail
    // the run (and end a Node process).
    await new Promise((settle) => setTimeout(settle, 0));
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('csrf.exempt predicate returned a Promise.')
    );
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringContaining('csrf.exempt predicate returned a Promise that rejected'),
      reason
    );
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it('a page action named "remote" (empty ?/remote) on an exempt path stays exempt', async () => {
    const { handle } = build(['/api/cron/']);
    const event = machinePost('/api/cron/nightly?/remote');
    const resolve = ok();
    expect((await handle({ event: asEvent(event), resolve })).status).toBe(200);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it('refuses an entry that does not start with a slash, naming csrf.exempt', () => {
    expect(() => build(['api/cron'])).toThrow(/csrf\.exempt entry .* must start with '\/'/);
  });

  it('exempts nothing by default: a GET on a would-be machine route is still guarded', async () => {
    const { handle } = build([]);
    const event = createMockEvent({ path: '/api/cron/nightly' });
    expect((await handle({ event: asEvent(event), resolve: ok() })).status).toBe(401);
  });
});

describe('createAuthHandle refresh-token wiring', () => {
  // config.refreshToken without repos.refreshToken would silently skip the
  // hook's transparent-rotation branch (2a) — assertReposMatchConfig makes it
  // fail loud at wiring time instead.
  it('throws when refreshToken is configured but repos.refreshToken is missing', () => {
    expect(() =>
      createAuthHandle({ config: { ...config, refreshToken: {} }, repos: createMockRepos() })
    ).toThrow(/repos\.refreshToken is missing/);
  });

  it('does not throw when the refreshToken repo is present', () => {
    expect(() =>
      createAuthHandle({
        config: { ...config, refreshToken: {} },
        repos: {
          ...createMockRepos(),
          refreshToken: createInMemoryRefreshTokenRepository(createInMemoryStore())
        }
      })
    ).not.toThrow();
  });

  it('does not throw when refreshToken is not configured at all', () => {
    expect(() => createAuthHandle({ config, repos: createMockRepos() })).not.toThrow();
  });
});

describe('createAuthHandle JWT config validation (ES256 wiring)', () => {
  // The hook is wired independently of createAuthDeps, so it must run the
  // same fail-loud JWT config check — an ES256 config without its signing key
  // would otherwise only surface as per-request verification failures.
  it('throws at wiring time when jwt.secret is unset', () => {
    expect(() =>
      createAuthHandle({
        config: { ...config, jwt: { secret: undefined } as unknown as AuthConfig['jwt'] },
        repos: createMockRepos()
      })
    ).toThrow(/jwt\.secret must be a non-empty string/);
  });

  it('throws at wiring time when algorithm ES256 lacks a signingKey', () => {
    expect(() =>
      createAuthHandle({
        config: { ...config, jwt: { secret: 'test-secret', algorithm: 'ES256' } },
        repos: createMockRepos()
      })
    ).toThrow(/signingKey is missing/);
  });
});
