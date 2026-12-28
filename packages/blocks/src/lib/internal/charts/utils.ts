/**
 * Dependency-free chart math, palette, and formatting helpers shared across
 * the charts/ family. Pure functions only — unit-tested in utils.test.ts.
 *
 * Following the repo's zero-dependency philosophy (see Sankey's embedded
 * layout and the custom tv() engine), charts hand-roll their scales rather
 * than pulling in d3.
 */

/** A point in plot-local SVG coordinates. */
export type ChartPoint = [x: number, y: number];

/** Inclusive `[min, max]` of a numeric array; `[0, 0]` for an empty array. */
export function extent(values: readonly number[]): [number, number] {
  if (values.length === 0) return [0, 0];
  let min = values[0];
  let max = values[0];
  for (let i = 1; i < values.length; i++) {
    const v = values[i];
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [min, max];
}

/**
 * Linear mapping from a numeric `domain` onto a pixel `range`. A zero-width
 * domain collapses to the range start (avoids divide-by-zero → NaN coords).
 */
export function linearScale(
  domain: [number, number],
  range: [number, number]
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  if (span === 0) return () => r0;
  return (value) => r0 + ((value - d0) / span) * (r1 - r0);
}

/** Categorical band scale over `count` items across a pixel `range`. */
export interface BandScale {
  /** Left edge of band `index`. */
  position(index: number): number;
  /** Center of band `index` (use for line/scatter x). */
  center(index: number): number;
  /** Rendered width of a single band (step minus padding). */
  bandwidth: number;
  /** Distance between consecutive band starts. */
  step: number;
}

/**
 * Evenly spaced categorical bands with inner padding. `padding` is the
 * fraction (0–1) of each step left empty around bands.
 */
export function bandScale(count: number, range: [number, number], padding = 0.2): BandScale {
  const [r0, r1] = range;
  const span = r1 - r0;
  const step = count > 0 ? span / count : 0;
  const bandwidth = Math.max(0, step * (1 - padding));
  const offset = (step - bandwidth) / 2;
  return {
    step,
    bandwidth,
    position: (index) => r0 + index * step + offset,
    center: (index) => r0 + index * step + step / 2
  };
}

/** Round `value` to a "nice" number (1·10ⁿ, 2·10ⁿ, 5·10ⁿ). */
function niceNum(value: number, round: boolean): number {
  const exponent = Math.floor(Math.log10(value));
  const fraction = value / 10 ** exponent;
  let niceFraction: number;
  if (round) {
    if (fraction < 1.5) niceFraction = 1;
    else if (fraction < 3) niceFraction = 2;
    else if (fraction < 7) niceFraction = 5;
    else niceFraction = 10;
  } else {
    if (fraction <= 1) niceFraction = 1;
    else if (fraction <= 2) niceFraction = 2;
    else if (fraction <= 5) niceFraction = 5;
    else niceFraction = 10;
  }
  return niceFraction * 10 ** exponent;
}

/**
 * Round a raw `[min, max]` outward to "nice" round bounds suitable for an
 * axis and return evenly spaced tick values within them (Heckbert's
 * algorithm). With `includeZero` (default) the domain always reaches zero
 * for single-signed data so bars sit on a real baseline. `decimals` is what it takes to
 * tell two ticks apart.
 */
export function niceScale(
  rawMin: number,
  rawMax: number,
  tickCount = 5,
  includeZero = true
): { min: number; max: number; ticks: number[]; decimals: number } {
  let lo = rawMin;
  let hi = rawMax;
  if (includeZero) {
    if (lo > 0) lo = 0;
    if (hi < 0) hi = 0;
  }
  // Degenerate range: all-equal data, or data that differs only by rounding
  // noise (`0.3` and `0.1 + 0.2`), where neighbouring ticks would come out as
  // one number. Open a unit window so the axis still renders sensible ticks, or
  // a wider one where the values are too large for steps below 1.
  const resolvable = 64 * Number.EPSILON * Math.max(Math.abs(lo), Math.abs(hi));
  if (hi - lo <= resolvable) hi = lo + Math.max(1, resolvable);

  const range = niceNum(hi - lo, false);
  const spacing = niceNum(range / Math.max(1, tickCount - 1), true);
  const niceMin = Math.floor(lo / spacing) * spacing;
  const niceMax = Math.ceil(hi / spacing) * spacing;

  // Decimal precision implied by the spacing (e.g. 0.2 → 1 place). Rounding
  // each tick to it strips FP noise like 0.6000000000000001; index-based
  // generation avoids error accumulation.
  const decimals = Math.max(0, -Math.floor(Math.log10(spacing)));
  const round = (n: number) => Number(n.toFixed(decimals));
  const count = Math.min(1000, Math.max(0, Math.round((niceMax - niceMin) / spacing)));

  const ticks: number[] = [];
  for (let i = 0; i <= count; i++) {
    ticks.push(round(niceMin + i * spacing));
  }
  return { min: round(niceMin), max: round(niceMax), ticks, decimals };
}

/** Trim a coordinate to 2 decimals — compact, deterministic SVG paths. */
function coord(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

/** SVG path `d` for a polyline through `points` (straight segments). */
export function linePath(points: readonly ChartPoint[]): string {
  if (points.length === 0) return '';
  return points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${coord(x)},${coord(y)}`).join('');
}

/** SVG path `d` for a filled area between `points` and a horizontal `baselineY`. */
export function areaPath(points: readonly ChartPoint[], baselineY: number): string {
  if (points.length === 0) return '';
  const top = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${coord(x)},${coord(y)}`).join('');
  const first = points[0];
  const last = points[points.length - 1];
  return `${top}L${coord(last[0])},${coord(baselineY)}L${coord(first[0])},${coord(baselineY)}Z`;
}

/** Polar → cartesian. `angle` in radians, 0 at 12 o'clock, increasing clockwise. */
function polar(cx: number, cy: number, r: number, angle: number): ChartPoint {
  return [cx + r * Math.sin(angle), cy - r * Math.cos(angle)];
}

/**
 * SVG path `d` for a donut/pie segment between `startAngle` and `endAngle`
 * (radians, clockwise from 12 o'clock). `innerRadius` of 0 yields a filled pie
 * slice.
 */
export function arcPath(
  cx: number,
  cy: number,
  outerRadius: number,
  innerRadius: number,
  startAngle: number,
  endAngle: number
): string {
  // Two arcs above a half circle: where the ends of a nearly full one round to
  // the same coordinates, SVG draws no arc at all.
  const angles =
    endAngle - startAngle > Math.PI
      ? [startAngle, (startAngle + endAngle) / 2, endAngle]
      : [startAngle, endAngle];
  const at = (radius: number, angle: number) => polar(cx, cy, radius, angle).map(coord).join(',');
  const arcs = (radius: number, direction: 0 | 1, to: number[]) =>
    to
      .map((angle) => `A${coord(radius)},${coord(radius)} 0 0 ${direction} ${at(radius, angle)}`)
      .join('');

  const outer = arcs(outerRadius, 1, angles.slice(1));
  if (innerRadius <= 0) {
    return `M${coord(cx)},${coord(cy)}L${at(outerRadius, startAngle)}${outer}Z`;
  }
  return (
    `M${at(outerRadius, startAngle)}${outer}` +
    `L${at(innerRadius, endAngle)}${arcs(innerRadius, 0, angles.slice(0, -1).reverse())}Z`
  );
}

/**
 * Ordered categorical palette mapped to the `--color-chart-*` tokens
 * (declared in `style/semantic.css`). Cycles for series beyond its length.
 */
export const chartPalette: readonly string[] = [
  'var(--color-chart-1)',
  'var(--color-chart-2)',
  'var(--color-chart-3)',
  'var(--color-chart-4)',
  'var(--color-chart-5)',
  'var(--color-chart-6)'
];

/** Resolve a series color: explicit override wins, else cycle the palette. */
export function seriesColor(
  index: number,
  explicit?: string,
  palette: readonly string[] = chartPalette
): string {
  if (explicit) return explicit;
  if (palette.length === 0) return 'currentColor';
  return palette[((index % palette.length) + palette.length) % palette.length];
}

/**
 * A locale-aware number formatter. Falls back to `String(value)` if `Intl`
 * is unavailable (defensive — present in every modern browser + SSR runtime).
 */
export function numberFormatter(
  locale?: string,
  options?: Intl.NumberFormatOptions
): (value: number) => string {
  try {
    const nf = new Intl.NumberFormat(locale, options);
    return (value) => nf.format(value);
  } catch {
    return (value) => String(value);
  }
}

/**
 * The formatter the charts write their numbers with: up to three decimals, and as many as
 * it takes to show three digits of a smaller number (`0.000412`).
 *
 * `largest` is the largest number of the chart. What a sum of such numbers misses zero
 * by, `-0.0000000000000568` for a balance, reads `0`. With `decimals`, every number gets
 * up to that many, so that the ticks of one axis stay apart.
 */
export function chartNumberFormatter(
  locale: string,
  { largest = 1, decimals }: { largest?: number; decimals?: number } = {}
): (value: number) => string {
  const byDecimals = new Map<number, Intl.NumberFormat>();
  // At least 1e-9: a small difference can be the rest of large amounts, which are not in
  // the chart. At most half of the third decimal, which would read `0` anyway.
  const noise = Math.min(5e-4, Math.max(1e-9, 1e-12 * Math.abs(largest)));
  return (raw) => {
    const value = Math.abs(raw) < noise ? 0 : raw;
    const size = Math.abs(value);
    const needed = decimals ?? (size > 0 && size < 1 ? 2 - Math.floor(Math.log10(size)) : 0);
    // 20 is the most every engine takes.
    const maximumFractionDigits = Math.min(20, Math.max(3, needed));
    let format = byDecimals.get(maximumFractionDigits);
    if (!format) {
      format = new Intl.NumberFormat(locale, { maximumFractionDigits });
      byDecimals.set(maximumFractionDigits, format);
    }
    return format.format(value);
  };
}

/** Font size of `axisLabel`, `text-3xs`. */
const LABEL_SIZE = 10;
/** Between two category labels, and between a value label and the edge of the chart. */
const LABEL_GAP = 4;
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u;

/**
 * About how wide a label is in px, for the server, which has no font to measure. Across
 * system-ui, Verdana and Georgia a character of a word or a number takes 0.42 to 0.65em,
 * a capital 0.75em and a CJK character 1em.
 */
export function estimateLabelWidth(text: string): number {
  let em = 0;
  for (const char of text) {
    em += WIDE.test(char) ? 1 : /\p{M}/u.test(char) ? 0 : /\p{Lu}/u.test(char) ? 0.75 : 0.6;
  }
  return em * LABEL_SIZE;
}

/**
 * How far apart, in labels, those that are drawn have to be: at 3 it is every third.
 * The smallest step at which none touches the next. `x` is the centre of a label.
 */
export function labelStep(labels: readonly { x: number; width: number }[]): number {
  const fits = (every: number) => {
    for (let i = every; i < labels.length; i += every) {
      const [before, label] = [labels[i - every], labels[i]];
      if ((before.width + label.width) / 2 + LABEL_GAP > label.x - before.x) return false;
    }
    return true;
  };
  let step = 1;
  while (!fits(step)) step += 1;
  return step;
}

/** The margin beside the plot that holds value labels of these widths, 8px from it. */
export function valueAxisMargin(widths: readonly number[]): number {
  return Math.max(40, Math.ceil(Math.max(0, ...widths)) + 8 + LABEL_GAP);
}
