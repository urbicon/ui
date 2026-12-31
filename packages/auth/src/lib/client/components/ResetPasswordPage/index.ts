import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { PasswordPolicy } from '../../../password-policy.js';
import type { CsrfClientOptions } from '../../csrf.js';
import type { AuthPageSlotClasses } from '../types.js';

/**
 * @summary The ready-made page for choosing a new password.
 * @description Page behind the link in the password reset mail, where the user sets a new
 * password. Posts to `/api/auth/reset-password`; answer that route with
 * `createResetPasswordHandler(authDeps)`. A reset signs the account out everywhere and signs
 * nobody in, so the page then links to the login page. The mail links to `/auth/reset-password`.
 *
 * @tag form
 * @related ForgotPasswordPage
 * @related LoginPage
 *
 * @example
 * ```svelte
 * <script>
 *   import { page } from '$app/state';
 *   let { data } = $props();
 * </script>
 * <ResetPasswordPage token={page.url.searchParams.get('token') ?? ''} email={data.email} />
 * ```
 */
export interface ResetPasswordPageProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /**
   * The secret from the link, `?token=`. Read it in your route with
   * `page.url.searchParams.get('token')`. With an empty one the form shows, but every submit is
   * refused.
   */
  token: string;
  /**
   * Address of the account the token belongs to, from
   * `findResetTokenEmail(authDeps, token)` in the page's server `load`. Shown read-only above
   * the password fields, so a password manager saves the new password for the right account.
   * `findResetTokenEmail` returns `null` for a link that no longer works; show a way to request
   * a new one then, instead of this page.
   */
  email?: string | null;
  /** Where the "Sign in" link leads that appears after the reset. @default '/auth/login' */
  loginUrl?: string;
  /** Where the form sends the new password. @default '/api/auth/reset-password' */
  apiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /**
   * The password rules the form shows and checks, instead of asking `policyPath` for them.
   * Get them in a `+page.server.ts` with `resolvePasswordPolicy(authDeps.config.password)`,
   * and the right rules are in the first HTML. The server still checks against its own config.
   */
  passwordPolicy?: PasswordPolicy;
  /**
   * Where the form asks for the server's password rules when it opens. Answer this route
   * with `createPasswordPolicyHandler(authDeps)`. Without an answer, or with `null`, the
   * form assumes at least 8 characters and nothing else.
   * @default '/api/auth/password-policy'
   */
  policyPath?: string | null;
  /**
   * Show the password rules below the field, ticked off while the user types. Without the
   * list, a refused password still gets a message that names the rules it misses.
   * @default true
   */
  showRequirements?: boolean;
  /** Content rendered between the heading and the form. */
  header?: Snippet;
  /** Content rendered below the form, above links. */
  footer?: Snippet;
  /** Replaces the "Sign in" link. Yours shows from the start, not only after the reset. */
  links?: Snippet;
  /**
   * Heading level of the page title, clamped to 1..6. `h1` fits a page that is
   * its own route; pass a lower rank where the surrounding layout already owns
   * the `h1` — a docs page, a dialog, a tab of a settings screen. The title
   * is styled by class, not by tag, so the level changes none of the component's own styling.
   * @default 1
   */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Strip all default styling. */
  unstyled?: boolean;
  /** Per-slot class overrides. Keys: `root`, `card`, `title`, `form`, `field`, `requirements`, `submit`, `error`, `success`, `links`. */
  slotClasses?: AuthPageSlotClasses;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ ResetPasswordPage: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export type { PasswordPolicy } from '../../../password-policy.js';
export type { AuthPageSlotClasses } from '../types.js';
export { default as ResetPasswordPage } from './ResetPasswordPage.svelte';
