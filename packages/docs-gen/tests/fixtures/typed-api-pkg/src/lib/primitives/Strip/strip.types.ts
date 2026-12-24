/** A mark on a cell. */
export interface StripMark {
  at: number;
  /** Where the mark ends. */
  until?: StripStop;
  within?: RawSpan;
}

export interface StripStop {
  edge: 'start' | 'end';
}

/** Exported under another name. */
export interface RawSpan {
  from: number;
  stops: StripStop[];
}

/** What a strip hands out. */
export interface StripState {
  /** Reading 1.
   * Second line. */
  reading1: number;
  /** Reading 2.
   * Second line. */
  reading2: number;
  /** Reading 3.
   * Second line. */
  reading3: number;
  /** Reading 4.
   * Second line. */
  reading4: number;
  /** Reading 5.
   * Second line. */
  reading5: number;
  /** Reading 6.
   * Second line. */
  reading6: number;
  /** Reading 7.
   * Second line. */
  reading7: number;
  /** Reading 8.
   * Second line. */
  reading8: number;
  /** Reading 9.
   * Second line. */
  reading9: number;
  /** Reading 10.
   * Second line. */
  reading10: number;
  /** Reading 11.
   * Second line. */
  reading11: number;
  /** Reading 12.
   * Second line. */
  reading12: number;
  /** Reading 13.
   * Second line. */
  reading13: number;
  /** Reading 14.
   * Second line. */
  reading14: number;
}

export interface StripFirst {
  label: string;
}
