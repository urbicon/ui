import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { CsrfClientOptions } from '../../csrf.js';
import type { AuthPageSlotClasses } from '../types.js';

/**
 * @summary The ready-made sign-in page, with passkeys if you want them.
 * @description Pre-built login page with email/password, optional passkey, and remember-me.
 * Sends POST to `apiPath` (default `/api/auth/login`). Pair with `createLoginHandler(authDeps)` on the server.
 *
 * @tag form
 * @related RegisterPage
 * @related ForgotPasswordPage
 *
 * @example
 * ```svelte
 * <LoginPage {t} onSuccess={() => goto('/')} />
 * ```
 */
export interface LoginPageProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /** Called after successful login. */
  onSuccess?: () => void;
  /**
   * Login mode. `'password'` shows only email/password, `'passkey'` shows only
   * passkey button, `'both'` shows both with separator.
   * @default 'both'
   * @summary Which sign-in paths the page offers: password, passkey, or both.
   */
  mode?: 'password' | 'passkey' | 'both';
  /**
   * Show a "Remember me" checkbox and send its state as `rememberMe` with the
   * sign-in. The handlers of this package end the session with the browser when
   * it is `false`, and use the configured lifetimes otherwise.
   * @default false
   * @summary Ask whether the session should outlast the browser.
   */
  rememberMe?: boolean;
  /** URL for the register page link. @default '/auth/register' */
  registerUrl?: string;
  /** URL for the forgot-password page link. @default '/auth/forgot-password' */
  forgotPasswordUrl?: string;
  /** API endpoint for the login request. @default '/api/auth/login' */
  apiPath?: string;
  /**
   * API endpoint for the 2FA verify step. When the login response signals
   * `twoFactorRequired`, the page switches to a code-entry step that POSTs here.
   * Pair with `createTwoFactorHandlers().verify`. @default '/api/auth/2fa/verify'
   */
  twoFactorApiPath?: string;
  /** Passkey API base path. Required when mode is `'passkey'` or `'both'`. @default undefined */
  passkeyApiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /** Content rendered above the form (e.g. social login buttons, welcome text). */
  header?: Snippet;
  /** Content rendered below the form, above links (e.g. terms checkbox). */
  footer?: Snippet;
  /** Replaces the link area below the form. */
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
  /** Per-slot class overrides. Keys: `root`, `card`, `title`, `form`, `field`, `submit`, `error`, `success`, `links`. */
  slotClasses?: AuthPageSlotClasses;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ LoginPage: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export type { AuthPageSlotClasses } from '../types.js';
export { default as LoginPage } from './LoginPage.svelte';
