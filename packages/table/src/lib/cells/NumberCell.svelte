<script lang="ts" generics="Item">
  import { useI18n } from '@urbicon-ui/i18n';
  import { useTableI18n } from '#lib/i18n/index.js';
  import { getNestedValue } from '#lib/utils/index.js';
  import { type NumberCellVariantProps, numberCellVariants } from '#lib/variants/index.js';
  import { formatNumber } from './number-format.js';

  const tt = useTableI18n();
  const i18n = useI18n();

  export type NumberCellProps<Item> = {
    item: Item;
    valueKey?: keyof Item;
    value?: number | ((item: Item) => number);
    format?: 'integer' | 'decimal' | 'currency' | 'percentage' | 'custom';
    currency?: string;
    /**
     * BCP 47 tag to format with, or `'auto'` (the default) to follow the active
     * `<I18nProvider>` locale.
     *
     * Was the literal `'de-DE'` until 2026-08-02, so an English app rendered
     * `1.234,56` unless every number cell was passed `locale` by hand — the
     * same default the blocks date components dropped on 2026-07-31.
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

  // The defaults of the formatting options are in `formatNumber`.
  let {
    item,
    valueKey = undefined,
    value = undefined,
    format = undefined,
    currency = undefined,
    locale = undefined,
    decimals = undefined,
    customFormatter = undefined,
    prefix = undefined,
    suffix = undefined,
    fallback = '—',
    colorMode = 'none',
    thresholds = {},
    onClick = undefined,
    className = '',
    testId = undefined,
    size = 'md',
    align = 'right',
    variant = 'default'
  }: NumberCellProps<Item> = $props();

  // Extract numeric value from item or prop
  const extractValue = (row: Item): number | null => {
    if (typeof value === 'function') {
      return value(row);
    }
    if (typeof value === 'number') {
      return value;
    }
    if (valueKey) {
      const extractedValue = getNestedValue(row, String(valueKey));
      if (typeof extractedValue === 'number') return extractedValue;
      if (typeof extractedValue === 'string') {
        const parsed = parseFloat(extractedValue);
        return Number.isNaN(parsed) ? null : parsed;
      }
    }
    return null;
  };

  // Get the numeric value
  const numericValue = $derived.by(() => extractValue(item));

  // Check if value is clickable
  const isClickable = $derived(Boolean(onClick && numericValue !== null));

  // Format the number based on options
  const formatValue = (num: number | null): string => {
    if (num === null) return fallback;

    try {
      return formatNumber(
        num,
        { format, currency, locale, decimals, customFormatter, prefix, suffix },
        i18n.locale
      );
    } catch (error) {
      console.warn('NumberCell: Error formatting number', error);
      return fallback;
    }
  };

  // Get formatted number string
  const formattedNumber = $derived.by(() => formatValue(numericValue));

  // Determine color variant based on value
  type NumberVariant = 'default' | 'neutral' | 'positive' | 'negative' | 'currency';
  const getColorVariant = (num: number | null): NumberVariant => {
    if (num === null || colorMode === 'none') return variant;

    if (colorMode === 'positive-negative') {
      if (num > 0) return 'positive';
      if (num < 0) return 'negative';
      return 'neutral';
    }

    if (colorMode === 'threshold' && thresholds) {
      if (thresholds.danger !== undefined && num <= thresholds.danger) {
        return 'negative';
      }
      if (thresholds.warning !== undefined && num <= thresholds.warning) {
        return 'neutral';
      }
      if (thresholds.success !== undefined && num >= thresholds.success) {
        return 'positive';
      }
    }

    return variant;
  };

  const colorVariant = $derived.by(() => getColorVariant(numericValue));

  // Generate tooltip with raw value
  const tooltipText = $derived.by(() => {
    const num = numericValue;
    if (num === null) return undefined;

    // Show raw value if different from formatted
    const raw = num.toString();
    const formatted = formattedNumber;

    if (raw !== formatted && !formatted.includes(raw)) {
      return tt('number.valueLabel', { value: raw });
    }

    return undefined;
  });

  const tooltipValue = $derived(tooltipText);

  // Generate test ID
  const computedTestId = $derived.by(() => {
    if (testId) return testId;
    if (item && typeof item === 'object' && 'id' in item) {
      return `number-cell-${item.id}-${String(valueKey)}`;
    }
    return undefined;
  });

  const styles = $derived(numberCellVariants({ size, align, variant: colorVariant }));

  // Event handlers
  function handleClick(event: MouseEvent) {
    const num = numericValue;
    if (onClick && num !== null) {
      event.stopPropagation();
      onClick(item, num);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (isClickable && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      const num = numericValue;
      if (onClick && num !== null) {
        onClick(item, num);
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
  <span class={styles.number()}>
    {formattedNumber}
  </span>
</div>
