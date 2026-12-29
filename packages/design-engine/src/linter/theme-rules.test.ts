import { describe, expect, it } from 'vitest';
import { lintDesign } from './linter.js';

const lint = (code: string, filename = 'theme.css') =>
  lintDesign(code, { filename }).findings.filter((f) => f.ruleId === 'ramp-without-seed');

const theme = (...lines: string[]) => `@theme {\n${lines.map((line) => `  ${line}`).join('\n')}\n}`;

describe('ramp-without-seed', () => {
  it('reports a ramp that moved without its 500, at its first moved stop', () => {
    const findings = lint(
      theme(
        '--font-sans: Inter;',
        '--color-primary-600: oklch(0.51 0.18 27);',
        '--color-primary-700: oklch(0.44 0.16 27);'
      )
    );
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      severity: 'error',
      line: 3,
      match: '--color-primary-600'
    });
    expect(findings[0]?.message).toContain('--color-primary-600, --color-primary-700');
  });

  it('accepts a ramp with its 500, however few of the others it sets', () => {
    expect(
      lint(
        theme(
          '--color-primary-500: oklch(0.58 0.19 27);',
          '--color-primary-600: oklch(0.51 0.18 27);'
        )
      )
    ).toEqual([]);
  });

  it('accepts a finer shade of the library’s own hue', () => {
    expect(lint(theme('--color-success-400: oklch(0.7 0.15 140);'))).toEqual([]);
    expect(lint(theme('--color-success-400: oklch(0.7 0.15 150);'))).toEqual([]);
    expect(lint(theme('--color-success-400: oklch(0.7 0.15 151);'))).toHaveLength(1);
  });

  it('measures the hue around the wheel', () => {
    // danger sits at 25: 20 is 5 degrees off, 350 is 35.
    expect(lint(theme('--color-danger-600: oklch(0.44 0.16 20);'))).toEqual([]);
    expect(lint(theme('--color-danger-600: oklch(44% 0.16 350deg);'))).toHaveLength(1);
  });

  it('says nothing about a value whose hue it cannot read', () => {
    expect(
      lint(theme('--color-primary-600: #e11d48;', '--color-info-600: var(--color-neutral-600);'))
    ).toEqual([]);
  });

  it('reads every form of @theme and :root, and no scope', () => {
    const stop = '--color-primary-600: oklch(0.51 0.18 27);';
    expect(lint(`@theme inline { ${stop} }`)).toHaveLength(1);
    expect(lint(`:root, :root.dark { ${stop} }`)).toHaveLength(1);
    expect(lint(`.campaign { ${stop} }`)).toEqual([]);
    expect(lint(`/* @theme { ${stop} } */`)).toEqual([]);
  });

  it('does not take warm-neutral for the chassis', () => {
    expect(lint(theme('--color-warm-neutral-600: oklch(0.42 0.01 300);'))).toEqual([]);
  });

  it('reads stylesheets only', () => {
    const css = theme('--color-primary-600: oklch(0.51 0.18 27);');
    expect(lint(`<pre>${css}</pre>`, 'Page.svelte')).toEqual([]);
  });

  it('can be exempted in the file', () => {
    const css = `/* urbicon-ignore ramp-without-seed — a two-tone brand */\n${theme('--color-primary-600: oklch(0.51 0.18 27);')}`;
    expect(lint(css)).toEqual([]);
  });
});
