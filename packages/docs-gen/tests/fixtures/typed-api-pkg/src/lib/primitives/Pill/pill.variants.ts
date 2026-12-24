import { tv, type VariantProps } from '../../utils/tv';

export const pillVariants = tv({
  slots: { base: 'pill' },
  variants: {
    size: { sm: {}, md: {} },
    pulse: { true: {} }
  },
  defaultVariants: { size: 'md', pulse: false }
});

export type PillVariants = VariantProps<typeof pillVariants>;
