<script lang="ts" generics="Item">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { getNestedValue } from '#lib/utils/index.js';
  import {
    isEmptyValue,
    readDate,
    toDayNumber,
    toIntlTimeZone,
    toMoment
  } from '#lib/utils/values.js';
  import { dateCellVariants } from '#lib/variants/index.js';
  import type { DateCellProps } from './cells.types';

  let {
    item,
    dateKey = undefined,
    format = 'medium',
    customFormat = undefined,
    locale = 'auto',
    showTime = false,
    timezone = 'local',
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
  type CellDate = { date: Date; day?: string; zone: string };

  const toCellDate = (row: Item, key?: keyof Item): CellDate | null => {
    if (!key) return null;

    const raw = getNestedValue(row, String(key));
    if (isEmptyValue(raw)) return null;

    const value =
      readDate(raw) ??
      // Not ISO-8601: what the engine makes of it.
      (typeof raw === 'string' ? readDate(new Date(raw)) : null);
    if (!value) return null;

    const zone = value.isDay ? 'local' : timezone;
    const date = raw instanceof Date ? raw : new Date(toMoment(value, zone));
    if (Number.isNaN(date.getTime())) return null;
    return { date, zone, day: value.isDay ? String(raw).trim() : undefined };
  };

  const cellDate = $derived(toCellDate(item, dateKey));
  const dateValue = $derived(cellDate?.date ?? null);

  // Check if date is clickable
  const isClickable = $derived(Boolean(onClick && dateValue));

  // Format the date based on options
  const formatDate = (value: CellDate | null): string => {
    if (!value) return fallback;
    const { date, day, zone } = value;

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

      if ((showTime || format === 'datetime') && !day) {
        options.timeStyle = 'short';
      }

      options.timeZone = toIntlTimeZone(zone);

      return new Intl.DateTimeFormat(resolvedLocale, options).format(date);
    } catch (error) {
      console.warn('DateCell: Error formatting date', error);
      return fallback;
    }
  };

  const formatRelativeDate = ({ date, day, zone }: CellDate): string => {
    const now = new Date();
    const rtf = new Intl.RelativeTimeFormat(resolvedLocale, { numeric: 'auto' });

    // Cut off toward now in both directions, so 90 minutes are "1 hour" on either side.
    const minutes = Math.trunc((date.getTime() - now.getTime()) / 60_000);
    if (!day && Math.abs(minutes) < 24 * 60) {
      const hours = Math.trunc(minutes / 60);
      if (hours !== 0) return rtf.format(hours, 'hour');
      return minutes !== 0 ? rtf.format(minutes, 'minute') : rtf.format(0, 'second');
    }

    // By the calendar, because the words are: 25 hours can be the day after tomorrow.
    const days = toDayNumber(date.getTime(), zone) - toDayNumber(now.getTime(), zone);
    if (Math.abs(days) <= 7) return rtf.format(days, 'day');
    return new Intl.DateTimeFormat(resolvedLocale, {
      dateStyle: 'short',
      timeZone: toIntlTimeZone(zone)
    }).format(date);
  };

  // Get formatted date string
  const formattedDate = $derived(formatDate(cellDate));

  // Generate tooltip with full date info
  const tooltipText = $derived.by(() => {
    if (!cellDate) return undefined;

    return new Intl.DateTimeFormat(resolvedLocale, {
      dateStyle: 'full',
      timeStyle: cellDate.day ? undefined : 'medium',
      timeZone: toIntlTimeZone(cellDate.zone)
    }).format(cellDate.date);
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
