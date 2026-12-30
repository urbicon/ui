/**
 * Rules over a project's stylesheets: what its theme does to the library's ramps.
 */

import { type Declaration, parseDeclarations } from '../theme/css-declarations.js';
import { hexChromaAndHue } from '../theme/hex.js';
import { FOUNDATION_RAMPS } from '../theme/ramps.gen.js';
import { maskBlockComments } from './mask.js';
import type { Finding, Rule } from './types.js';

/** Where a theme lives: `@theme` in any of its forms, or `:root`. */
const isGlobal = ({ selector }: Declaration): boolean =>
  selector.split(',').some((part) => /^(?:@theme\b.*|:root)$/.test(part.trim()));

/** A stop this far from the library's hue is another colour, and no longer a finer shade of it. */
const NEW_HUE_DEGREES = 10;

/** Below this chroma a colour is a grey, and the hue in its `oklch()` a number nobody sees. */
const GREY_CHROMA = 0.004;

/** The hue of an `oklch()` or a hex colour. Undefined for a grey and for every other value. */
function hueOf(value: string): number | undefined {
  const lch = /^oklch\(\s*[\d.]+%?\s+([\d.]+)\s+([\d.]+)(?:deg)?\s*\)$/.exec(value);
  const [chroma, hue] = lch ? [Number(lch[1]), Number(lch[2])] : (hexChromaAndHue(value) ?? [0, 0]);
  return chroma < GREY_CHROMA ? undefined : hue;
}

const IMPORT = /@import\s+(?:url\(\s*)?["']([^"'\n]*)/gi;

/** A theme that comes with a package sets seeds no stylesheet of the project shows. */
const importsPackageTheme = (css: string): boolean =>
  [...maskBlockComments(css).matchAll(IMPORT)].some(
    ([, specifier = '']) => !/^\.{0,2}\//.test(specifier) && /theme/i.test(specifier)
  );

/**
 * The ramps whose 500 stop this stylesheet sets for the whole document; every one
 * when it imports a theme from a package. A project's stylesheets add up, so the
 * caller of `lintDesign` collects them over the project and passes them as
 * `seededRamps`.
 */
export function seededRamps(css: string): string[] {
  const ramps = Object.keys(FOUNDATION_RAMPS);
  if (importsPackageTheme(css)) return ramps;
  const names = new Set(
    parseDeclarations(css)
      .filter(isGlobal)
      .map(({ name }) => name)
  );
  return ramps.filter((ramp) => names.has(`--color-${ramp}-500`));
}

/**
 * A ramp whose stops moved to another hue without its 500: every stop that is not
 * set follows the 500 and keeps the old colour. The pressed button and the soft
 * ground are where that shows.
 */
const rampWithoutSeed: Rule = {
  id: 'ramp-without-seed',
  severity: 'error',
  description: 'A re-tinted ramp sets its 500 stop, which the stops it does not set follow',
  scope: 'styles',
  check(_lines, css, ctx) {
    const declared = parseDeclarations(css).filter(isGlobal);
    const seeded = new Set([...(ctx?.seededRamps ?? []), ...seededRamps(css)]);
    const findings: Finding[] = [];
    for (const [ramp, { seed }] of Object.entries(FOUNDATION_RAMPS)) {
      if (seeded.has(ramp)) continue;
      const moved = declared.filter(({ name, value }) => {
        if (!new RegExp(`^--color-${ramp}-\\d+$`).test(name)) return false;
        const hue = hueOf(value);
        const apart = hue === undefined ? 0 : Math.abs(hue - seed[2]);
        return Math.min(apart, 360 - apart) > NEW_HUE_DEGREES;
      });
      const first = moved[0];
      if (!first) continue;
      findings.push({
        ruleId: this.id,
        severity: this.severity,
        kind: 'deterministic',
        message: `The ${ramp} ramp has a new hue on ${moved.map(({ name }) => name).join(', ')} and none on --color-${ramp}-500. The stops left out follow the 500, so they keep the old colour: pressed buttons and soft grounds show it.`,
        fix: `Set \`--color-${ramp}-500\` to your colour; the other stops then take its hue. \`urbicon theme <hue>\` prints a whole theme.`,
        line: first.line,
        match: first.name
      });
    }
    return findings;
  }
};

export const THEME_RULES: Rule[] = [rampWithoutSeed];
