import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { CsrfClientOptions } from '../../csrf.js';
import type { RoleOption } from '../types.js';

/**
 * @summary Admin view for invitation-gated signup: who was invited, and who has not answered.
 * @description Admin panel for managing invitation-gated registration with email toggle.
 * Communicates with `apiPath` (default `/api/invitations`). Pair with `createInvitationHandlers(authDeps, { authorize, roles })` on the server — mount its `POST` + `GET` on `/api/invitations` and `DELETE` on `/api/invitations/[id]`.
 *
 * @tag form
 * @related RegisterPage
 * @stability beta
 *
 * @example
 * ```svelte
 * <InvitationManager {t} roles={[{ value: 'ADMIN', label: 'Admin' }, { value: 'USER', label: 'User' }]} />
 * ```
 */
export interface InvitationManagerProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /**
   * The entries of the role select; the first one is preselected. Each `value` must also be in the
   * `roles` passed to `createInvitationHandlers`, or the server refuses the invitation.
   */
  roles: RoleOption[];
  /** API base path for the invitation endpoints. @default '/api/invitations' */
  apiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /**
   * Heading level of the component's title, clamped to 1..6. `h2` fits a
   * component placed directly on a page under its `h1`; pass the rank that
   * continues the embedding page's outline where it sits deeper — inside a
   * titled card, tab or popover. The title is styled by class, not by tag,
   * so the level changes none of the component's own styling.
   * @default 2
   */
  headingLevel?: 1 | 2 | 3 | 4 | 5 | 6;
  /** Strip all default styling. */
  unstyled?: boolean;
  /** Per-slot class overrides. */
  slotClasses?: Partial<
    Record<'root' | 'title' | 'form' | 'list' | 'item' | 'empty' | 'error' | 'inviteLink', string>
  >;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ InvitationManager: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export type { RoleOption } from '../types.js';
export { default as InvitationManager } from './InvitationManager.svelte';
