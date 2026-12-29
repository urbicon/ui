/**
 * Rules over a project's stylesheets: what its theme does to the library's ramps.
 */

import { type Declaration, parseDeclarations } from '../theme/css-declarations.js';
import { FOUNDATION_RAMPS } from '../theme/ramps.gen.js';
import type { Finding, Rule } from './types.js';

/** Where a theme lives: `@theme` in any of its forms, or `:root`. */
const isGlobal = ({ selector }: Declaration): boolean =>
  selector.split(',').some((part) => /^(?:@theme\b.*|:root)$/.test(part.trim()));

/** A stop this far from the library's hue is another colour, and no longer a finer shade of it. */
const NEW_HUE_DEGREES = 10;

function hueOf(value: string): number | undefined {
  const hue = /^oklch\(\s*[\d.]+%?\s+[\d.]+\s+([\d.]+)(?:deg)?\s*\)$/.exec(value)?.[1];
  return hue === undefined ? undefined : Number(hue);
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
  check(_lines, css) {
    const declared = parseDeclarations(css).filter(isGlobal);
    const findings: Finding[] = [];
    for (const [ramp, { seed }] of Object.entries(FOUNDATION_RAMPS)) {
      const own = declared.filter(({ name }) => new RegExp(`^--color-${ramp}-\\d+$`).test(name));
      if (own.some(({ name }) => name === `--color-${ramp}-500`)) continue;
      const moved = own.filter(({ value }) => {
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
