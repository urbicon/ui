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

/** The arm in the middle leaves `label` open, so "otherwise" would not be true of it. */
export type PartlyProps =
  | { variant: 'icon'; label?: never }
  | { variant: 'avatar'; label?: string }
  | { variant?: 'text'; label: string };

/** A link or a button, and the button asks for nothing. */
export type LinkProps =
  | { href: string; target?: string; onclick?: never }
  | { href?: never; target?: never; onclick?: () => void };

/** As `LinkProps`, with a third arm that needs a prop of its own. */
export type LinkOrFileProps =
  | { href: string; file?: never; onclick?: never }
  | { file: string; href?: never; onclick?: never }
  | { href?: never; file?: never; onclick?: () => void };

/** `kind="a"` leaves the arm open that lacks `label`, so it does not require it. */
export type BareProps =
  { kind: 'a'; label: string } | { kind?: 'a' | 'b'; wide: true } | { kind: 'c' };

/** Each of the first two arms shares one of its two conditions with the other. */
export type GridProps =
  { mode: 'x'; unit: 'p'; size: number } | { mode: 'x'; unit: 'q'; size?: number } | { mode: 'y' };

/** The arm in the middle takes `several` and does not ask for it. */
export type OftenProps =
  | { several: true; size?: number }
  | { several?: true; size: string }
  | { several: false; size?: number };

/** One arm's tag, and the other has none. */
export type LoneProps =
  | {
      flat: true;
      /** @default 'soft' */
      tone?: 'soft' | 'filled';
    }
  | { flat?: false; tone?: 'soft' | 'filled' };
