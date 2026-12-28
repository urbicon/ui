import '../server-only.js';
import type { Locale } from '@urbicon-ui/i18n';
import type { AuthLocale } from '../../i18n/keys.js';
import type { BuiltEmail } from './templates.js';

/**
 * Context handed to every per-mail builder hook (verification, reset,
 * change-email, …). Mirrors what the default builder receives, so a consumer
 * hook can reproduce or extend the default mail:
 *
 * - `name` — the recipient's display name (empty for invitations).
 * - `url` — the action link (verify / reset / confirm / register).
 * - `appName` — resolved app name (`config.email.appName` or the `appUrl` host).
 * - `from` — the resolved sender (with `fromName` applied); the builder may
 *   return a different `from` on the result to override per-mail.
 * - `t` — the localized `AuthLocale` bundle for `config.email.locale`.
 * - `expiresIn` — how long the link works, in words of that locale (`1 hour`).
 *   Not set for an invitation.
 */
export interface MailBuilderContext {
  name: string;
  url: string;
  appName: string;
  from?: string;
  t: AuthLocale;
  expiresIn?: string;
}

/**
 * A per-mail builder hook. Returns the rendered mail; may include a `from` to
 * override the configured sender for this one message. The return widens
 * {@link BuiltEmail} with an optional `from`.
 */
export type MailBuilder<Ctx = MailBuilderContext> = (ctx: Ctx) => BuiltEmail & { from?: string };

/** Context for the email-change *notice* (sent to the old address). */
export interface ChangeEmailNoticeContext extends Omit<MailBuilderContext, 'url' | 'expiresIn'> {
  /** The pending new address the change was requested for. */
  newEmail: string;
}

/** Context for the notice that a passkey was added (sent to the account's address). */
export interface PasskeyAddedNoticeContext extends Omit<MailBuilderContext, 'url' | 'expiresIn'> {
  /**
   * The passkey's label as stored. Whoever added the passkey chose it, so
   * escape it in HTML like any other input.
   */
  passkeyName: string;
  /** When it was stored. The default mail states it in UTC, because the server does not know the owner's time zone. */
  addedAt: Date;
  /** The locale `t` belongs to, for formatting the date. */
  locale: Locale;
}
