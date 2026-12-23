import { resolveDateLocale } from '@urbicon-ui/i18n';
import type { NumberCellProps } from './NumberCell.svelte';

/** The options of `NumberCell` that decide how a number is written. */
export type NumberFormatOptions = Pick<
  NumberCellProps<never>,
  'format' | 'currency' | 'locale' | 'decimals' | 'customFormatter' | 'prefix' | 'suffix'
>;

/**
 * A number as a number cell writes it. A function of its own because the summary row
 * writes the totals of the column with it. `contextLocale` is the language of the
 * app, used where the options name none.
 */
export function formatNumber(
  value: number,
  {
    format = 'decimal',
    currency = 'EUR',
    locale = 'auto',
    decimals = 2,
    customFormatter,
    prefix = '',
    suffix = ''
  }: NumberFormatOptions,
  contextLocale: string
): string {
  if (customFormatter) return prefix + customFormatter(value) + suffix;

  const intl = (options?: Intl.NumberFormatOptions) =>
    // Never `undefined`: that follows the runtime, which differs across the SSR boundary.
    new Intl.NumberFormat(resolveDateLocale(locale, contextLocale), options);
  const fixed = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };

  let formatted: string;
  switch (format) {
    case 'integer':
      formatted = intl({ maximumFractionDigits: 0 }).format(value);
      break;
    case 'decimal':
      formatted = intl(fixed).format(value);
      break;
    case 'currency':
      formatted = intl({ style: 'currency', currency, ...fixed }).format(value);
      break;
    case 'percentage':
      formatted = intl({ style: 'percent', ...fixed }).format(value / 100);
      break;
    default:
      formatted = intl().format(value);
  }
  return prefix + formatted + suffix;
}
