import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { CsrfClientOptions } from '../../csrf.js';
import type { AuthPageSlotClasses } from '../types.js';

/**
 * @summary Confirms the address from the link in the mail.
 * @description Page behind the link in the verification mail. It sends the `token` to
 * `/api/auth/verify-email` as soon as it opens and shows the result; answer that route with
 * `createVerifyEmailHandler(authDeps)`. The mail links to `/auth/verify-email`.
 *
 * @tag feedback
 * @related RegisterPage
 *
 * @example
 * ```svelte
 * <script>
 *   import { page } from '$app/state';
 * </script>
 * <VerifyEmailPage token={page.url.searchParams.get('token') ?? ''} />
 * ```
 */
export interface VerifyEmailPageProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /**
   * The secret from the link, `?token=`. Read it in your route with
   * `page.url.searchParams.get('token')`. It is sent once, when the page opens; with an empty
   * one the page shows an error and sends nothing.
   */
  token: string;
  /**
   * Where the page sends the token. Pass `/api/auth/verify-email-change`, answered with
   * `createVerifyEmailChangeHandler(authDeps)`, for the page that confirms a changed address.
   * @default '/api/auth/verify-email'
   */
  apiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /** Content rendered between the heading and the result. */
  header?: Snippet;
  /** Content rendered below the result, above `links`. */
  footer?: Snippet;
  /**
   * A link that leads on from here, shown below the result. The page has none of its own. It
   * shows from the start, and also when verifying fails.
   */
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
  /** Per-slot class overrides. This page uses `root`, `card`, `title`, `error` and `success`. */
  slotClasses?: AuthPageSlotClasses;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ VerifyEmailPage: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export type { AuthPageSlotClasses } from '../types.js';
export { default as VerifyEmailPage } from './VerifyEmailPage.svelte';
