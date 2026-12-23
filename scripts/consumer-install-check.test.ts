import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { installTree, type Tree } from './consumer-css-check';
import {
  assertIsolated,
  documentedLines,
  findNode,
  follow,
  installLines,
  type Manager,
  type Registry,
  serveRegistry,
  sveltePackages
} from './consumer-install-check';

/**
 * Positive controls for the consumer-install gate. It would be green for any
 * reason if the app resolved `@urbicon-ui/i18n` from the workspace, if Vite ran
 * under Bun, or if a package manager served an earlier run's tarball. So the
 * same line is followed against two registries: the packages as they are, and
 * the same packages with `@urbicon-ui/i18n` as a peer dependency.
 */

const SCOPE = '@urbicon-ui/';
const TIMEOUT = 180_000;
const managers: Manager[] = ['npm', 'bun'];
const line = (short: string) => ({ dev: false, packages: [SCOPE + short] });

/** Turn the i18n dependency of every package in `tree` into a peer dependency. */
function i18nAsPeer(tree: Tree): string[] {
  const name = `${SCOPE}i18n`;
  return ['auth', 'blocks', 'docs', 'table'].filter((short) => {
    const path = join(tree.dir, 'node_modules', SCOPE + short, 'package.json');
    const manifest = JSON.parse(readFileSync(path, 'utf-8'));
    const range = manifest.dependencies?.[name];
    if (!range) return false;
    delete manifest.dependencies[name];
    manifest.peerDependencies[name] = range;
    writeFileSync(path, JSON.stringify(manifest));
    return true;
  });
}

let node: string;
let packages: string[];
let shipped: Registry;
let asPeer: Registry;
const trees: string[] = [];

beforeAll(async () => {
  node = await findNode();
  const tree = await installTree();
  trees.push(tree.dir);
  packages = sveltePackages(tree);
  shipped = await serveRegistry(tree);

  const sabotaged = { ...tree, dir: mkdtempSync(join(tmpdir(), 'consumer-install-peer-')) };
  trees.push(sabotaged.dir);
  cpSync(join(tree.dir, 'node_modules', SCOPE), join(sabotaged.dir, 'node_modules', SCOPE), {
    recursive: true
  });
  expect(i18nAsPeer(sabotaged)).toEqual(['auth', 'blocks', 'docs', 'table']);
  asPeer = await serveRegistry(sabotaged);
}, TIMEOUT);

afterAll(() => {
  shipped?.stop();
  asPeer?.stop();
  for (const dir of trees) rmSync(dir, { recursive: true, force: true });
});

const refused = (mode: string, name: string) =>
  expect.stringMatching(
    new RegExp(
      `^vite ${mode} → 500 .*Unknown file extension "\\.svelte".*node_modules/${SCOPE}${name}/`
    )
  );

describe.each(managers)('following a line with %s', (manager) => {
  it.concurrent(
    'serves the page with i18n as a dependency, and answers 500 with i18n as a peer',
    async () => {
      const [now, before] = await Promise.all([
        follow(line('blocks'), manager, shipped, node),
        follow(line('blocks'), manager, asPeer, node)
      ]);
      expect(now).toEqual([]);
      expect(before).toEqual([refused('dev', 'i18n'), refused('preview', 'i18n')]);
    },
    TIMEOUT
  );

  it.concurrent(
    'answers 500 when the line leaves out a peer that ships components',
    async () => {
      expect(await follow(line('auth'), manager, shipped, node)).toEqual([
        refused('dev', 'blocks'),
        refused('preview', 'blocks')
      ]);
    },
    TIMEOUT
  );
});

describe('installLines', () => {
  const read = (text: string) => installLines(text, ['blocks', 'table']);

  it('reads a command from a fence, a span, an attribute and a tag', () => {
    const blocks = [{ dev: false, packages: [`${SCOPE}blocks`] }];
    expect(read('```bash\nbun add @urbicon-ui/blocks   # or npm/pnpm\n```')).toEqual(blocks);
    expect(read('run `bun add @urbicon-ui/blocks`, then')).toEqual(blocks);
    expect(read('<CopyButton value="npm i @urbicon-ui/blocks" />')).toEqual(blocks);
    expect(read('<code>npm install @urbicon-ui/blocks</code>')).toEqual(blocks);
  });

  it('keeps the order, the versions and the dev flag', () => {
    expect(read('bun add -d @urbicon-ui/table@~8.47.0 shiki @shikijs/langs')).toEqual([
      { dev: true, packages: [`${SCOPE}table@~8.47.0`, 'shiki', '@shikijs/langs'] }
    ]);
  });

  it('skips prose, placeholders, packages without components, and a project of its own', () => {
    expect(read('`bun add @urbicon-ui/blocks@<version>`')).toEqual([]);
    expect(read('then bun add @urbicon-ui/blocks and carry on')).toEqual([]);
    expect(read('bun add @urbicon-ui/blocks and carry on, as `before`')).toEqual([]);
    expect(read('bun add -d @urbicon-ui/design')).toEqual([]);
    expect(read('bun add @urbicon-ui/mcp-app @urbicon-ui/blocks svelte')).toEqual([]);
  });

  it('finds the line of every README, under the README', async () => {
    const lines = await documentedLines(packages);
    for (const short of packages) {
      const readme = `packages/${short}/README.md`;
      const own = lines.filter((l) => l.at.includes(readme));
      expect(own.flatMap((l) => l.packages)).toContain(SCOPE + short);
    }
  });
});

describe('what would make the gate lie', () => {
  it('refuses a project that sees @urbicon-ui from above', () => {
    const above = mkdtempSync(join(tmpdir(), 'consumer-install-above-'));
    trees.push(above);
    const project = join(above, 'work', 'project');
    mkdirSync(project, { recursive: true });
    expect(() => assertIsolated(project)).not.toThrow();
    mkdirSync(join(above, 'node_modules', '@urbicon-ui'), { recursive: true });
    expect(() => assertIsolated(project)).toThrow('is visible from');
  });

  it('refuses a node that is Bun', async () => {
    const bin = mkdtempSync(join(tmpdir(), 'consumer-install-bin-'));
    trees.push(bin);
    symlinkSync(process.execPath, join(bin, 'node'));
    await expect(findNode(`${bin}:${process.env.PATH}`)).rejects.toThrow('without `--bun`');
  });
});
