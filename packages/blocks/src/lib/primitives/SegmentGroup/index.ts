import type { Snippet } from 'svelte';
import type { HTMLAttributes, HTMLButtonAttributes } from 'svelte/elements';
import type { MintProp } from '#lib/mint/index.js';
import type { InteractiveTier } from '#lib/utils/index.js';
import type { SegmentGroupSlots, SegmentGroupVariants } from './segmentgroup.variants';

/**
 * One registered segment, as the group tracks it.
 *
 * `isDisabled` is a getter rather than a boolean so the group reads the item's
 * live state instead of a snapshot: the item derives it from its own `disabled`
 * prop OR the group's, and both can change after registration.
 */
export interface RegisteredSegment {
  element: HTMLElement;
  isDisabled: () => boolean;
}

/**
 * Reactive context exposed to child SegmentItem components.
 */
export interface SegmentGroupContext {
  registerItem: (value: string, element: HTMLElement, isDisabled: () => boolean) => () => void;
  selectItem: (value: string) => void;
  isActive: (value: string) => boolean;
  isTabStop: (value: string) => boolean;
  readonly size: NonNullable<SegmentGroupVariants['size']>;
  readonly variant: NonNullable<SegmentGroupVariants['variant']>;
  readonly tier: InteractiveTier;
  readonly disabled: boolean;
  readonly unstyled: boolean;
  readonly mint: MintProp;
}

/**
 * @summary A row of choices with the selection sliding between them.
 * @description Switches a mode or a view, built from `SegmentItem`. It is a radio group with a
 * single selection. When its row does not fit the width, the segments collapse to a vertical stack
 * and all stay visible, unless `collapseOnOverflow={false}`. For panels that belong to the choice
 * use `Tab`. Where the main pointer is a finger, every segment is at least 44 px high.
 * @tag navigation
 * @synonym segmented control
 * @related ButtonGroup
 * @related RadioGroup
 * @related Tab
 *
 * @example
 * ```svelte
 * <SegmentGroup bind:value={view}>
 *   <SegmentItem value="list">List</SegmentItem>
 *   <SegmentItem value="grid">Grid</SegmentItem>
 *   <SegmentItem value="board">Board</SegmentItem>
 * </SegmentGroup>
 * ```
 */
export interface SegmentGroupProps
  extends SegmentGroupVariants,
    Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /** Segment items to render. Must be SegmentItem components. */
  children?: Snippet;

  /** Currently selected value. Supports `bind:value` for two-way binding. */
  value?: string;

  /** Fires after the selected value changes. Receives the new value. */
  onValueChange?: (value: string) => void;

  /** Prevent interaction and dim the control. @default false */
  disabled?: boolean;

  /** Extra classes merged onto the root element. */
  class?: string;

  /** Remove all default tv() classes. */
  unstyled?: boolean;

  /**
   * Per-slot class overrides merged with tv() styles.
   *
   * `item` is deliberately absent: the group renders only the track and the
   * indicator, so an `item` entry here would type-check and then do nothing.
   * It belongs on each `SegmentItem`, which owns that slot.
   */
  slotClasses?: Partial<Record<Exclude<SegmentGroupSlots, 'item'>, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ SegmentGroup: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;

  /** Accessible label for the segment group. An `aria-label` attribute is used when this is unset. */
  ariaLabel?: string;

  /**
   * When the segments can't fit their available width, collapse the horizontal
   * track to a vertical radio-style stack (all options stay visible) instead of
   * overflowing. Triggered by real measured overflow (ResizeObserver), not a
   * viewport breakpoint, so it only engages when an instance genuinely doesn't
   * fit — a 2-segment switcher that fits stays horizontal. Set `false` to keep
   * the track horizontal (it still won't push the page wider than its parent).
   * @default true
   */
  collapseOnOverflow?: boolean;

  /**
   * Micro-interaction preset applied to each segment item (per-item via
   * context). Only applies while the item is not disabled.
   * Accepts a preset name, an array of names, or configured mint objects.
   *
   * @example
   * ```svelte
   * <SegmentGroup mint="scale" />
   * <SegmentGroup mint={['scale', 'ripple']} />
   * <SegmentGroup mint={[{ name: 'scale', config: { intensity: 1.02 } }]} />
   * ```
   * @default 'none'
   * @summary Micro-interaction played on each segment, not on the container.
   */
  mint?: MintProp;
}

/**
 * Individual option inside a SegmentGroup.
 *
 * @example
 * ```svelte
 * <SegmentItem value="grid">Grid View</SegmentItem>
 * ```
 */
export interface SegmentItemProps extends Omit<HTMLButtonAttributes, 'children'> {
  /** Unique value for this segment option. */
  value: string;

  /** Label content rendered inside the segment button. */
  children?: Snippet;

  /** Disable this individual item. @default false */
  disabled?: boolean;

  /** Extra classes merged onto the button element. */
  class?: string;

  /** Remove all default tv() classes. */
  unstyled?: boolean;

  /** Per-slot class overrides merged with tv() styles. */
  slotClasses?: Partial<Record<Extract<SegmentGroupSlots, 'item'>, string>>;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ SegmentItem: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;
}

export { default as SegmentGroup } from './SegmentGroup.svelte';
export { default as SegmentItem } from './SegmentItem.svelte';
export { type SegmentGroupVariants, segmentGroupVariants } from './segmentgroup.variants';
