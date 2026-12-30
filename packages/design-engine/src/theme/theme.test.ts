import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { baseDeclarations, parseDeclarations } from './css-declarations.js';
import { contrast, createTheme, type Lch, oklch, rampStops, themeCss } from './theme.js';

const here = dirname(fileURLToPath(import.meta.url));
const style = resolve(here, '..', '..', '..', 'blocks', 'src', 'lib', 'style');
const HUES = Array.from({ length: 360 }, (_, hue) => hue);

describe('contrast', () => {
  it('agrees with the references of WCAG', () => {
    expect(contrast([1, 0, 0], [0, 0, 0])).toBeCloseTo(21, 3);
    // sRGB red on white is 3.998:1.
    expect(contrast([0.62796, 0.25768, 29.234], [1, 0, 0])).toBeCloseTo(3.998, 2);
  });
});

describe('oklch', () => {
  it('rounds the float tail away', () => {
    // 0.12 × 0.87 is 0.10439999999999999 in IEEE 754.
    expect(oklch([0.66, 0.12 * 0.87, 280])).toBe('oklch(0.66 0.1044 280)');
  });
});

describe('createTheme', () => {
  it('returns the library’s own accents for its own hue, and leaves its chassis alone', () => {
    expect(createTheme({ hue: 240 })).toMatchObject({
      tokens: [
        ['--color-primary-500', 'oklch(0.58 0.15 240)'],
        ['--color-secondary-500', 'oklch(0.55 0.12 280)']
      ],
      root: [],
      collisions: []
    });
  });

  it('moves accent, companion, chassis, shadows and neutral controls to a new hue', () => {
    const { tokens, root } = createTheme({ hue: 330 });
    expect(new Map(tokens).get('--color-secondary-500')).toBe('oklch(0.55 0.12 10)');
    expect(new Map(tokens).get('--color-neutral-500')).toBe('oklch(0.55 0.016 330)');
    expect(root).toEqual([
      ['--blocks-shadow-tint', '0.2 0.025 330'],
      ['--neutral-chrome-hue', '330']
    ]);
  });

  it('gives a grey chassis no temperature', () => {
    const { tokens, root } = createTheme({ hue: 330, chassisTint: 0 });
    expect(new Map(tokens).get('--color-neutral-500')).toBe('oklch(0.55 0 330)');
    expect(root).toEqual([]);
  });

  it('takes a lightness as given', () => {
    const { seeds, tokens } = createTheme({ hue: 350, lightness: 0.5 });
    expect(seeds.primary).toEqual([0.5, 0.15, 350]);
    expect(tokens.filter(([name]) => name.startsWith('--color-primary'))).toHaveLength(1);
  });

  it('names a status colour an accent lands on, from 19 degrees and not from 20', () => {
    const near = (hue: number) =>
      createTheme({ hue, secondaryHue: 280 }).collisions.map(
        ({ intent, distance }) => `${intent} ${distance}`
      );
    expect(near(159)).toEqual(['success 19']);
    expect(near(160)).toEqual([]);
    expect(near(10)).toEqual(['danger 15']);
    // Across the end of the wheel: 25 is 24 degrees from 1, and 356 is 29.
    expect(near(6)).toEqual(['danger 19']);
    expect(near(356)).toEqual([]);
  });
});

/**
 * Against the tokens the components read, not against the generator's own idea of them:
 * the stylesheets of blocks with the generated theme laid over, resolved per mode.
 */
describe.skipIf(!existsSync(style))('a generated theme on the library’s tokens', () => {
  const sheets = ['foundation.css', 'semantic.css'].map((file) =>
    readFileSync(resolve(style, file), 'utf8')
  );
  const library = new Map(baseDeclarations(sheets).map(({ name, value }) => [name, value]));

  type Mode = 'light' | 'dark';
  function color(tokens: ReadonlyMap<string, string>, expression: string, mode: Mode): Lch {
    const pair = /^light-dark\( ?(.+), (.+?) ?\)$/.exec(expression);
    if (pair) return color(tokens, (mode === 'light' ? pair[1] : pair[2]) ?? '', mode);
    const alias = /^var\((--[\w-]+)\)$/.exec(expression)?.[1];
    if (alias) return color(tokens, tokens.get(alias) ?? '', mode);
    const derived =
      /^oklab\(from (var\([\w-]+\)) ([\d.]+) (?:a b|calc\(a \* ([\d.]+)\) calc\(b \* \3\))\)$/.exec(
        expression
      );
    if (derived) {
      const [, c, h] = color(tokens, derived[1] ?? '', mode);
      return [Number(derived[2]), c * Number(derived[3] ?? 1), h];
    }
    const [, l, c, h] = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(expression) ?? [];
    if (l === undefined) throw new Error(`cannot resolve ${expression}`);
    return [Number(l), Number(c), Number(h)];
  }

  function lowest(chroma: number, on: string, ground: string, hues = HUES): number {
    let worst = Number.POSITIVE_INFINITY;
    for (const hue of hues) {
      const { tokens } = createTheme({ hue, chroma });
      const all = new Map([...library, ...tokens]);
      for (const mode of ['light', 'dark'] as const) {
        const [label, fill] = [on, ground].map((name) => color(all, `var(${name})`, mode));
        if (label && fill) worst = Math.min(worst, contrast(label, fill));
      }
    }
    return worst;
  }

  it.each([
    ['--color-text-on-primary', '--color-primary'],
    ['--color-text-on-primary', '--color-primary-hover'],
    ['--color-text-on-primary', '--color-primary-active'],
    ['--color-text-on-fill', '--color-secondary'],
    ['--color-primary-text', '--color-surface-base'],
    ['--color-primary-text', '--color-primary-subtle']
  ])('keeps %s on %s at 4.5:1 for every hue, in both modes', (label, fill) => {
    expect(lowest(0.15, label, fill)).toBeGreaterThanOrEqual(4.5);
  });

  it.each([0, 0.05, 0.2, 0.25, 0.3, 0.4])(
    'keeps the filled accent at 4.5:1 with a chroma of %d',
    (chroma) => {
      expect(lowest(chroma, '--color-text-on-primary', '--color-primary')).toBeGreaterThanOrEqual(
        4.5
      );
    }
  );

  it('would not, had it kept the library’s lightness', () => {
    const red = new Map([...library, ['--color-primary-500', 'oklch(0.58 0.15 351)']]);
    const [label, fill] = ['--color-text-on-primary', '--color-primary'].map((name) =>
      color(red, `var(${name})`, 'dark')
    );
    expect(label && fill && contrast(label, fill)).toBeLessThan(4.3);
  });

  it('reads the same stops from the stylesheet and from the generated ramp', () => {
    for (const { stop, lch } of rampStops('primary', [0.58, 0.15, 240])) {
      const css = color(library, `var(--color-primary-${stop})`, 'light');
      expect(css, `primary-${stop}`).toEqual(lch.map((channel) => expect.closeTo(channel, 6)));
    }
  });
});

describe('themeCss', () => {
  it('is a stylesheet with the tokens where each one works', () => {
    const theme = createTheme({ hue: 27 });
    const declared = parseDeclarations(themeCss(theme)).map(({ selector, name, value }) => [
      selector,
      name,
      value
    ]);
    expect(declared).toEqual([
      ...theme.tokens.map(([name, value]) => ['@theme', name, value]),
      ...theme.root.map(([name, value]) => [':root', name, value])
    ]);
  });

  it('puts extra lines inside the @theme block', () => {
    const css = themeCss(createTheme({ hue: 240 }), ['--radius-sm: 0;']);
    expect(parseDeclarations(css).at(-1)).toMatchObject({
      selector: '@theme',
      name: '--radius-sm'
    });
  });

  it('ends with the collisions, as a comment that closes', () => {
    const css = themeCss(createTheme({ hue: 27 }));
    expect(css).toContain('primary is 2 degrees from danger (hue 25)');
    expect(css.split('/*').length).toBe(css.split('*/').length);
    expect(themeCss(createTheme({ hue: 240 }))).not.toContain('Not finished');
  });
});
