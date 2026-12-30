import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import {
  appendFileSync,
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
  PAGES,
  type Registry,
  removeOnSignal,
  serveRegistry,
  sveltePackages
} from './consumer-install-check';

/**
 * Positive controls for the consumer-install gate. It would be green for any
 * reason if the app resolved `@urbicon-ui/i18n` from the workspace, if Vite ran
 * under Bun, or if a package manager served an earlier run's tarball. So the
 * same line is followed against three registries: the packages as they are, the
 * same packages with `@urbicon-ui/i18n` as a peer alone, and the same packages
 * with a component that does not compile.
 */

const SCOPE = '@urbicon-ui/';
const ACCORDION = `${SCOPE}blocks/dist/src/primitives/Accordion/Accordion.svelte`;
const TIMEOUT = 180_000;
const managers: Manager[] = ['npm', 'bun'];
const line = (short: string) => ({ dev: false, packages: [SCOPE + short] });

/** Drop i18n from `dependencies` in every package that declares it there and as a peer. */
function leaveThePeer(tree: Tree): string[] {
  const name = `${SCOPE}i18n`;
  return tree.installed.filter((short) => {
    const path = join(tree.dir, 'node_modules', SCOPE + short, 'package.json');
    const manifest = JSON.parse(readFileSync(path, 'utf-8'));
    if (!manifest.dependencies?.[name] || !manifest.peerDependencies?.[name]) return false;
    delete manifest.dependencies[name];
    writeFileSync(path, JSON.stringify(manifest));
    return true;
  });
}

let node: string;
let packages: string[];
let shipped: Registry;
let asPeer: Registry;
let broken: Registry;
const root = mkdtempSync(join(tmpdir(), 'consumer-install-test-'));
removeOnSignal(root);

beforeAll(async () => {
  node = await findNode();
  const tree = await installTree(mkdtempSync(join(root, 'tree-')));
  packages = sveltePackages(tree);
  shipped = await serveRegistry(tree, root);

  const copy = () => {
    const dir = mkdtempSync(join(root, 'tree-'));
    cpSync(join(tree.dir, 'node_modules', SCOPE), join(dir, 'node_modules', SCOPE), {
      recursive: true
    });
    return { ...tree, dir };
  };
  const peers = copy();
  expect(leaveThePeer(peers)).toEqual(['auth', 'blocks', 'docs', 'table']);
  asPeer = await serveRegistry(peers, root);

  const syntaxError = copy();
  appendFileSync(join(syntaxError.dir, 'node_modules', ACCORDION), '\n{#if}\n');
  broken = await serveRegistry(syntaxError, root);
}, TIMEOUT);

afterAll(() => {
  for (const registry of [shipped, asPeer, broken]) registry?.stop();
  rmSync(root, { recursive: true, force: true });
}, TIMEOUT);

const refused = (mode: string, name: string) =>
  expect.stringMatching(
    new RegExp(
      `^vite ${mode} → 500 .*Unknown file extension "\\.svelte".*node_modules/${SCOPE}${name}/`
    )
  );

describe.each(managers)('following a line with %s', (manager) => {
  it.concurrent(
    'serves the page as shipped, and answers 500 with i18n only as a peer',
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

describe('what a finding says', () => {
  it.concurrent(
    'misses every text of PAGES in a page that renders nothing',
    async () => {
      const unrendered = Object.fromEntries(
        Object.entries(PAGES).map(([short, page]) => [
          short,
          { ...page, markup: `{#if false}${page.markup}{/if}` }
        ])
      );
      const all = {
        dev: false,
        packages: [
          ...Object.keys(PAGES).map((short) => SCOPE + short),
          ...[`${SCOPE}shared-types`, 'shiki', '@shikijs/langs']
        ]
      };
      const missing = JSON.stringify(Object.values(PAGES).map((page) => page.text));
      expect(await follow(all, 'bun', shipped, node, unrendered)).toEqual([
        `vite dev → 200 without ${missing}`,
        `vite preview → 200 without ${missing}`
      ]);
    },
    TIMEOUT
  );

  it.concurrent(
    'names the file and the error when a component does not compile',
    async () => {
      const at = new RegExp(`node_modules/${ACCORDION}:\\d+:\\d+ Expected whitespace`);
      const [dev, build] = await follow(line('blocks'), 'bun', broken, node);
      // Answers 500 or crashes before it does, whichever Vite gets to first.
      expect(dev).toMatch(/^vite dev /);
      expect(dev).toMatch(at);
      expect(build).toMatch(/^vite build failed: /);
      expect(build).toMatch(at);
      expect(build).not.toContain(broken.work);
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
    const above = mkdtempSync(join(root, 'above-'));
    const project = join(above, 'work', 'project');
    mkdirSync(project, { recursive: true });
    expect(() => assertIsolated(project)).not.toThrow();
    mkdirSync(join(above, 'node_modules', '@urbicon-ui'), { recursive: true });
    expect(() => assertIsolated(project)).toThrow('is visible from');
  });

  it('refuses a node that is Bun', async () => {
    const bin = mkdtempSync(join(root, 'bin-'));
    symlinkSync(process.execPath, join(bin, 'node'));
    await expect(findNode(`${bin}:${process.env.PATH}`)).rejects.toThrow('without `--bun`');
  });
});
