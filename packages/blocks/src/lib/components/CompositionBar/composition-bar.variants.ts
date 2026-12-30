import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

export const compositionBarVariants = tv({
  slots: {
    wrapper: ['flex w-full text-text-primary'],
    barWrapper: ['flex w-full min-w-0 flex-col gap-2'],
    // tier: modify — the bar is an interactive/data surface.
    // No overflow clip: it would cut off the segment tooltip and focus ring.
    // The round ends come from the first and last child instead (the
    // orientation axis below), which take this radius through `inherit`, so a
    // `slotClasses.bar` radius reaches them too.
    bar: [
      'relative flex w-full rounded-modify',
      'border border-border-hairline bg-surface-subtle',
      'transition-[box-shadow] duration-[var(--blocks-duration-fast)]'
    ],
    // One per rendered segment: carries its width and holds the segment button
    // and, beside it, the tooltip. Inside the button the tooltip text would
    // join the button's visible label, which then no longer fits its
    // accessible name (WCAG 2.5.3). The group is named: an unnamed `group-*:`
    // variant matches every ancestor with the class `group`, a consumer's
    // hover card included, and would open all tooltips at once.
    segmentWrapper: ['group/segment relative flex min-w-0'],
    segment: [
      'relative flex flex-1 items-center justify-center',
      'min-w-0 cursor-default outline-none rounded-[inherit]',
      'transition-[opacity,filter] duration-[var(--blocks-duration-fast)]',
      'focus-visible:z-10 focus-visible:outline-none',
      'focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base'
    ],
    // The rest always renders after the segments, so its dashed edge is the
    // side it starts from (orientation axis below), and none when it is alone.
    segmentRest: [
      'flex flex-1 items-center justify-center',
      'bg-transparent text-text-tertiary text-xs',
      'border-dashed border-border-hairline'
    ],
    // tier: contain — floating tooltip surface.
    tooltip: [
      'pointer-events-none absolute z-[var(--z-tooltip)]',
      'min-w-max rounded-contain px-2.5 py-1.5',
      'bg-surface-elevated text-text-primary text-xs',
      'shadow-[var(--blocks-shadow-md)] border border-border-hairline',
      // `hidden` until it shows: an invisible box at the end of the bar still widens the page.
      // `translate` is in the list because `variants:lint` demands it once the
      // centring offset sits in the orientation axis below: `-translate-x-1/2`
      // writes the discrete `translate` property, and the lint reads only what
      // the config declares. Measured — without it: "incomplete transition
      // list 'transition-[opacity]' … the state change jumps instead of
      // animating".
      'hidden opacity-0 transition-[opacity,translate,display] transition-discrete duration-[var(--blocks-duration-fast)]',
      'group-hover/segment:block group-hover/segment:opacity-100 starting:group-hover/segment:opacity-0',
      'group-has-focus-visible/segment:block group-has-focus-visible/segment:opacity-100 starting:group-has-focus-visible/segment:opacity-0'
    ],
    tooltipLabel: ['font-medium'],
    tooltipDetail: ['block text-text-tertiary tabular-nums'],
    legend: ['flex flex-wrap min-w-0'],
    // tier: modify — legend rows are small focusable affordances.
    legendItem: [
      'group/item flex w-full min-w-0 items-center gap-2 cursor-default text-left',
      'rounded-modify px-1 py-0.5 outline-none',
      'transition-[opacity,background-color] duration-[var(--blocks-duration-fast)]',
      'focus-visible:outline-none',
      'focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base'
    ],
    // tier: commit — legend status dot is a circle.
    legendDot: ['inline-block h-2.5 w-2.5 rounded-commit shrink-0'],
    legendLabel: ['text-text-secondary truncate'],
    legendValue: ['text-text-tertiary tabular-nums shrink-0 ml-auto'],
    total: ['inline-flex items-baseline gap-1.5', 'text-text-primary font-semibold tabular-nums'],
    totalLabel: ['text-text-tertiary text-xs font-normal']
  },
  variants: {
    orientation: {
      // Start and end are logical: a row follows the writing direction, so in
      // a right-to-left bar the first child sits on the right.
      horizontal: {
        wrapper: 'flex-col gap-3',
        bar: 'w-full flex-row',
        segmentWrapper: 'first:rounded-s-[inherit] last:rounded-e-[inherit]',
        segmentRest: 'not-first:border-s first:rounded-s-[inherit] last:rounded-e-[inherit]',
        tooltip: 'bottom-full left-1/2 mb-2 -translate-x-1/2',
        legend: 'flex-row gap-x-4 gap-y-2',
        legendItem: 'min-w-0 flex-shrink basis-auto'
      },
      // `flex-col-reverse` puts the first child at the bottom.
      vertical: {
        wrapper: 'flex-row items-stretch gap-4',
        bar: 'h-full min-h-[120px] w-12 flex-col-reverse',
        segmentWrapper: 'first:rounded-b-[inherit] last:rounded-t-[inherit]',
        segmentRest: 'not-first:border-b first:rounded-b-[inherit] last:rounded-t-[inherit]',
        tooltip: 'top-1/2 end-full me-2 -translate-y-1/2',
        legend: 'flex-col gap-1.5 flex-1 min-w-0'
      }
    },
    // Bar thickness is orientation-dependent (height when horizontal, width
    // when vertical), so it lives in the orientation×size compounds below —
    // an axis-level `bar: h-*` would strip vertical's `h-full` length.
    size: {
      sm: {
        legendItem: 'text-xs',
        legendDot: 'h-2 w-2',
        tooltip: 'text-2xs'
      },
      md: {
        legendItem: 'text-sm',
        legendDot: 'h-2.5 w-2.5'
      },
      lg: {
        legendItem: 'text-base',
        legendDot: 'h-3 w-3'
      }
    },
    // Where the legend sits relative to the bar. Whether it renders at all is a
    // separate axis — the `showLegend` prop, consistent with the other charts —
    // so there is deliberately no `none` here (it duplicated `showLegend={false}`).
    legendPlacement: {
      top: { wrapper: 'flex-col-reverse' },
      right: { wrapper: 'flex-row items-start gap-4' },
      bottom: { wrapper: 'flex-col' },
      left: { wrapper: 'flex-row-reverse items-start gap-4' }
    },
    /**
     * Colour of a segment's focus ring and of its legend row. Per item rather
     * than per component — an item's own `intent` wins over the component's —
     * so it is passed to the slot function, not to the top-level resolver.
     */
    intent: {
      primary: {
        segment: 'focus-visible:ring-primary/50',
        legendItem: 'focus-visible:ring-primary/50'
      },
      secondary: {
        segment: 'focus-visible:ring-secondary/50',
        legendItem: 'focus-visible:ring-secondary/50'
      },
      success: {
        segment: 'focus-visible:ring-success/50',
        legendItem: 'focus-visible:ring-success/50'
      },
      warning: {
        segment: 'focus-visible:ring-warning/50',
        legendItem: 'focus-visible:ring-warning/50'
      },
      danger: {
        segment: 'focus-visible:ring-danger/50',
        legendItem: 'focus-visible:ring-danger/50'
      },
      neutral: {
        segment: 'focus-visible:ring-neutral/50',
        legendItem: 'focus-visible:ring-neutral/50'
      }
    },
    /**
     * Segment and legend-swatch background. A separate axis from `intent`
     * because an item carrying an explicit `color` paints through an inline
     * style and takes no background class, while it keeps the intent ring.
     */
    fill: {
      primary: { segment: 'bg-primary', legendDot: 'bg-primary' },
      secondary: { segment: 'bg-secondary', legendDot: 'bg-secondary' },
      success: { segment: 'bg-success', legendDot: 'bg-success' },
      warning: { segment: 'bg-warning', legendDot: 'bg-warning' },
      danger: { segment: 'bg-danger', legendDot: 'bg-danger' },
      neutral: { segment: 'bg-neutral', legendDot: 'bg-neutral' }
    },
    /** Another item is hovered, so this one recedes. */
    dimmed: {
      true: { segment: 'opacity-50', legendItem: 'opacity-60' },
      false: {}
    },
    isHovered: {
      true: { legendItem: 'bg-surface-subtle' },
      false: {}
    }
  },
  compoundVariants: [
    // Horizontal bar thickness per size. Vertical keeps its fixed w-12 from
    // the orientation axis — its length is h-full/min-h, which a size-axis
    // `h-*` would otherwise strip.
    { orientation: 'horizontal', size: 'sm', class: { bar: 'h-2' } },
    { orientation: 'horizontal', size: 'md', class: { bar: 'h-3' } },
    { orientation: 'horizontal', size: 'lg', class: { bar: 'h-5' } },

    // In horizontal orientation, legendPlacement="right"/"left" overrides the
    // wrapper flex-direction (bar on the left/right, legend on the right/left).
    {
      orientation: 'horizontal',
      legendPlacement: 'top',
      class: { wrapper: 'flex-col-reverse' }
    },
    {
      orientation: 'horizontal',
      legendPlacement: 'bottom',
      class: { wrapper: 'flex-col' }
    },
    {
      orientation: 'horizontal',
      legendPlacement: 'right',
      class: { wrapper: 'flex-row items-center gap-4' }
    },
    {
      orientation: 'horizontal',
      legendPlacement: 'left',
      class: { wrapper: 'flex-row-reverse items-center gap-4' }
    },
    // Vertical: top/bottom map to row-reverse / row (legend below/above)
    {
      orientation: 'vertical',
      legendPlacement: 'top',
      class: { wrapper: 'flex-col-reverse items-stretch' }
    },
    {
      orientation: 'vertical',
      legendPlacement: 'bottom',
      class: { wrapper: 'flex-col items-stretch' }
    }
  ],
  defaultVariants: {
    orientation: 'horizontal',
    size: 'md',
    legendPlacement: 'bottom'
  }
});

export type CompositionBarVariants = VariantProps<typeof compositionBarVariants>;
/** The slot names `slotClasses` accepts. */
export type CompositionBarSlots = SlotNames<typeof compositionBarVariants>;
