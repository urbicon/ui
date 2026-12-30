#!/usr/bin/env bun
/**
 * Generates `src/reference/semantic-tokens.gen.ts` — the surface / text /
 * border tables and the intent roles that the CSS token reference renders —
 * from `packages/blocks/src/lib/style/semantic.css`, and `src/theme/ramps.gen.ts`,
 * the colour ramps of `foundation.css` that `urbicon theme` re-tints.
 *
 * The reference ships standalone (the `urbicon` CLI carries no blocks CSS at
 * runtime), so the tables have to be a committed
 * module — and a committed copy of a stop drifts silently unless something
 * compares it to the source on every change (#402). Output is deterministic
 * (source order, no timestamp), so `--check` is a stable CI gate that fails
 * only on a real drift. The grammar of the `@role` / `@absent` markers it
 * reads is at the head of semantic.css; the parser fails loudly on a tabled
 * token without one.
 *
 * Usage:
 *   bun run tokens:reference         # regenerate the committed module
 *   bun run tokens:reference:check   # fail when semantic.css changed without a regen
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseRamps,
  parseSemanticTokens,
  renderModule,
  renderRampModule
} from './semantic-tokens-parse.js';

const here = dirname(fileURLToPath(import.meta.url));
const STYLE = resolve(here, '..', '..', 'blocks', 'src', 'lib', 'style');
const SEMANTIC = resolve(STYLE, 'semantic.css');
const FOUNDATION = resolve(STYLE, 'foundation.css');
const OUT = resolve(here, '..', 'src', 'reference', 'semantic-tokens.gen.ts');
const RAMPS_OUT = resolve(here, '..', 'src', 'theme', 'ramps.gen.ts');

function main(): void {
  for (const source of [SEMANTIC, FOUNDATION]) {
    if (!existsSync(source)) throw new Error(`semantic-tokens-gen: source not found at ${source}`);
  }
  const foundation = readFileSync(FOUNDATION, 'utf8');
  const data = parseSemanticTokens(readFileSync(SEMANTIC, 'utf8'), foundation);
  const ramps = parseRamps(foundation);
  const modules: [path: string, content: string][] = [
    [OUT, renderModule(data)],
    [RAMPS_OUT, renderRampModule(ramps)]
  ];
  const tokens =
    data.families.surface.length + data.families.text.length + data.families.border.length;
  const summary =
    `${tokens} tabled tokens, ${data.intents.entries.length} intents × ${data.intents.roles.length} roles, ` +
    `${Object.keys(ramps).length} ramps`;

  if (process.argv.includes('--check')) {
    const stale = modules.filter(
      ([path, content]) => (existsSync(path) ? readFileSync(path, 'utf8') : '') !== content
    );
    if (stale.length > 0) {
      console.error(
        `semantic-tokens-gen: ${stale.map(([path]) => basename(path)).join(' and ')} STALE — semantic.css or foundation.css changed without a regen.\n` +
          'Run `bun run tokens:reference` and commit the result.'
      );
      process.exit(1);
    }
    console.log(`semantic-tokens-gen: up to date (${summary}).`);
    return;
  }

  for (const [path, content] of modules) writeFileSync(path, content);
  console.log(
    `semantic-tokens-gen: wrote ${modules.map(([path]) => basename(path)).join(', ')} (${summary}).`
  );
}

main();
