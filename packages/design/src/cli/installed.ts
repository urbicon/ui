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

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, parse, resolve } from 'node:path';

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

function subdirectories(dir: string): string[] {
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
      .map((e) => join(dir, e.name));
  } catch {
    return [];
  }
}

/** The package dirs of the workspace `dir` is the root of; `[]` when it is none. */
function workspaceMembers(dir: string): string[] {
  const declared = readPackageJson(dir)?.workspaces;
  const patterns = Array.isArray(declared)
    ? declared
    : (declared as { packages?: unknown } | undefined)?.packages;
  if (!Array.isArray(patterns)) return [];
  return patterns
    .filter((pattern) => typeof pattern === 'string')
    .flatMap((pattern) =>
      pattern
        .split('/')
        .reduce<string[]>(
          (dirs, segment) =>
            segment.includes('*')
              ? dirs.flatMap(subdirectories)
              : dirs.map((parent) => join(parent, segment)),
          [dir]
        )
    );
}

/**
 * Every installed version of each of `packages`, for a call made in `cwd`: what an
 * import from there loads. Only when that finds none of them does a workspace root
 * answer for its members — Bun links a member's dependencies into that member alone,
 * so nothing is there to find at the root, where the CLI often runs.
 */
function installedVersions(packages: readonly string[], cwd: string): [string, string][] {
  const from = (dirs: string[]): [string, string][] => {
    const found = new Map<string, [string, string]>();
    for (const dir of dirs) {
      for (const pkg of packages) {
        const version = resolvedVersion(pkg, dir);
        if (version) found.set(`${pkg}@${version}`, [pkg, version]);
      }
    }
    return [...found.values()];
  };
  const here = from([cwd]);
  return here.length > 0 ? here : from(workspaceMembers(resolve(cwd)));
}

/**
 * One line when the installed library is not the version this CLI describes, with the
 * command that ends it; null when they match or nothing is installed. `packages` are
 * the ones the bundle documents: all of them release together, but a config or
 * tooling package under the same scope has a version of its own.
 *
 * The CLI moves to the library, not the reverse — that changes no app code. Only when
 * the installed packages disagree among themselves does no CLI version match, and
 * then everything goes to the newest.
 */
export function skewNote(
  packages: readonly string[],
  cliVersion: string,
  cwd: string = process.cwd()
): string | null {
  const installed = installedVersions(packages, cwd);
  const other = installed.filter(([, version]) => version !== cliVersion);
  if (other.length === 0) return null;

  const deps = readConsumerDependencies(cwd);
  const cli = deps?.has(FORWARDER) && !deps.has(DESIGN) ? FORWARDER : DESIGN;
  const versions = new Set(installed.map(([, version]) => version));
  const [newest = cliVersion] = [...versions, cliVersion].sort((a, b) =>
    b.localeCompare(a, 'en', { numeric: true })
  );
  const [only] = versions;
  const fix =
    versions.size === 1
      ? `bun add -d ${cli}@${only}`
      : `bun add ${[
          ...new Set(installed.filter(([, version]) => version !== newest).map(([pkg]) => pkg)),
          ...(cliVersion === newest ? [] : [cli])
        ]
          .map((pkg) => `${pkg}@${newest}`)
          .join(' ')}`;
  return (
    `⚠ This CLI describes version ${cliVersion}, but installed here: ` +
    `${other.map(([pkg, version]) => `${pkg} ${version}`).join(', ')}. ` +
    `Run \`${fix}\` to make them match.`
  );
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
