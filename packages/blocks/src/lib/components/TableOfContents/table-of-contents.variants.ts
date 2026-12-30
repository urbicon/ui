import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

export const tableOfContentsVariants = tv({
  slots: {
    base: 'text-sm',
    list: 'flex flex-col',
    sublist: 'flex flex-col ps-4 text-xs',
    // The dot is what tells the current entry apart without its colour. Inline code
    // takes the link's colour, so that a heading that tints its code does not look
    // current.
    link: [
      'relative block rounded-modify py-1.5 ps-4 [&_code]:text-inherit',
      'text-text-tertiary hover:text-text-secondary',
      'transition-colors duration-[var(--blocks-duration-fast)]',
      'aria-[current=location]:text-primary-text',
      'aria-[current=location]:before:absolute aria-[current=location]:before:start-1',
      'aria-[current=location]:before:top-1/2 aria-[current=location]:before:-translate-y-1/2',
      'aria-[current=location]:before:size-1.5 aria-[current=location]:before:rounded-full',
      'aria-[current=location]:before:bg-primary forced-colors:aria-[current=location]:before:bg-[Highlight]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
    ]
  }
});

export type TableOfContentsVariants = VariantProps<typeof tableOfContentsVariants>;
/** The slot names `slotClasses` accepts. */
export type TableOfContentsSlots = SlotNames<typeof tableOfContentsVariants>;
