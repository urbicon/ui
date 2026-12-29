import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

export const statTileVariants = tv({
  slots: {
    base: '',
    // Card's content box. `py-0` drops the room Card keeps between a header and a footer.
    content: 'flex flex-wrap items-start justify-between gap-x-3 py-0',
    // `flex-1` gives the column a zero basis, so the icon stays on its line however long the value is.
    figures: 'min-w-0 flex-1',
    label: 'text-text-secondary text-sm',
    value: 'text-text-primary mt-1 font-semibold break-words',
    meta: 'mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm',
    trend: 'inline-flex items-center gap-1',
    sublabel: 'text-text-tertiary',
    icon: 'text-text-tertiary shrink-0',
    children: 'mt-3 basis-full'
  },
  variants: {
    size: {
      md: { value: 'text-2xl leading-8' },
      /** For the one number a page leads with, or a short row of numbers with nothing around them. */
      lg: { label: 'text-base', value: 'text-4xl leading-11' }
    },
    intent: {
      primary: { value: 'text-primary-text' },
      secondary: { value: 'text-secondary-text' },
      success: { value: 'text-success-text' },
      warning: { value: 'text-warning-text' },
      danger: { value: 'text-danger-text' },
      info: { value: 'text-info-text' },
      neutral: {}
    }
  },
  defaultVariants: {
    size: 'md',
    intent: 'neutral'
  }
});

export type StatTileVariants = VariantProps<typeof statTileVariants>;
/** The slot names `slotClasses` accepts. */
export type StatTileSlots = SlotNames<typeof statTileVariants>;
