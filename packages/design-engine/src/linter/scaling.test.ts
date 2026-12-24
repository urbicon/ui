import { describe, expect, it } from 'vitest';
import { lintDesign } from './linter.js';
import type { LintMode } from './types.js';

/**
 * The edit hook runs after every edit, also on files nobody has finished writing.
 * Whatever an input looks like, the time it takes has to grow with its length.
 */
const INPUTS: [what: string, mode: LintMode, source: (n: number) => string][] = [
  ['an open focus selector', 'markup', (n) => `<p class="${'[&:focus'.repeat(n)}">x</p>`],
  ['an open arbitrary value', 'markup', (n) => `<p class="${'w-['.repeat(n)}">x</p>`],
  ['an open variable value', 'markup', (n) => `<p class="${'w-('.repeat(n)}">x</p>`],
  ['an open value in a string', 'code', (n) => `const a = '${'w-[('.repeat(2 * n)}';`],
  ['scripts left open in a string', 'code', (n) => `const a = '${'<script>'.repeat(8 * n)}';`],
  ['stylesheets left open', 'markup', (n) => '<style>'.repeat(8 * n)],
  ['many quoted elements', 'code', (n) => `const a = \`${'<b class="p-2">'.repeat(4 * n)}\`;`],
  ['open braces in an attribute', 'markup', (n) => `<p class="${'{ '.repeat(n)}">x</p>`],
  ['open braces in many attributes', 'markup', (n) => `<p ${'title="{" '.repeat(n)}>x</p>`],
  ['open braces in the text', 'markup', (n) => `<p>${'{ '.repeat(n)}</p>`],
  ['unfinished tags', 'markup', (n) => '<div class="p-2" '.repeat(n)],
  ['comparisons', 'code', (n) => 'a < b, '.repeat(n)],
  ['lone slashes', 'code', (n) => `const a = ${'/[ '.repeat(n)}`],
  ['nested templates', 'code', (n) => `const a = ${'`${'.repeat(8 * n)}1${'}`'.repeat(8 * n)};`],
  ['open templates', 'code', (n) => `const a = ${'`${'.repeat(n)}`],
  ['nested brackets', 'code', (n) => `const a = ${'['.repeat(4 * n)}1${']'.repeat(4 * n)};`],
  ['an object of many names', 'code', (n) => `const a = {${'icon, '.repeat(8 * n)}};`],
  ['an HTML builder', 'code', (n) => `const a = \`${'<${tag} class="p-2 ${x}">'.repeat(n)}\`;`],
  ['@theme without a block', 'css', (n) => '@theme'.repeat(n)],
  ['@theme blocks left open', 'css', (n) => '@theme{'.repeat(n)],
  ['a token without a value', 'css', (n) => `@theme{${'--color-'.repeat(n)}}`],
  ['a selector without a block', 'css', (n) => '.a'.repeat(8 * n)]
];

/** CPU time, because the wall clock also counts the turns a busy machine gives to others. */
function milliseconds(source: string, mode: LintMode): number {
  const before = process.cpuUsage();
  lintDesign(source, { mode, skipHeuristics: true });
  const { user, system } = process.cpuUsage(before);
  return (user + system) / 1_000;
}

describe('the time grows with the length of the input', () => {
  it.each(INPUTS)('%s', (_, mode, source) => {
    const short = source(2_000);
    const long = source(8_000);
    // Four times the length: linear work takes four times as long, quadratic sixteen times.
    // Compilation and garbage collection only ever add time, so the fastest run counts. The
    // floor keeps them from outweighing a run that is over in a millisecond.
    let base = Infinity;
    let grown = Infinity;
    const ratio = (): number => grown / Math.max(5, base);
    for (let attempt = 0; attempt < 3 || (attempt < 20 && ratio() >= 8); attempt++) {
      base = Math.min(base, milliseconds(short, mode));
      grown = Math.min(grown, milliseconds(long, mode));
      if (grown > 2_000) break;
    }
    expect(ratio()).toBeLessThan(8);
  });
});
