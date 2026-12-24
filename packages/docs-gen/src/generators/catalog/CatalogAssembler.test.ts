import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogAssembler } from './CatalogAssembler';
import type { ComponentCatalog } from './CatalogGenerator';

/**
 * `extractArray` reads the `components` / `features` lists a recipe's `meta.ts`
 * declares, and those lists reach agents verbatim through `urbicon recipe`. The
 * only thing worth testing here is the boundary the previous implementation got
 * wrong: what separates two entries.
 */
const META = `import type { RecipeMeta } from '../recipe-meta';

export const recipeMeta: RecipeMeta = {
  category: 'Layout',
  title: 'Filter Sidebar',
  components: ['Sidebar', 'Input', 'Card'],
  features: [
    'Mixed filter controls — Input search, RadioGroup property type, Checkbox amenities',
    "Search and sort come from the table's own toolbar",
    'A "Show N results" button dismisses the sheet',
    'The rail doesn\\'t trap focus'
  ]
};
`;

describe('CatalogAssembler.extractArray', () => {
  it('reads a flat list of string literals', () => {
    expect(CatalogAssembler.extractArray(META, 'components')).toEqual(['Sidebar', 'Input', 'Card']);
  });

  it('keeps a comma inside a literal as a character', () => {
    // Positive control on the defect this replaced: splitting on commas turned
    // the first line into three entries, the last two of them fragments.
    const features = CatalogAssembler.extractArray(META, 'features');
    expect(features).toHaveLength(4);
    expect(features[0]).toBe(
      'Mixed filter controls — Input search, RadioGroup property type, Checkbox amenities'
    );
  });

  it('reads a double-quoted literal holding a single quote', () => {
    expect(CatalogAssembler.extractArray(META, 'features')[1]).toBe(
      "Search and sort come from the table's own toolbar"
    );
  });

  it('reads a single-quoted literal holding double quotes', () => {
    expect(CatalogAssembler.extractArray(META, 'features')[2]).toBe(
      'A "Show N results" button dismisses the sheet'
    );
  });

  it('does not end a literal on an escaped quote', () => {
    expect(CatalogAssembler.extractArray(META, 'features')[3]).toBe("The rail doesn't trap focus");
  });

  it('returns nothing for a key the file does not declare', () => {
    expect(CatalogAssembler.extractArray(META, 'variants')).toEqual([]);
  });
});

describe('CatalogAssembler.extractRecipeCode', () => {
  // Written the way a recipe page writes it: a template literal holding a whole
  // Svelte component, with the closing script tag escaped.
  const page = (body: string) =>
    `<script lang="ts">\n  const recipeCode = \`${body}\`;\n<\\/script>\n<div>…</div>`;

  it('takes the whole literal', () => {
    expect(CatalogAssembler.extractRecipeCode(page('<Table {items} />'))).toBe('<Table {items} />');
  });

  it('does not stop at an escaped backtick in the snippet', () => {
    // Positive control on the defect this guards, and it has to be an ODD
    // number of escaped backticks before a `;`: an even count toggles the old
    // scan's depth back and survives by luck, which is why the first version of
    // this test passed against the broken implementation too. With one — prose
    // quoting the character itself — the old scan read the literal as closed
    // and handed back everything up to `const pageSize = 6`, dropping the
    // markup that follows. The catalog then shipped half a recipe.
    const code = CatalogAssembler.extractRecipeCode(
      page('// the escape is a \\` character\\n  const pageSize = 6;\\n<Table {items} />')
    );
    expect(code).toContain('<Table {items} />');
  });

  it('returns nothing when the page declares no recipeCode', () => {
    expect(CatalogAssembler.extractRecipeCode('<script>const x = 1;<\\/script>')).toBe('');
  });

  // The closer stays escaped in the literals, or it would end the page's real
  // script block; an escaped opener cooks the same way. What `urbicon recipe`
  // ships must be the cooked string the code panel displays, never those
  // backslashes.
  it('cooks the script-tag escapes: what ships is what the page displays', () => {
    const code = CatalogAssembler.extractRecipeCode(
      page('<\\script lang="ts">\\n  let n = 1;\\n<\\/script>\\n<Table {items} />')
    );
    expect(code).toBe('<script lang="ts">\n  let n = 1;\n</script>\n<Table {items} />');
  });

  it('keeps a doubled backslash as one: a regex in the snippet survives cooking', () => {
    const code = CatalogAssembler.extractRecipeCode(page('const re = /^[^\\\\s@]+$/;'));
    expect(code).toBe('const re = /^[^\\s@]+$/;');
  });
});

describe('CatalogAssembler.assemble — the files of a recipe', () => {
  let dir: string;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    dir = await fs.mkdtemp(path.join(os.tmpdir(), 'recipes-'));
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(dir, { recursive: true, force: true });
  });

  async function recipe(id: string, code: string, files: Record<string, string> = {}) {
    const all = {
      'meta.ts': "export const recipeMeta = { title: 'T', description: 'D', components: [] };",
      '+page.svelte': `<script>\n  const recipeCode = \`${code}\`;\n</script>`,
      ...files
    };
    await fs.mkdir(path.join(dir, 'recipes', id), { recursive: true });
    for (const [name, text] of Object.entries(all)) {
      await fs.writeFile(path.join(dir, 'recipes', id, name), text);
    }
  }

  async function assemble(): Promise<ComponentCatalog['recipes']> {
    const outputPath = path.join(dir, 'catalog.json');
    await new CatalogAssembler({
      staticDirs: [],
      recipesDir: path.join(dir, 'recipes'),
      outputPath,
      version: '0.0.0-test'
    }).assemble();
    return (JSON.parse(await fs.readFile(outputPath, 'utf-8')) as ComponentCatalog).recipes;
  }

  it('ships what the code imports from beside it, and what that imports in turn', async () => {
    await recipe(
      'guard',
      "<script lang=\"ts\">\n  import { useGuard } from './use-guard.svelte';\n  import Tip from './Tip.svelte';\n<\\/script>",
      {
        'use-guard.svelte.ts': 'export const useGuard = () => {};\n',
        'Tip.svelte': "<script>\n  import { words } from './words';\n</script>\n",
        'words.ts': 'export const words = {};\n',
        'unrelated.ts': 'export {};\n'
      }
    );
    const [guard] = await assemble();
    expect(guard?.files).toEqual([
      { name: 'use-guard.svelte.ts', code: 'export const useGuard = () => {};\n' },
      { name: 'Tip.svelte', code: "<script>\n  import { words } from './words';\n</script>\n" },
      { name: 'words.ts', code: 'export const words = {};\n' }
    ]);
  });

  it('carries no file list for a recipe that is one component', async () => {
    await recipe('plain', "<script>\n  import { Button } from '@urbicon-ui/blocks';\n<\\/script>");
    const [plain] = await assemble();
    expect(plain).not.toHaveProperty('files');
  });

  it('stops where the code imports a file that is not there', async () => {
    await recipe('broken', "<script>\n  import x from './gone';\n<\\/script>");
    await expect(assemble()).rejects.toThrow(/broken.*'\.\/gone'/);
  });

  it('leaves the imports of a listing alone: they name files of the reader', async () => {
    await recipe('listing', "// 1. src/lib/server/auth.ts\nimport { prisma } from './prisma';");
    const [listing] = await assemble();
    expect(listing).not.toHaveProperty('files');
  });
});
