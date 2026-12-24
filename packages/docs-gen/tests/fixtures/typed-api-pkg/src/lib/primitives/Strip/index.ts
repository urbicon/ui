import type { Snippet } from 'svelte';
import type { HTMLAttributes, HTMLInputAttributes } from 'svelte/elements';

/**
 * @summary A strip of cells.
 * @description A strip that lays out its cells in a row.
 * @tag layout
 */
export interface StripProps extends HTMLInputAttributes {
  /** The cells. */
  cells?: Snippet;
  /** Whether the strip wraps. */
  wraps?: boolean;
  gap?: number;
  /** Classes by slot. */
  slotClasses?: Record<string, string>;
}

/**
 * One cell of a strip. Renders a button.
 */
export interface StripItemProps extends Omit<HTMLAttributes<HTMLButtonElement>, 'children'> {
  /** Which cell this is. Has to be unique in the strip, because the strip looks it up. */
  value: string;
  /**
   * Whether the cell can be pressed.
   * @default true
   */
  pressable?: boolean;
}

export { default as Strip } from './Strip.svelte';
export { default as StripItem } from './StripItem.svelte';
export { default as StripRuler } from './StripRuler.svelte';
