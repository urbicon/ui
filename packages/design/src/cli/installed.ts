/**
 * Consumer-dependency awareness for `find` / `get-component`. The catalog is the
 * union of every `@urbicon-ui/*` package (blocks, table, auth, …), but a given
 * project installs only some of them — so a match like `Table` (from
 * `@urbicon-ui/table`) can be a dead end when only `blocks` is installed. These
 * helpers read the consumer's declared dependencies so the commands can mark an
 * entry's origin package and whether it is actually importable here.
 *
 * This works because the CLI runs inside the project, beside the consumer's
 * `package.json`.
 *
 * `skewNote` asks a second question, of `node_modules` instead: which version is
 * installed. The declared range cannot answer it — `^8.40.0` admits most of a major.
 */

// `globSync` through the default export: Node has it since 22, and as a named import
// it would keep every command from starting on an older one, not only this check.
import fs, { readFileSync } from 'node:fs';
import { basename, dirname, join, parse, relative, resolve } from 'node:path';

const BLOCKS = '@urbicon-ui/blocks';
const DESIGN = '@urbicon-ui/design';
/** The unscoped bin package: it depends on `DESIGN` at its own version. */
const FORWARDER = 'urbicon';

const DEP_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies'
] as const;

type PackageJson = Record<string, unknown>;

/** `dir/package.json`, or null when there is none to read. */
function readPackageJson(dir: string): PackageJson | null {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as PackageJson;
  } catch {
    return null;
  }
}

/** `cwd` and every directory above it, nearest first — the order Node resolves in. */
function* upwards(cwd: string): Generator<string> {
  let dir = resolve(cwd);
  const { root } = parse(dir);
  for (;;) {
    yield dir;
    if (dir === root) return;
    dir = dirname(dir);
  }
}

/**
 * Walk up from `cwd` to the nearest `package.json` and collect every declared
 * dependency name. Returns `null` when none is found (no consumer context — e.g.
 * run from a scratch directory), which callers treat as "can't tell" rather than
 * "nothing installed".
 */
export function readConsumerDependencies(cwd: string = process.cwd()): Set<string> | null {
  for (const dir of upwards(cwd)) {
    const pkg = readPackageJson(dir);
    if (!pkg) continue; // Not in this dir (or unreadable) — keep walking up.
    const names = new Set<string>();
    for (const field of DEP_FIELDS) {
      const deps = pkg[field];
      if (deps && typeof deps === 'object') {
        for (const name of Object.keys(deps as Record<string, unknown>)) names.add(name);
      }
    }
    return names;
  }
  return null;
}

/** The version of `pkg` an import from `dir` loads, or null when none is installed for it. */
function resolvedVersion(pkg: string, dir: string): string | null {
  for (const at of upwards(dir)) {
    const version = readPackageJson(join(at, 'node_modules', pkg))?.version;
    if (typeof version === 'string') return version;
  }
  return null;
}

/**
 * The package dirs of the workspace `dir` is the root of; `[]` when it is none. Reads
 * `workspaces` as npm and Bun do: a `!pattern` takes back what those before it matched.
 */
function workspaceMembers(dir: string): string[] {
  const declared = readPackageJson(dir)?.workspaces;
  const patterns = Array.isArray(declared)
    ? declared
    : (declared as { packages?: unknown } | undefined)?.packages;
  if (!Array.isArray(patterns)) return [];

  const members = new Set<string>();
  for (const pattern of patterns) {
    if (typeof pattern !== 'string') continue;
    const excluded = pattern.startsWith('!');
    // A glob matches a symlink but not what is behind it, so this asks for the
    // directories and not for their `package.json`.
    for (const match of fs.globSync(excluded ? pattern.slice(1) : pattern, {
      cwd: dir,
      exclude: (path) => basename(path) === 'node_modules'
    })) {
      const member = resolve(dir, match);
      if (excluded) members.delete(member);
      else if (readPackageJson(member)) members.add(member);
    }
  }
  // The order of a glob is the file system's.
  return [...members].sort();
}

interface Installed {
  pkg: string;
  version: string;
  /** The workspace members that load it, relative to the root; empty when `cwd` itself does. */
  members: string[];
}

/**
 * Every installed version of each of `packages`, for a call made in `cwd`: what an
 * import from there loads. Only when that finds none of them does a workspace root
 * answer for its members — Bun links a member's dependencies into that member alone,
 * so nothing is there to find at the root, where the CLI often runs.
 */
function installedVersions(packages: readonly string[], cwd: string): Installed[] {
  const here = packages.flatMap((pkg) => {
    const version = resolvedVersion(pkg, cwd);
    return version ? [{ pkg, version, members: [] }] : [];
  });
  if (here.length > 0) return here;

  const root = resolve(cwd);
  const found = new Map<string, Installed>();
  for (const dir of workspaceMembers(root)) {
    for (const pkg of packages) {
      const version = resolvedVersion(pkg, dir);
      if (!version) continue;
      const entry = found.get(`${pkg}@${version}`) ?? { pkg, version, members: [] };
      entry.members.push(relative(root, dir));
      found.set(`${pkg}@${version}`, entry);
    }
  }
  return [...found.values()];
}

/**
 * One line when the installed library is not the version this CLI describes; null when
 * they match or nothing is installed. `packages` are the ones the bundle documents: all
 * of them release together, but a config or tooling package under the same scope has a
 * version of its own.
 *
 * The CLI moves to the library, not the reverse — that changes no app code. So the line
 * names a command only when the installed packages agree on a version to move to. When
 * they do not, it says where each version is: which one is right, and how far a member
 * may move, is the project's call.
 */
export function skewNote(
  packages: readonly string[],
  cliVersion: string,
  cwd: string = process.cwd()
): string | null {
  const installed = installedVersions(packages, cwd);
  if (installed.every(({ version }) => version === cliVersion)) return null;

  const [agreed, ...others] = new Set(installed.map((found) => found.version));
  const apart = others.length > 0;
  const list = installed.map(
    ({ pkg, version, members }) =>
      `${pkg} ${version}${apart && members.length > 0 ? ` (${members.join(', ')})` : ''}`
  );

  const deps = readConsumerDependencies(cwd);
  const cli = deps?.has(FORWARDER) && !deps.has(DESIGN) ? FORWARDER : DESIGN;
  let advice: string;
  if (apart) {
    advice = 'Bring these to one version first, then the CLI to the same one.';
  } else if (resolvedVersion(cli, cwd) === agreed) {
    advice = `The project has the CLI for ${agreed}, but another copy is running: use \`bunx urbicon\`.`;
  } else {
    advice = `Run \`bun add -d ${cli}@${agreed}\` to make them match.`;
  }
  return `⚠ This CLI describes version ${cliVersion}, but installed here: ${list.join(', ')}. ${advice}`;
}

/**
 * The command that adds `pkg` to an app with these dependencies. It names blocks
 * when the app does not: every other package with components has it as a peer
 * only, and the page answers 500 when the app's `package.json` does not name it.
 */
export function installCommand(pkg: string, deps: Set<string> | null): string {
  const names = new Set([pkg]);
  if (!deps?.has(BLOCKS)) names.add(BLOCKS);
  return `bun add ${[...names].join(' ')}`;
}

export type InstallState = 'installed' | 'missing' | 'unknown';

/**
 * Whether `pkg` is present in the consumer's dependency set. Returns `'unknown'`
 * — never `'missing'` — when we lack a reliable signal: no `package.json`, or one
 * that declares no `@urbicon-ui/*` package at all (so we're probably outside a real
 * consumer, e.g. a `bunx`-from-scratch run). This keeps us from stamping a
 * misleading "not installed" on every entry.
 */
export function installStateFor(pkg: string, deps: Set<string> | null): InstallState {
  if (!deps) return 'unknown';
  let hasUrbiconContext = false;
  for (const d of deps) {
    if (d.startsWith('@urbicon-ui/')) {
      hasUrbiconContext = true;
      break;
    }
  }
  if (!hasUrbiconContext) return 'unknown';
  return deps.has(pkg) ? 'installed' : 'missing';
}
