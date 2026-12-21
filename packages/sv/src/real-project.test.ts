/**
 * The add-on run in projects scaffolded from sv's own SvelteKit templates —
 * what the mocked `index.test.ts` cannot show: which stylesheet the import
 * lands in, that the root layout loads that sheet, and that a second run
 * changes nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { type AddonMap, add, create, officialAddons } from 'sv';
import { createSetupTest } from 'sv/testing';
import * as vitest from 'vitest';
import addon from './index.js';
import { BLOCKS_IMPORT } from './stylesheet.js';

const { expect } = vitest;

const version = (
  JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf-8')) as {
    version: string;
  }
).version;

type SetupApi = Parameters<NonNullable<typeof addon.setup>>[0];
type Answers = Record<string, unknown>;

// `add` runs exactly the add-ons it is handed and applies no preferred options:
// the CLI resolves both from `dependsOn`. Recorded from `setup`, they reach `add`
// the way the CLI passes them to an add-on the user did not select.
const preferred: Record<string, Answers> = {};
await addon.setup?.({
  isKit: true,
  unsupported: () => {},
  dependsOn: (id: string, answers?: Answers) => {
    preferred[id] = answers ?? {};
  }
} as unknown as SetupApi);
const addons: AddonMap = {
  ...Object.fromEntries(
    Object.keys(preferred).map((id) => [id, officialAddons[id as keyof typeof officialAddons]])
  ),
  [addon.id]: addon
};
const options: Record<string, Answers> = { ...preferred, [addon.id]: {} };

type Manifest = Record<'dependencies' | 'devDependencies', Record<string, string>>;

function manifest(cwd: string): Manifest {
  const pkg = JSON.parse(
    fs.readFileSync(path.join(cwd, 'package.json'), 'utf-8')
  ) as Partial<Manifest>;
  return { dependencies: pkg.dependencies ?? {}, devDependencies: pkg.devDependencies ?? {} };
}

/** Each project's manifest as the template left it, by project directory name. */
const pristine = new Map<string, Manifest>();

const { test, testCases } = createSetupTest(vitest)(addons, {
  kinds: [
    // sv/testing's own Kit projects: the `minimal` template, which ships no
    // stylesheet — the tailwindcss add-on creates it.
    { type: 'minimal', options },
    // The `demo` template ships a stylesheet of its own, already imported by
    // the root layout and already holding an `@import`.
    { type: 'demo', options }
  ],
  filter: ({ variant }) => variant.startsWith('kit'),
  browser: false,
  install: false,
  preAdd: ({ addonTestCase: { kind, variant }, cwd }) => {
    if (kind.type === 'demo') {
      fs.rmSync(cwd, { recursive: true, force: true });
      create({
        cwd,
        name: 'demo',
        template: 'demo',
        types: variant === 'kit-ts' ? 'typescript' : 'checkjs'
      });
    }
    pristine.set(path.basename(cwd), manifest(cwd));
  }
});

/** The stylesheets the root layout imports — the CSS the app actually loads. */
function loadedStylesheets(cwd: string): string[] {
  const layout = fs.readFileSync(path.join(cwd, 'src/routes/+layout.svelte'), 'utf-8');
  return [...layout.matchAll(/^\s*import\s+['"](\.[^'"]+\.css)['"]/gm)].map((m) =>
    path.join('src/routes', m[1] as string)
  );
}

/** Every file of a project, by relative path. */
function snapshot(cwd: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const entry of fs.readdirSync(cwd, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = path.join(entry.parentPath, entry.name);
    files[path.relative(cwd, file)] = fs.readFileSync(file, 'utf-8');
  }
  return files;
}

test.for(testCases)('urbicon-ui in the $kind.type template ($variant)', async (testCase, ctx) => {
  const cwd = ctx.cwd(testCase);

  const sheets = loadedStylesheets(cwd);
  expect(sheets).toEqual(['src/routes/layout.css']);
  const lines = fs.readFileSync(path.join(cwd, sheets[0] as string), 'utf-8').split('\n');
  const at = lines.indexOf(BLOCKS_IMPORT);
  expect(lines.filter((l) => l.includes('@urbicon-ui/blocks/style'))).toEqual([BLOCKS_IMPORT]);
  // After Tailwind, so the tokens override its defaults; before any rule, where
  // CSS still honours an @import.
  expect(lines[at - 1]).toBe("@import 'tailwindcss';");
  expect(lines.slice(0, at).every((l) => l.startsWith('@import ') || l.trim() === '')).toBe(true);

  // Exactly these packages, so a Tailwind plugin answered into `dependsOn` shows.
  const template = pristine.get(path.basename(cwd)) as Manifest;
  const now = manifest(cwd);
  const added = (field: keyof Manifest) =>
    Object.fromEntries(Object.entries(now[field]).filter(([name]) => !(name in template[field])));
  expect(added('dependencies')).toEqual({ '@urbicon-ui/blocks': `^${version}` });
  expect(Object.keys(added('devDependencies')).sort()).toEqual([
    '@tailwindcss/vite',
    '@urbicon-ui/design',
    'tailwindcss'
  ]);
  expect(now.devDependencies['@urbicon-ui/design']).toBe(`^${version}`);

  // `sv add @urbicon-ui` in a project that already has it runs both add-ons again.
  const before = snapshot(cwd);
  const rerun = await add({ cwd, addons, options, packageManager: 'pnpm' });
  expect(rerun.status).toEqual(
    Object.fromEntries(Object.keys(addons).map((id) => [id, 'success']))
  );
  expect(snapshot(cwd)).toEqual(before);
});
