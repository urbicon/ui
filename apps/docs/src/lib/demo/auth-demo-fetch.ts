/**
 * Mock backends for the auth live previews.
 *
 * The static docs site has no auth backend, so components that fetch on mount
 * (PasskeyManager, InvitationManager, VerifyEmailPage) would permanently render
 * their error state, and a form would end in one on submit. These factories return stateful `fetch`-compatible mocks
 * that are wired into the previews via the components' `fetcher` prop.
 *
 * The displayed code snippets (`Basic.svelte?raw`) intentionally keep showing
 * the real server-backed usage — only the rendered preview is mocked (see the
 * `BasicDemo.svelte` wrappers next to each example).
 */

import type { AuthUser } from '@urbicon-ui/auth';
import type { NotificationRecord } from '@urbicon-ui/auth/server';

const DAY = 24 * 60 * 60 * 1000;
const LATENCY_MS = 350;
const TOTP_CODE_RE = /^\d{6}$/;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function latency(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, LATENCY_MS));
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  try {
    return JSON.parse(typeof init?.body === 'string' ? init.body : '{}');
  } catch {
    return {};
  }
}

/** Shared signed-in user for the account/2FA previews (no real backend). */
export const demoAuthUser: AuthUser = {
  id: 'demo-user',
  email: 'sam@example.com',
  name: 'Sam Rivera',
  role: 'USER',
  emailVerified: true,
  totpEnabled: false
};

/**
 * Simulates the `createPasskeyHandlers` endpoints: a pre-filled passkey list and working
 * renames and deletes. A confirmation is deliberately answered with a clear demo notice
 * instead of WebAuthn options — triggering real prompts from a docs page would register a
 * useless credential in the visitor's authenticator.
 */
export function createPasskeyDemoFetcher(): typeof globalThis.fetch {
  let passkeys = [
    {
      credentialId: 'demo-macbook-touch-id',
      name: 'MacBook Touch ID',
      createdAt: new Date(Date.now() - 92 * DAY).toISOString(),
      lastUsedAt: new Date(Date.now() - 1 * DAY).toISOString(),
      aaguid: 'demo'
    },
    {
      credentialId: 'demo-iphone-face-id',
      name: 'iPhone Face ID',
      createdAt: new Date(Date.now() - 30 * DAY).toISOString(),
      lastUsedAt: null,
      aaguid: 'demo'
    }
  ];

  return async (input, init) => {
    const url = requestUrl(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    await latency();

    if (url.endsWith('/list')) {
      return json({ passkeys });
    }
    if (url.endsWith('/registration-options')) {
      return json(
        { error: 'Demo preview — registering a passkey requires the real server handlers.' },
        503
      );
    }
    if (method === 'DELETE') {
      const credentialId = decodeURIComponent(url.split('/').pop() ?? '');
      passkeys = passkeys.filter((p) => p.credentialId !== credentialId);
      return json({ success: true });
    }
    if (method === 'PATCH') {
      const credentialId = decodeURIComponent(url.split('/').pop() ?? '');
      const name = String(parseBody(init).name ?? '').trim();
      // The real handler refuses a blank name and trims what it stores, and it
      // answers with the stored row — the preview has to do all three, or the
      // panel here behaves differently from the one a consumer mounts.
      if (name === '') {
        return json({ error: 'Name is required.', code: 'validation_error' }, 400);
      }
      const stored = passkeys.find((p) => p.credentialId === credentialId);
      if (!stored) {
        return json({ error: 'Passkey not found.', code: 'passkey_not_found' }, 404);
      }
      stored.name = name;
      return json({ passkey: stored });
    }
    return json({ error: 'Not found' }, 404);
  };
}

/**
 * Simulates the invitation endpoints: a pre-filled list, working creates
 * (parsed from the POST body) and deletes. Like the real handler it returns the
 * invite link only when no mail was asked for.
 */
export function createInvitationDemoFetcher(): typeof globalThis.fetch {
  let nextId = 3;
  let invitations = [
    {
      id: 'demo-1',
      email: 'sam@example.com',
      role: 'ADMIN',
      usedAt: new Date(Date.now() - 5 * DAY).toISOString(),
      createdAt: new Date(Date.now() - 12 * DAY).toISOString()
    },
    {
      id: 'demo-2',
      email: 'alex@example.com',
      role: 'USER',
      usedAt: null,
      createdAt: new Date(Date.now() - 2 * DAY).toISOString()
    }
  ];

  return async (input, init) => {
    const url = requestUrl(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    await latency();

    if (method === 'GET') {
      return json({ invitations });
    }
    if (method === 'POST') {
      const body = parseBody(init);
      const email = String(body.email ?? 'invitee@example.com');
      if (invitations.some((i) => i.email === email)) {
        return json({ error: 'This email has already been invited.', code: 'email_invited' }, 409);
      }
      const invitation = {
        id: `demo-${nextId++}`,
        email,
        role: String(body.role ?? 'USER'),
        usedAt: null,
        createdAt: new Date().toISOString()
      };
      invitations = [invitation, ...invitations];
      if (body.sendEmail === true) return json({ invitation, emailSent: true }, 201);
      const query = new URLSearchParams({ token: 'demo-token', email: invitation.email });
      return json(
        {
          invitation,
          emailSent: false,
          inviteUrl: `https://app.example.com/auth/register?${query}`
        },
        201
      );
    }
    if (method === 'DELETE') {
      const id = url.split('/').pop() ?? '';
      invitations = invitations.filter((inv) => inv.id !== id);
      return json({ success: true });
    }
    return json({ error: 'Not found' }, 404);
  };
}

/**
 * Lets the sign-in, registration and password forms succeed with whatever is typed. A passkey is
 * answered with a notice instead of WebAuthn options, because none can be registered here.
 */
export function createAuthFormDemoFetcher(): typeof globalThis.fetch {
  return async (input) => {
    await latency();
    if (requestUrl(input).endsWith('/authentication-options')) {
      return json(
        { error: 'This preview has no passkeys. Sign in with any email and password.' },
        503
      );
    }
    return json({ success: true, user: demoAuthUser });
  };
}

/** Lets the VerifyEmailPage preview resolve to its success state. */
export function createVerifyEmailDemoFetcher(): typeof globalThis.fetch {
  return async () => {
    await latency();
    return json({ success: true });
  };
}

/**
 * Simulates the account endpoints (`/api/auth/account`): a profile rename that
 * round-trips the new name, always-success (enumeration-safe) email/password
 * changes, and a delete that explains it needs the real handlers — actually
 * deleting from a docs preview would be a confusing dead end.
 */
export function createAccountDemoFetcher(): typeof globalThis.fetch {
  let profile: AuthUser = { ...demoAuthUser };

  return async (input, init) => {
    const url = requestUrl(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    await latency();

    if (method === 'POST' && url.endsWith('/profile')) {
      const body = parseBody(init);
      if (typeof body.name === 'string' && body.name.trim()) {
        profile = { ...profile, name: body.name.trim() };
      }
      return json({ success: true, user: profile });
    }
    if (method === 'POST' && url.endsWith('/change-email')) {
      return json({ success: true });
    }
    if (method === 'POST' && url.endsWith('/change-password')) {
      return json({ success: true });
    }
    if (method === 'POST' && url.endsWith('/delete')) {
      return json(
        { error: 'Demo preview — deleting an account requires the real server handlers.' },
        503
      );
    }
    return json({ error: 'Not found' }, 404);
  };
}

/**
 * Simulates the session endpoints (`/api/auth/sessions`): a pre-filled list
 * with one "this device" row, working single-revokes and "sign out others".
 */
export function createSessionDemoFetcher(): typeof globalThis.fetch {
  let sessions = [
    {
      id: 'demo-current',
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      ip: '192.0.2.44' as string | null,
      lastActive: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
      current: true
    },
    {
      id: 'demo-iphone',
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      ip: '203.0.113.7' as string | null,
      lastActive: new Date(Date.now() - 2 * DAY).toISOString(),
      current: false
    },
    {
      id: 'demo-firefox',
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64; rv:124.0) Gecko/20100101 Firefox/124.0',
      ip: '198.51.100.23' as string | null,
      lastActive: new Date(Date.now() - 9 * DAY).toISOString(),
      current: false
    }
  ];

  return async (input, init) => {
    const url = requestUrl(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    await latency();

    if (method === 'POST' && url.endsWith('/revoke-others')) {
      sessions = sessions.filter((s) => s.current);
      return json({ success: true });
    }
    if (method === 'POST' && url.endsWith('/revoke')) {
      const { id } = parseBody(init);
      sessions = sessions.filter((s) => s.id !== id);
      return json({ success: true });
    }
    if (method === 'GET') {
      return json({ available: true, sessions });
    }
    return json({ error: 'Not found' }, 404);
  };
}

/**
 * Simulates the 2FA endpoints (`/api/auth/account/2fa`): setup returns a fixed
 * demo secret + otpauth URI, enable accepts any 6-digit code with any password
 * and returns backup codes, disable always succeeds. Nothing is verified.
 */
export function createTwoFactorDemoFetcher(): typeof globalThis.fetch {
  const secret = 'JBSWY3DPEHPK3PXP';
  const otpauthUri =
    'otpauth://totp/Urbicon%20UI:sam@example.com?secret=JBSWY3DPEHPK3PXP&issuer=Urbicon%20UI&algorithm=SHA1&digits=6&period=30';

  return async (input, init) => {
    const url = requestUrl(input);
    await latency();

    if (url.endsWith('/setup')) {
      return json({ secret, otpauthUri });
    }
    if (url.endsWith('/enable')) {
      const { code } = parseBody(init);
      if (typeof code !== 'string' || !TOTP_CODE_RE.test(code)) {
        return json(
          {
            error: 'Enter the 6-digit code from your authenticator app.',
            code: 'two_factor_setup_code_invalid'
          },
          400
        );
      }
      return json({
        success: true,
        backupCodes: [
          '4F6K-2QP7-MHD3-XW5A',
          'M3XT-7HD2-KQ4R-B6NE',
          'AZB2-C3D4-WY7F-LJ5S',
          'Z5YV-7X6W-GN2C-TR4H',
          'QWER-T234-PX6D-K7MA',
          'ASDF-5672-VB3J-NY4L',
          'ZXCV-H2F7-RQ6E-W3GK',
          'PLKU-3456-DS7M-CX2B',
          'HN4T-JB6Y-E5WQ-A7RF',
          'G7RD-X3LC-U2KP-V6ZN'
        ]
      });
    }
    if (url.endsWith('/disable')) {
      return json({ success: true });
    }
    return json({ error: 'Not found' }, 404);
  };
}

/** A notification the way the server stores one. */
export function demoNotification(
  fields: Pick<NotificationRecord, 'title'> & Partial<NotificationRecord>
): NotificationRecord {
  return {
    id: crypto.randomUUID(),
    userId: demoAuthUser.id,
    typeKey: 'order_shipped',
    body: null,
    url: null,
    icon: null,
    readAt: null,
    createdAt: new Date(),
    ...fields
  };
}

/**
 * Simulates the `createNotificationsHandlers` endpoints. The list starts with
 * two unread rows and a read one; reading and deleting change it. `receive`
 * stores one more, as `send()` does on a server before it goes out live.
 */
export function createNotificationDemo(): {
  fetcher: typeof globalThis.fetch;
  receive: (notification: NotificationRecord) => void;
} {
  const ago = (ms: number) => new Date(Date.now() - ms);
  let records: NotificationRecord[] = [
    demoNotification({
      id: 'demo-1',
      title: 'Order 1042 has shipped',
      body: 'It should arrive on Thursday.',
      createdAt: ago(5 * 60_000)
    }),
    demoNotification({ id: 'demo-2', title: 'Order 1039 has shipped', createdAt: ago(DAY / 8) }),
    demoNotification({
      id: 'demo-3',
      title: 'Order 1021 has shipped',
      createdAt: ago(3 * DAY),
      readAt: ago(2 * DAY)
    })
  ];
  const read = (n: NotificationRecord) => ({ ...n, readAt: n.readAt ?? new Date() });

  const fetcher: typeof globalThis.fetch = async (input, init) => {
    const [, id, action] = requestUrl(input).match(/\/notifications\/([^/?]+)(?:\/(\w+))?/) ?? [];
    const method = init?.method ?? 'GET';
    await latency();

    if (method === 'GET') return json({ notifications: records });
    if (method === 'DELETE') records = records.filter((n) => n.id !== id);
    else if (id === 'read-all') records = records.map(read);
    else if (action === 'read') records = records.map((n) => (n.id === id ? read(n) : n));
    else return json({ error: 'Not found' }, 404);
    return json({ success: true });
  };

  const receive = (notification: NotificationRecord) => {
    records = [notification, ...records];
  };

  return { fetcher, receive };
}
