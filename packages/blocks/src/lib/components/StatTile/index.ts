import type { Snippet } from 'svelte';
import type { CardProps } from '#lib/primitives/Card/index.js';
import type { StatTileSlots, StatTileVariants } from './stat-tile.variants';

/**
 * @summary One number with its name, and a line that says what to make of it.
 * @description A figure on a Card: `label` names it, `value` shows it large, `sublabel` puts it in
 * context. It takes Card's props, so `href` makes the whole tile a link to what is behind the number.
 *
 * A trend is optional and never invented: without `trend` the tile shows no arrow, no comparison
 * and no gap for one. Give one only where the reader should judge the change, and name what it is
 * compared with in `sublabel`.
 *
 * @tag display
 * @tag data
 * @related Card
 * @related Sparkline
 * @related Badge
 * @synonym statistic
 * @synonym stat
 * @synonym stat card
 * @synonym kpi
 * @synonym metric
 * @stability beta
 *
 * @example
 * ```svelte
 * <StatTile label="Open invoices" value="5" sublabel="2 overdue" href="/invoices?status=open" />
 * ```
 *
 * @example
 * ```svelte
 * <StatTile label="Revenue in May" value="€42,150" sublabel="vs. April">
 *   {#snippet trend()}
 *     <Badge intent="success" variant="soft" size="sm">+12.4%</Badge>
 *   {/snippet}
 * </StatTile>
 * ```
 */
export interface StatTileProps
  extends Omit<
      CardProps,
      | 'children'
      | 'clickable'
      | 'dividers'
      | 'disabled'
      | 'footer'
      | 'header'
      | 'padding'
      | 'preset'
      | 'slotClasses'
      | 'tier'
      | 'unstyled'
      | 'variant'
    >,
    StatTileVariants {
  /** What the number counts, in a few words. */
  label: string;
  /**
   * The number as it should read, formatted by you: `"€42,150"`, `"89.6%"`, `"1.2 M"`.
   * A string, because unit, rounding and locale are yours to decide.
   * @summary The number, already formatted.
   */
  value: string;
  /** Context for the number: a period, a part of it, or what `trend` compares with. */
  sublabel?: string;
  /**
   * An icon at the end of the tile, above the figures where they need its width. It is decoration and hidden from assistive technology, since
   * `label` already names the number.
   */
  icon?: Snippet;
  /**
   * The change against an earlier value, shown in front of `sublabel`: a Badge, or text with an
   * arrow. Write the sign into it, because colour alone does not say which way the number went.
   */
  trend?: Snippet;
  /** Content below the figures over the full width, such as a Sparkline or a Progress bar. */
  children?: Snippet;

  /**
   * Size of the figures.
   * @default 'md'
   */
  size?: StatTileVariants['size'];
  /**
   * Colour of the value alone; label, icon and card stay as they are. Use it for a number that
   * needs a look, and say why in `sublabel`, because the colour does not reach every reader.
   * @default 'neutral'
   * @summary Colour of the value. Say in the sublabel what it means.
   */
  intent?: StatTileVariants['intent'];
  /**
   * Weight of the card, forwarded to Card.
   * @default 'quiet'
   */
  variant?: CardProps['variant'];
  /**
   * Corner radius of the card, forwarded to Card. A tile is small, so it takes the middle tier.
   * @default 'bridge'
   */
  tier?: CardProps['tier'];
  /**
   * Room inside the card, forwarded to Card.
   * @default 'sm'
   */
  padding?: CardProps['padding'];
  /**
   * Dims the tile and switches off its link or button, as on Card.
   * @default false
   */
  disabled?: boolean;

  /** Extra classes merged onto the card. */
  class?: string;
  /** Remove the default classes of the tile and of the card it stands on. */
  unstyled?: boolean;
  /** Per-slot class overrides. Slots: base | content | figures | label | value | meta | trend | sublabel | icon | children */
  slotClasses?: Partial<Record<StatTileSlots, string>>;
  /** Apply a named preset registered via `<BlocksProvider presets={{ StatTile: {...} }}>`. */
  preset?: string;
}

export { default as StatTile } from './StatTile.svelte';
export { type StatTileVariants, statTileVariants } from './stat-tile.variants';
