#!/usr/bin/env bun
/**
 * consumer-install-check — does an app that follows a documented install line
 * serve a page? Asked of npm, Bun, Vite and Node, with the packed packages.
 *
 * vite-plugin-svelte has Vite compile the Svelte packages it reaches from the
 * app's package.json along `dependencies` (`crawlFrameworkPkgs` in vitefu); a
 * peer dependency is not followed. A Svelte package that is only a peer is
 * installed all the same, stays external on the server, and Node refuses its
 * `.svelte` files: a page that loads it answers 500, in `vite dev` and `vite
 * preview`, while `vite build` and `svelte-check` pass. Nothing inside the
 * workspace can show it: Vite compiles a linked package itself, whoever declares
 * it.
 *
 * So this gate is the consumer. It packs every package (`installTree`), offers
 * the tarballs on a local registry for the `@urbicon-ui` scope, and for every
 * install line found in a tracked `.md` or `.svelte` file, with npm and with
 * Bun: scaffolds sv's minimal SvelteKit template outside the workspace, runs
 * the line, writes a page that renders one component of every package the line
 * names, and requests it from `vite dev`, then from `vite build` + `vite
 * preview`. Both must answer 200 with the component's text in the HTML.
 *
 * What would make it pass for the wrong reason, and is refused or avoided:
 *
 *   - A project below a `node_modules/@urbicon-ui`: Node resolves upwards, so an
 *     undeclared package would be found there. `assertIsolated` throws.
 *   - Vite under Bun, which loads a `.svelte` file as an asset instead of
 *     refusing it: a page without translated components then answers 200. `bun
 *     --bun run`, and `bun run` where no Node is installed, put a `node` on the
 *     PATH that is Bun; `findNode` throws.
 *   - A page without translated components: `vite preview` serves it although
 *     `vite dev` answers 500. `PAGES` renders one that has translations.
 *   - A package manager cache keyed by name and version, which would serve the
 *     bytes of an earlier run. Every registry has caches of its own.
 *   - A package nobody documents. Each published package with a `svelte` peer
 *     needs a line that names it and an entry in `PAGES`, or the run fails.
 *
 * The app's toolchain is held at or below the versions this workspace has
 * installed, so a release of Svelte or Vite reaches this gate with the update
 * that brings it here and not on an unrelated PR. Transitive packages float, as
 * they do for a consumer.
 *
 * Run: `bun run consumer-install:check` (after `bun run build:packages` — it
 * packs `dist/`). Needs the network, `npm`, and a Node that SvelteKit accepts.
 * The run prints its own duration. Positive controls:
 * `bun test scripts/consumer-install-check.test.ts`.
 *
 * `sv` resolves through the hoisted workspace `node_modules`, as `vite` does for
 * `scripts/bundle-size.ts`.
 */
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { create } from 'sv';
import { installTree, type Tree } from './consumer-css-check';

const ROOT = resolve(import.meta.dir, '..');
const SCOPE = '@urbicon-ui/';
const START_TIMEOUT_MS = 60_000;

export type Page = { script: string; markup: string; text: string };

/**
 * What the test page renders per package: a component with translations where
 * the package has one, and `text` from what it renders. `text` must not occur in
 * a page that renders nothing: `vite dev` puts the package's CSS into the HTML,
 * comments included.
 */
export const PAGES: Record<string, Page> = {
  auth: {
    script: "import { LoginPage } from '@urbicon-ui/auth';",
    markup: '<LoginPage />',
    text: 'type="password"'
  },
  blocks: {
    script: "import { Pagination } from '@urbicon-ui/blocks';",
    markup: '<Pagination currentPage={2} totalPages={5} />',
    text: 'aria-label="Page navigation"'
  },
  docs: {
    script: "import { CodePanel } from '@urbicon-ui/docs';",
    markup: '<CodePanel code="let a = 1;" language="ts" />',
    text: 'Code example'
  },
  i18n: {
    script: "import { I18nProvider, T } from '@urbicon-ui/i18n';",
    markup: '<I18nProvider><T key="missing" fallback="Text from i18n" /></I18nProvider>',
    text: 'Text from i18n'
  },
  'sveltekit-utils': {
    script:
      "import { useUrlArrayParam } from '@urbicon-ui/sveltekit-utils';\n" +
      "  const [tags] = useUrlArrayParam('tag', { initial: [] });",
    markup: '<p>{tags().length} tags in the URL</p>',
    text: '0 tags in the URL'
  },
  table: {
    script: "import { Table } from '@urbicon-ui/table';",
    markup: '<Table items={[]} columns={[]} />',
    text: 'No data available'
  }
};

export type Manager = 'npm' | 'bun';

/** One install command, as documented, and every place that documents it. */
export type Line = { dev: boolean; packages: string[]; at: string[] };

export type Registry = {
  url: string;
  /** Holds the projects and the package managers' caches of this registry. */
  work: string;
  stop: () => void;
};

const running = new Set<Bun.Subprocess>();

/** Ctrl-C and a cancelled CI step skip every `finally`. */
export function removeOnSignal(dir: string): void {
  for (const [signal, code] of [
    ['SIGINT', 130],
    ['SIGTERM', 143]
  ] as const) {
    // Not `once`: `bun run` passes the terminal's signal on as a second one, and
    // without a listener that one ends the process in the middle of the removal.
    process.on(signal, () => {
      // Without an `await`, or a worker would start the next install meanwhile.
      for (const proc of running) proc.kill('SIGKILL');
      Bun.sleepSync(200);
      rmSync(dir, { recursive: true, force: true });
      process.exit(code);
    });
  }
}

function spawn(cmd: string[], cwd: string, env: Record<string, string | undefined>) {
  const proc = Bun.spawn(cmd, { cwd, env, stdout: 'pipe', stderr: 'pipe' });
  running.add(proc);
  proc.exited.then(() => running.delete(proc));
  return proc;
}

type Run = { code: number; output: string };

async function run(cmd: string[], cwd: string, env = process.env): Promise<Run> {
  const proc = spawn(cmd, cwd, env);
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited
  ]);
  return { code, output: stdout + stderr };
}

/** `blocks` for `@urbicon-ui/blocks` and `@urbicon-ui/blocks@~8.47.0`, `''` for any other name. */
function shortName(name: string): string {
  return name.startsWith(SCOPE) ? (name.slice(SCOPE.length).split('@')[0] as string) : '';
}

/** The published packages Vite has to compile: those with a `svelte` peer. */
export function sveltePackages(tree: Tree): string[] {
  return tree.installed.filter((short) => {
    const manifest = readManifest(join(tree.dir, 'node_modules', SCOPE + short));
    return 'svelte' in ((manifest.peerDependencies ?? {}) as Record<string, string>);
  });
}

function readManifest(dir: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8'));
}

/**
 * The install commands in `text` that name one of `packages`. A command starts
 * a line, a quote or a tag's content and ends with one, or at a `#` comment, so
 * neither the prose around a command nor a `<placeholder>` in it is read as a
 * package. One that installs `svelte` itself sets up a project of its own and is
 * no line for this app.
 */
export function installLines(text: string, packages: string[]): Omit<Line, 'at'>[] {
  const command =
    /(?<=^|[`'">])[ \t]*(?:bun add|npm (?:i|install))((?:[ \t]+[-@\w][-\w./@~^]*)+)[ \t]*(?=$|[#`'"]|<\/)/gm;
  return [...text.matchAll(command)].flatMap(([, args]) => {
    const words = (args as string).trim().split(/\s+/);
    const names = words.filter((word) => !word.startsWith('-'));
    if (names.includes('svelte')) return [];
    if (!names.some((name) => packages.includes(shortName(name)))) return [];
    return [
      { dev: words.some((word) => /^(-d|-D|--dev|--save-dev)$/.test(word)), packages: names }
    ];
  });
}

/** Every distinct install line in the tracked `.md` and `.svelte` files. */
export async function documentedLines(packages: string[]): Promise<Line[]> {
  const { output } = await run(['git', 'ls-files', '-z', '*.md', '*.svelte'], ROOT);
  const lines = new Map<string, Line>();
  for (const file of new Set(output.split('\0').filter(Boolean))) {
    const path = join(ROOT, file);
    // Listed but deleted in the working tree.
    if (!existsSync(path)) continue;
    for (const line of installLines(readFileSync(path, 'utf-8'), packages)) {
      const key = `${line.dev} ${line.packages.toSorted().join(' ')}`;
      const known = lines.get(key) ?? { ...line, at: [] };
      if (!known.at.includes(file)) known.at.push(file);
      lines.set(key, known);
    }
  }
  return [...lines.values()];
}

/**
 * The `@urbicon-ui` scope as an npm registry: one version per package, the
 * unpacked tarballs of `tree`. The rest of the install comes from npm. `at` is
 * where the projects go, and the caller's to remove.
 */
export async function serveRegistry(tree: Tree, at: string): Promise<Registry> {
  const packages = new Map<string, { manifest: Record<string, unknown>; tarball: Buffer }>();
  for (const short of tree.installed) {
    const dir = join(tree.dir, 'node_modules', SCOPE + short);
    const tarball = join(tree.dir, `${short}.tgz`);
    // COPYFILE_DISABLE: macOS' tar would add an `._` entry per extended attribute.
    const tar = await run(['tar', '-czf', tarball, '-C', dirname(dir), short], tree.dir, {
      ...process.env,
      COPYFILE_DISABLE: '1'
    });
    if (tar.code !== 0) throw new Error(`tar failed for ${short}\n${tar.output}`);
    packages.set(SCOPE + short, { manifest: readManifest(dir), tarball: readFileSync(tarball) });
  }
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname.slice(1));
      const file = path.endsWith('.tgz');
      const pkg = packages.get(file ? path.slice(0, -'.tgz'.length) : path);
      if (!pkg) return new Response(`${path} is not published here`, { status: 404 });
      if (file) return new Response(new Uint8Array(pkg.tarball));
      const version = pkg.manifest.version as string;
      const sha512 = new Bun.CryptoHasher('sha512').update(pkg.tarball).digest('base64');
      const dist = { tarball: `${server.url}${path}.tgz`, integrity: `sha512-${sha512}` };
      return Response.json({
        name: path,
        'dist-tags': { latest: version },
        versions: { [version]: { ...pkg.manifest, dist } }
      });
    }
  });
  const work = realpathSync(mkdtempSync(join(at, 'work-')));
  return { url: String(server.url), work, stop: () => server.stop(true) };
}

/** The `node` on the PATH, refused when it is Bun's stand-in. */
export async function findNode(path = process.env.PATH): Promise<string> {
  const node = Bun.which('node', { PATH: path });
  if (!node) throw new Error('no `node` on the PATH — this gate starts Vite under Node');
  const { output } = await run([node, '-p', 'process.versions.bun ?? ""'], ROOT);
  if (output.trim() !== '') {
    throw new Error(
      `${node} is Bun ${output.trim()} — install Node, and run this gate without \`--bun\``
    );
  }
  return node;
}

/** No `@urbicon-ui` package may be resolvable from above the projects. */
export function assertIsolated(dir: string): void {
  for (let at = dir; ; at = dirname(at)) {
    const scope = join(at, 'node_modules', SCOPE);
    if (existsSync(scope)) throw new Error(`${scope} is visible from ${dir}`);
    if (at === dirname(at)) return;
  }
}

/**
 * The caller's environment without what `bun run` and `bun test` add to it, and
 * with every cache and temporary file of the package managers below `work`, where
 * an interrupted install leaves nothing behind. `devdir` is node-gyp's:
 * npm builds `fsevents` on macOS and downloads Node's headers for it.
 */
function consumerEnv(registry: Registry, node: string): Record<string, string | undefined> {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(npm_|NODE_ENV$)/i.test(key))
  );
  return {
    ...env,
    PATH: `${dirname(node)}:${env.PATH}`,
    TMPDIR: registry.work,
    BUN_INSTALL_CACHE_DIR: join(registry.work, 'cache-bun'),
    npm_config_cache: join(registry.work, 'cache-npm'),
    npm_config_devdir: join(registry.work, 'cache-node-gyp')
  };
}

function scaffold(cwd: string, registry: Registry, pages: Page[]): void {
  create({ cwd, name: 'consumer', template: 'minimal', types: 'none' });
  const manifest = readManifest(cwd) as { devDependencies: Record<string, string> };
  for (const name of Object.keys(manifest.devDependencies)) {
    const here = join(ROOT, 'node_modules', name);
    if (existsSync(here)) manifest.devDependencies[name] = `<=${readManifest(here).version}`;
  }
  writeFileSync(join(cwd, 'package.json'), JSON.stringify(manifest, null, 2));
  writeFileSync(join(cwd, '.npmrc'), `${SCOPE.slice(0, -1)}:registry=${registry.url}\n`);
  writeFileSync(
    join(cwd, 'src/routes/+page.svelte'),
    `<script>\n  ${pages.map((page) => page.script).join('\n  ')}\n</script>\n\n` +
      `${pages.map((page) => page.markup).join('\n')}\n`
  );
}

/**
 * What a log says went wrong, without the path to the project: from the first
 * line that states an error up to the stack. For a component that does not
 * compile that is the message, the file and the code frame.
 */
function reason(log: string, cwd: string): string {
  const lines = log.split('\n').filter((line) => line.trim() !== '');
  const start = lines.findIndex((line) => /(^|\s)\w*error\b(?!\()/i.test(line));
  const told = start < 0 ? lines.slice(-1) : lines.slice(start, start + 12);
  const stack = told.findIndex((line) => /^\s+at /.test(line));
  const found = told.slice(0, stack < 0 ? undefined : stack).join('\n');
  return (found.trim() || 'no output').replaceAll(`${cwd}/`, '');
}

/** Start `vite dev` or `vite preview`, request `/` once, stop it. */
async function visit(
  mode: 'dev' | 'preview',
  cwd: string,
  node: string,
  env: Record<string, string | undefined>,
  texts: string[]
): Promise<string | undefined> {
  const vite = ['node_modules/vite/bin/vite.js', mode, '--host', '127.0.0.1', '--port', '0'];
  const proc = spawn([node, ...vite], cwd, env);
  let log = '';
  const { promise: started, resolve: start } = Promise.withResolvers<string | undefined>();
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) {
      log += Bun.stripANSI(decoder.decode(chunk, { stream: true }));
      const url = log.match(/Local:\s+(http:\S+)/)?.[1];
      if (url) start(url);
    }
  };
  const output = Promise.all([read(proc.stdout), read(proc.stderr)]).then(() => start(undefined));
  const timer = setTimeout(() => start(undefined), START_TIMEOUT_MS);
  try {
    const url = await started;
    if (!url) return `vite ${mode} did not start: ${reason(log, cwd)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(START_TIMEOUT_MS) });
    const html = await response.text();
    if (response.status !== 200) {
      // The answer and the log line are two streams; the log may be the later one.
      for (let i = 0; i < 20 && !/\berror\b/i.test(log); i++) await Bun.sleep(100);
      return `vite ${mode} → ${response.status} ${reason(log, cwd)}`;
    }
    const missing = texts.filter((text) => !html.includes(text));
    if (missing.length > 0) return `vite ${mode} → 200 without ${JSON.stringify(missing)}`;
  } catch (error) {
    // A server that crashed says why in its log, one that hangs says nothing.
    const crashed = proc.exited.then(() => output).then(() => true);
    const why = (await Promise.race([crashed, Bun.sleep(5000)])) ? reason(log, cwd) : error;
    return `vite ${mode} did not answer: ${why}`;
  } finally {
    clearTimeout(timer);
    proc.kill('SIGKILL');
    await output;
  }
}

/** Follow one line with one package manager. Returns what went wrong. */
export async function follow(
  line: Omit<Line, 'at'>,
  manager: Manager,
  registry: Registry,
  node: string,
  pages = PAGES
): Promise<string[]> {
  assertIsolated(registry.work);
  const shown = line.packages.flatMap((name) => pages[shortName(name)] ?? []);
  const cwd = mkdtempSync(join(registry.work, `${manager}-`));
  scaffold(cwd, registry, shown);
  const env = consumerEnv(registry, node);

  const add = manager === 'bun' ? [process.execPath, 'add'] : ['npm', 'install', '--no-audit'];
  const install = await run([...add, ...(line.dev ? ['-D'] : []), ...line.packages], cwd, env);
  if (install.code !== 0) return [`install failed: ${reason(install.output, cwd)}`];

  const texts = shown.map((page) => page.text);
  const dev = await visit('dev', cwd, node, env, texts);
  const build = await run([node, 'node_modules/vite/bin/vite.js', 'build'], cwd, env);
  const preview =
    build.code === 0
      ? await visit('preview', cwd, node, env, texts)
      : `vite build failed: ${reason(build.output, cwd)}`;
  return [dev, preview].filter((finding) => finding !== undefined);
}

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  gray: '\x1b[90m'
};

async function main(): Promise<number> {
  const t0 = performance.now();
  const node = await findNode();
  const root = mkdtempSync(join(tmpdir(), 'consumer-install-'));
  removeOnSignal(root);
  try {
    const tree = await installTree(mkdtempSync(join(root, 'tree-')));
    const registry = await serveRegistry(tree, root);
    const packages = sveltePackages(tree);
    const lines = await documentedLines(packages);
    const named = new Set(lines.flatMap((line) => line.packages.map(shortName)));
    let failed = 0;
    for (const short of packages) {
      const gap = !named.has(short)
        ? 'no documented install line names it'
        : !(short in PAGES)
          ? 'no entry in PAGES'
          : undefined;
      if (!gap) continue;
      failed += 1;
      console.log(`${c.red}✗${c.reset} ${c.bold}${SCOPE}${short}${c.reset} — ${gap}`);
    }
    if (failed > 0) return 1;

    const cases = lines.flatMap((line) =>
      (['npm', 'bun'] as const).map((manager) => ({ line, manager }))
    );
    const total = cases.length;
    const worker = async () => {
      for (let next = cases.shift(); next; next = cases.shift()) {
        const { line, manager } = next;
        const findings = await follow(line, manager, registry, node);
        const mark = findings.length === 0 ? `${c.green}✓` : `${c.red}✗`;
        const what = `${manager} · ${line.dev ? '-D ' : ''}${line.packages.join(' ')}`;
        console.log(
          `${mark}${c.reset} ${c.bold}${what}${c.reset} ${c.gray}← ${line.at.join(', ')}${c.reset}`
        );
        for (const finding of findings) console.log(`    ${finding.replaceAll('\n', '\n    ')}`);
        if (findings.length > 0) failed += 1;
      }
    };
    await Promise.all(
      Array.from({ length: Math.max(2, Math.floor(availableParallelism() / 2)) }, worker)
    );
    const seconds = `${c.gray}(${Math.round((performance.now() - t0) / 1000)} s)${c.reset}`;
    if (failed > 0) {
      console.error(
        `${c.red}${c.bold}consumer-install-check: ${failed} of ${total} documented installs serve no page${c.reset} ${seconds}`
      );
      return 1;
    }
    console.log(
      `${c.green}${c.bold}consumer-install-check: ${total} documented installs, each serves its page in dev and preview${c.reset} ${seconds}`
    );
    return 0;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (import.meta.main) process.exit(await main());
