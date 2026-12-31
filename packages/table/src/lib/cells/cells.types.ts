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
  /** Called with the row when the edit button is pressed. Passing it draws the button. */
  onEdit?: (item: Item) => void;
  /** Called with the row when the delete button is pressed, without asking first. Passing it draws the button. */
  onDelete?: (item: Item) => void;
  /** Called with the row when the view button is pressed. Passing it draws the button. */
  onView?: (item: Item) => void;
  /** `false` disables the edit button of that row. @default () => true */
  canEdit?: (item: Item) => boolean;
  /** `false` disables the delete button of that row. @default () => true */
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
  /** The field whose value ends the `data-testid` of each button. */
  idProperty?: keyof Item;
  size?: ActionCellVariantProps['size'];
  /** The ground of the buttons at rest: none, a tint, or a border. */
  variant?: ActionCellVariantProps['variant'];
  /** Classes for the box around the buttons. */
  className?: string;
  /** The `data-testid` of the box around the buttons. */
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
  /** The field whose value is copied. */
  valueKey?: keyof Item;
  /** The button's text and name. Unset, it is “Copy” in the language of the table. */
  label?: string;
  size?: CopyButtonVariantProps['size'];
  /** Leaves only the icon in a window narrower than 40rem. */
  responsive?: CopyButtonVariantProps['responsive'];
  /** Classes for the box around the button. */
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
  /** A component to draw instead of `content`. It gets the row as `item`. */
  component?: Component<Record<string, unknown>>;
  /** More props for `component`, the same on every row. */
  componentProps?: Record<string, unknown>;
  /** A snippet that gets the row, drawn where neither `component` nor `content` is set. */
  children?: Snippet<[item: Item]>;
  /** Classes for the box around the content. */
  class?: string;
  /** Inline style for the box around the content. */
  style?: string;
  align?: CustomCellVariantProps['align'];
  /** Breaks long text into lines at the column's `width`. */
  wrap?: CustomCellVariantProps['wrap'];
  /**
   * Ends the `content` text in an ellipsis at the column's `width`. With `false` the column
   * grows for what does not fit. `wrap` goes before it.
   */
  truncate?: CustomCellVariantProps['truncate'];
  /** Draws and announces the cell as a button, also without `onClick`. */
  interactive?: CustomCellVariantProps['interactive'];
  size?: CustomCellVariantProps['size'];
  /**
   * Makes the cell a button, which takes its name from what the cell shows. Where that is an
   * icon without text, pass a `title` for the name.
   */
  onClick?: (item: Item) => void;
  /** Called with the row on a double click. Enter and Space do not call it. */
  onDoubleClick?: (item: Item) => void;
  /** What hovering shows, by default the text of `content`. */
  title?: string | ((item: Item) => string);
  /** The `data-testid` of the cell. */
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
  /** Adds the time of day to `short`, `medium` and `long`. */
  showTime?: boolean;
  /**
   * The time zone to show the date in, and to read a time without an offset in: an IANA
   * name, or `'local'` for that of the reader. `TableColumns.date()` hands it to the
   * filter of the column as well; on a column you write yourself, set `timezone` there
   * too, also to `'local'`.
   * @default 'local'
   */
  timezone?: 'local' | (string & {});
  /** Shown where the row has no date, or one that cannot be read. */
  fallback?: string;
  /** Makes the date a button. A row without a date stays plain. */
  onClick?: (item: Item, date: Date | null) => void;
  /** Classes for the box around the date. */
  className?: string;
  /** The `data-testid` of the cell. */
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
  /** The label, or a function that reads it off the row. Without it and `textKey` the label is the host and path of the address. */
  text?: string | ((item: Item) => string);
  /** The row's field that holds the label, when there is no `text`. The label must be text: for a number the address is shown. */
  textKey?: keyof Item;
  /** Where the link opens. */
  target?: '_blank' | '_self' | '_parent' | '_top';
  /** Treats the link as one that leaves the site: external icon and `rel="noopener noreferrer"`. A link to another origin is treated so on its own. */
  external?: boolean;
  /** Downloads the address instead of opening it. A string is the file name. */
  download?: boolean | string;
  /** The `rel` of the link, instead of the one an external link gets. */
  rel?: string;
  /** Called on a click, before the link is followed. `event.preventDefault()` stops it. */
  onClick?: (item: Item, event: MouseEvent) => void;
  /** Shown where the row has no address and no label. */
  fallback?: string;
  /**
   * Cuts a longer label to so many characters, while hover and screen readers get it whole.
   * A disabled or invalid link is read out as it is shown.
   */
  maxLength?: number;
  /** The icon after a link that leaves the site. */
  showIcon?: boolean;
  /** `'subtle'` underlines the link on hover only. A link that leaves the site takes `'external'`. */
  variant?: LinkCellVariantProps['variant'];
  /** Shows the label without a link, in every row. */
  disabled?: LinkCellVariantProps['disabled'];
  /** Classes for the link. */
  className?: string;
  /** The `data-testid` of the link. */
  testId?: string;
} & LinkCellVariantProps;

export type NumberCellProps<Item> = {
  item: Item;
  /** The field that holds the number. Text is read with `parseFloat`. */
  valueKey?: keyof Item;
  /** A number to show instead of the field, or a function that computes it from the row. Sorting, filters and the summary still read the field. */
  value?: number | ((item: Item) => number);
  /**
   * How the number is written. `'percentage'` takes `12.5` for 12.5 %, `'integer'` rounds,
   * and `'custom'` writes the decimals the number has, up to three.
   * @default 'decimal'
   */
  format?: 'integer' | 'decimal' | 'currency' | 'percentage' | 'custom';
  /** ISO 4217 code for `format: 'currency'`. @default 'EUR' */
  currency?: string;
  /**
   * BCP 47 tag to format with, or `'auto'` (the default) to follow the active
   * `<I18nProvider>` locale.
   * @default 'auto'
   */
  locale?: string;
  /** Decimal places, always written out. `'integer'` and `'custom'` ignore it. @default 2 */
  decimals?: number;
  /** Writes the number yourself, instead of `format`. `prefix` and `suffix` are still added. */
  customFormatter?: (value: number) => string;
  /** Text before the number. */
  prefix?: string;
  /** Text after the number. */
  suffix?: string;
  /** Shown where the row has no number. */
  fallback?: string;
  /** `'positive-negative'` colours by sign, `'threshold'` by the limits in `thresholds`. */
  colorMode?: 'none' | 'positive-negative' | 'threshold';
  /**
   * The limits for `colorMode: 'threshold'`: red at or below `danger`, grey at or below
   * `warning`, green at or above `success`, checked in that order.
   */
  thresholds?: {
    danger?: number;
    warning?: number;
    success?: number;
  };
  /** The colour of the number where `colorMode` sets none. `'currency'` draws it semibold instead. */
  variant?: NumberCellVariantProps['variant'];
  /** Makes the number a button. A row without a number stays plain. */
  onClick?: (item: Item, value: number | null) => void;
  /** Classes for the box around the number. */
  className?: string;
  /** The `data-testid` of the cell. */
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
  /** The field that holds the status. */
  statusKey?: keyof Item;
  /** What to show for each status. It adds to the eleven the badge knows and goes before them. A status in neither reads “Unknown”. */
  statusMap?: Record<string, StatusConfig>;
  size?: BadgeProps['size'];
  /** Visual variant — restricted to label variants. The `dot` arm of Badge forbids children. */
  variant?: Exclude<BadgeProps['variant'], 'dot'>;
  /** Makes the badge a button. */
  onClick?: (item: Item, status: string) => void;
  /** Classes for the box around the badge. */
  className?: string;
  /** The `data-testid` of the cell. */
  testId?: string;
  align?: CustomCellVariantProps['align'];
  /** `false` takes `onClick` out of action, for a status this reader may not change. @default true */
  interactive?: boolean;
};

export type UserAvatarProps<Item> = {
  item: Item;
  /** The field with the name, from which the initials are taken as well. */
  nameKey?: keyof Item;
  /** The field with the second line. It need not hold an email. */
  emailKey?: keyof Item;
  /** The field with the address of the picture. Without one the avatar shows the initials. */
  avatarKey?: keyof Item;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  /** `'vertical'` puts the name below the avatar, `'compact'` beside a smaller one. */
  layout?: 'horizontal' | 'vertical' | 'compact';
  /** `false` leaves out the second line. */
  showEmail?: boolean;
  /** Makes the cell a button that calls `onClick`. */
  clickable?: boolean;
  /** Called with the row. Needs `clickable`. */
  onClick?: (item: Item) => void;
  /** A smaller avatar. */
  mobile?: boolean;
} & UserCellVariantProps;
