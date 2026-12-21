/**
 * `urbicon i18n <check> [dirs...]` — the filesystem front end over
 * `@urbicon-ui/i18n/audit`. Three checks (and `audit` = all):
 *
 *   parity     data-level translation audit (missing/empty/param/plural/…)
 *   unused     source-scan for defined keys no code references (+ used-but-undefined)
 *   hardcoded  literal UI copy in .svelte markup that bypassed i18n (advisory)
 *
 * Pure analysis lives in the i18n package; this command does the I/O it
 * structurally can't: glob sources, load locale bundles, then call
 * `auditTranslations` / `scanSources` + `findUnusedKeys` / `findHardcodedStrings`.
 *
 * Gate (exit 1): translation-parity ERRORS + used-but-undefined keys — the
 * correctness failures — and every source a check could not parse, which would
 * otherwise read as a clean file. Unused keys, hardcoded strings and parity
 * warnings are advisory (reported, gate only under `--strict`), mirroring
 * `validate`'s correctness-gates / craft-is-advisory split.
 *
 * A configured translations dir that loads no locale bundle fails any run that
 * needs bundles, and `parity` / `unused` are skipped then — why per check: the
 * comment above the bundle load in `runI18n`. A group without the
 * `--base-locale` bundle fails the same way. `hardcoded` needs no bundles.
 *
 * The bundle loader uses dynamic `import()`, so run it under Bun (or point at
 * compiled `.js` bundles) — Node cannot import a consumer's `.ts` translations.
 */

import type { Dirent } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { boolFlag, type Flags, stringFlag } from '../args.js';
import { EXIT, printError } from '../output.js';

type AuditModule = typeof import('@urbicon-ui/i18n/audit');
type Locale = import('@urbicon-ui/i18n/audit').Locale;
type ScanError = import('@urbicon-ui/i18n/audit').ScanSourcesResult['errors'][number];

const CHECKS = ['parity', 'unused', 'hardcoded', 'audit'] as const;
type Check = (typeof CHECKS)[number];
const isCheck = (value: string): value is Check => (CHECKS as readonly string[]).includes(value);

const SKIP_DIRS = new Set([
  'node_modules',
  '.svelte-kit',
  '.git',
  'dist',
  'build',
  '.next',
  '.turbo',
  'coverage',
  // Test-support code, not shippable UI — the same reason `*.test.*`/`*.spec.*` files are skipped
  // below. Fixture/harness components carry throwaway literal copy that would otherwise surface as
  // hardcoded-string findings.
  '__fixtures__'
]);
const MAX_DEPTH = 24;

interface I18nAuditConfig {
  sources: string[];
  /** Source files to leave out, as reported (relative to the cwd): exact, or a trailing `*`. */
  ignoreFiles?: string[];
  translations: string[];
  functionNames?: string[];
  dynamicKeys?: string[];
  ignoreKeys?: string[];
  ignoreStrings?: string[];
  baseLocale?: string;
  runtimeUsage?: string;
}

const DEFAULT_CONFIG: I18nAuditConfig = {
  sources: ['src'],
  translations: ['src/lib/translations']
};

function label(abs: string): string {
  return relative(process.cwd(), abs).split(sep).join('/') || abs;
}

/** Split a `--flag a,b,c` value into a trimmed list, or undefined when absent. */
function listFlag(flags: Flags, key: string): string[] | undefined {
  const raw = stringFlag(flags, key);
  if (raw === undefined) return undefined;
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}

/**
 * Resolve config: explicit `--config`, else `i18n.audit.json`, else defaults; flags win.
 * `file` is the config in use whether or not it exists: where an `ignoreFiles` entry goes.
 */
async function loadConfig(
  flags: Flags,
  sourceDirs: string[]
): Promise<{ config: I18nAuditConfig; file: string }> {
  let fileConfig: Partial<I18nAuditConfig> = {};
  const explicit = stringFlag(flags, 'config');
  const candidate = explicit ?? 'i18n.audit.json';
  try {
    fileConfig = JSON.parse(
      await readFile(resolve(candidate), 'utf-8')
    ) as Partial<I18nAuditConfig>;
  } catch (error) {
    // A missing default config is fine; an explicitly-requested one that fails is not.
    if (explicit) throw new Error(`cannot read config "${explicit}": ${(error as Error).message}`);
  }

  const merged: I18nAuditConfig = { ...DEFAULT_CONFIG, ...fileConfig };
  if (sourceDirs.length) merged.sources = sourceDirs;
  merged.functionNames = listFlag(flags, 'function-names') ?? merged.functionNames;
  merged.dynamicKeys = listFlag(flags, 'dynamic-keys') ?? merged.dynamicKeys;
  merged.ignoreKeys = listFlag(flags, 'ignore-keys') ?? merged.ignoreKeys;
  merged.ignoreStrings = listFlag(flags, 'ignore-strings') ?? merged.ignoreStrings;
  merged.baseLocale = stringFlag(flags, 'base-locale') ?? merged.baseLocale;
  merged.translations = listFlag(flags, 'translations') ?? merged.translations;
  merged.runtimeUsage = stringFlag(flags, 'runtime-usage') ?? merged.runtimeUsage;
  for (const key of ['sources', 'translations'] as const) {
    const list: unknown = merged[key];
    if (!Array.isArray(list) || list.some((entry) => typeof entry !== 'string')) {
      throw new Error(`"${key}" in ${candidate} must be a list of directories.`);
    }
  }
  const ignoreFiles: unknown = merged.ignoreFiles;
  if (
    ignoreFiles !== undefined &&
    (!Array.isArray(ignoreFiles) || ignoreFiles.some((entry) => typeof entry !== 'string'))
  ) {
    throw new Error(`"ignoreFiles" in ${candidate} must be a list of file paths.`);
  }
  // The flag cannot be empty (`listFlag` folds an empty value to the default),
  // so an empty list can only come from the config file. Loading zero dirs would
  // pass the bundle side as complete with nothing in it.
  if (merged.translations.length === 0) {
    throw new Error(
      `"translations" in ${candidate} is empty — name at least one locale-bundle dir.`
    );
  }
  return { config: merged, file: candidate };
}

/** Recursively collect files with one of `extensions` under `dir`, skipping junk. */
async function collectFiles(dir: string, extensions: string[], depth = 0): Promise<string[]> {
  if (depth > MAX_DEPTH) return [];
  let entries: Dirent[];
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      files.push(...(await collectFiles(full, extensions, depth + 1)));
    } else if (
      entry.isFile() &&
      extensions.some((ext) => entry.name.endsWith(ext)) &&
      !/\.(test|spec)\.|\.d\.ts$/.test(entry.name)
    ) {
      files.push(full);
    }
  }
  return files;
}

interface IgnoredFiles {
  /** Per source dir, the files left to scan. */
  kept: string[][];
  /** The files `ignoreFiles` left out, as printed. */
  ignored: string[];
  /** The entries that matched no collected file. */
  stale: string[];
}

/**
 * Apply `ignoreFiles` to the collected files, matched as printed. Each entry is
 * matched on its own so one that matched nothing can be reported: unreported, it
 * would leave out a file added at that path later.
 */
function applyIgnoreFiles(
  audit: AuditModule,
  entries: string[] | undefined,
  perDir: string[][]
): IgnoredFiles {
  const matchers = [...new Set(entries)].map((entry) => ({
    entry,
    matches: audit.makeGlobMatcher([entry])
  }));
  const used = new Set<string>();
  const ignored = new Set<string>();
  const kept = perDir.map((files) =>
    files.filter((file) => {
      const name = label(file);
      const hits = matchers.filter(({ matches }) => matches(name));
      for (const { entry } of hits) used.add(entry);
      if (hits.length) ignored.add(name);
      return hits.length === 0;
    })
  );
  return {
    kept,
    ignored: [...ignored].sort(),
    stale: matchers.map(({ entry }) => entry).filter((entry) => !used.has(entry))
  };
}

interface BundleGroup {
  name: string;
  bundles: Record<string, Record<string, unknown>>;
}

const BUNDLE_EXT = /\.(ts|js|mjs)$/;

/**
 * Load each translations dir's locale modules into `{ locale: bundle }` via
 * dynamic import. Admits .ts/.js/.mjs (the .js path is the documented Node escape
 * hatch); only files whose stem is a supported locale are loaded, so an `index.ts`
 * barrel or a helper is ignored rather than imported as a phantom locale. A dir
 * that yields no locale bundle is an error, not a silent pass, and clears
 * `complete`: the defined-key side then has a hole where that dir should be.
 */
async function loadBundleGroups(
  dirs: string[],
  isSupportedLocale: (locale: string) => boolean
): Promise<{ groups: BundleGroup[]; errors: string[]; complete: boolean }> {
  const groups: BundleGroup[] = [];
  const errors: string[] = [];
  let complete = true;
  for (const dir of dirs) {
    const abs = resolve(dir);
    let candidates: string[];
    try {
      const info = await stat(abs);
      candidates = info.isDirectory()
        ? (await readdir(abs))
            .filter((f) => BUNDLE_EXT.test(f) && !f.endsWith('.d.ts'))
            .map((f) => join(abs, f))
        : [abs];
    } catch {
      errors.push(`translations path not found: ${label(abs)}`);
      complete = false;
      continue;
    }
    const bundles: Record<string, Record<string, unknown>> = {};
    let localeFiles = 0;
    for (const file of candidates) {
      const locale = basename(file).replace(BUNDLE_EXT, '');
      if (!isSupportedLocale(locale)) continue; // barrels / helpers are not locales
      localeFiles++;
      if (bundles[locale]) {
        errors.push(`duplicate locale "${locale}" in ${label(abs)} — ${label(file)} ignored`);
        continue;
      }
      try {
        const mod = (await import(pathToFileURL(file).href)) as { default?: unknown };
        if (mod.default && typeof mod.default === 'object') {
          bundles[locale] = mod.default as Record<string, unknown>;
        } else {
          errors.push(`bundle ${label(file)} has no object default export`);
        }
      } catch (error) {
        errors.push(`cannot load bundle ${label(file)}: ${(error as Error).message}`);
      }
    }
    if (Object.keys(bundles).length) {
      groups.push({ name: label(abs), bundles });
    } else {
      // Locale files that all failed to load already have their own error each.
      if (localeFiles === 0) errors.push(`no locale bundles (en/de/…) in: ${label(abs)}`);
      complete = false;
    }
  }
  return { groups, errors, complete };
}

/**
 * One report line per failure. Svelte's messages end in a `\n<docs url>` line,
 * kept inline here. A `.svelte` file is built by the same svelte/compiler, so its
 * rejection is the file's; a script source it rejects may be valid TypeScript the
 * parser does not read, so that line says whose parser failed and which config
 * leaves the file out.
 */
function parseFailure({ file, line, message }: ScanError, configFile: string): string {
  const [first, ...rest] = message.split('\n');
  const text = rest.length ? `${first} (${rest.join(' ').trim()})` : first;
  const where = `${file}${line === undefined ? '' : `:${line}`}`;
  if (file.endsWith('.svelte')) return `  ✗ could not parse ${where}: ${text}`;
  const hatch = `if the file is valid TypeScript or JavaScript, leave it out with "ignoreFiles" in ${configFile}`;
  return `  ✗ the scanner's parser rejected ${where}: ${text}; ${hatch}`;
}

interface Outcome {
  /** Lines for the human report. */
  lines: string[];
  /** Gate-failing items (correctness). */
  errors: number;
  /** Advisory items (cleanup / heuristics). */
  warnings: number;
  /** Structured payload for `--json`. */
  json: Record<string, unknown>;
}

function runParity(audit: AuditModule, config: I18nAuditConfig, groups: BundleGroup[]): Outcome {
  const lines: string[] = [];
  let errors = 0;
  let warnings = 0;
  const allFindings: unknown[] = [];
  for (const group of groups) {
    const report = audit.auditTranslations(group.name, group.bundles, {
      baseLocale: config.baseLocale as Locale | undefined,
      ignoreKeys: config.ignoreKeys
    });
    errors += report.errors.length;
    warnings += report.warnings.length;
    allFindings.push(...report.findings);
    for (const finding of report.findings) {
      const icon = finding.severity === 'error' ? '✗' : '!';
      lines.push(`  ${icon} [${finding.code}] ${finding.locale} — ${finding.detail}`);
    }
  }
  return { lines, errors, warnings, json: { findings: allFindings } };
}

/**
 * The keys observed at runtime (`--runtime-usage`). Explicitly requested, so an
 * unreadable or wrongly-shaped file is a usage error rather than a silent
 * downgrade: without those keys every runtime-only key reports as unused, and the
 * report reads exactly like a clean one that happens to have findings.
 */
async function readRuntimeUsage(path: string): Promise<string[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(resolve(path), 'utf-8'));
  } catch (error) {
    throw new Error(`cannot read --runtime-usage "${path}": ${(error as Error).message}`);
  }
  if (!Array.isArray(parsed) || parsed.some((key) => typeof key !== 'string')) {
    throw new Error(`--runtime-usage "${path}" must be a JSON array of key strings.`);
  }
  return parsed as string[];
}

async function runUnused(
  audit: AuditModule,
  config: I18nAuditConfig,
  groups: BundleGroup[],
  sources: { file: string; code: string }[],
  runtimeUsedKeys: string[] | undefined,
  configFile: string
): Promise<Outcome> {
  const defined = new Set<string>();
  for (const group of groups) {
    // The same base `parity` diffs against: the defined-key set is the base's.
    // `runI18n` has already failed a group that lacks a named base.
    const base = config.baseLocale
      ? group.bundles[config.baseLocale]
      : (group.bundles.en ?? Object.values(group.bundles)[0]);
    if (base) for (const key of audit.collectDeepKeys(base)) defined.add(key);
  }

  const { scan, errors: scanErrors } = await audit.scanSources(sources, {
    functionNames: config.functionNames
  });
  const report = audit.findUnusedKeys(defined, scan, {
    dynamicKeys: config.dynamicKeys,
    ignoreKeys: config.ignoreKeys,
    runtimeUsedKeys
  });

  const lines = scanErrors.map((failure) => parseFailure(failure, configFile));
  for (const finding of report.usedButUndefined) {
    lines.push(
      `  ✗ used but undefined: ${finding.key} (${finding.sites[0]?.file}:${finding.sites[0]?.line})`
    );
  }
  for (const finding of report.unused) {
    lines.push(`  ! unused (${finding.tier}): ${finding.key}`);
  }
  // Errors gate; unused keys are advisory cleanup.
  return {
    lines,
    errors: report.usedButUndefined.length + scanErrors.length,
    warnings: report.unused.length,
    json: {
      unused: report.unused,
      usedButUndefined: report.usedButUndefined,
      dynamicPrefixCoverage: report.dynamicPrefixCoverage,
      opaqueSiteCount: report.opaqueSiteCount,
      scanErrors
    }
  };
}

async function runHardcoded(
  audit: AuditModule,
  config: I18nAuditConfig,
  sources: { file: string; code: string }[],
  configFile: string
): Promise<Outcome> {
  const lines: string[] = [];
  const all: unknown[] = [];
  const scanErrors: ScanError[] = [];
  let warnings = 0;
  for (const source of sources) {
    if (!source.file.endsWith('.svelte')) continue;
    try {
      const findings = await audit.findHardcodedStrings(source.code, source.file, {
        ignoreStrings: config.ignoreStrings
      });
      warnings += findings.length;
      all.push(...findings);
      for (const f of findings) {
        const where = f.kind === 'attribute' ? `@${f.attribute}` : 'text';
        lines.push(`  ! hardcoded ${where}: "${f.text}" (${f.file}:${f.line})`);
      }
    } catch (error) {
      // A svelte/compiler CompileError names its line in `start.line`.
      const line = (error as { start?: { line?: number } }).start?.line;
      const failure = { file: source.file, line, message: (error as Error).message };
      scanErrors.push(failure);
      lines.push(parseFailure(failure, configFile));
    }
  }
  return { lines, errors: scanErrors.length, warnings, json: { findings: all, scanErrors } };
}

/** Whether `path` is a directory (the only thing a source positional may be). */
async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(resolve(path))).isDirectory();
  } catch {
    return false;
  }
}

export async function runI18n(positionals: string[], flags: Flags): Promise<number> {
  const first = positionals[0];
  const check: Check = first && isCheck(first) ? first : 'audit';
  const dirArgs = (first && isCheck(first) ? positionals.slice(1) : positionals).filter(Boolean);
  const asJson = boolFlag(flags, 'json');
  const strict = boolFlag(flags, 'strict');

  // Anything that is not a check name is taken as a source directory — so a
  // mistyped check used to run the whole audit over a path that does not exist,
  // report every defined key as unused, and exit 0 (measured: `urbicon i18n
  // prity`). A source dir that is not there is the same silent wrong answer, so
  // both are a usage error.
  for (const [index, dir] of dirArgs.entries()) {
    if (await isDirectory(dir)) continue;
    printError(
      index === 0 && dir === first
        ? `unknown check "${dir}" — expected ${CHECKS.join(' | ')}, and there is no directory "${dir}" to scan either.`
        : `cannot read source directory "${dir}".`
    );
    return EXIT.USAGE;
  }

  let audit: AuditModule;
  try {
    audit = (await import('@urbicon-ui/i18n/audit')) as AuditModule;
  } catch (error) {
    printError(
      `cannot load @urbicon-ui/i18n/audit — is @urbicon-ui/i18n installed? (${(error as Error).message})`
    );
    return EXIT.FAIL;
  }

  let config: I18nAuditConfig;
  let configFile: string;
  try {
    const loaded = await loadConfig(flags, dirArgs);
    config = loaded.config;
    configFile = label(resolve(loaded.file));
  } catch (error) {
    printError((error as Error).message);
    return EXIT.USAGE;
  }

  const wantsParity = check === 'parity' || check === 'audit';
  const wantsUnused = check === 'unused' || check === 'audit';
  const wantsHardcoded = check === 'hardcoded' || check === 'audit';

  let runtimeUsedKeys: string[] | undefined;
  if (wantsUnused && config.runtimeUsage) {
    try {
      runtimeUsedKeys = await readRuntimeUsage(config.runtimeUsage);
    } catch (error) {
      printError((error as Error).message);
      return EXIT.USAGE;
    }
  }

  // Sources are needed for unused + hardcoded; load once. Every source dir must
  // yield a file: one that yields none — missing, empty, holding only files the
  // walk skips, or only files `ignoreFiles` leaves out — reports every key used
  // from it as unused and exits 0. `parity` reads no sources.
  let sources: { file: string; code: string }[] = [];
  let ignore: IgnoredFiles | undefined;
  if (wantsUnused || wantsHardcoded) {
    if (config.sources.length === 0) {
      printError('"sources" is empty — name at least one source directory to scan.');
      return EXIT.USAGE;
    }
    const found = await Promise.all(
      config.sources.map((dir) => collectFiles(resolve(dir), ['.ts', '.js', '.svelte']))
    );
    ignore = applyIgnoreFiles(audit, config.ignoreFiles, found);
    const hole = ignore.kept.findIndex((files) => files.length === 0);
    if (hole !== -1) {
      const dir = resolve(config.sources[hole] ?? '');
      const left = found[hole]?.length ?? 0;
      printError(
        left > 0
          ? `no source file to scan under "${dir}": "ignoreFiles" in ${configFile} leaves out all ${left} file(s) in it.`
          : (await isDirectory(dir))
            ? `no source file to scan under "${dir}".`
            : `cannot read source directory "${dir}".`
      );
      return EXIT.USAGE;
    }
    sources = await Promise.all(
      ignore.kept
        .flat()
        .map(async (file) => ({ file: label(file), code: await readFile(file, 'utf-8') }))
    );
  }

  // Bundles are needed for parity + unused, and a configured dir that loaded
  // nothing skips both, for different reasons. `unused` compares the keys used
  // in the sources against the defined side, so a hole there reports every key
  // used from it as undefined. `parity` compares locales within each loaded
  // group and reads no sources, but over zero groups it prints a clean section
  // beside the error, and over the groups that did load it presents a partial
  // result as a full one. `hardcoded` reads no bundles.
  let groups: BundleGroup[] = [];
  let bundleErrors: string[] = [];
  let bundlesComplete = true;
  if (wantsParity || wantsUnused) {
    const loaded = await loadBundleGroups(config.translations, audit.isLocaleSupported);
    groups = loaded.groups;
    bundleErrors = loaded.errors;
    bundlesComplete = loaded.complete;
    // A group without the named base has no side to diff against and no defined
    // keys — a hole of the same kind as a dir that loaded nothing.
    for (const group of groups) {
      if (!config.baseLocale || group.bundles[config.baseLocale]) continue;
      bundleErrors.push(`no "${config.baseLocale}" bundle (the base locale) in ${group.name}`);
      bundlesComplete = false;
    }
  }

  const sections: Record<string, Outcome> = {};
  const skipped: string[] = [];
  if (wantsParity) {
    if (bundlesComplete) sections.parity = runParity(audit, config, groups);
    else skipped.push('parity');
  }
  if (wantsUnused) {
    if (bundlesComplete)
      sections.unused = await runUnused(
        audit,
        config,
        groups,
        sources,
        runtimeUsedKeys,
        configFile
      );
    else skipped.push('unused');
  }
  if (wantsHardcoded) sections.hardcoded = await runHardcoded(audit, config, sources, configFile);

  const totalErrors = Object.values(sections).reduce((sum, s) => sum + s.errors, 0);
  const totalWarnings = Object.values(sections).reduce((sum, s) => sum + s.warnings, 0);
  // Every bundle error fails the run — a dir that loaded nothing as much as a
  // duplicate or unloadable locale file inside one that did: either way the
  // comparison covered less than the config asked for, never a silent "all clean".
  const bundleFailed = bundleErrors.length > 0;
  const failed = totalErrors > 0 || bundleFailed || (strict && totalWarnings > 0);

  if (asJson) {
    console.log(
      JSON.stringify(
        {
          ok: !failed,
          check,
          strict,
          bundleErrors,
          ignoredFiles: ignore?.ignored ?? [],
          staleIgnoreFiles: ignore?.stale ?? [],
          ...Object.fromEntries(Object.entries(sections).map(([k, v]) => [k, v.json]))
        },
        null,
        2
      )
    );
    return failed ? EXIT.FAIL : EXIT.OK;
  }

  // A skipped check says so; a missing section would read as one that ran clean.
  for (const name of skipped) {
    console.log(`\n${name}: not run — see the bundle error above`);
  }
  for (const [name, section] of Object.entries(sections)) {
    console.log(`\n${name}:`);
    if (section.lines.length === 0) console.log('  ✓ no findings');
    else for (const line of section.lines) console.log(line);
  }
  // A file left out is as visible as a finding: unlisted, its keys would be
  // missing from a report that reads clean.
  const shownIgnore = config.ignoreFiles?.length ? ignore : undefined;
  if (shownIgnore) {
    console.log('\nignoreFiles:');
    for (const file of shownIgnore.ignored) console.log(`  ≋ ${file}`);
    for (const entry of shownIgnore.stale) console.log(`  ≋ "${entry}" — matched nothing (stale?)`);
  }
  // The error line goes last so the summary that counts it is adjacent.
  for (const error of bundleErrors) printError(error);
  const ignoreNote = shownIgnore ? `, ${shownIgnore.ignored.length} file(s) ignored` : '';
  const bundleNote = bundleErrors.length ? `, ${bundleErrors.length} bundle error(s)` : '';
  console.log(
    `\n${totalErrors} error(s), ${totalWarnings} advisory finding(s)${ignoreNote}${bundleNote}${strict ? ' (--strict: advisory gates)' : ''}.`
  );
  if (failed) console.log('FAIL.');
  return failed ? EXIT.FAIL : EXIT.OK;
}
