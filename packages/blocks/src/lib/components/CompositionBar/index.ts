import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { CompositionBarSlots, CompositionBarVariants } from './composition-bar.variants';

export type CompositionBarIntent =
  'primary' | 'secondary' | 'success' | 'warning' | 'danger' | 'neutral';

/** A single share in the stacked bar. */
export interface CompositionItem {
  /**
   * Keeps the item's segment and legend row with it when `items` reorder;
   * without one they stay at the position. Two items may share an id; those
   * keep their places rather than following the item.
   */
  id?: string | number;
  /** Display label in the legend and the default tooltip. */
  label: string;
  /** Numeric value, defines the segment width. */
  value: number;
  /** Overrides the default intent from the component palette. */
  intent?: CompositionBarIntent;
  /** Raw color value (CSS color), bypasses the token system. Takes precedence over `intent`. */
  color?: string;
  /** Arbitrary metadata — passed through to snippets. */
  meta?: Record<string, unknown>;
}

/**
 * @summary One bar showing what a total is made of, with the legend to read it.
 * @description Stacked bar with legend that breaks an aggregate value down into
 * its components. Suited for budget splits, pool composition, resource
 * allocation, token vesting — anywhere `pool = a + b + c` should be visible
 * at a glance.
 *
 * Small segments (< 2% of the total width) are kept minimally visible;
 * hovering/focusing the bar or the legend highlights the counterpart in
 * sync. Tooltip content is fully overridable via the `tooltip` snippet.
 *
 * @tag display
 * @tag data
 *
 * @example
 * ```svelte
 * <CompositionBar
 *   items={[
 *     { label: 'Gas',         value: 220609, intent: 'primary' },
 *     { label: 'Power',       value: 112731, intent: 'secondary' },
 *     { label: 'Maintenance', value:  36102, intent: 'success' }
 *   ]}
 *   formatValue={(v) => formatCurrency(v)}
 *   size="lg"
 *   legendPlacement="right"
 *   showTotal
 * />
 * ```
 */
export interface CompositionBarProps
  extends Omit<CompositionBarVariants, 'isHovered' | 'fill' | 'dimmed'>,
    Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Composition shares in the order they should appear in the bar. */
  items: CompositionItem[];

  /**
   * Optional fixed total value. Default: the sum of the item values. If the
   * explicit total exceeds the sum, the remaining area is rendered neutrally
   * ("unaccounted share"). If it is below the sum, segments are scaled to 100%
   * and a console warning is emitted.
   */
  total?: number;

  /** Format function for values (tooltip, legend, total). Default: a number in the active locale. */
  formatValue?: (value: number) => string;

  /**
   * Format function for percentages, which arrive on a 0–100 scale. Default: 1 fraction
   * digit, with the sign placed by the active locale (`12.3%` in English, `12,3 %` with a
   * no-break space in German).
   */
  formatPercent?: (percent: number) => string;

  /** Default intent for items without their own `intent`/`color`. @default 'primary' */
  intent?: CompositionBarIntent;

  /** Show the legend. Position it with `legendPlacement`. @default true */
  showLegend?: boolean;

  /** Show percentages in legend and tooltip. @default true */
  showPercentages?: boolean;

  /** Render the total value after the legend. @default false */
  showTotal?: boolean;

  /**
   * Render the value directly inside the bar segment, in addition to the
   * legend. Only segments wide enough (≥ 8% or ~40 px) show their value, so
   * narrow ones do not overflow. Handy for print or PDF export, where there is
   * no hover tooltip.
   * @default false
   */
  showValues?: boolean;

  /**
   * Label rendered before the total. Defaults to the localized "Total" label from the blocks
   * i18n bundle.
   */
  totalLabel?: string;

  /**
   * Minimum segment width in percent. Values below it are raised to this
   * width so small shares stay visible. The other segments and the remainder
   * of a larger `total` give up that space in proportion to their shares, and
   * none ends up narrower than a raised segment unless it started below the minimum.
   * If the minimums alone would fill the bar, no segment is raised. Names, the
   * summary and the screen-reader table keep each item's own percent.
   * @default 1.5
   */
  minSegmentPercent?: number;

  /**
   * Selection callback fired when a bar segment or legend entry is clicked.
   * Receives the item and its index. Providing it makes the segments
   * interactive (pointer cursor and click handling).
   */
  onItemSelect?: (item: CompositionItem, index: number) => void;

  /** Extra classes merged onto the wrapper. */
  class?: string;

  /** Remove all default classes; only the layout structure remains. */
  unstyled?: boolean;

  /** Per-slot class overrides. */
  slotClasses?: Partial<Record<CompositionBarSlots, string>>;

  /** Preset name (registered via `<BlocksProvider presets={{ CompositionBar: {...} }}>`). */
  preset?: string;

  /**
   * Custom rendering of a legend entry. Receives the item and its percentage.
   * Fully replaces the default rendering (dot + label + value/percent). The entry's
   * accessible name stays `label: value, percent`, so the text the snippet shows has to
   * be contained in it (WCAG 2.5.3).
   */
  legendItem?: Snippet<[item: CompositionItem, percent: number]>;

  /**
   * Custom tooltip content. Replaces the default layout (label, value, percent).
   */
  tooltip?: Snippet<[item: CompositionItem, percent: number]>;
}

export { default as CompositionBar } from './CompositionBar.svelte';
export { type CompositionBarVariants, compositionBarVariants } from './composition-bar.variants';
