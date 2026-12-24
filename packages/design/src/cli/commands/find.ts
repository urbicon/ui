/**
 * `urbicon find [query]` — fuzzy component discovery over the version-pinned
 * catalog. Ranks with the `@urbicon-ui/design-engine/search` ranker and prints a
 * compact list; `--json` for machine consumption.
 * With no query, lists the whole catalog (optionally `--tag`-filtered).
 *
 * `find` is a query, not a gate: it exits 0 even on no matches (only an unreadable
 * catalog is a failure). Pair it with `urbicon get-component <slug>` for the API.
 *
 * A result needs a query word the engine says *landed*; when none did, the answer is
 * "no components match" and whatever still scored prints as `Closest (weak)` (#444).
 *
 * The catalog holds components only, so a query for something else the bundle has is
 * pointed at the command that answers it: `icons` when the query names an icon and is
 * not a component's name (`select` is both), `recipe` when no component matches — `kpi`
 * is a recipe, there is no such component.
 */

import type {
  ComponentCatalog,
  ComponentCatalogEntry,
  RecipeEntry
} from '@urbicon-ui/design-engine/search';
import {
  CLOSEST_NOTE,
  isBooleanAxis,
  matchRecipes,
  nameIcons,
  searchComponents
} from '@urbicon-ui/design-engine/search';
import { boolFlag, type Flags, stringFlag } from '../args.js';
import { loadCatalog, loadIconEntries } from '../content.js';
import {
  type InstallState,
  installCommand,
  installStateFor,
  readConsumerDependencies
} from '../installed.js';
import { EXIT, printError } from '../output.js';

/** Variant summary, skipping pure boolean variants (just true/false). */
function variantSummary(entry: ComponentCatalogEntry): string {
  return entry.variants
    .filter((v) => !isBooleanAxis(v.values))
    .map((v) => `${v.name}: ${v.values.join('/')}`)
    .join(' · ');
}

/** First line of the catalog description, truncated — a discovery list stays scannable. */
function shortDescription(description: string): string {
  const firstLine = description.split('\n')[0]?.trim() ?? '';
  return firstLine.length > 140 ? `${firstLine.slice(0, 139)}…` : firstLine;
}

/** Origin package + install state on the headline, so the import target is never ambiguous. */
function packageTag(entry: ComponentCatalogEntry, state: InstallState): string {
  return state === 'missing' ? `${entry.package}  ·  ⚠ not installed` : entry.package;
}

function formatEntry(entry: ComponentCatalogEntry, state: InstallState): string {
  const lines = [
    `  ${entry.name}  ·  ${entry.slug}  ·  ${packageTag(entry, state)}`,
    `    ${shortDescription(entry.description)}`
  ];
  const variants = variantSummary(entry);
  if (variants) lines.push(`    ${variants}`);
  if (entry.relatedComponents.length > 0) {
    lines.push(`    related: ${entry.relatedComponents.join(', ')}`);
  }
  return lines.join('\n');
}

/** How many names a pointer line lists; the command it names prints the rest. */
const POINTER_NAMES = 3;

/** `→ Icon: EditIcon — ...` when the query names icons; the bundle may lack the list. */
async function iconPointer(query: string): Promise<string | undefined> {
  const named = nameIcons(await loadIconEntries().catch(() => []), query);
  if (!named) return undefined;
  const names = named.icons.map((icon) => icon.componentName);
  const listed = names.length > 0 ? ` (${names.slice(0, POINTER_NAMES).join(', ')})` : '';
  return `→ Icons${listed}: \`urbicon icons${named.query ? ` ${named.query}` : ''}\``;
}

/** Whether the query is one component's name and nothing else; its slug folds to the same. */
function isComponentName(components: ComponentCatalogEntry[], query: string): boolean {
  const fold = (text: string): string => text.toLowerCase().replace(/[\s,\-_]+/g, '');
  const asked = fold(query);
  return components.some((c) => fold(c.name) === asked);
}

function recipePointer(recipe: RecipeEntry): string {
  return `→ Recipe ${recipe.title}, built from ${recipe.components.join(', ')}: \`urbicon recipe ${recipe.id}\``;
}

export async function runFind(positionals: string[], flags: Flags): Promise<number> {
  const query = positionals.join(' ').trim();
  const asJson = boolFlag(flags, 'json');
  const tag = stringFlag(flags, 'tag');
  const tags = tag ? [tag] : undefined;

  const limitRaw = stringFlag(flags, 'limit');
  const limit = limitRaw === undefined ? 10 : Number(limitRaw);
  if (!Number.isInteger(limit) || limit < 1) {
    printError('--limit needs a positive integer, e.g. --limit 10');
    return EXIT.USAGE;
  }

  let catalog: ComponentCatalog;
  try {
    catalog = await loadCatalog();
  } catch (err) {
    printError(
      `could not read the component catalog (${(err as Error).message}). ` +
        'Reinstall @urbicon-ui/design-content, or run `docs:gen:all` in the monorepo.'
    );
    return EXIT.FAIL;
  }
  const components = catalog.components;

  // A tag is a closed set, unlike the free-text query: a value outside it can only
  // be a mistake, and answering "no components tagged X" would read exactly like a
  // real tag that happens to be empty.
  const knownTags = catalog.tags?.length
    ? catalog.tags
    : [...new Set(components.flatMap((c) => c.tags))].sort();
  if (tag !== undefined && !knownTags.includes(tag)) {
    printError(`unknown --tag "${tag}". Available: ${knownTags.join(', ')}`);
    return EXIT.USAGE;
  }

  const search = query ? searchComponents(components, query, tags, limit) : undefined;
  const listed =
    search?.matches ?? components.filter((c) => !tags || c.tags.some((t) => tags.includes(t)));
  // `--limit` used to apply to a query only, so `urbicon find --limit 5` silently
  // listed all 98 components. Honour it in both modes — but only when it was
  // actually passed, so the documented "no query lists all" default is unchanged.
  const truncated = !query && limitRaw !== undefined ? Math.max(0, listed.length - limit) : 0;
  const results = truncated > 0 ? listed.slice(0, limit) : listed;

  // Which origin packages are actually installed here (null → no consumer context).
  const deps = readConsumerDependencies();
  const stateOf = (entry: ComponentCatalogEntry): InstallState =>
    installStateFor(entry.package, deps);

  const pointers: string[] = [];
  if (query) {
    if (results.length === 0) {
      pointers.push(...matchRecipes(catalog.recipes, query, POINTER_NAMES).map(recipePointer));
    }
    const icons = isComponentName(components, query) ? undefined : await iconPointer(query);
    if (icons) pointers.push(icons);
  }

  if (asJson) {
    // stdout is the array alone.
    for (const pointer of pointers) console.error(pointer);
    // Additive `installed` annotation (true/false/null) for machine consumers.
    // `propDocs` is the ranker's text, not the entry's identity — it is what
    // `get-component` prints, and inline it multiplies every result by its prop
    // count (`find button --json`: 50 KB with it, measured).
    const annotate = (entry: ComponentCatalogEntry, weak: boolean) => {
      const state = stateOf(entry);
      const { propDocs: _searchText, ...rest } = entry;
      const installed = state === 'unknown' ? null : state === 'installed';
      return weak ? { ...rest, installed, weak: true } : { ...rest, installed };
    };
    // An empty array is the one unambiguous "nothing matched" a program can read,
    // so a no-match query stays `[]` whatever the text surface lists as close.
    // Only when there ARE matches do the weak entries the text surface prints
    // follow them, flagged — otherwise a weak entry that outscores every match
    // is known to the reader of the text surface alone.
    const nearMisses = results.length > 0 ? (search?.closest ?? []) : [];
    console.log(
      JSON.stringify(
        [...results.map((e) => annotate(e, false)), ...nearMisses.map((e) => annotate(e, true))],
        null,
        2
      )
    );
    return EXIT.OK;
  }

  // The near misses print whenever the engine hands any back: with no matches they
  // are the whole answer, and alongside matches they are an entry that outscored
  // every one of them without landing — invisible otherwise.
  const printClosest = (): void => {
    if (!search || search.closest.length === 0) return;
    console.log(
      `\nClosest (weak): ${search.closest.map((c) => `${c.name} (${c.slug})`).join(' · ')}` +
        `\n  ${CLOSEST_NOTE}`
    );
  };

  if (results.length === 0) {
    console.log(
      query
        ? `No components${tag ? ` tagged "${tag}"` : ''} match "${query}". Try broader terms, or run \`urbicon find\` with no query to list all.`
        : `No components${tag ? ` tagged "${tag}"` : ''} in the catalog.`
    );
    printClosest();
    if (pointers.length > 0) console.log(`\n${pointers.join('\n')}`);
    return EXIT.OK;
  }

  const header = query
    ? `${results.length} component(s) matching "${query}":`
    : `${results.length} component(s)${tag ? ` tagged "${tag}"` : ''}${
        truncated > 0 ? ` (--limit ${limit}; ${truncated} more)` : ''
      }:`;
  console.log(`${header}\n`);
  for (const entry of results) {
    console.log(`${formatEntry(entry, stateOf(entry))}\n`);
  }

  printClosest();

  // Surface dead ends: matches whose origin package isn't a dependency here.
  const missing = [
    ...new Set(results.filter((e) => stateOf(e) === 'missing').map((e) => e.package))
  ];
  const [first] = missing;
  if (first) {
    console.log(
      `⚠ Not in your dependencies: ${missing.join(', ')} — install before importing (e.g. \`${installCommand(first, deps)}\`).`
    );
  }
  console.log(
    '→ `urbicon get-component <slug>` for the full API · `urbicon css-reference` for tokens.'
  );
  for (const pointer of pointers) console.log(pointer);
  return EXIT.OK;
}
