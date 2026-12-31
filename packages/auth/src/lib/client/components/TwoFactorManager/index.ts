import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { AuthUser } from '../../../types.js';
import type { CsrfClientOptions } from '../../csrf.js';

/**
 * @summary Turn on two-factor, keep the backup codes, turn it off again.
 * @description Self-service two-factor (TOTP) management: enrol with an
 * authenticator app, show one-time backup codes, and disable again. Turning it
 * on takes a code from the app and the current password, turning it off the
 * password. Talks to `apiPath` (default `/api/auth/account/2fa`); pair with
 * `createTwoFactorHandlers` — this panel uses its `setup`, `enable` and
 * `disable` groups. The core stays zero-dependency, so QR
 * rendering is delegated to the `qr` snippet — without it the user types the
 * Base32 secret into the app.
 *
 * @tag form
 * @related AccountSettings
 * @related LoginPage
 * @stability beta
 *
 * @example
 * ```svelte
 * <TwoFactorManager {user} onEnabled={() => auth.checkStatus()}>
 *   {#snippet qr({ uri })}
 *     <QRCode value={uri} errorCorrection="H" />
 *   {/snippet}
 * </TwoFactorManager>
 * ```
 */
export interface TwoFactorManagerProps {
  /**
   * The current authenticated user. While `null` nothing renders. `totpEnabled`
   * decides whether the panel opens on the enable button or the disable form.
   * It is read once per user `id`: after that the panel follows its own steps,
   * so refreshing the user while the backup codes are shown keeps them there.
   */
  user: AuthUser | null;
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /** API base path for the 2FA account endpoints. @default '/api/auth/account/2fa' */
  apiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /**
   * QR-code renderer for the otpauth URI shown during setup. Receives the
   * `otpauth://` `uri` and the Base32 `secret`; `QRCode` from `@urbicon-ui/blocks`
   * can draw the `uri`. The secret is always shown as text below the snippet;
   * without a snippet it is the only way to set up the app.
   */
  qr?: Snippet<[{ uri: string; secret: string }]>;
  /**
   * Called after 2FA was enabled, while the backup codes are on screen. Refresh
   * the user here: with an old `totpEnabled` the panel offers to enable 2FA
   * again the next time it is mounted.
   */
  onEnabled?: () => void;
  /** Called after 2FA was disabled. Refresh the user here too. */
  onDisabled?: () => void;
  /**
   * Heading level of the component's title, clamped to 1..6; its section
   * headings render one level below. `h2` fits a manager placed directly on a
   * settings page under its `h1`; pass the rank that continues the embedding
   * page's outline where it sits deeper — inside a titled card or tab. Its
   * headings are styled by class, not by tag, so the level changes none of the component's own
   * styling.
   * @default 2
   */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Strip all default styling. */
  unstyled?: boolean;
  /** Per-slot class overrides. */
  slotClasses?: Partial<
    Record<
      | 'root'
      | 'title'
      | 'section'
      | 'sectionTitle'
      | 'field'
      | 'submit'
      | 'error'
      | 'code'
      | 'backupCode',
      string
    >
  >;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ TwoFactorManager: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export { default as TwoFactorManager } from './TwoFactorManager.svelte';
