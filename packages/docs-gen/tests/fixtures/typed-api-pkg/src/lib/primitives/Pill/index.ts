import type { HTMLAttributes } from 'svelte/elements';
import type { PillVariants } from './pill.variants';

interface PillBaseProps extends PillVariants, Omit<HTMLAttributes<HTMLSpanElement>, 'role'> {
  /** Text on the pill. */
  label?: string;
}

interface PillDotByPurposeProps extends PillBaseProps {
  /** The dot spelling. */
  purpose: 'dot';
  look?: 'filled' | 'soft';
  removable?: never;
}

interface PillDotProps extends PillBaseProps {
  purpose?: never;
  look: 'dot';
  removable?: never;
}

interface PillStandardProps extends PillBaseProps {
  /** What the pill marks. */
  purpose?: 'status' | 'tag';
  /**
   * How the pill is drawn.
   * @default 'filled'
   */
  look?: 'filled' | 'soft';
  /** Show a remove button. */
  removable?: boolean;
}

/**
 * @summary A pill.
 * @description A pill whose props depend on what it marks.
 * @tag display
 */
export type PillProps = PillDotByPurposeProps | PillDotProps | PillStandardProps;

export { default as Pill } from './Pill.svelte';
export { type PillVariants, pillVariants } from './pill.variants';
