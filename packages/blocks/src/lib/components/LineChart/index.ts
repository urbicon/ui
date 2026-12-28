import type { HTMLAttributes } from 'svelte/elements';
import type {
  CartesianDatum,
  ChartMargin,
  ChartSeries,
  LineChartSlotClasses
} from '#lib/internal/charts/types.js';

/**
 * @summary Lines over an ordered axis, for how something developed.
 * @description Line chart for trends over an ordered category axis. One path
 * per series on the design-token palette; zero-dependency SVG, responsive,
 * dark-mode aware, with optional points, gridlines, legend, and a screen-
 * reader data-table fallback.
 *
 * @tag display
 * @tag data
 * @related AreaChart
 * @related BarChart
 * @related Sparkline
 *
 * @example
 * ```svelte
 * <LineChart
 *   data={[
 *     { label: 'Mon', values: [12] },
 *     { label: 'Tue', values: [18] },
 *     { label: 'Wed', values: [9] }
 *   ]}
 * />
 * ```
 */
export interface LineChartProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** Ordered categories with per-series values. */
  data: CartesianDatum[];
  /** Series metadata (labels + colors); defaults to one per value column. */
  series?: ChartSeries[];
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
  /** Render a dot at each data point; style them via `slotClasses.point`. @default true */
  showPoints?: boolean;
  /** Show the series legend (only renders with >1 series). @default true */
  showLegend?: boolean;
  /** Render horizontal gridlines. @default true */
  showGrid?: boolean;
  /** Start the value axis at zero instead of framing the data range. @default false */
  includeZero?: boolean;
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
  /**
   * Per-slot class overrides. `mark` is the line path — one per series — and
   * `point` the dots on it, one per series *and* datum.
   */
  slotClasses?: LineChartSlotClasses;
  /** Apply a named preset registered on `<BlocksProvider>`. */
  preset?: string;
}

export { default as LineChart } from './LineChart.svelte';
