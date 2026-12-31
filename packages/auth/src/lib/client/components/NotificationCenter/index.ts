import type { Snippet } from 'svelte';
import type { PartialAuthLocale } from '../../../i18n/keys.js';

/**
 * @summary The list behind the bell: read it, clear it, or find it empty.
 * @description A list of notifications with their age, a delete button per row, "Mark all as read"
 * and a text for the empty list. It shows what you pass and changes nothing itself. Feed it from
 * `createNotificationStore`, whose routes `createNotificationsHandlers` serves on the server.
 *
 * @tag feedback
 * @related NotificationBadge
 * @related NotificationListener
 *
 * @example
 * ```svelte
 * <NotificationCenter
 *   notifications={store.notifications}
 *   onMarkAsRead={store.markAsRead}
 *   onMarkAllAsRead={store.markAllAsRead}
 *   onDelete={store.delete}
 * />
 * ```
 */
export interface NotificationCenterProps {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /**
   * The notifications, in the order you want them shown. If an `id` occurs twice, only its first
   * record gets a row.
   */
  notifications: import('../../../server/adapters/types.js').NotificationRecord[];
  /**
   * Called when the user clicks an unread row, just before `onNotificationClick`. The row looks
   * read once its record in `notifications` has a `readAt`.
   */
  onMarkAsRead?: (id: string) => void;
  /** Called by the "Mark all as read" button, which is there while something is unread. */
  onMarkAllAsRead?: () => void;
  /**
   * Called by the × on a row. The row goes once you drop its record from `notifications`. The × is
   * always there and does nothing without this callback.
   */
  onDelete?: (id: string) => void;
  /**
   * Called when the user clicks a row, read or unread. Never navigate to `notification.url` as it
   * is: it comes from your database and may point anywhere. `sanitizeRedirect(notification.url, '')`
   * returns it only if it is a path inside your app.
   */
  onNotificationClick?: (
    notification: import('../../../server/adapters/types.js').NotificationRecord
  ) => void;
  /**
   * Your own content for a row. It replaces everything in it, the delete button and the click
   * included.
   */
  item?: Snippet<[import('../../../server/adapters/types.js').NotificationRecord]>;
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
  slotClasses?: Partial<Record<'root' | 'header' | 'list' | 'item' | 'empty', string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ NotificationCenter: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
}

export { default as NotificationCenter } from './NotificationCenter.svelte';
