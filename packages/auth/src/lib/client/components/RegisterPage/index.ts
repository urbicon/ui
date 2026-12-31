import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { PasswordPolicy } from '../../../password-policy.js';
import type { CsrfClientOptions } from '../../csrf.js';
import type { AuthPageSlotClasses } from '../types.js';

/**
 * @summary The ready-made sign-up page, with the password rules shown as you type.
 * @description Page on which an invited person creates their account. It takes the `token` from an
 * invitation link; without one the server refuses. Posts to `/api/auth/register`; answer that route
 * with `createRegisterHandler(authDeps)`.
 *
 * @tag form
 * @related LoginPage
 *
 * @example
 * ```svelte
 * <RegisterPage
 *   token={page.url.searchParams.get('token') ?? ''}
 *   defaultEmail={page.url.searchParams.get('email') ?? ''}
 *   onSuccess={() => goto('/', { refreshAll: true })}
 * />
 * ```
 */
export interface RegisterPageProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /**
   * Called once the account exists and the user is signed in. The page does not navigate by
   * itself, so go on from here. With `goto`, pass `{ refreshAll: true }`, or data that was
   * loaded before stays as it was.
   */
  onSuccess?: () => void;
  /**
   * Fills in the email field. The invitation link carries the address as `?email=`; read it
   * in your route with `page.url.searchParams.get('email') ?? ''`. The user can change it,
   * but only the invited address can register.
   * @default ''
   */
  defaultEmail?: string;

  /**
   * The secret from the invitation link, `?token=`. Read it in your route with
   * `page.url.searchParams.get('token')`. With an empty one the form shows, but every
   * submit is refused. Treat it like a password: keep it out of logs and analytics.
   */
  token: string;
  /** URL for the login page link. @default '/auth/login' */
  loginUrl?: string;
  /** API endpoint for the register request. @default '/api/auth/register' */
  apiPath?: string;
  /** CSRF cookie/header names, needed only when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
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
  /** Content rendered above the form (e.g. social login buttons). */
  header?: Snippet;
  /** Content rendered below the form, above links (e.g. terms checkbox). */
  footer?: Snippet;
  /** Replaces the link to the login page below the form. */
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
   * Apply a named preset registered via `<BlocksProvider presets={{ RegisterPage: { … } }}>`.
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
export { default as RegisterPage } from './RegisterPage.svelte';
