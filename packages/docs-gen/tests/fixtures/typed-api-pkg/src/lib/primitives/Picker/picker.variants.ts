import { tv, type VariantProps } from '../../utils/tv';

export const pickerVariants = tv({
  slots: { base: 'picker' },
  variants: {
    size: { sm: {}, md: {} },
    messageKind: { error: {}, hint: {} },
    selected: { true: {}, false: {} },
    error: { true: {} }
  },
  defaultVariants: { size: 'sm', selected: false, error: false }
});

export type PickerVariants = VariantProps<typeof pickerVariants>;
