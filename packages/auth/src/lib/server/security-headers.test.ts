import { describe, expect, it } from 'vitest';
import { applySecurityHeaders } from './security-headers.js';

function makeResponse(): Response {
  return new Response('body', {
    status: 201,
    statusText: 'Created',
    headers: { 'Content-Type': 'application/json' }
  });
}

describe('applySecurityHeaders — always-on headers', () => {
  it('sets the four baseline headers regardless of config', () => {
    const res = applySecurityHeaders(makeResponse());
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
    expect(res.headers.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('Permissions-Policy')).toBe('camera=(), microphone=(), geolocation=()');
  });

  it('preserves status, statusText, body and pre-existing headers', async () => {
    const res = applySecurityHeaders(makeResponse());
    expect(res.status).toBe(201);
    expect(res.statusText).toBe('Created');
    expect(res.headers.get('Content-Type')).toBe('application/json');
    expect(await res.text()).toBe('body');
  });
});

describe('applySecurityHeaders — HSTS', () => {
  it('emits the default policy when no options are passed (secure by default)', () => {
    const res = applySecurityHeaders(makeResponse());
    expect(res.headers.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains'
    );
  });

  it('emits the default policy when secure is true', () => {
    const res = applySecurityHeaders(makeResponse(), { secure: true });
    expect(res.headers.get('Strict-Transport-Security')).toBe(
      'max-age=63072000; includeSubDomains'
    );
  });

  it('does NOT emit HSTS when secure is false (non-HTTPS dev)', () => {
    const res = applySecurityHeaders(makeResponse(), { secure: false });
    expect(res.headers.get('Strict-Transport-Security')).toBeNull();
  });

  it('does NOT emit HSTS when hsts is explicitly false', () => {
    const res = applySecurityHeaders(makeResponse(), { hsts: false });
    expect(res.headers.get('Strict-Transport-Security')).toBeNull();
  });

  it('uses a custom HSTS policy verbatim', () => {
    const res = applySecurityHeaders(makeResponse(), {
      hsts: 'max-age=31536000; includeSubDomains; preload'
    });
    expect(res.headers.get('Strict-Transport-Security')).toBe(
      'max-age=31536000; includeSubDomains; preload'
    );
  });

  it('honours hsts:false even in a secure context', () => {
    const res = applySecurityHeaders(makeResponse(), { secure: true, hsts: false });
    expect(res.headers.get('Strict-Transport-Security')).toBeNull();
  });
});

describe('applySecurityHeaders — CSP', () => {
  it('emits the safe framing baseline by default', () => {
    const res = applySecurityHeaders(makeResponse());
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  it('uses a custom CSP verbatim', () => {
    const policy = "default-src 'self'; frame-ancestors 'none'";
    const res = applySecurityHeaders(makeResponse(), { csp: policy });
    expect(res.headers.get('Content-Security-Policy')).toBe(policy);
  });

  it('does NOT emit CSP when csp is explicitly false', () => {
    const res = applySecurityHeaders(makeResponse(), { csp: false });
    expect(res.headers.get('Content-Security-Policy')).toBeNull();
  });

  it('emits CSP independently of the secure flag (CSP is transport-agnostic)', () => {
    const res = applySecurityHeaders(makeResponse(), { secure: false });
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });
});

describe('applySecurityHeaders — headers the app set itself', () => {
  const APP_CSP = "default-src 'self'; script-src 'self' 'nonce-abc'";
  const respondWith = (headers: Record<string, string>) => new Response('body', { headers });

  it.each([
    ['Content-Security-Policy', APP_CSP],
    ['X-Frame-Options', 'SAMEORIGIN'],
    ['Referrer-Policy', 'no-referrer'],
    ['Permissions-Policy', 'camera=(self)'],
    ['Strict-Transport-Security', 'max-age=300']
  ])('keeps %s', (name, value) => {
    const res = applySecurityHeaders(respondWith({ [name]: value }), { secure: true });
    expect(res.headers.get(name)).toBe(value);
  });

  it('still blocks framing next to an app policy that does not mention it', () => {
    const res = applySecurityHeaders(respondWith({ 'Content-Security-Policy': APP_CSP }));
    expect(res.headers.get('X-Frame-Options')).toBe('DENY');
  });

  it.each(['SAMEORIGIN', 'DENY', 'sameorigin', ' SameOrigin ', 'SAMEORIGIN, SAMEORIGIN'])(
    'adds no frame-ancestors baseline over X-Frame-Options: %s',
    (value) => {
      const res = applySecurityHeaders(respondWith({ 'X-Frame-Options': value }));
      expect(res.headers.get('Content-Security-Policy')).toBeNull();
    }
  );

  it.each(['ALLOW-FROM https://partner.test', 'ALLOWALL', '', 'NOSAMEORIGIN'])(
    'keeps the baseline next to X-Frame-Options: "%s", which browsers ignore',
    (value) => {
      const res = applySecurityHeaders(respondWith({ 'X-Frame-Options': value }));
      expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
    }
  );

  it('adds the baseline next to a report-only policy, which enforces nothing', () => {
    const res = applySecurityHeaders(
      respondWith({ 'Content-Security-Policy-Report-Only': APP_CSP })
    );
    expect(res.headers.get('Content-Security-Policy')).toBe("frame-ancestors 'none'");
  });

  it('a configured policy wins over the one on the response', () => {
    const res = applySecurityHeaders(
      respondWith({
        'Content-Security-Policy': APP_CSP,
        'X-Frame-Options': 'SAMEORIGIN',
        'Strict-Transport-Security': 'max-age=300'
      }),
      { csp: "default-src 'none'", hsts: 'max-age=600' }
    );
    expect(res.headers.get('Content-Security-Policy')).toBe("default-src 'none'");
    expect(res.headers.get('Strict-Transport-Security')).toBe('max-age=600');
  });

  it('`false` adds nothing and takes nothing away', () => {
    const own = { 'Content-Security-Policy': APP_CSP, 'Strict-Transport-Security': 'max-age=300' };
    const res = applySecurityHeaders(respondWith(own), { csp: false, hsts: false });
    expect(res.headers.get('Content-Security-Policy')).toBe(APP_CSP);
    expect(res.headers.get('Strict-Transport-Security')).toBe('max-age=300');
  });

  it('nosniff is not a preference', () => {
    const res = applySecurityHeaders(respondWith({ 'X-Content-Type-Options': 'off' }));
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });
});
