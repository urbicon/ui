<script lang="ts" generics="Item">
  import { daysBetween } from '@urbicon-ui/blocks/date';
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { getNestedValue } from '#lib/utils/index.js';
  import { isCalendarDay, parseCalendarDay } from '#lib/utils/values.js';
  import { type DateCellVariantProps, dateCellVariants } from '#lib/variants/index.js';

  export type DateCellProps<Item> = {
    item: Item;
    /**
     * The field with the date: a `Date`, milliseconds or text. Text without a time
     * (`'2026-03-15'`) is that day wherever the reader is; `showTime` and `timezone`
     * have nothing to change about it.
     */
    dateKey?: keyof Item;
    /**
     * `'relative'` counts in whole minutes, hours or days ("in 2 hours"), a day without
     * a time in days ("today"), and is a date from eight days on.
     * @default 'medium'
     */
    format?: 'short' | 'medium' | 'long' | 'relative' | 'datetime';
    /** Writes the date yourself. A day without a time arrives as local midnight. */
    customFormat?: (date: Date) => string;
    /**
     * BCP 47 tag to format with, or `'auto'` (the default) to follow the active
     * `<I18nProvider>` locale.
     *
     * Was `undefined` until 2026-08-02, which handed `Intl` the *runtime*
     * locale: the Node/Bun process on the server, the user's browser after
     * hydration. The same cell rendered `3/12/2026` in the prerendered HTML and
     * `12.03.2026` in the client tree.
     */
    locale?: string;
    showTime?: boolean;
    timezone?: string;
    fallback?: string;
    onClick?: (item: Item, date: Date | null) => void;
    className?: string;
    testId?: string;
    size?: DateCellVariantProps['size'];
  };

  let {
    item,
    dateKey = undefined,
    format = 'medium',
    customFormat = undefined,
    locale = 'auto',
    showTime = false,
    timezone = undefined,
    fallback = '—',
    onClick = undefined,
    className = '',
    testId = undefined,
    size = 'md'
  }: DateCellProps<Item> = $props();

  // `explicit prop → provider → base locale`. Never `undefined`: that follows
  // the runtime, which differs across the SSR boundary. See
  // @urbicon-ui/i18n's resolve-date-locale.ts for why the prop is trusted and
  // the context value is not.
  const i18n = useI18n();
  const resolvedLocale = $derived(resolveDateLocale(locale, i18n.locale));

  /**
   * `day` is set where the value names a calendar day and no time. Such a day is the
   * same everywhere: no time zone moves it, and it has no clock to show.
   */
  type CellDate = { date: Date; day?: string };

  const readDate = (row: Item, key?: keyof Item): CellDate | null => {
    if (!key) return null;

    const value = getNestedValue(row, String(key));
    if (!value) return null;

    if (isCalendarDay(value)) {
      const date = parseCalendarDay(value);
      return date && { date, day: value.trim() };
    }
    if (!(value instanceof Date) && typeof value !== 'string' && typeof value !== 'number') {
      return null;
    }
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : { date };
  };

  const cellDate = $derived(readDate(item, dateKey));
  const dateValue = $derived(cellDate?.date ?? null);

  // Check if date is clickable
  const isClickable = $derived(Boolean(onClick && dateValue));

  // Format the date based on options
  const formatDate = (value: CellDate | null): string => {
    if (!value) return fallback;
    const { date, day } = value;

    try {
      // Custom formatter takes precedence
      if (customFormat) {
        return customFormat(date);
      }

      // Built-in format options
      const options: Intl.DateTimeFormatOptions = {};

      switch (format) {
        case 'short':
          options.dateStyle = 'short';
          break;
        case 'medium':
          options.dateStyle = 'medium';
          break;
        case 'long':
          options.dateStyle = 'long';
          break;
        case 'relative':
          return formatRelativeDate(value);
        default:
          options.dateStyle = 'medium';
      }

      if (showTime && !day) {
        options.timeStyle = 'short';
      }

      if (timezone && !day) {
        options.timeZone = timezone;
      }

      return new Intl.DateTimeFormat(resolvedLocale, options).format(date);
    } catch (error) {
      console.warn('DateCell: Error formatting date', error);
      return fallback;
    }
  };

  const RELATIVE_UNITS = [
    ['day', 86_400_000],
    ['hour', 3_600_000],
    ['minute', 60_000]
  ] as const;

  const formatRelativeDate = ({ date, day }: CellDate): string => {
    const now = new Date();
    const ahead = date.getTime() - now.getTime();
    // Cut off toward now in both directions, so 90 minutes are "1 hour" on either side.
    const days = day ? daysBetween(now, date) : Math.trunc(ahead / 86_400_000);

    if (Math.abs(days) > 7) {
      return new Intl.DateTimeFormat(resolvedLocale, { dateStyle: 'short' }).format(date);
    }

    const rtf = new Intl.RelativeTimeFormat(resolvedLocale, { numeric: 'auto' });
    if (day) return rtf.format(days, 'day');

    for (const [unit, length] of RELATIVE_UNITS) {
      const count = Math.trunc(ahead / length);
      if (count !== 0) return rtf.format(count, unit);
    }
    return rtf.format(0, 'second');
  };

  // Get formatted date string
  const formattedDate = $derived(formatDate(cellDate));

  // Generate tooltip with full date info
  const tooltipText = $derived.by(() => {
    if (!cellDate) return undefined;

    return new Intl.DateTimeFormat(
      resolvedLocale,
      cellDate.day
        ? { dateStyle: 'full' }
        : { dateStyle: 'full', timeStyle: 'medium', timeZone: timezone }
    ).format(cellDate.date);
  });

  const tooltipValue = $derived(tooltipText);

  // Generate test ID
  const computedTestId = $derived.by(() => {
    if (testId) return testId;
    if (item && typeof item === 'object' && 'id' in item) {
      return `date-cell-${item.id}-${String(dateKey)}`;
    }
    return undefined;
  });

  // TV Styles
  const styles = $derived(dateCellVariants({ interactive: isClickable, size, format }));

  // Event handlers
  function handleClick(event: MouseEvent) {
    const date = dateValue;
    if (onClick && date) {
      event.stopPropagation();
      onClick(item, date);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (isClickable && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      const date = dateValue;
      if (onClick && date) {
        onClick(item, date);
      }
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- biome-ignore lint/a11y/noStaticElementInteractions: the role is an expression, which the rule reads as no role; it is set whenever the element needs it -->
<div
  class="{styles.container()} {className}"
  title={tooltipValue}
  data-testid={computedTestId}
  onclick={handleClick}
  onkeydown={handleKeyDown}
  role={isClickable ? 'button' : undefined}
  tabindex={isClickable ? 0 : undefined}
>
  <time datetime={cellDate?.day ?? cellDate?.date.toISOString()} class={styles.date()}>
    {formattedDate}
  </time>
</div>
