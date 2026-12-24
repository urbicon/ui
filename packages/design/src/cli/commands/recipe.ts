/**
 * `urbicon recipe [id]` — complete Svelte 5 code recipes from the version-pinned
 * catalog. With no id, lists all recipes; with an id, prints the full recipe (description, pattern,
 * components, code).
 */

import type { ComponentCatalog, RecipeEntry } from '@urbicon-ui/design-engine/search';
import { boolFlag, type Flags } from '../args.js';
import { loadCatalog } from '../content.js';
import { EXIT, printError } from '../output.js';

/**
 * The `get-component` slugs of a recipe's components, read from the catalog entries
 * rather than re-derived from the names: docs-gen owns the slug rule (`QRCode` →
 * `qr-code`), and a second copy here is one that can disagree with it. A part
 * (`StepperStep`) is documented in the entry that exports it.
 */
function componentSlugs(recipe: RecipeEntry, catalog: ComponentCatalog): string[] {
  const slugByName = new Map([
    ...catalog.components.flatMap((c) => (c.exports ?? []).map((e) => [e, c.slug] as const)),
    ...catalog.components.map((c) => [c.name, c.slug] as const)
  ]);
  return [...new Set(recipe.components.flatMap((name) => slugByName.get(name) ?? []))];
}

function formatRecipe(recipe: RecipeEntry, catalog: ComponentCatalog): string {
  let md = `# Recipe: ${recipe.title}\n\n`;
  if (recipe.description) md += `${recipe.description}\n\n`;
  if (recipe.pattern) {
    md += `**Composition pattern:** \`${recipe.pattern}\` — this recipe is one instance of that page archetype. Run \`urbicon pattern ${recipe.pattern}\` for the layout/spacing/component-selection rules behind it.\n\n`;
  }
  if (recipe.components.length > 0) {
    md += `**Components used:** ${recipe.components.join(', ')}\n\n`;
  }
  if (recipe.features.length > 0) {
    md += '**Features:**\n';
    for (const f of recipe.features) md += `- ${f}\n`;
    md += '\n';
  }
  if (recipe.code) {
    md += `\`\`\`svelte\n${recipe.code}\n\`\`\`\n`;
  }
  for (const file of recipe.files ?? []) {
    const language = file.name.endsWith('.svelte') ? 'svelte' : 'ts';
    md += `\n**\`${file.name}\`**, beside the component above:\n\n`;
    md += `\`\`\`${language}\n${file.code.trimEnd()}\n\`\`\`\n`;
  }

  md += '\n→ Next:';
  for (const slug of componentSlugs(recipe, catalog).slice(0, 3)) {
    md += ` \`urbicon get-component ${slug}\` ·`;
  }
  md += ' `urbicon css-reference` for tokens · `urbicon validate` before shipping.';
  return md;
}

export async function runRecipe(positionals: string[], flags: Flags): Promise<number> {
  const id = positionals[0];
  const asJson = boolFlag(flags, 'json');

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
  const { recipes } = catalog;

  if (!id) {
    if (asJson) {
      console.log(
        JSON.stringify(
          recipes.map(({ id: rid, title, description, pattern }) => ({
            id: rid,
            title,
            description,
            pattern: pattern ?? null
          })),
          null,
          2
        )
      );
      return EXIT.OK;
    }
    console.log(`${recipes.length} recipe(s):\n`);
    for (const r of recipes) {
      const pattern = r.pattern ? `  ·  pattern: ${r.pattern}` : '';
      console.log(`  ${r.id}${pattern}\n    ${r.title} — ${r.description}\n`);
    }
    console.log('→ `urbicon recipe <id>` for the full recipe.');
    return EXIT.OK;
  }

  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) {
    printError(`recipe "${id}" not found. Available: ${recipes.map((r) => r.id).join(', ')}`);
    return EXIT.FAIL;
  }

  if (asJson) {
    console.log(JSON.stringify(recipe, null, 2));
    return EXIT.OK;
  }

  console.log(formatRecipe(recipe, catalog));
  return EXIT.OK;
}
