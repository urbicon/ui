import { tv } from '@urbicon-ui/blocks';

// `meta-marker` in rooms-docs.css replaces font and colour where the page root has
// `docs-rooms`; these are the look without it.
const KICKER = 'mb-3 text-xs font-medium uppercase tracking-wider text-text-tertiary';
const FOCUS =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:rounded-modify';

export const pageRailVariants = tv({
  slots: {
    // Below `lg` the strip carries the list. The rail pins under the strip, at the
    // height the strip declares, plus the 2.5rem that put its kicker on the content
    // edge of the wrapper.
    aside: [
      'max-lg:hidden sticky top-[calc(var(--docs-sticky-bar-h,2.5rem)+2.5rem)]',
      'w-52 shrink-0 self-start'
    ],
    title: KICKER,
    // The square is the rooms' block cursor (favicon, sidebar wordmark).
    link: 'aria-[current=location]:font-medium aria-[current=location]:before:rounded-none',
    kicker: ['mt-6', KICKER],
    relatedNav: 'flex flex-col',
    // Related links leave the page, and the underline tells them from the entries above.
    relatedLink: [
      'py-1.5 text-sm text-text-tertiary',
      'underline underline-offset-4 decoration-text-quaternary',
      'transition-colors duration-(--blocks-duration-fast)',
      'hover:text-text-secondary hover:decoration-current',
      FOCUS
    ],
    codeToggle: [
      'group flex w-full cursor-pointer items-center gap-2 py-1.5 text-left text-sm',
      'text-text-tertiary hover:text-text-primary',
      'transition-colors duration-(--blocks-duration-fast)',
      FOCUS
    ],
    // On the label, because a text decoration does not reach into flex items.
    codeToggleLabel: [
      'underline underline-offset-4 decoration-text-quaternary',
      'group-hover:decoration-current'
    ]
  }
});
