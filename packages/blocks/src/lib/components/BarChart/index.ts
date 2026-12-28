import type { HTMLAttributes } from 'svelte/elements';
import type {
  BarChartSlotClasses,
  CartesianDatum,
  ChartMargin,
  ChartSeries
} from '#lib/internal/charts/types.js';

/** One category (x-axis tick) with one value per series. @see CartesianDatum */
export type BarChartDatum = CartesianDatum;

/**
 * @summary Bars for comparing categories — single, grouped or stacked.
 * @description Categorical bar chart — single, grouped, or stacked. Zero-
 * dependency SVG rendering on the design-token chart palette, responsive via
 * ResizeObserver, dark-mode aware, with a screen-reader data-table fallback.
 *
 * @tag display
 * @tag data
 * @related Sankey
 * @related CompositionBar
 *
 * @example
 * ```svelte
 * <BarChart
 *   data={[
 *     { label: 'Q1', values: [12, 8] },
 *     { label: 'Q2', values: [19, 11] }
 *   ]}
 *   series={[{ label: 'Revenue' }, { label: 'Cost' }]}
 *   formatValue={(v) => `${v}k`}
 * />
 * ```
 */
export interface BarChartProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Categories with per-series values. */
  data: BarChartDatum[];
  /**
   * Series metadata (labels + colors). Defaults to one generic series per
   * value column found in `data`.
   */
  series?: ChartSeries[];
  /** Stack series instead of grouping them side by side. @default false */
  stacked?: boolean;
  /** SVG height in px. @default 240 */
  height?: number;
  /** Fixed width in px; omit for responsive width. */
  width?: number;
  /**
   * Plot margins; merged over the defaults. `left` fits the longest value label unless you
   * set it, and has no upper limit: with a long `formatValue` the plot gets what is left.
   */
  margin?: ChartMargin;
  /** Format values for axis labels, tooltips, and the data table. */
  formatValue?: (value: number) => string;
  /** BCP-47 locale for the default number formatter; without it, the one of the `I18nProvider`. */
  locale?: string;
  /** Show the series legend (only renders with >1 series). @default true */
  showLegend?: boolean;
  /** Render horizontal gridlines. @default true */
  showGrid?: boolean;
  /**
   * Accessible label for the chart image, which also captions the data table.
   * A plain `aria-label` does the same, and this prop wins over it; with
   * neither, a summary in the active locale is generated. `aria-labelledby`
   * outranks both for the image's name, and this prop then only captions the
   * table.
   */
  ariaLabel?: string;
  /** Extra classes merged onto the wrapper. */
  class?: string;
  /** Remove all default tv classes. */
  unstyled?: boolean;
  /** Per-slot class overrides. */
  slotClasses?: BarChartSlotClasses;
  /** Apply a named preset registered on `<BlocksProvider>`. */
  preset?: string;
}

export { default as BarChart } from './BarChart.svelte';
