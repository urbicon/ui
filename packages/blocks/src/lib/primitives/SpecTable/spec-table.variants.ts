import { type SlotNames, tv } from '#lib/utils/variants.js';

export const specTableVariants = tv({
  slots: {
    // `relative` holds the hidden caption: `sr-only` is `position: absolute`, and without a
    // positioned box around it the page would scroll as far as the caption reaches.
    base: [
      'relative overflow-x-auto border-y border-border-hairline',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
    ],
    // The cells come from the consumer, so the table styles them from above. `:where()` gives
    // these rules zero specificity, and any utility on a cell wins over them.
    table: [
      'w-full border-collapse text-sm text-text-secondary',
      '[:where(&>*>tr>*)]:py-2 [:where(&>*>tr>*)]:pe-4 [:where(&>*>tr>*:last-child)]:pe-0',
      '[:where(&>*>tr>*)]:text-start [:where(&>*>tr>*)]:align-top',
      '[:where(&>*>tr>th)]:text-text-primary [:where(&>tbody>tr>th)]:font-normal',
      '[:where(&>thead>tr>th)]:font-semibold [:where(&>thead>tr>th)]:align-bottom',
      '[:where(&>tbody>tr)]:border-t [:where(&>tbody>tr)]:border-border-hairline'
    ],
    caption: 'py-2 text-start font-semibold text-text-primary'
  }
});

/** The slot names `slotClasses` accepts. */
export type SpecTableSlots = SlotNames<typeof specTableVariants>;
