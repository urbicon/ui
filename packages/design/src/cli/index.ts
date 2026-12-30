#!/usr/bin/env node
/**
 * `urbicon` — the version-pinned design CLI for projects built with Urbicon UI.
 *
 * One engine (`@urbicon-ui/design-engine`), reached through this CLI — directly,
 * from an editor hook, or from CI. The knowledge is that of this CLI's own version,
 * and the filesystem operations (the manifest) run where the project lives.
 * What each command serves: `docs/AI-NATIVE-DX.md` § The `urbicon` CLI.
 *
 * Bundled to `dist/cli.js` (Node-runnable, shebang preserved) so consumers need
 * no Bun. In the monorepo, run the TypeScript source directly via `bun run`.
 */

import { parseArgs } from './args.js';
import { applyFlagAliases, checkFlags, checkPositionals, GLOBAL_FLAGS } from './command-flags.js';
import { runContext } from './commands/context.js';
import { runCssReference } from './commands/css-reference.js';
import { runFind } from './commands/find.js';
import { runGetComponent } from './commands/get-component.js';
import { runGuide } from './commands/guide.js';
import { runHook } from './commands/hook.js';
import { runI18n } from './commands/i18n.js';
import { runIcons } from './commands/icons.js';
import { runInit } from './commands/init.js';
import { runPattern } from './commands/pattern.js';
import { runPrimer } from './commands/primer.js';
import { runPrinciples } from './commands/principles.js';
import { runRecipe } from './commands/recipe.js';
import { runRecordDecision } from './commands/record-decision.js';
import { runSyncManifest } from './commands/sync-manifest.js';
import { runTheme } from './commands/theme.js';
import { runValidate } from './commands/validate.js';
import { runVerb, runVerbList } from './commands/verb.js';
import { loadDescribedPackages, loadGuideIndex } from './content.js';
import { commandHelp, renderHelp } from './help.js';
import { skewNote } from './installed.js';
import { EXIT, printError } from './output.js';
import { readPackageVersion } from './package-root.js';

/**
 * The help page with the bundle's guide list. Read tolerant: help must answer
 * even when the bundle is missing, so an unreadable index renders as such
 * instead of failing the one command that explains the others.
 */
async function helpPage(): Promise<string> {
  let slugs: readonly string[] | null;
  try {
    slugs = (await loadGuideIndex()).map((g) => g.slug);
  } catch {
    slugs = null;
  }
  return renderHelp(slugs);
}

/**
 * The commands that hand out library knowledge, `init` by writing it into the
 * project. Not here: what is about the project itself (`context`, `validate`, the
 * edit hook) and the verbs, which describe a way of working.
 */
const KNOWLEDGE_COMMANDS: ReadonlySet<string> = new Set([
  'primer',
  'find',
  'get-component',
  'pattern',
  'recipe',
  'icons',
  'css-reference',
  'theme',
  'principles',
  'guide',
  'init'
]);

/** Say on stderr when the installed library is another version than this CLI. */
async function noteVersionSkew(): Promise<void> {
  try {
    const cliVersion = await readPackageVersion();
    if (cliVersion === 'unknown') return;
    const note = skewNote(await loadDescribedPackages(), cliVersion);
    if (note) console.error(note);
  } catch {
    // No readable bundle: the command itself reports that.
  }
}

async function main(argv: string[]): Promise<number> {
  const { command, positionals: rawPositionals, flags } = parseArgs(argv);

  // `urbicon --bogus` and `urbicon version blocks` would otherwise print the help
  // page or a version and exit 0, as if that had been the question.
  if (command === undefined || command === 'help' || command === 'version') {
    const flag = Object.keys(flags).find((name) => !GLOBAL_FLAGS.includes(name));
    if (command === undefined && flag !== undefined) {
      printError(`--${flag} without a command — \`urbicon help\` lists the commands.`);
      return EXIT.USAGE;
    }
    const strayFlag = checkFlags(command ?? 'help', flags, rawPositionals);
    const stray = strayFlag.ok ? checkPositionals(command ?? 'help', rawPositionals) : strayFlag;
    if (!stray.ok) {
      printError(stray.message);
      return EXIT.USAGE;
    }
  }

  if (flags.version === true || command === 'version') {
    console.log(await readPackageVersion());
    return EXIT.OK;
  }
  // `urbicon <command> --help` answers about that command; the full page is for
  // `urbicon`, `urbicon help` and `urbicon --help`. An unknown command still fails
  // loud rather than being consoled with the whole page.
  if (flags.help === true && command !== undefined && command !== 'help') {
    const section = commandHelp(await helpPage(), command);
    if (section === undefined) {
      printError(`unknown command "${command}"`);
      console.log(`\n${await helpPage()}`);
      return EXIT.USAGE;
    }
    console.log(section);
    return EXIT.OK;
  }
  if (command === undefined || command === 'help' || flags.help === true) {
    // `urbicon help <command>` is the same question as `urbicon <command> --help`
    // and used to get the same wrong answer: the whole 9.5 kB page.
    const topic = command === 'help' ? rawPositionals[0] : undefined;
    if (topic !== undefined) {
      const section = commandHelp(await helpPage(), topic);
      if (section === undefined) {
        printError(`unknown command "${topic}"`);
        console.log(`\n${await helpPage()}`);
        return EXIT.USAGE;
      }
      console.log(section);
      return EXIT.OK;
    }
    console.log(await helpPage());
    return EXIT.OK;
  }

  // Renamed flags first, so a pre-rename `--slop-floor` is folded into
  // `--craft-floor` before the unknown-flag check can reject it. The notice goes to
  // stderr — `validate --json` owns stdout.
  for (const notice of applyFlagAliases(command, flags)) printError(notice);

  // Reject flags this command does not read, before it can answer a question
  // nobody asked (see command-flags.ts). Also folds a `--query` alias into the
  // positionals, so the commands below never learn about it.
  const check = checkFlags(command, flags, rawPositionals);
  if (!check.ok) {
    printError(check.message);
    return EXIT.USAGE;
  }
  const positionals = check.positionals;

  // Same for positionals a command does not read — `sync-manifest src` used to
  // scan the default tree and report success.
  const arity = checkPositionals(command, positionals);
  if (!arity.ok) {
    printError(arity.message);
    return EXIT.USAGE;
  }

  if (KNOWLEDGE_COMMANDS.has(command)) await noteVersionSkew();

  switch (command) {
    case 'init':
      return runInit(positionals, flags);
    case 'validate':
      return runValidate(positionals, flags);
    case 'hook':
      return runHook(positionals, flags);
    case 'find':
      return runFind(positionals, flags);
    case 'get-component':
      return runGetComponent(positionals, flags);
    case 'primer':
      return runPrimer(positionals, flags);
    case 'pattern':
      return runPattern(positionals, flags);
    case 'principles':
      return runPrinciples(positionals, flags);
    case 'css-reference':
      return runCssReference(positionals, flags);
    case 'theme':
      return runTheme(positionals, flags);
    case 'icons':
      return runIcons(positionals, flags);
    case 'recipe':
      return runRecipe(positionals, flags);
    case 'guide':
      return runGuide(positionals, flags);
    case 'context':
      return runContext(positionals, flags);
    case 'record-decision':
      return runRecordDecision(positionals, flags);
    case 'sync-manifest':
      return runSyncManifest(positionals, flags);
    case 'i18n':
      return runI18n(positionals, flags);
    case 'verbs':
      return runVerbList(positionals, flags);
    case 'verb':
      return runVerb(positionals, flags);
    default:
      printError(`unknown command "${command}"`);
      console.log(`\n${await helpPage()}`);
      return EXIT.USAGE;
  }
}

// `process.exitCode`, never `process.exit()`: Node writes to a piped stdout and
// stderr asynchronously, and `exit()` drops whatever the pipe has not taken yet —
// everything past what the reader drained is lost (at least 64 KiB arrives).
// `bin.test.ts` in packages/urbicon pipes a `validate` report larger than that.
main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    // Recognised usage mistakes are handled (exit 2) inside the command bodies;
    // reaching here means an unexpected failure, so exit 1 ("could not complete"),
    // never 2 — a crash is not a usage error.
    printError(err instanceof Error ? err.message : String(err));
    process.exitCode = EXIT.FAIL;
  });
