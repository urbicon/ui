import type { PartialAuthLocale } from '../../../i18n/keys.js';
import type { CsrfClientOptions } from '../../csrf.js';

/**
 * @summary Asks whether push notifications are welcome and registers the browser for them.
 * @description A dismissible prompt that asks the user to enable push notifications, then sends
 * the subscription to `apiPath` (default `/api/notifications/push-subscription`). It needs a
 * registered service worker, `createPushSubscriptionHandler` on the server and a VAPID key pair. It
 * shows every time it is mounted, so remember the answer yourself.
 * @tag feedback
 * @related NotificationListener
 *
 * @example
 * ```svelte
 * <PushPermissionPrompt vapidPublicKey={VAPID_PUBLIC_KEY} onDismissed={remember} />
 * ```
 */
export interface PushPermissionPromptProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /** The public key of the pair `generateVapidKeys()` returns, the one `createPushService` gets. */
  vapidPublicKey: string;
  /** Where the subscription is sent: the route with `createPushSubscriptionHandler`. @default '/api/notifications/push-subscription' */
  apiPath?: string;
  /** CSRF cookie/header names. Only needed when the server overrides the defaults via `config.csrf`. Mutating requests echo the token automatically. */
  csrf?: CsrfClientOptions;
  /** Custom fetch implementation for all API calls. Defaults to the global `fetch`. Useful for mock backends in demos/tests or custom retry/auth layers. */
  fetcher?: typeof globalThis.fetch;
  /** Called once your server has stored the subscription. */
  onSubscribed?: (subscription: PushSubscription) => void;
  /** Called when the user presses "Not now". Remember it, or the prompt is back on the next mount. */
  onDismissed?: () => void;
  /**
   * Called when the prompt closes because push is not available: the user
   * declined the browser permission (`'denied'`) or the browser has no push
   * support (`'unsupported'`). Remember it, or the prompt is back on the next
   * mount. Any other failure leaves the prompt open with an error message.
   */
  onUnavailable?: (reason: 'denied' | 'unsupported') => void;
  /** Strip all default styling. */
  unstyled?: boolean;
  /**
   * Per-slot class overrides. `error` is the error message, there only while
   * something went wrong.
   */
  slotClasses?: Partial<Record<'root' | 'text' | 'error' | 'actions', string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ PushPermissionPrompt: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export { default as PushPermissionPrompt } from './PushPermissionPrompt.svelte';
