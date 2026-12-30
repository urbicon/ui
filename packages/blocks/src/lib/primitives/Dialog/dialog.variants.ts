import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

export const dialogVariants = tv({
  slots: {
    dialog: [
      // alignment + padding come from the placement variant so `placement="top"`
      // doesn't fight a base `items-end` rule on mobile.
      'fixed inset-0 z-[var(--z-modal)] flex justify-center',
      'bg-transparent border-none outline-none',
      'max-w-none max-h-none w-full h-full overflow-hidden'
    ],
    backdrop:
      'fixed inset-0 z-[var(--z-overlay)] bg-black/50 backdrop-blur-[var(--blocks-overlay-backdrop-blur)]',
    // tier: contain — modal panel surface.
    // Panel border is a hairline (barely visible) — the shadow carries the
    // lift perception. Header/footer use a hairline border as well. The
    // rounding comes from the placement variant.
    panel: [
      'relative flex flex-col bg-surface-overlay border border-border-hairline',
      // `focus:outline-none`, NOT the usual `focus-visible:` form: the panel is
      // `tabindex="-1"` and gets focus from script when the dialog holds text
      // only (`focusFirstControl`, utils/overlay.ts), which is exactly the case
      // Safari paints its default `:focus` outline for while Chrome/Firefox gate
      // it on `:focus-visible` and skip it. The panel is never a Tab stop, and
      // the dialog is modal behind a backdrop, so "focus is in here" was never
      // information that ring carried alone. Focusable children keep their
      // `focus-visible:` rings.
      'focus:outline-none',
      'shadow-[var(--blocks-shadow-lg)] w-full z-[var(--z-modal)]',
      // The sheet leaves a strip of the page above it. From `sm` up the room is
      // what the placement's padding leaves, so the two cannot disagree.
      'max-h-[85dvh] sm:max-h-full',
      'overflow-hidden'
    ],
    content: [
      'p-6 overflow-y-auto overscroll-contain flex-1',
      // A Tab stop while it overflows (`scrollStop`). Inset: the panel clips.
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary'
    ],
    // `items-start`: the title wraps, so the close control has to stay on its
    // first line instead of drifting to the middle of a two-line title.
    header: [
      'flex items-start justify-between px-5 py-4',
      'border-b border-border-hairline flex-shrink-0'
    ],
    // Wraps icon + title so the close button keeps its `justify-between` edge.
    // `min-w-0` is what holds that edge: it lets the group shrink below the
    // min-content width of its text, so a word too long for the header overflows
    // the group instead of widening it. Ablated at 390px, dropping this one
    // class puts the close button outside the panel — and the title's own
    // `min-w-0` does not stand in for it.
    titleGroup: ['flex items-start gap-2.5 min-w-0'],
    // Optional header icon. Sized like the Toast's (w-5 h-5, shrink-0); the
    // colour comes from the `intent` axis below, so a consumer passes a bare
    // icon component and gets the semantic tint for free. `mt-1.5` (6px) puts
    // the 20px icon's centre on the title's first line: 4px of the title's
    // `py-1` + half of its 24px line box, less half the icon — so it moves with
    // the type scale exactly as the title's own height does.
    icon: ['shrink-0 w-5 h-5 mt-1.5'],
    // The title wraps — it is the one line the user must be able to read whole.
    // `py-1` puts a one-line title at the close control's 32px height so their
    // centres meet; those 32px are this slot's own 24px line box plus that
    // padding, so the match follows the type scale and the close control's
    // height rather than being a constant. `min-w-0` + `break-words` act on the
    // title alone: `min-w-0` shrinks its box, `break-words` breaks the word
    // inside it, and without the second the word silently overflows the box.
    title: ['text-base font-semibold text-text-primary py-1 min-w-0 break-words'],
    // Icon-only header close control (× dismiss). Rendered on the internal
    // CoreIconButton (behaviour-only base: inline-flex centring, cursor/select,
    // focus-visible reset, disabled inertness), so this slot carries the FULL
    // visual identity of the `<Button variant="ghost" size="sm">` (intent
    // neutral, tier commit) it used to be — the exact ghost/sm neutral Button
    // fold MINUS the classes CoreIconButton already supplies. Effective render is
    // byte-identical to the pre-extraction close button (no VR baseline gates
    // overlays; reproduced deterministically from buttonVariants). See
    // internal/core/.
    closeButton: [
      'relative font-medium text-center whitespace-nowrap border overflow-hidden',
      // `scale`, NOT `transform` — mirrors buttonVariants.base: Tailwind 4 emits
      // `scale-*` as the discrete `scale:` property, so the `active:` press cue
      // below only animates if the list names `scale`.
      'transition-[color,background-color,border-color,box-shadow,opacity,scale] duration-[var(--blocks-duration-fast)] ease-out',
      'rounded-commit bg-transparent border-transparent shadow-none',
      'hover:shadow-[var(--blocks-shadow-hover)] active:scale-[var(--blocks-press-scale)] active:shadow-[var(--blocks-shadow-sm)]',
      'h-8 px-3 text-sm gap-1.5 text-neutral-emphasis hover:bg-neutral-subtle',
      'focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-neutral/50'
    ],
    body: [
      'px-5 py-4 flex-1 overflow-y-auto overscroll-contain',
      'text-sm leading-relaxed text-text-secondary',
      // A Tab stop while it overflows (`scrollStop`). Inset: the panel clips.
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary'
    ],
    footer: [
      'flex items-center justify-end gap-3 px-5 py-3',
      'border-t border-border-hairline flex-shrink-0'
    ]
  },
  variants: {
    size: {
      sm: { panel: 'sm:max-w-sm' },
      md: { panel: 'sm:max-w-md' },
      lg: { panel: 'sm:max-w-lg' },
      xl: { panel: 'sm:max-w-2xl' },
      full: {
        panel: ['max-w-[95vw] max-h-[95vh] w-full h-full', 'lg:max-w-[90vw] lg:max-h-[90vh]']
      },
      fullscreen: {
        panel: ['max-w-none w-screen h-screen max-h-screen', 'border-0']
      }
    },
    placement: {
      /**
       * Mobile keeps the bottom-sheet alignment so a swipe-up gesture hits the
       * bottom edge, and top-only rounding with it; desktop opens centered.
       */
      center: {
        dialog: 'items-end p-0 sm:items-center sm:p-6 lg:p-8',
        panel: 'rounded-t-contain sm:rounded-contain'
      },
      // Off the bottom edge there is no sheet, so all four corners round on mobile
      // too. One class for every width, which a consumer's `rounded-*` replaces.
      top: {
        dialog: [
          'items-start justify-center',
          'pt-12 pb-4 px-4 sm:pt-16 sm:pb-6 sm:px-6 lg:pb-8 lg:px-8'
        ],
        panel: 'rounded-contain max-h-full'
      }
    },
    // Intent colours the MARKERS (header title + optional header icon), never
    // the panel surface — the same split the Toast makes (toast.variants.ts:7:
    // "the intent signal comes through the icon color and the progress bar").
    // The rule across the library: whoever IS the message tints its own surface
    // (Alert, Badge); whoever is a CONTAINER for arbitrary content only tints
    // its markers (Toast, Dialog), because a tinted surface under a consumer's
    // form, table or code block hijacks that content's contrast ratios.
    // The value is additionally exposed as `data-intent` on the panel.
    intent: {
      neutral: {},
      primary: { title: 'text-primary-emphasis', icon: 'text-primary-text' },
      secondary: { title: 'text-secondary-emphasis', icon: 'text-secondary-text' },
      success: { title: 'text-success-emphasis', icon: 'text-success-text' },
      // warning rides -emphasis on both halves while its siblings split
      // title/-emphasis from icon/-text. In light mode `-text` and `-emphasis`
      // are byte-identical for warning (both -800), and in dark mode -200
      // keeps roughly twice the icon contrast of -400 on the overlay surface —
      // aligning it with the siblings was tried and reverted on review
      // (mirrors the Toast).
      warning: { title: 'text-warning-emphasis', icon: 'text-warning-emphasis' },
      danger: { title: 'text-danger-emphasis', icon: 'text-danger-text' }
    }
  },
  compoundVariants: [
    // Fullscreen owns the entire viewport — cancel any placement padding and
    // rounding so the panel can render at the true 100vw/100vh extent.
    { size: 'fullscreen', class: { panel: 'rounded-none sm:rounded-none' } },
    { size: 'fullscreen', placement: 'center', class: { dialog: 'p-0 sm:p-0 lg:p-0' } },
    {
      size: 'fullscreen',
      placement: 'top',
      class: { dialog: 'pt-0 pb-0 px-0 sm:pt-0 sm:pb-0 sm:px-0 lg:pb-0 lg:px-0' }
    }
  ],
  defaultVariants: {
    size: 'sm',
    placement: 'center',
    intent: 'neutral'
  }
});

export type DialogVariants = VariantProps<typeof dialogVariants>;
/** The slot names `slotClasses` accepts. */
export type DialogSlots = SlotNames<typeof dialogVariants>;
