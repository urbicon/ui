import { lintDesign } from '@urbicon-ui/design-engine/linter';
import { createTheme, themeCss } from '@urbicon-ui/design-engine/theme';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runTheme } from './theme.js';

let out: string[];
let err: string[];

beforeEach(() => {
  out = [];
  err = [];
  vi.spyOn(console, 'log').mockImplementation((m?: unknown) => {
    out.push(String(m));
  });
  vi.spyOn(console, 'error').mockImplementation((m?: unknown) => {
    err.push(String(m));
  });
});
afterEach(() => vi.restoreAllMocks());

describe('urbicon theme', () => {
  it('prints the theme of a hue, and nothing else, so it can be redirected into a file', async () => {
    expect(await runTheme(['330'], {})).toBe(0);
    expect(out).toEqual([themeCss(createTheme({ hue: 330 }))]);
    expect(err).toEqual([]);
  });

  it('prints what validate accepts', async () => {
    await runTheme(['27'], { chroma: '0.2', secondary: '300', tint: '0' });
    expect(out[0]).toContain('--color-primary-500: oklch(0.61 0.2 27);');
    expect(out[0]).toContain('--color-secondary-500: oklch(0.55 0.12 300);');
    expect(out[0]).toContain('--color-neutral-500: oklch(0.55 0 27);');
    expect(lintDesign(out[0] ?? '', { filename: 'theme.css' }).findings).toEqual([]);
  });

  it.each([
    [[], {}, 'the hue of your accent'],
    [['red'], {}, 'not "red"'],
    [['361'], {}, 'from 0 to 360'],
    [['-1'], {}, 'from 0 to 360'],
    [[''], {}, 'not ""'],
    [['27'], { chroma: '15%' }, '--chroma is a number from 0 to 0.4'],
    [['27'], { secondary: '400' }, '--secondary is a number from 0 to 360'],
    [['27'], { tint: 'none' }, '--tint is a number from 0 to 3']
  ])('refuses %j %j as a usage error', async (positionals, flags, said) => {
    expect(await runTheme(positionals, flags)).toBe(2);
    expect(out).toEqual([]);
    expect(err.join('\n')).toContain(said);
  });
});
