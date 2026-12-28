import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

export const qrCodeVariants = tv({
  slots: {
    root: ['inline-flex items-center justify-center'],
    svg: ['block h-auto max-w-full'],
    fallback: [
      'inline-flex items-center justify-center text-center text-xs',
      'border border-dashed border-border-default text-text-tertiary bg-surface-subtle rounded-modify p-2'
    ]
  },
  variants: {
    // Optional framing so the code can sit on a guaranteed-light card (the
    // scan-safe default look) without the consumer hand-building one: many
    // scanners fail on light modules on a dark ground. Ramp steps, not roles,
    // which flip in dark mode. `scheme-light` is there for a role the consumer
    // puts on the card, and does not replace the steps: in a build for browsers
    // without `light-dark()`, which Vite's default target includes, the roles
    // are resolved at `:root` already.
    frame: {
      none: {},
      card: {
        root: 'scheme-light bg-neutral-0 text-neutral-900 border border-neutral-200 rounded-lg p-3 shadow-[var(--blocks-shadow-sm)]'
      }
    }
  },
  defaultVariants: {
    frame: 'none'
  }
});

export type QRCodeVariants = VariantProps<typeof qrCodeVariants>;
/** The slot names `slotClasses` accepts. */
export type QRCodeSlots = SlotNames<typeof qrCodeVariants>;
