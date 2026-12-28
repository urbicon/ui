import { describe, expect, it } from 'vitest';
import { de } from '../../i18n/de.js';
import { en } from '../../i18n/en.js';
import {
  applyFromName,
  buildChangeEmail,
  buildChangeEmailNotice,
  buildInvitationEmail,
  buildPasskeyAddedNotice,
  buildPasswordResetEmail,
  buildVerificationEmail,
  escapeHtml
} from './templates.js';

describe('escapeHtml', () => {
  it('escapes the five breaking characters', () => {
    expect(escapeHtml(`<a href="x">&'`)).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&#39;');
  });
});

describe('applyFromName', () => {
  it('folds a display name into a bare address', () => {
    expect(applyFromName('auth@acme.test', 'Acme')).toBe('Acme <auth@acme.test>');
  });
  it('leaves an already-named from untouched', () => {
    expect(applyFromName('Acme <auth@acme.test>', 'Other')).toBe('Acme <auth@acme.test>');
  });
  it('returns the from unchanged when no name is given', () => {
    expect(applyFromName('auth@acme.test', undefined)).toBe('auth@acme.test');
  });
  it('returns undefined when from is unset (transport default)', () => {
    expect(applyFromName(undefined, 'Acme')).toBeUndefined();
  });
});

const ctx = {
  name: 'Aya',
  url: 'https://app.test/verify?token=abc',
  appName: 'Cookery',
  expiresIn: '15 minutes'
};

describe('default mail builders', () => {
  it('verification mail interpolates name + appName and ships html + text', () => {
    const mail = buildVerificationEmail(ctx, en);
    expect(mail.subject).toBe('Verify your email — Cookery');
    expect(mail.html).toContain('Welcome, Aya!');
    expect(mail.html).toContain(ctx.url);
    // Plain-text part is real, non-empty, and carries the link.
    expect(mail.text).toContain('Welcome, Aya!');
    expect(mail.text).toContain(ctx.url);
    expect(mail.text.length).toBeGreaterThan(0);
    // No leftover placeholders.
    expect(mail.html).not.toContain('{appName}');
    expect(mail.text).not.toContain('{name}');
  });

  it.each([buildPasswordResetEmail, buildChangeEmail])(
    '%o says how long the link works',
    (build) => {
      expect(build(ctx, en).text).toContain('This link expires in 15 minutes.');
      expect(build({ ...ctx, expiresIn: '15 Minuten' }, de).html).toContain(
        'Dieser Link ist 15 Minuten gültig.'
      );
    }
  );

  it('localizes to German when the de bundle is passed', () => {
    const mail = buildVerificationEmail(ctx, de);
    expect(mail.subject).toBe('Bestätige deine E-Mail — Cookery');
    expect(mail.html).toContain('Willkommen, Aya!');
  });

  it('password-reset mail carries the reset link in html and text', () => {
    const mail = buildPasswordResetEmail(ctx, en);
    expect(mail.subject).toMatch(/reset/i);
    expect(mail.html).toContain(ctx.url);
    expect(mail.text).toContain(ctx.url);
  });

  it('invitation mail interpolates appName (no name needed)', () => {
    const mail = buildInvitationEmail({ url: ctx.url, appName: 'Cookery' }, en);
    expect(mail.subject).toContain('Cookery');
    expect(mail.html).toContain(ctx.url);
    expect(mail.text).toContain(ctx.url);
  });

  it('change-email confirmation carries the confirm link', () => {
    const mail = buildChangeEmail(ctx, en);
    expect(mail.html).toContain(ctx.url);
    expect(mail.text).toContain(ctx.url);
  });

  it('change-email notice has no CTA link but names the pending address', () => {
    const mail = buildChangeEmailNotice(
      { name: 'Aya', appName: 'Cookery', newEmail: 'new@acme.test' },
      en
    );
    expect(mail.html).toContain('new@acme.test');
    expect(mail.text).toContain('new@acme.test');
    // Notice-only: no button/link.
    expect(mail.html).not.toContain('<a ');
  });

  const passkeyCtx = {
    name: 'Aya',
    appName: 'Cookery',
    passkeyName: 'Office laptop',
    addedAt: new Date('2026-03-01T23:30:00Z'),
    locale: 'en' as const
  };

  it('passkey notice names the passkey and the time in UTC, and carries no link', () => {
    const mail = buildPasskeyAddedNotice(passkeyCtx, en);
    expect(mail.subject).toBe('Passkey added — Cookery');
    for (const part of [mail.html, mail.text]) {
      expect(part).toContain('Office laptop');
      expect(part).toMatch(/March 1, 2026 at 11:30:00\sPM UTC/);
      expect(part).not.toContain('href=');
      expect(part).not.toMatch(/\{\w+\}/);
    }
  });

  it("passkey notice writes the date in the bundle's locale", () => {
    const mail = buildPasskeyAddedNotice({ ...passkeyCtx, locale: 'de' }, de);
    expect(mail.subject).toBe('Passkey hinzugefügt — Cookery');
    expect(mail.text).toContain('Office laptop');
    expect(mail.text).toContain('1. März 2026 um 23:30:00 UTC');
  });

  it('passkey notice escapes the label and keeps it on one line and out of the subject', () => {
    const mail = buildPasskeyAddedNotice(
      { ...passkeyCtx, passkeyName: '<a href="https://x.test">x</a>\n\nYour  account' },
      en
    );
    expect(mail.html).not.toContain('<a href="https://x.test"');
    expect(mail.html).toContain('&lt;a href=&quot;https://x.test&quot;&gt;');
    expect(mail.text).toContain('x</a> Your account');
    expect(mail.subject).toBe('Passkey added — Cookery');
  });

  it('escapes interpolated values to prevent HTML injection in the name', () => {
    const mail = buildVerificationEmail({ ...ctx, name: '<script>x</script>' }, en);
    expect(mail.html).not.toContain('<script>x</script>');
    expect(mail.html).toContain('&lt;script&gt;');
  });
});
