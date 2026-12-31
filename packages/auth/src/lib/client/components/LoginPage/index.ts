import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { CsrfClientOptions } from '../../csrf.js';
import type { AuthPageSlotClasses } from '../types.js';

/**
 * @summary The ready-made sign-in page, with passkeys if you want them.
 * @description Sign-in page with email and password, a second step for accounts with two-factor on,
 * and passkeys once `passkeyApiPath` is set. Posts to `/api/auth/login`; answer that route with
 * `createLoginHandler(authDeps)`.
 *
 * @tag form
 * @related RegisterPage
 * @related ForgotPasswordPage
 *
 * @example
 * ```svelte
 * <LoginPage onSuccess={() => goto('/', { refreshAll: true })} />
 * ```
 */
export interface LoginPageProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /**
   * Called once the user is signed in, after the code step if the account has two-factor on.
   * The page does not navigate by itself, so go on from here. With `goto`, pass
   * `{ refreshAll: true }`, or data that was loaded before the sign-in stays as it was.
   */
  onSuccess?: () => void;
  /**
   * `'password'` shows only the email and password form, `'passkey'` only the passkey
   * button, `'both'` shows both. The passkey button also needs `passkeyApiPath` and a
   * browser that supports passkeys.
   * @default 'both'
   * @summary Which sign-in paths the page offers: password, passkey, or both.
   */
  mode?: 'password' | 'passkey' | 'both';
  /**
   * Show a "Remember me" checkbox. Left unticked, the session ends when the browser
   * is closed. Ticked, it lasts as long as your auth config says, seven days by default.
   * Without the checkbox every session lasts that long.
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
   * Where the page sends the two-factor code. For an account with two-factor on, it asks
   * for the code after the password. Answer this route with
   * `createTwoFactorHandlers(authDeps).verify`. @default '/api/auth/2fa/verify'
   */
  twoFactorApiPath?: string;
  /**
   * Path your passkey routes share, usually `/api/auth/passkey`. The page calls
   * `authentication-options` and `authentication-verify` below it. Without this prop there
   * is no passkey button, whatever `mode` says.
   * @default undefined
   */
  passkeyApiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /** Content rendered above the form (e.g. social login buttons, welcome text). */
  header?: Snippet;
  /** Content rendered below the form, above links (e.g. terms checkbox). */
  footer?: Snippet;
  /** Replaces the links below the form, both "Forgot password?" and "Create account". */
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
