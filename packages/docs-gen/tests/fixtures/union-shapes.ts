/** Props unions whose arms no single `foo="x"` tells apart. */

interface Span {
  mode: 'range';
  unit: 'day';
  /** Where the span ends. */
  end: string;
}
interface Moment {
  mode?: 'single';
  unit?: 'hour';
  end?: never;
  /** The one date. */
  date: string;
  /** The text beside the field. */
  label: string;
}
/** Two conditions hold together, and one arm alone requires `date`. */
export type SpanProps = (Span & { label?: string }) | Moment;

/** Neither arm has a literal: the prop that is set tells them apart. */
export type ActionProps =
  | { /** Where it leads. */ href: string; onpress?: never; target?: string }
  | { href?: never /** What it does. */; onpress: () => void; target?: never };

/** The arm without `several` takes less than the cell lists. */
export type MarkProps =
  | {
      several?: false;
      /** @default 'check' */
      mark?: 'check' | 'none';
    }
  | {
      several: true;
      /** @default 'box' */
      mark?: 'box' | 'check' | 'none';
    };

/** Two arms by kind, one of which requires what the other takes. */
export type KindProps = { kind: 'a'; size: number } | { kind: 'b'; size?: number } | { kind: 'c' };

/** Nothing tells the arms apart, and one of the two props is required. */
export type EitherProps = { first: string } | { second: string };

interface Shaded {
  /** @default 'light' */
  shade?: 'light' | 'dark';
}
/** Both arms take the prop from one base. */
export type ShadeProps = (Shaded & { flat: true }) | (Shaded & { flat?: false });

/** `kind="a"` leaves the second arm open, so it does not say when `label` is required. */
export type LooseProps =
  | { kind: 'a'; label: string }
  | { kind?: 'a' | 'b'; label?: string; wide: true }
  | { kind: 'c'; label?: string };

/** `kind="a"` leaves the arm open that has `label`. */
export type HalfProps =
  | { kind: 'a'; label?: never }
  | { kind?: 'a' | 'b'; label?: string }
  | { kind: 'c'; label?: string };
