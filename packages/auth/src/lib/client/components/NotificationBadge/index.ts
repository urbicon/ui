import type { BadgeProps } from '@urbicon-ui/blocks';
import type { HTMLAttributes } from 'svelte/elements';
import type { PartialAuthLocale } from '../../../i18n/keys.js';

/**
 * @summary The unread count on a bell, invisible at zero.
 * @description An unread-count badge that renders nothing when the count is 0.
 * The visible text is the count, capped at `99+`; the accessible name is the
 * localized `notifications.badge.unread` string with that same text substituted
 * for `{n}`, so the badge's accessible name is "Unread notifications: 3"
 * instead of a bare number. Pass your own `aria-label` (or any other attribute — the rest spread
 * reaches the badge root) to override it.
 *
 * The ARIA role follows the handler, because `Badge` derives it: with an
 * `onclick` the badge is a `button` and a tab stop; without one it is a
 * `status` — a polite live region that exists from the first unread on, so a
 * change between two non-zero counts happens inside a region that was already
 * there. The first unread is not such a change: at zero the badge renders
 * nothing, so the region arrives together with its text. The interactive look
 * follows the handler too — without one the badge is not pressable and does
 * not look it.
 *
 * @tag feedback
 * @related NotificationCenter
 *
 * @example
 * ```svelte
 * <NotificationBadge count={store.unreadCount} />
 * ```
 */
export interface NotificationBadgeProps
  extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'class' | 'onclick' | 'role'> {
  /**
   * Locale overrides, deep-merged over the bundle registered for the active
   * locale — English unless `registerAuthLocale` ran for it. Pass any subset,
   * from a single string to a whole tree.
   */
  t?: PartialAuthLocale;
  /** How many are unread. At 0 nothing is rendered; above 99 the badge says `99+`. */
  count: number;
  /**
   * Makes the badge itself a button. It is gone at 0, and its click with it, so a click that opens
   * the notifications belongs on the bell.
   */
  onclick?: () => void;
  /** Strip all default styling. */
  unstyled?: boolean;
  /** Per-slot class overrides. Slots: root */
  slotClasses?: Partial<Record<'root', string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ NotificationBadge: { … } }}>`.
   * Resolves after the provider defaults and before this instance's own
   * `slotClasses`, so a project-wide look lives in one place instead of being
   * repeated at every usage site.
   */
  preset?: string;
  /** Extra classes on the root element. */
  class?: string;
  /**
   * How assistive technology announces the badge. Unset, it is a `button` with an `onclick` and a
   * `status` without, which reads a changed count out. Setting `button` does not make it clickable.
   * @summary Announced role; unset, a button when clickable and a status otherwise.
   */
  role?: BadgeProps['role'];
}

export { default as NotificationBadge } from './NotificationBadge.svelte';
