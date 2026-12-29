/**
 * `urbicon theme <hue>` — a theme from one accent hue, as CSS on stdout
 * (`urbicon theme 27 > src/theme.css`). The Theme Builder on the docs site prints
 * the same stylesheet; both call the engine.
 */

import { createTheme, themeCss } from '@urbicon-ui/design-engine/theme';
import { type Flags, stringFlag } from '../args.js';
import { EXIT, printError } from '../output.js';

interface Range {
  min: number;
  max: number;
  example: string;
}

const HUE: Range = { min: 0, max: 360, example: '27' };
/** Past 0.4 no display shows a difference. */
const CHROMA: Range = { min: 0, max: 0.4, example: '0.15' };
const TINT: Range = { min: 0, max: 3, example: '1' };

function parse(what: string, raw: string, { min, max, example }: Range): number | undefined {
  const value = raw.trim() === '' ? Number.NaN : Number(raw);
  if (value >= min && value <= max) return value;
  printError(`${what} is a number from ${min} to ${max}, e.g. ${example} — not "${raw}"`);
  return undefined;
}

export async function runTheme(positionals: string[], flags: Flags): Promise<number> {
  const [rawHue] = positionals;
  if (rawHue === undefined) {
    printError('theme needs the hue of your accent, e.g. `urbicon theme 27`');
    return EXIT.USAGE;
  }
  const hue = parse('the hue', rawHue, HUE);
  if (hue === undefined) return EXIT.USAGE;

  const options = { chroma: CHROMA, secondary: HUE, tint: TINT };
  const given: Partial<Record<keyof typeof options, number>> = {};
  for (const [flag, range] of Object.entries(options)) {
    const raw = stringFlag(flags, flag);
    if (raw === undefined) continue;
    const value = parse(`--${flag}`, raw, range);
    if (value === undefined) return EXIT.USAGE;
    given[flag as keyof typeof options] = value;
  }

  console.log(
    themeCss(
      createTheme({
        hue,
        chroma: given.chroma,
        secondaryHue: given.secondary,
        chassisTint: given.tint
      })
    )
  );
  return EXIT.OK;
}
