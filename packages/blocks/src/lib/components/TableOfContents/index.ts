import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { TableOfContentsSlots } from './table-of-contents.variants';

/** A heading in a `TableOfContents`. `markdownHeadings` returns a list of these. */
export interface TableOfContentsHeading {
  /** The `id` of the heading in the page. The entry links to it. */
  id: string;
  /** Its rank, 2 for an `h2`. A heading is listed under the one above it with a lower rank. */
  level: number;
  /** Its text, or a snippet where the entry needs markup or a `lang` of its own. */
  text: string | Snippet;
}

/**
 * @summary The headings of a long page as links, with the section you are in marked.
 * @description Navigation built from a page's headings. It nests them by rank and marks the section the reader is in. It has no position of its own: put it in a side column and make it stick there with `class="sticky top-8"`.
 *
 * @tag navigation
 * @synonym toc
 * @synonym on this page
 * @synonym scroll spy
 * @related StreamingMarkdown
 * @related Sidenote
 * @related Sidebar
 * @stability beta
 *
 * @example From a Markdown text
 * ```svelte
 * <script>
 *   import { markdownHeadings, StreamingMarkdown, TableOfContents } from '@urbicon-ui/blocks';
 *   let { content } = $props();
 *   const headings = $derived(markdownHeadings(content, { idPrefix: 'guide-' }));
 * </script>
 *
 * <TableOfContents {headings} class="sticky top-8" />
 * <StreamingMarkdown {content} size="lg" headingIdPrefix="guide-" />
 * ```
 *
 * @example From headings you write yourself
 * ```svelte
 * <TableOfContents
 *   headings={[
 *     { id: 'usage', level: 2, text: 'Usage' },
 *     { id: 'props', level: 3, text: 'Props' }
 *   ]}
 * />
 * ```
 */
export interface TableOfContentsProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  /** The headings in document order. One without a text is left out. */
  headings: TableOfContentsHeading[];
  /**
   * The current section, when the page tracks it itself: pass `active` of a
   * `ScrollSpy` that other parts of the page read too. Without it the component
   * follows the scroll position on its own.
   * @summary The current section, when the page tracks it itself. Otherwise the component does.
   */
  activeId?: string;
  /**
   * Which lower headings to list: `all`, or only those under the `current` section,
   * which keeps the list of a long text short.
   * @default 'all'
   * @summary List every lower heading, or only those of the current section.
   */
  subheadings?: 'all' | 'current';

  /** Extra classes merged onto the `<nav>`. */
  class?: string;
  /** Remove all default tv classes. */
  unstyled?: boolean;
  /** Per-slot class overrides. The current entry is `aria-[current=location]:` in `link`. */
  slotClasses?: Partial<Record<TableOfContentsSlots, string>>;
  /** Apply a named preset registered via `<BlocksProvider presets={{ TableOfContents: {...} }}>`. */
  preset?: string;
}

export { default as TableOfContents } from './TableOfContents.svelte';
export {
  type TableOfContentsSlots,
  type TableOfContentsVariants,
  tableOfContentsVariants
} from './table-of-contents.variants';
