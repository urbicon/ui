/**
 * `urbicon get-component <slug> [--section …]` — a component's API (`llm.txt`) from
 * the version-pinned bundle. Default prints the full `llm.txt`; `--section` slices
 * one part via the `@urbicon-ui/design-engine/search` parser.
 */

import {
  extractSection,
  LLM_TXT_SECTIONS,
  type LlmTxtSection,
  listSections
} from '@urbicon-ui/design-engine/search';
import { type Flags, stringFlag } from '../args.js';
import { loadCatalog, loadComponentLlm } from '../content.js';
import { installCommand, installStateFor, readConsumerDependencies } from '../installed.js';
import { EXIT, printError } from '../output.js';

/** The catalog's slug shape. Anything else has to be resolved through the catalog first. */
const SLUG_SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Strip everything but letters and digits, lowercased — `DatePicker` ≡ `date-picker`. */
function fold(value: string): string {
  return value.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

/**
 * The catalog slug for what the caller typed, when it isn't already one.
 *
 * The name in their code is `DatePicker`, not `date-picker` — and that is also how
 * `urbicon find` prints it (`DatePicker · date-picker`). Passing it used to fail
 * with "Invalid component slug", costing a round-trip to learn a spelling the
 * catalog can simply resolve. Best-effort: an unreadable catalog just means no
 * resolution, never a crash.
 */
async function resolveSlug(input: string): Promise<{ slug: string; isPart: boolean } | undefined> {
  const wanted = fold(input);
  if (wanted === '') return undefined;
  try {
    const { components } = await loadCatalog();
    const named = components.find((c) => fold(c.name) === wanted || fold(c.slug) === wanted);
    // A part (`TabItem`) and a component exported under another name (`Toaster`) have
    // no entry of their own; the one that documents them lists them in `exports`. A
    // name of its own wins: `CopyButton` is also a cell of the table.
    if (named) return { slug: named.slug, isPart: false };
    const owner = components.find((c) => c.exports?.some((e) => fold(e) === wanted));
    return owner && { slug: owner.slug, isPart: true };
  } catch {
    return undefined;
  }
}

/**
 * Warn (on stderr, so piped stdout stays clean) when the component's origin package
 * isn't a dependency here — otherwise the printed API documents an unimportable
 * component (the `Table`-from-`@urbicon-ui/table` dead end). Best-effort: a catalog
 * read failure must not break printing the already-loaded `llm.txt`.
 */
async function warnIfNotInstalled(slug: string): Promise<void> {
  try {
    const entry = (await loadCatalog()).components.find((c) => c.slug === slug);
    if (!entry) return;
    const deps = readConsumerDependencies();
    if (installStateFor(entry.package, deps) === 'missing') {
      console.error(
        `⚠ ${entry.name} ships from ${entry.package}, which isn't in your dependencies — ` +
          `install it before importing (e.g. \`${installCommand(entry.package, deps)}\`).`
      );
    }
  } catch {
    // Catalog unreadable — skip the note; the API text below still stands.
  }
}

/**
 * Point at `--section` after printing a large full API — on stderr, so a pipe
 * still gets clean text.
 *
 * The flag has always existed and has always been in `--help`; the problem is
 * that nobody reads the help at the moment it would pay off. A recorded agent run
 * called `get-component` again and again and took the full `llm.txt` every
 * single time, because the only place `--section` was mentioned is a page it
 * never opened. Printing the hint
 * where the cost is actually incurred is what a help text structurally cannot do.
 *
 * Below the threshold the whole file is cheaper than the round-trip a section
 * would cost, so the note would be noise.
 */
const SECTION_HINT_BYTES = 4000;

function noteSectionFlag(slug: string, content: string): void {
  const bytes = content.length;
  if (bytes < SECTION_HINT_BYTES) return;
  console.error(
    `· ${slug}: ${(bytes / 1024).toFixed(1)} kB — for one part only, ` +
      `\`urbicon get-component ${slug} --section ${listSections(content).join('|')}\``
  );
}

export async function runGetComponent(positionals: string[], flags: Flags): Promise<number> {
  if (positionals.length === 0) {
    printError('get-component needs a component slug, e.g. `urbicon get-component button`');
    return EXIT.USAGE;
  }

  const section = stringFlag(flags, 'section');
  if (section && section !== 'full' && !LLM_TXT_SECTIONS.includes(section as LlmTxtSection)) {
    printError(`--section must be one of: ${LLM_TXT_SECTIONS.join(', ')}, full`);
    return EXIT.USAGE;
  }

  // Composing a screen needs four or five APIs, and asking for them one call at a
  // time is the single most common thing anyone does with this CLI (198 of the
  // calls in the 2026-08 eval, more than twice the next command). Agents already
  // worked around the gap by writing their own `for c in card avatar dialog; do
  // …; done` — when the caller builds the batch loop themselves, the batch
  // belongs in the tool.
  //
  // Duplicates are dropped rather than printed twice; one bad slug reports itself
  // and the rest still print, because a failed round-trip costs more than the
  // error is worth.
  const seen = new Set<string>();
  const wanted = positionals.filter((p) => {
    // `...` folds to nothing but still has to be answered as not found.
    const key = fold(p) || p;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let worst: number = EXIT.OK;
  const printed = new Set<string>();
  for (const requested of wanted) {
    // Only in a batch, and on stdout because it *is* the content: a sliced
    // `--section api` prints just "### Api", so four of them in a row are
    // unattributable without this. A single call keeps its clean pipe.
    const code = await printComponent(requested, section, wanted.length > 1, printed);
    if (code !== EXIT.OK) worst = code;
  }
  return worst;
}

async function printComponent(
  requested: string,
  section: string | undefined,
  withHeading: boolean,
  printed: Set<string>
): Promise<number> {
  const notFound = (): number => {
    printError(
      `component "${requested}" not found. Run \`urbicon find <query>\` to discover the slug.`
    );
    return EXIT.FAIL;
  };

  let slug = requested;
  let content: string | null = null;
  if (SLUG_SHAPE.test(slug)) {
    try {
      content = await loadComponentLlm(slug);
    } catch (err) {
      printError(`could not read component "${slug}" (${(err as Error).message}).`);
      return EXIT.FAIL;
    }
  }

  // Not a slug (`Button`), or a slug with no file (`datepicker`) — let the catalog
  // resolve the name the caller actually has in their code.
  if (content === null) {
    const resolved = await resolveSlug(requested);
    if (resolved === undefined || resolved.slug === slug) return notFound();
    slug = resolved.slug;
    try {
      content = await loadComponentLlm(slug);
    } catch (err) {
      printError(`could not read component "${slug}" (${(err as Error).message}).`);
      return EXIT.FAIL;
    }
    if (content === null) return notFound();
    // Say which component it landed on — on stderr, so a pipe stays clean.
    // Answering silently would teach the wrong spelling for next time.
    console.error(
      resolved.isPart
        ? `· "${requested}" is documented in the \`${slug}\` entry`
        : `· "${requested}" is the \`${slug}\` component`
    );
  }

  // `tab tab-item` names one entry twice.
  if (printed.has(slug)) return EXIT.OK;
  if (printed.size > 0) console.log(`\n${'─'.repeat(60)}\n`);
  printed.add(slug);

  await warnIfNotInstalled(slug);
  if (withHeading) console.log(`## ${slug}\n`);

  // Default / explicit `full` → the complete llm.txt.
  if (!section || section === 'full') {
    const full = content.trim();
    console.log(full);
    noteSectionFlag(slug, full);
    return EXIT.OK;
  }

  const extracted = extractSection(content, section as LlmTxtSection);
  if (extracted === null) {
    printError(
      `component "${slug}" has no "${section}" section. It has: ${listSections(content).join(', ')} — or \`--section full\`.`
    );
    return EXIT.FAIL;
  }
  console.log(extracted);
  return EXIT.OK;
}
