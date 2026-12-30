/**
 * A theme from one hue: the accent, its companion and the chassis as `@theme`
 * overrides. Behind `urbicon theme` and the Theme Builder on the docs site.
 *
 * A ramp needs its 500 stop only; the others follow it (`foundation.css`). What
 * is worked out here is what no hue tells you: how light that stop has to be for
 * the label on a filled control, and which status colour the accent lands on.
 */

import { SEMANTIC_TOKENS } from '../reference/semantic-tokens.js';
import { FOUNDATION_RAMPS } from './ramps.gen.js';

export type RampName = keyof typeof FOUNDATION_RAMPS;

/** `[lightness, chroma, hue]` of an `oklch()`. */
export type Lch = readonly [lightness: number, chroma: number, hue: number];

export type ThemeDeclaration = readonly [name: string, value: string];

const DECIMALS = 10_000;
const round = (value: number): number => Math.round(value * DECIMALS) / DECIMALS;

/** Rounded, so that 0.12 × 0.87 never prints as 0.10439999999999999. */
export const oklch = ([l, c, h]: Lch): string => `oklch(${round(l)} ${round(c)} ${round(h)})`;

/** Every stop of a library ramp for a given 500 stop, in order. `neutral-0` is white and not among them. */
export function rampStops(ramp: RampName, seed: Lch): { stop: number; lch: Lch }[] {
  const derived = Object.entries(FOUNDATION_RAMPS[ramp].stops).map(([stop, [l, share]]) => ({
    stop: Number(stop),
    lch: [l, seed[1] * share, seed[2]] as const
  }));
  return [...derived, { stop: 500, lch: seed }].sort((a, b) => a.stop - b.stop);
}

/** WCAG relative luminance; what sRGB cannot show is clipped, as a browser does. */
function luminance([l, c, h]: Lch): number {
  const angle = (h * Math.PI) / 180;
  const a = c * Math.cos(angle);
  const b = c * Math.sin(angle);
  const long = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const medium = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const short = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (channel: number): number => Math.min(1, Math.max(0, channel));
  return (
    0.2126 * clip(4.0767416621 * long - 3.3077115913 * medium + 0.2309699292 * short) +
    0.7152 * clip(-1.2684380046 * long + 2.6097574011 * medium - 0.3413193965 * short) +
    0.0722 * clip(-0.0041960863 * long - 0.7034186147 * medium + 1.707614701 * short)
  );
}

export function contrast(one: Lch, other: Lch): number {
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

/** 4.5:1 with room for the rounding to 8 bits per channel on screen. */
const AA = 4.55;

/** The label on a fill, per mode, and the accent's fill: as `semantic.css` pairs them. */
const LABEL = SEMANTIC_TOKENS.families.text.find((token) => token.name === 'text-on-fill');
const labelLightness = { light: LABEL?.light.l ?? 1, dark: LABEL?.dark.l ?? 0 };

function fillStop(ramp: RampName, mode: 'light' | 'dark'): number {
  const entry = SEMANTIC_TOKENS.intents.entries.find((intent) => intent.name === ramp);
  return Number(/-(\d+)$/.exec(entry?.stops.base?.[mode].ref ?? '')?.[1] ?? 500);
}

/**
 * The stops an accent ramp has to set: its 500, and a fill stop the profile's own
 * lightness leaves under {@link AA}. Lightness is not contrast in OKLCH: at 0.58 a blue
 * clears AA under the dark label and a red does not.
 */
function accentStops(ramp: 'primary' | 'secondary', chroma: number, hue: number): Map<number, Lch> {
  const seed: Lch = [FOUNDATION_RAMPS[ramp].seed[0], chroma, hue];
  const profile = new Map(rampStops(ramp, seed).map(({ stop, lch }) => [stop, lch]));
  const set = new Map([[500, seed]]);
  for (const mode of ['dark', 'light'] as const) {
    const stop = fillStop(ramp, mode);
    const label: Lch = [labelLightness[mode], 0, 0];
    let fill = set.get(stop) ?? profile.get(stop) ?? seed;
    if (contrast(fill, label) >= AA) continue;
    const step = mode === 'dark' ? 0.01 : -0.01;
    while (contrast(fill, label) < AA) fill = [round(fill[0] + step), fill[1], fill[2]];
    set.set(stop, fill);
  }
  return set;
}

export interface ThemeOptions {
  /** The accent's hue on the OKLCH wheel, 0–360. */
  hue: number;
  /** Default 0.15, the library's own. */
  chroma?: number;
  /** Lightness of the accent's 500 stop. Default: what the label on a filled control needs. */
  lightness?: number;
  /** Default: 40 degrees past the accent. */
  secondaryHue?: number;
  /** Default 0.12. */
  secondaryChroma?: number;
  /** The hue of surfaces, text and borders. Default: the accent's. */
  chassisHue?: number;
  /** Scales the chassis' faint chroma: 1 as in the library, 0 a pure grey. */
  chassisTint?: number;
}

export interface HueCollision {
  role: 'primary' | 'secondary';
  intent: RampName;
  intentHue: number;
  distance: number;
}

export interface Theme {
  /** For the `@theme` block. */
  tokens: ThemeDeclaration[];
  /** For `:root`: partial values that `@theme` would drop. Empty for the library chassis and for a grey one. */
  root: ThemeDeclaration[];
  /** The 500 stops, whether or not the theme has to set them. */
  seeds: Record<'primary' | 'secondary' | 'neutral', Lch>;
  /** Status colours an accent lands on. Which side moves is a design decision, so nothing is re-tuned. */
  collisions: HueCollision[];
}

const STATUS = ['success', 'warning', 'danger', 'info'] as const satisfies RampName[];

/** Exclusive: the library's own accent sits 20 degrees from its info blue. */
const COLLISION_DEGREES = 20;

function hueDistance(a: number, b: number): number {
  const apart = Math.abs(a - b) % 360;
  return apart > 180 ? 360 - apart : apart;
}

export function createTheme(options: ThemeOptions): Theme {
  const { hue, chroma = FOUNDATION_RAMPS.primary.seed[1], chassisTint = 1 } = options;
  const { secondaryHue = (hue + 40) % 360, chassisHue = hue } = options;
  const { secondaryChroma = FOUNDATION_RAMPS.secondary.seed[1] } = options;

  const primary: Map<number, Lch> =
    options.lightness === undefined
      ? accentStops('primary', chroma, hue)
      : new Map([[500, [options.lightness, chroma, hue]]]);
  const secondary = accentStops('secondary', secondaryChroma, secondaryHue);
  const [neutralL, neutralC, neutralHue] = FOUNDATION_RAMPS.neutral.seed;
  const neutral: Lch = [neutralL, neutralC * chassisTint, chassisHue];

  const tokens = Object.entries({ primary, secondary }).flatMap(([ramp, stops]) =>
    [...stops]
      .sort(([a], [b]) => a - b)
      .map(([stop, lch]): ThemeDeclaration => [`--color-${ramp}-${stop}`, oklch(lch)])
  );
  const root: ThemeDeclaration[] = [];
  if (chassisHue !== neutralHue || chassisTint !== 1) {
    tokens.push(['--color-neutral-500', oklch(neutral)]);
    if (chassisTint > 0) {
      root.push(['--blocks-shadow-tint', `0.2 0.025 ${round(chassisHue)}`]);
      root.push(['--neutral-chrome-hue', String(round(chassisHue))]);
    }
  }

  const collisions = Object.entries({ primary: hue, secondary: secondaryHue }).flatMap(
    ([role, own]) =>
      STATUS.map((intent) => ({ intent, intentHue: FOUNDATION_RAMPS[intent].seed[2] }))
        .map((status) => ({ ...status, distance: Math.round(hueDistance(own, status.intentHue)) }))
        .filter(({ intentHue }) => hueDistance(own, intentHue) < COLLISION_DEGREES)
        .map((status) => ({ role: role as HueCollision['role'], ...status }))
  );

  const seedOf = (stops: Map<number, Lch>): Lch => stops.get(500) ?? neutral;
  return {
    tokens,
    root,
    seeds: { primary: seedOf(primary), secondary: seedOf(secondary), neutral },
    collisions
  };
}

/** The theme as a stylesheet. `extra` goes into the `@theme` block, below the colours. */
export function themeCss(theme: Theme, extra: readonly string[] = []): string {
  const block = (declarations: readonly ThemeDeclaration[]): string[] =>
    declarations.map(([name, value]) => `  ${name}: ${value};`);
  const chassis = theme.tokens.filter(([name]) => name.startsWith('--color-neutral-'));
  const accents = theme.tokens.filter((token) => !chassis.includes(token));

  const lines = [
    '/* Import after the base styles. A ramp follows its 500 stop. */',
    '@theme {',
    ...block(accents)
  ];
  if (chassis.length > 0) {
    lines.push(
      '',
      '  /* The chassis: surfaces, text and borders read this ramp. */',
      ...block(chassis)
    );
  }
  if (extra.length > 0) lines.push('', ...extra.map((line) => (line ? `  ${line}` : '')));
  lines.push('}');
  if (theme.root.length > 0) {
    lines.push(
      '',
      '/* Shadows and neutral controls take the temperature of the chassis.',
      '   In :root: @theme would drop these two, which are parts of a colour. */',
      ':root {',
      ...block(theme.root),
      '}'
    );
  }
  if (theme.collisions.length > 0) {
    lines.push('', '/* Not finished: an accent reads as the status colour it lands on.');
    for (const { role, intent, intentHue, distance } of theme.collisions) {
      lines.push(
        `   ${role} is ${distance} degrees from ${intent} (hue ${intentHue}). Move the hue of`,
        `   --color-${intent}-500 until they are 15 to 25 degrees apart.`
      );
    }
    lines.push('   The forest theme does so for success and warning. */');
  }
  return lines.join('\n');
}
