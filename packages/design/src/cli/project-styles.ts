/**
 * The stylesheets of a project, for what a linted file cannot say about itself: a
 * radius tier decided in the theme, a colour ramp whose 500 stop is set elsewhere.
 */

import type { Dirent } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { seededRamps } from '@urbicon-ui/design-engine/linter';

/**
 * Directories never worth walking — for a project stylesheet here, and for the
 * collection in `validate.ts`, which shares this list. Narrowing it for one purpose
 * silently changes the other: the linted file set.
 */
export const SKIP_DIRS: ReadonlySet<string> = new Set([
  'node_modules',
  '.svelte-kit',
  '.git',
  'dist',
  'build',
  '.next',
  '.turbo',
  'coverage'
]);

export const MAX_DEPTH = 24;

const STYLESHEET = /\.(?:css|pcss|postcss|scss|sass|less)$/;

/**
 * Every stylesheet under `root`, a directory's own files before the ones below it.
 * Read tolerant: what cannot be read is left out.
 *
 * A symlinked stylesheet counts, a symlinked directory does not: that keeps the walk
 * free of cycles.
 */
export async function* stylesheets(
  root: string,
  depth = 0
): AsyncGenerator<{ path: string; css: string }> {
  if (depth > MAX_DEPTH) return;
  let entries: Dirent[];
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!(entry.isFile() || entry.isSymbolicLink()) || !STYLESHEET.test(entry.name)) continue;
    const path = join(root, entry.name);
    let css: string;
    try {
      css = await readFile(path, 'utf-8');
    } catch {
      continue;
    }
    yield { path, css };
  }
  for (const entry of entries) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
    yield* stylesheets(join(root, entry.name), depth + 1);
  }
}

/**
 * The roots worth scanning for one run: the manifest's directory (the project root by
 * convention — what the hook and CI use) plus every directory the caller passed, so
 * validating a tree elsewhere than the cwd finds that tree's stylesheets too.
 */
export async function projectRoots(
  positionals: readonly string[],
  manifestPath: string
): Promise<string[]> {
  const roots = new Set<string>([dirname(manifestPath)]);
  for (const p of positionals) {
    if (p === '-') continue;
    const abs = resolve(p);
    try {
      if ((await stat(abs)).isDirectory()) roots.add(abs);
    } catch {
      // Unreadable path: the caller's own gather step reports it.
    }
  }
  return [...roots];
}

/** The colour ramps whose 500 stop some stylesheet under these roots sets. */
export async function seededRampsUnder(roots: readonly string[]): Promise<string[]> {
  const ramps = new Set<string>();
  for (const root of roots) {
    for await (const { css } of stylesheets(root)) {
      for (const ramp of seededRamps(css)) ramps.add(ramp);
    }
  }
  return [...ramps];
}
