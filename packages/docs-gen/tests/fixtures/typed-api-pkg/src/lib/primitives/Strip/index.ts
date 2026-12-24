import type { Snippet } from 'svelte';
import type { HTMLAttributes, HTMLInputAttributes } from 'svelte/elements';
import type { GridProps } from '../Grid/index';
import type { StripMark, RawSpan as StripSpan, StripState } from './strip.types';

type StripStart = 'left' | 'right' | number;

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
  /** The spans over the cells. */
  spans?: StripSpan[];
  /** The grid below the strip. */
  grid?: GridProps;
  /** Where the strip starts. */
  start?: StripStart;
  /** The first mark. */
  first?: import('./strip.types').StripFirst;
  /** The badge of the grid's cells. */
  badge?: import('../Grid/index').GridCellProps['badge'];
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
  /** The marks on the cell. */
  marks?: StripMark[];
  /** Fires with what the strip shows. */
  onMove?: (state: StripState) => void;
}

export { default as Strip } from './Strip.svelte';
export { default as StripItem } from './StripItem.svelte';
export { default as StripRuler } from './StripRuler.svelte';
