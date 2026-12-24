import type { HTMLAttributes } from 'svelte/elements';
import type { PickerVariants } from './picker.variants';

interface PickerBaseProps<T>
  extends Omit<PickerVariants, 'messageKind' | 'selected' | 'error'>,
    Omit<HTMLAttributes<HTMLElement>, 'onchange'> {
  /** The options to pick from. */
  options: PickerOption<T>[];
  /** Whether the list is open. */
  open?: boolean;
  /** The error text below the field. */
  error?: string;
  /** The size of the marks. */
  markSize?: PickerVariants['size'];
  /** Whether a picked row is tinted. */
  tinted?: PickerVariants['selected'];
}

export interface PickerOption<T> {
  value: T;
  label: string;
}

export interface PickerSingleProps<T> extends PickerBaseProps<T> {
  /** Pick several options. */
  multiple?: false;
  /**
   * What is picked.
   * @default null
   */
  value?: T | null;
  /** Fires with what is picked. */
  onPick?: (value: T | null) => void;
  /** Which mark a picked row carries. */
  mark?: 'check' | 'none';
}

export interface PickerMultipleProps<T> extends PickerBaseProps<T> {
  multiple: true;
  /**
   * What is picked.
   * @default []
   */
  value?: T[];
  onPick?: (value: T[]) => void;
  /** Which mark a picked row carries. */
  mark?: 'check' | 'none' | 'box';
  /** How many may be picked. */
  max: number;
}

/**
 * @summary A picker.
 * @description Picks one option, or several.
 * @tag form
 */
export type PickerProps<T = unknown> = PickerSingleProps<T> | PickerMultipleProps<T>;

export { default as Picker } from './Picker.svelte';
export { type PickerVariants, pickerVariants } from './picker.variants';
