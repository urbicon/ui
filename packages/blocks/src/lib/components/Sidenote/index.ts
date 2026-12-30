import type { Snippet } from 'svelte';
import type { HTMLButtonAttributes } from 'svelte/elements';
import type { SidenoteSlots } from './sidenote.variants';

/**
 * @summary A note beside the line it belongs to, or behind its marker where there is no margin.
 * @description Footnote or glossary term in running text. The note stands in the margin next to its line where the page has one, and opens from its marker where it has not.
 *
 * The margin is yours to provide: put `@container/sidenotes` on an element around the text. From 56rem of its width on, a note stands beside the text at its end side and needs 16rem there: 14rem for the note, 2rem for the gap. `@4xl/sidenotes:me-64` on the text column keeps them free. The container takes no width from its content, so give it `w-full` inside a flex row. Without the container every note is a popover. In print it follows its marker in brackets.
 *
 * Where a note cannot reach the margin, put `@container/sidenotes` on an element inside as well. That one is narrow, so the note is a popover there. A Dialog needs nothing more. In a table cell the element also needs a width, `min-w-40` for instance: a container takes none from its content, and the column would close.
 *
 * @tag display
 * @synonym footnote
 * @synonym margin note
 * @synonym glossary
 * @synonym annotation
 * @related CitationChip
 * @related Popover
 * @related TableOfContents
 * @stability beta
 *
 * @example Numbered notes
 * ```svelte
 * <div class="@container/sidenotes">
 *   <article class="max-w-[50ch] @4xl/sidenotes:me-64">
 *     <p>
 *       The pump runs at night<Sidenote index={1}>Power is cheaper then.</Sidenote>, when demand
 *       is low.
 *     </p>
 *   </article>
 * </div>
 * ```
 *
 * @example A glossary term
 * ```svelte
 * <p>
 *   Air bubbles cause <Sidenote term="cavitation">Bubbles that collapse and pit the metal.</Sidenote>
 *   in the pump.
 * </p>
 * ```
 */
export interface SidenoteProps extends Omit<HTMLButtonAttributes, 'class' | 'children'> {
  /**
   * The note. It stands inside your paragraph, so it takes text and inline elements such as
   * links and emphasis, not paragraphs or lists of its own.
   * @summary The note: text and inline elements, no paragraphs of its own.
   */
  children: Snippet;
  /**
   * The number of the note, shown in the text and in front of the note. You count, so that
   * a number means the same note wherever you mention it. Without `index` and `term` the
   * marker is an asterisk.
   * @summary The note's number, shown at both ends. An asterisk without it.
   */
  index?: number;
  /**
   * A word or two of the sentence that the note explains. It becomes the marker, and the
   * note in the margin opens with it. The marker is a button, which moves to the next line
   * as a whole, so a long phrase tears the sentence apart.
   * @summary The word the note explains. It becomes the marker.
   */
  term?: string | Snippet;

  /** Extra classes merged onto the marker's button. */
  class?: string;
  /** Remove all default tv classes, the surrounding Popover's included. The note then shows twice until your classes hide one. */
  unstyled?: boolean;
  /** Per-slot class overrides. For another width, change `note` as a pair: `w-72 -me-80`. */
  slotClasses?: Partial<Record<SidenoteSlots, string>>;
  /** Apply a named preset registered via `<BlocksProvider presets={{ Sidenote: {...} }}>`. */
  preset?: string;
}

export { default as Sidenote } from './Sidenote.svelte';
export {
  type SidenoteSlots,
  type SidenoteVariants,
  sidenoteVariants
} from './sidenote.variants';
