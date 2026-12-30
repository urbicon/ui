#!/usr/bin/env bun
/**
 * types-guard — asserts no published `*.variants.d.ts` types its variants, or a
 * member of a union in them, as `any`.
 *
 * `svelte-package` emits with `noCheck`, so an import it cannot resolve is no
 * error: a package built before a sibling it types against (usually
 * `@urbicon-ui/blocks`) gets `export declare const fooVariants: any`, exits 0
 * and publishes. A `*Props extends …VariantProps` then loses every variant prop,
 * with no error on our side. A declaration that is missing altogether needs no
 * gate: the build itself fails on it.
 *
 * A recursive type that is not exported ends the same way: the declaration
 * writes it out and puts `any` at the recursion. `ClassInput` did, and every slot
 * function took any array as its `class`.
 *
 * Run: `bun run types:guard` (after `bun run build:packages` — it reads dist/).
 */
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  gray: '\x1b[90m'
};

const ROOT = join(import.meta.dir, '..');

/**
 * Anchored to the variants export specifically: `any` elsewhere in a declaration
 * can be deliberate, but a variants object typed `any` always means every variant
 * prop vanished from the public API.
 */
const RE_DEGRADED_VARIANTS = /export declare const (\w+)\s*:\s*any\s*;/g;

const RE_DEGRADED_UNION = /\| (?:\/\*elided\*\/ )?any\b/;

const degraded: { pkg: string; file: string; symbol: string }[] = [];
let checkedPackages = 0;
let checkedFiles = 0;

for (const manifest of [
  ...new Bun.Glob('packages/*/package.json').scanSync({ cwd: ROOT, onlyFiles: true })
].sort()) {
  const dir = join(ROOT, manifest, '..');
  const { name, exports } = JSON.parse(await Bun.file(join(ROOT, manifest)).text()) as {
    name: string;
    exports?: unknown;
  };
  // The packages svelte-package builds: their exports point at its output tree.
  if (!JSON.stringify(exports ?? '').includes('"./dist/types/')) continue;

  const types = join(dir, 'dist/types');
  if (!existsSync(types)) {
    // Running the gate on an unbuilt tree is a usage error, not a passing check.
    console.error(
      `${c.red}✖ ${name}: ${types} does not exist.${c.reset}\n` +
        `  ${c.gray}Build first: bun run build:packages${c.reset}`
    );
    process.exit(1);
  }

  checkedPackages++;
  for (const rel of new Bun.Glob('**/*.variants.d.ts').scanSync({ cwd: types, onlyFiles: true })) {
    checkedFiles++;
    const text = await Bun.file(join(types, rel)).text();
    for (const [, symbol] of text.matchAll(RE_DEGRADED_VARIANTS)) {
      degraded.push({ pkg: name, file: `dist/types/${rel}`, symbol: `${symbol}: any` });
    }
    if (RE_DEGRADED_UNION.test(text)) {
      degraded.push({ pkg: name, file: `dist/types/${rel}`, symbol: '`any` in a union' });
    }
  }
}

console.log(
  `\n${c.bold}types-guard${c.reset} ${c.gray}· ${checkedPackages} package(s) · ${checkedFiles} variants declaration(s)${c.reset}\n`
);

if (checkedFiles === 0) {
  console.error(`${c.red}✖ found no *.variants.d.ts — the gate checked nothing${c.reset}\n`);
  process.exit(1);
}

if (degraded.length > 0) {
  for (const d of degraded) {
    console.log(`  ${c.red}${d.pkg}${c.reset} ${d.file} ${c.gray}→ ${d.symbol}${c.reset}`);
  }
  console.log(
    `\n${c.yellow}What this means:${c.reset} the published API of those components lost its variant\n` +
      `${c.gray}props or the types of its slot classes. A consumer writing <DocsLayout maxWidth="lg">\n` +
      `gets no completion, and a wrong value gets no error.${c.reset}\n\n` +
      `${c.yellow}Fix:${c.reset} ${c.gray}rebuild in dependency order — bun run build:packages. If it survives that,\n` +
      `the type does not resolve and wants an explicit annotation or an exported type.${c.reset}`
  );
  console.log(
    `\n${c.red}✖ ${degraded.length} variants declaration(s) shipped as \`any\`${c.reset}\n`
  );
  process.exit(1);
}

console.log(`${c.green}✓ no variants declaration is typed any${c.reset}\n`);
