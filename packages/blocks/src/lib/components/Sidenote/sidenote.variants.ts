import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

// Every note is in the page twice, and the width of the nearest `@container/sidenotes`
// decides which one shows: in the margin from 56rem, behind its marker below that. A
// page without such a container has no margin to use and keeps the popover.
const MARK = [
  'text-primary-text relative -top-[0.4em] align-baseline text-[0.7em] leading-none',
  'font-medium tabular-nums'
];
const TERM = 'underline decoration-dotted decoration-text-quaternary underline-offset-4';

export const sidenoteVariants = tv({
  slots: {
    popover: '@4xl/sidenotes:hidden',
    trigger: [
      'cursor-pointer rounded-modify',
      'transition-colors duration-[var(--blocks-duration-fast)]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary'
    ],
    panel: 'max-w-xs text-sm',
    mark: 'hidden @4xl/sidenotes:inline',
    // The negative margin is the note's width plus the gap, so it takes no room from
    // the text; `clear-end` keeps a note from covering the one above it.
    note: [
      'hidden @4xl/sidenotes:block float-end clear-end w-56 -me-64 mb-4',
      'text-text-secondary text-start text-sm leading-snug font-normal'
    ],
    noteMark: ''
  },
  variants: {
    kind: {
      /** A raised number or asterisk. */
      mark: {
        // The marker is a few pixels wide; the pseudo-element is what a finger hits.
        trigger: [...MARK, 'after:absolute after:-inset-2'],
        mark: MARK,
        noteMark: [...MARK, 'me-1']
      },
      /** A word of the sentence itself. */
      term: {
        trigger: [TERM, 'hover:decoration-current'],
        mark: TERM,
        noteMark: 'text-text-primary me-1 font-semibold'
      }
    }
  },
  defaultVariants: {
    kind: 'mark'
  }
});

export type SidenoteVariants = VariantProps<typeof sidenoteVariants>;
/** The slot names `slotClasses` accepts. */
export type SidenoteSlots = SlotNames<typeof sidenoteVariants>;
