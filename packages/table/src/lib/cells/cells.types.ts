import type { BadgeProps } from '@urbicon-ui/blocks';
import type { Component, Snippet } from 'svelte';
import type {
  ActionCellVariantProps,
  CopyButtonVariantProps,
  CustomCellVariantProps,
  DateCellVariantProps,
  LinkCellVariantProps,
  NumberCellVariantProps,
  UserCellVariantProps
} from '#lib/variants/index.js';

/**
 * Extra action descriptor for `ActionButtons`. Renders an additional ghost
 * Button next to the built-in view/edit/delete trio so callers don't have to
 * fall back to a custom cell snippet for one extra action.
 */
export type ExtraAction<Item> = {
  /** Icon component (e.g. the imported `ActivityIcon`). */
  icon: Component<{ class?: string; [key: string]: unknown }>;
  /** Accessible label and tooltip — used for `aria-label`. */
  label: string;
  /** Click handler. Receives the row item. */
  onClick: (item: Item) => void;
  /**
   * Colours the button under the pointer and its focus ring. At rest every action has the
   * colour of the row.
   * @default 'neutral'
   */
  intent?: 'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'neutral';
  /** Predicate that disables this action for a given item. @default () => false */
  disabled?: (item: Item) => boolean;
  /** Predicate that hides this action for a given item entirely. @default () => true */
  show?: (item: Item) => boolean;
  /** Optional `data-testid` suffix; defaults to a slugified label. */
  testIdSuffix?: string;
};

export type ActionButtonsProps<Item> = {
  onEdit?: (item: Item) => void;
  onDelete?: (item: Item) => void;
  onView?: (item: Item) => void;
  canEdit?: (item: Item) => boolean;
  canDelete?: (item: Item) => boolean;
  /**
   * Whether the edit button is shown; unset, it is shown when `onEdit` is passed.
   * Set it only to render a button you handle elsewhere, or to hide one you do
   * handle.
   */
  showEdit?: boolean;
  /** Whether the delete button is shown; unset, it is shown when `onDelete` is passed. */
  showDelete?: boolean;
  /** Whether the view button is shown; unset, it is shown when `onView` is passed. */
  showView?: boolean;
  /**
   * Extra actions rendered before the built-in view/edit/delete buttons.
   * Use this for app-specific actions (e.g. "Show readings", "Duplicate")
   * instead of writing a custom cell snippet.
   */
  extraActions?: ExtraAction<Item>[];
  item: Item;
  idProperty?: keyof Item;
  size?: ActionCellVariantProps['size'];
  variant?: ActionCellVariantProps['variant'];
  className?: string;
  testId?: string;
  /**
   * **Currently without effect.** The buttons are right-aligned in every
   * case: this prop drives a `justify-*` on a box whose only child fills it,
   * and `actionCellVariants` pins `justify-end` underneath that. Left here
   * rather than removed because the fix is a layout change to the cell, not
   * a value.
   */
  align?: 'left' | 'center' | 'right';
  /**
   * Optional cap on the button row's width, as a CSS length.
   *
   * Unset (the default) the row fills its cell, so the buttons sit on the
   * same reading edge as every other column. Pass a
   * value to cap the row anyway; the column's `width` remains what sizes it.
   */
  maxWidth?: string;
};

export type CopyButtonProps<Item> = {
  item: Item;
  valueKey?: keyof Item;
  label?: string;
  size?: CopyButtonVariantProps['size'];
  responsive?: CopyButtonVariantProps['responsive'];
  className?: string;
};

export type CustomCellProps<Item> = {
  item: Item;
  /**
   * The cell's text, computed per row. The string renders as text: markup in it shows as
   * written and is never parsed as HTML. For rich content pass `component` (wins over
   * `content`) or the `children` snippet; HTML you trust goes into your own snippet's
   * `{@html}`. With neither `component`, `content` nor `children` the cell shows the row
   * as JSON.
   */
  content?: (item: Item) => string;
  component?: Component<Record<string, unknown>>;
  componentProps?: Record<string, unknown>;
  children?: Snippet<[item: Item]>;
  class?: string;
  style?: string;
  align?: CustomCellVariantProps['align'];
  wrap?: CustomCellVariantProps['wrap'];
  /**
   * Ends the `content` text in an ellipsis at the column's `width`. With `false`, or with
   * `wrap`, the column grows for what does not fit.
   */
  truncate?: CustomCellVariantProps['truncate'];
  interactive?: CustomCellVariantProps['interactive'];
  size?: CustomCellVariantProps['size'];
  /**
   * Makes the cell a button, which takes its name from what the cell shows. Where that is an
   * icon without text, pass a `title` for the name.
   */
  onClick?: (item: Item) => void;
  onDoubleClick?: (item: Item) => void;
  /** What hovering shows, by default the text of `content`. */
  title?: string | ((item: Item) => string);
  testId?: string;
};

export type DateCellProps<Item> = {
  item: Item;
  /**
   * The field with the date: a `Date`, milliseconds or text. Text without a time
   * (`'2026-03-15'`) is that day wherever the reader is; `showTime` and `timezone`
   * have nothing to change about it.
   */
  dateKey?: keyof Item;
  /**
   * `'relative'` counts whole minutes and hours up to a day ("in 2 hours") and calendar
   * days from there ("tomorrow"). A day without a time counts in days only ("today").
   * From eight days on it is a date. `'datetime'` is `'medium'` with the time.
   * @default 'medium'
   */
  format?: 'short' | 'medium' | 'long' | 'relative' | 'datetime';
  /** Writes the date yourself. A day without a time arrives as local midnight. */
  customFormat?: (date: Date) => string;
  /**
   * BCP 47 tag to format with, or `'auto'` (the default) to follow the active
   * `<I18nProvider>` locale.
   */
  locale?: string;
  showTime?: boolean;
  /**
   * The time zone to show the date in, and to read a time without an offset in: an IANA
   * name, or `'local'` for that of the reader. `TableColumns.date()` hands it to the
   * filter of the column as well; on a column you write yourself, set `timezone` there
   * too, also to `'local'`.
   * @default 'local'
   */
  timezone?: 'local' | (string & {});
  fallback?: string;
  onClick?: (item: Item, date: Date | null) => void;
  className?: string;
  testId?: string;
  size?: DateCellVariantProps['size'];
};

export type LinkCellProps<Item> = {
  item: Item;
  /**
   * The address, or a function that reads it off the row. An address that
   * carries what it opens (`javascript:`, `vbscript:`, `data:`) is drawn as an
   * invalid link, whichever of the two props it comes from.
   */
  href?: string | ((item: Item) => string);
  /** The row's field that holds the address, when there is no `href`. */
  urlKey?: keyof Item;
  text?: string | ((item: Item) => string);
  textKey?: keyof Item;
  target?: '_blank' | '_self' | '_parent' | '_top';
  external?: boolean;
  download?: boolean | string;
  rel?: string;
  onClick?: (item: Item, event: MouseEvent) => void;
  fallback?: string;
  /**
   * Cuts a longer label to so many characters, while hover and screen readers get it whole.
   * A disabled or invalid link is read out as it is shown.
   */
  maxLength?: number;
  showIcon?: boolean;
  className?: string;
  testId?: string;
} & LinkCellVariantProps;

export type NumberCellProps<Item> = {
  item: Item;
  valueKey?: keyof Item;
  value?: number | ((item: Item) => number);
  format?: 'integer' | 'decimal' | 'currency' | 'percentage' | 'custom';
  currency?: string;
  /**
   * BCP 47 tag to format with, or `'auto'` (the default) to follow the active
   * `<I18nProvider>` locale.
   */
  locale?: string;
  decimals?: number;
  customFormatter?: (value: number) => string;
  prefix?: string;
  suffix?: string;
  fallback?: string;
  colorMode?: 'none' | 'positive-negative' | 'threshold';
  thresholds?: {
    danger?: number;
    warning?: number;
    success?: number;
  };
  onClick?: (item: Item, value: number | null) => void;
  className?: string;
  testId?: string;
} & NumberCellVariantProps;

/** What `StatusBadge` shows for one status: the badge's colour, its text, and whether a dot sits beside it. */
export type StatusConfig = {
  intent: BadgeProps['intent'];
  text: string;
  icon: boolean;
};

export type StatusBadgeProps<Item> = {
  item: Item;
  statusKey?: keyof Item;
  statusMap?: Record<string, StatusConfig>;
  size?: BadgeProps['size'];
  /** Visual variant — restricted to label variants. The `dot` arm of Badge forbids children. */
  variant?: Exclude<BadgeProps['variant'], 'dot'>;
  onClick?: (item: Item, status: string) => void;
  className?: string;
  testId?: string;
  align?: CustomCellVariantProps['align'];
  /** `false` takes `onClick` out of action, for a status this reader may not change. @default true */
  interactive?: boolean;
};

export type UserAvatarProps<Item> = {
  item: Item;
  nameKey?: keyof Item;
  emailKey?: keyof Item;
  avatarKey?: keyof Item;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  layout?: 'horizontal' | 'vertical' | 'compact';
  showEmail?: boolean;
  clickable?: boolean;
  onClick?: (item: Item) => void;
  mobile?: boolean;
} & UserCellVariantProps;
