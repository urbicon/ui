/**
 * `urbicon validate [paths...]` — the deterministic design gate, and the entry
 * point a `PostToolUse` hook or CI step calls. Lints `.svelte` markup with the
 * `@urbicon-ui/design-engine` linter.
 *
 * Paths may be files, directories (recursively scanned for `.svelte` and stylesheets),
 * or `-` (stdin). A script is linted when it is named; a file the linter
 * has no reading of is refused, because "no issues" would claim a check that never
 * ran. Exit: 0 = clean / notes only, 1 = errors (or warnings under `--strict`),
 * 2 = unreadable input or nothing to lint.
 */

import type { Dirent, Stats } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import type { LintReport } from '@urbicon-ui/design-engine/linter';
import { lintDesign, lintProject, modeOfFile } from '@urbicon-ui/design-engine/linter';
import type { ValidationHistoryEntry } from '@urbicon-ui/design-engine/manifest';
import { serializeHistoryEntry } from '@urbicon-ui/design-engine/manifest';
import { boolFlag, type Flags, stringFlag } from '../args.js';
import { evaluateGate, parseCraftFloor } from '../gate.js';
import {
  appendHistory,
  exemptRulesFor,
  readExempts,
  readTokenOverrides,
  resolveHistoryPath,
  resolveManifestPath
} from '../manifest-io.js';
import { EXIT, formatProject, formatReport, printError } from '../output.js';
import { MAX_DEPTH, projectRoots, SKIP_DIRS, seededRampsUnder } from '../project-styles.js';
import { findShapeDecisionForRun } from '../shape-decision.js';

interface Unit {
  label: string;
  code: string;
  /** Absolute file path, for manifest `## Exempt` matching. Absent for stdin. */
  abs?: string;
}

/** Project-relative, forward-slashed label for a file, for stable report output. */
function label(abs: string): string {
  return relative(process.cwd(), abs).split(sep).join('/') || abs;
}

/** What a directory contributes: components, and stylesheets for the theme they set. */
const isLintable = (name: string): boolean =>
  name.endsWith('.svelte') || modeOfFile(name) === 'css';

async function collect(dir: string, depth = 0): Promise<string[]> {
  if (depth > MAX_DEPTH) return [];
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      files.push(...(await collect(join(dir, entry.name), depth + 1)));
    } else if (entry.isFile() && isLintable(entry.name)) {
      files.push(join(dir, entry.name));
    }
  }
  return files;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString('utf-8');
}

/**
 * The stdin unit, or null when there is nothing on it.
 *
 * Empty stdin used to lint as a clean empty file: `urbicon validate` with no path
 * in a non-interactive shell (a CI step, a harness that closes stdin) printed
 * "✓ no issues" and exited 0 — the gate passing on nothing at all, which is the
 * one failure mode a gate must not have. A caller that meant a path gets told so.
 */
async function stdinUnit(): Promise<Unit | null> {
  const code = await readStdin();
  if (code.trim() === '') {
    printError(
      'nothing to validate — stdin was empty. Pass a path (`urbicon validate src/`) or pipe markup (`cat Page.svelte | urbicon validate -`).'
    );
    return null;
  }
  return { label: '<stdin>', code };
}

/** Resolve positionals into lintable units, or null on an unreadable/absent input. */
async function gather(positionals: string[]): Promise<Unit[] | null> {
  if (positionals.length === 0 || (positionals.length === 1 && positionals[0] === '-')) {
    // An interactive shell has nothing piped in, so reading stdin would just hang
    // until the user works out they were supposed to type markup.
    if (positionals.length === 0 && process.stdin.isTTY) {
      printError(
        'validate needs something to lint — a path (`urbicon validate src/`) or piped markup (`cat Page.svelte | urbicon validate -`).'
      );
      return null;
    }
    const unit = await stdinUnit();
    return unit === null ? null : [unit];
  }
  const units: Unit[] = [];
  for (const p of positionals) {
    if (p === '-') {
      const unit = await stdinUnit();
      if (unit === null) return null;
      units.push(unit);
      continue;
    }
    const abs = resolve(p);
    let info: Stats;
    try {
      info = await stat(abs);
    } catch {
      printError(`cannot read "${p}"`);
      return null;
    }
    if (info.isDirectory()) {
      for (const file of await collect(abs)) {
        units.push({ label: label(file), code: await readFile(file, 'utf-8'), abs: file });
      }
    } else if (modeOfFile(abs) === null) {
      printError(
        `cannot lint "${p}" — validate reads .svelte, .svx, .md and .html markup, .css, .pcss and .postcss stylesheets, and .ts/.js modules. Leave the file out.`
      );
      return null;
    } else {
      units.push({ label: label(abs), code: await readFile(abs, 'utf-8'), abs });
    }
  }
  // A file named beside its directory is one file.
  return [...new Map(units.map((unit) => [unit.abs ?? unit.label, unit])).values()];
}

/** Reduce a run's reports to one history entry: summed counts, mean scores, now. */
function buildHistoryEntry(reports: LintReport[]): ValidationHistoryEntry {
  const files = reports.length;
  const sum = (pick: (r: LintReport) => number): number => reports.reduce((a, r) => a + pick(r), 0);
  const mean = (pick: (r: LintReport) => number): number =>
    files === 0 ? 100 : Math.round(sum(pick) / files);
  return {
    date: new Date().toISOString(),
    files,
    errors: sum((r) => r.counts.error),
    warnings: sum((r) => r.counts.warning),
    infos: sum((r) => r.counts.info),
    correctness: mean((r) => r.scores.correctness),
    craft: mean((r) => r.scores.craft)
  };
}

export async function runValidate(positionals: string[], flags: Flags): Promise<number> {
  const asJson = boolFlag(flags, 'json');
  const strict = boolFlag(flags, 'strict');
  const skipHeuristics = boolFlag(flags, 'skip-heuristics');
  const record = boolFlag(flags, 'record');

  // The craft axis is advisory by default and only gates when the caller
  // opts in with a floor (craft heuristics are FP-prone). A malformed floor is a
  // usage error, never a silently skipped gate.
  const craftFloor = parseCraftFloor(flags['craft-floor']);
  if (craftFloor === 'invalid') {
    printError('--craft-floor needs an integer between 0 and 100, e.g. --craft-floor 40');
    return EXIT.USAGE;
  }

  // Feed the linter the project's own token overrides from the manifest,
  // so a customised token set is not flagged as hallucinated. Best-effort: no
  // manifest ⇒ no overrides ⇒ identical to before.
  //
  // `token-hallucination` is an error, so this moves a real gate, not just a
  // warning: for a project with its own tokens, the manifest is what keeps
  // `validate` at exit 0. No other error rule is affected.
  const manifestPath = resolveManifestPath(stringFlag(flags, 'manifest'));
  const extraTokens = await readTokenOverrides(manifestPath);
  // Manifest-declared exemptions for deliberately off-system surfaces; matched per
  // file below. In-file `urbicon-ignore` pragmas are handled inside the engine.
  const exempts = await readExempts(manifestPath);

  const units = await gather(positionals);
  if (units === null) return EXIT.USAGE;
  if (units.length === 0) {
    printError('no .svelte files or stylesheets found to validate');
    return EXIT.USAGE;
  }

  // Project-level shape decision (a tier token retuned in a theme file). No linted
  // `.svelte` unit can see it, so it is scanned once per run — from the manifest's
  // directory (the project root by convention, which is what the hook and CI use)
  // *and* from any directory that was passed in, so validating a tree somewhere
  // else than the cwd finds that tree's stylesheets too.
  const shapeDecisionAt = skipHeuristics
    ? null
    : await findShapeDecisionForRun(positionals, manifestPath);
  const shapeDecided = shapeDecisionAt !== null;

  // A theme may keep its 500 stops in one file and further ones in another.
  const seededRamps = units.some(({ label: name }) => modeOfFile(name) === 'css')
    ? await seededRampsUnder(await projectRoots(positionals, manifestPath))
    : [];

  const files = units.map((unit) => ({
    filename: unit.label,
    code: unit.code,
    suppressRules: unit.abs ? exemptRulesFor(unit.abs, manifestPath, exempts) : undefined
  }));
  const reports: LintReport[] = files.map(({ code, filename, suppressRules }) =>
    lintDesign(code, {
      filename,
      skipHeuristics,
      extraTokens,
      shapeDecided,
      seededRamps,
      suppressRules
    })
  );
  // One file is no project: its habits show in its own notes, if anywhere.
  const markup = files.filter((f) => modeOfFile(f.filename) === 'markup');
  const project = skipHeuristics || markup.length < 2 ? null : lintProject(markup);

  const gate = evaluateGate(reports, { strict, craftFloor });
  const { totals, failed } = gate;

  // Append a drift data point when asked. A write failure is loud (stderr) but does
  // not change the gate verdict — observability must not fail a clean lint, nor
  // mask a failing one.
  if (record) {
    const line = serializeHistoryEntry(buildHistoryEntry(reports));
    try {
      await appendHistory(manifestPath, line);
    } catch (err) {
      printError(
        `failed to record history to ${resolveHistoryPath(manifestPath)}: ${(err as Error).message}`
      );
    }
  }

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          ok: !failed,
          strict,
          craftFloor,
          extraTokens,
          shapeDecisionAt: shapeDecisionAt && label(shapeDecisionAt),
          results: reports,
          project
        },
        null,
        2
      )
    );
    return failed ? EXIT.FAIL : EXIT.OK;
  }

  for (const report of reports) console.log(formatReport(report));
  if (reports.length > 1) {
    console.log(
      `\n${reports.length} file(s) · ${totals.error} error(s), ` +
        `${totals.warning} warning(s), ${totals.info} note(s)`
    );
  }
  const across = project && formatProject(project);
  if (across) console.log(`\n${across}`);
  if (extraTokens.length > 0) {
    console.log(
      `\n${extraTokens.length} project token override(s) applied from ${relative(process.cwd(), manifestPath).split(sep).join('/')}.`
    );
  }
  // Say which file switched the shape nudge off. A suppression nobody can see is
  // indistinguishable from a rule that stopped working — and one stray
  // `--radius-contain:` in any stylesheet is enough to trigger it.
  if (shapeDecisionAt !== null) {
    console.log(
      `\nShape decided at the tier in ${label(shapeDecisionAt)} — radius nudge answered.`
    );
  }
  if (gate.craftBreaches.length > 0) {
    console.log(`\n${gate.craftBreaches.length} file(s) below the craft floor (${craftFloor}):`);
    for (const b of gate.craftBreaches) console.log(`  · ${b.label} — craft ${b.craft}/100`);
  }
  if (failed) {
    const reason = gate.correctnessFailed
      ? strict
        ? 'errors or warnings present (--strict)'
        : 'fix the errors above'
      : 'craft floor not met';
    console.log(`\nFAIL — ${reason}.`);
  }
  return failed ? EXIT.FAIL : EXIT.OK;
}
