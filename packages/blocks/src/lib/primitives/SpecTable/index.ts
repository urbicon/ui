import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { SpecTableSlots } from './spec-table.variants';

/**
 * @summary A short table to read: a few names and what each one means.
 * @description A frame for the table you write in plain HTML. It brings spacing, lines and a name,
 * and lets a wide table scroll sideways, by keyboard as well. The rows and cells are yours: write
 * `<thead>` and `<tbody>`, and make the first cell of a row a `<th>` when it names the row.
 *
 * It has no sorting, filtering or paging and takes no data. For rows that come from somewhere and
 * that a reader works with, use Table from `@urbicon-ui/table`.
 *
 * @tag display
 * @tag data
 * @related Table
 * @related StreamingMarkdown
 * @synonym static table
 * @synonym simple table
 * @synonym description list
 * @stability beta
 *
 * @example
 * ```svelte
 * <SpecTable caption="Keyboard shortcuts">
 *   <thead>
 *     <tr><th>Key</th><th>What it does</th></tr>
 *   </thead>
 *   <tbody>
 *     <tr><th><Kbd keys="Esc" /></th><td>Closes the panel</td></tr>
 *     <tr><th><Kbd keys="Enter" /></th><td>Opens the selected entry</td></tr>
 *   </tbody>
 * </SpecTable>
 * ```
 */
export interface SpecTableProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  /**
   * What the table is about, in a few words. It stands above the table and is its name for a screen
   * reader.
   * @summary The table's name, shown above it.
   */
  caption: string | Snippet;
  /**
   * Keep the caption for screen readers only, for a table right under a heading or a sentence that
   * already says what it shows.
   * @default false
   * @summary Hides the caption from sight. Screen readers still hear it.
   */
  captionHidden?: boolean;
  /**
   * The table's own HTML: `<thead>`, `<tbody>`, `<tfoot>`. A class on one of your cells wins over
   * the look they get here, such as `text-end tabular-nums` on a number.
   */
  children: Snippet;

  /** Extra classes merged onto the frame. */
  class?: string;
  /** Remove the default classes. The table keeps its name and scrolls no longer. */
  unstyled?: boolean;
  /** Per-slot class overrides. Slots: base | table | caption */
  slotClasses?: Partial<Record<SpecTableSlots, string>>;
  /** Apply a named preset registered via `<BlocksProvider presets={{ SpecTable: {...} }}>`. */
  preset?: string;
}

export { default as SpecTable } from './SpecTable.svelte';
export { specTableVariants } from './spec-table.variants';
