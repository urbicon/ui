import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ComponentFinder } from '../src/core/discovery/ComponentFinder';
import { APIDataGenerator } from '../src/core/enrichment/APIDataGenerator';
import { ExtractionCoordinator } from '../src/core/extraction/ExtractionCoordinator';
import { ErrorHandler } from '../src/core/pipeline/ErrorHandler';
import {
  CatalogGenerator,
  type ComponentCatalogEntry
} from '../src/generators/catalog/CatalogGenerator';
import { LLMDocumentationGenerator } from '../src/generators/llm/LLMDocumentationGenerator';
import type {
  APIData,
  EnrichedComponentInfo,
  PackageConfig,
  ProcessingConfig,
  PropInfo
} from '../src/types';

/**
 * A whole package through the whole pipeline: which props an entry lists, whether
 * each is required and what its type is come from the resolved props type; the
 * default and `bindable` from the component's `$props()` pattern; the import line
 * from the package's exports.
 */

const PKG = path.join(import.meta.dirname, 'fixtures', 'typed-api-pkg');
const NAME = '@fixture/typed-api';

const PROCESSING: ProcessingConfig = {
  extraction: {
    typescript: {
      extractJSDoc: true,
      extractTypeReferences: true,
      extractDefaultValues: true,
      resolveTypeAliases: true
    },
    variants: { frameworks: ['tailwind-variants'], extractDefaults: true },
    documentation: { validateSchema: true, allowPartialDocs: false },
    inheritance: { resolveExternalTypes: true, includeHTMLAttributes: true, maxDepth: 5 }
  },
  enrichment: {
    crossReferences: { enabled: true, includeExternal: true },
    metadata: { extractStats: true, calculateComplexity: true }
  },
  validation: {
    rules: [],
    schema: { enabled: true, failOnError: false },
    examples: {},
    components: {}
  }
};

let out: string;
let api: APIData;
let catalog: ComponentCatalogEntry[];
const entries: Record<string, string> = {};

beforeAll(async () => {
  for (const method of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
  out = await fs.mkdtemp(path.join(os.tmpdir(), 'typed-api-'));
  const packageConfig = {
    name: NAME,
    path: PKG,
    glob: { components: 'src/lib/primitives/**/index.ts' }
  } as unknown as PackageConfig;
  const manifests = await new ComponentFinder().findComponents(packageConfig);
  const errors = new ErrorHandler({ failFast: false, logLevel: 'error' });
  const coordinator = new ExtractionCoordinator(PROCESSING, errors, {
    configPath: path.join(PKG, 'tsconfig.json')
  });
  const components = await coordinator.extractAllComponents(manifests);
  expect(errors.getSummary().totalErrors, errors.generateReport()).toBe(0);
  api = await new APIDataGenerator().generate(components);
  const enriched = components.map((c) => ({
    ...c,
    crossReferences: [],
    examples: []
  })) as unknown as EnrichedComponentInfo[];
  await new LLMDocumentationGenerator({
    enabled: true,
    outputPath: out,
    format: 'markdown'
  } as never).generate(enriched, api);
  for (const name of Object.keys(api.components)) {
    entries[name] = await fs.readFile(
      path.join(out, 'primitives', name.toLowerCase(), 'llm.txt'),
      'utf-8'
    );
  }
  await new CatalogGenerator(NAME, out).generate(enriched, api);
  catalog = JSON.parse(await fs.readFile(path.join(out, '_catalog.json'), 'utf-8'));
});

afterAll(async () => {
  vi.restoreAllMocks();
  await fs.rm(out, { recursive: true, force: true });
});

function prop(component: string, name: string): PropInfo | undefined {
  return api.components[component]?.props.find((p) => p.name === name);
}
const names = (component: string) => (api.components[component]?.props ?? []).map((p) => p.name);
/** The Api row of a prop, as an agent reads it. */
const row = (component: string, name: string) =>
  (entries[component] ?? '').split('\n').find((line) => line.startsWith(`| ${name} |`)) ?? '';

describe('a union of props types', () => {
  it('joins the types the arms give a prop, and requires it only where every arm does', () => {
    const purpose = prop('Pill', 'purpose');
    expect(purpose?.required).toBe(false);
    expect(purpose?.values).toEqual(['dot', 'status', 'tag']);
    expect(prop('Pill', 'look')?.values).toEqual(['filled', 'soft', 'dot']);
    expect(prop('Picker', 'mark')?.values).toEqual(['check', 'none', 'box']);
    expect(prop('Picker', 'value')?.type).toBe('T | null | T[]');
    expect(prop('Picker', 'onPick')?.type).toBe(
      '((value: T | null) => void) | ((value: T[]) => void)'
    );
    // Every arm lists it, and every arm requires it.
    expect(prop('Picker', 'options')?.required).toBe(true);
  });

  it('spells a boolean discriminator as a boolean', () => {
    const multiple = prop('Picker', 'multiple');
    expect(multiple?.type).toBe('boolean');
    expect(multiple?.values).toBeUndefined();
    expect(multiple?.required).toBe(false);
  });

  it('takes the default from the arm a caller lands in without a discriminator', () => {
    expect(prop('Picker', 'value')?.defaultValue).toBe('null');
    expect(prop('Pill', 'look')?.defaultValue).toBe("'filled'");
    expect(prop('Pill', 'purpose')?.description).toBe('What the pill marks.');
  });

  it('says in the row when a prop exists and what another arm makes of it', () => {
    expect(row('Picker', 'max')).toContain('Only with `multiple`.');
    expect(row('Picker', 'max')).toContain('| no |');
    expect(row('Picker', 'max')).toContain('Required there.');
    expect(row('Picker', 'value')).toContain('With `multiple`: `T[]`, default `[]`.');
    // Two arms rule it out, and no single prop tells them apart.
    expect(row('Pill', 'removable')).toContain('Not with `purpose="dot"` or `look="dot"`.');
    // Same in every arm: nothing to say.
    expect(row('Picker', 'options')).not.toContain('ith `');
  });

  it('lists the DOM attributes the arms take from a shared base, as one row', () => {
    expect(names('Pill').filter((n) => n.startsWith('...'))).toEqual([
      '...HTMLAttributes<HTMLSpanElement>'
    ]);
    expect(prop('Pill', '...HTMLAttributes<HTMLSpanElement>')?.description).toContain('`role`');
    expect(names('Picker').filter((n) => n.startsWith('...'))).toEqual([
      '...HTMLAttributes<HTMLElement>'
    ]);
  });
});

describe('a tv() axis', () => {
  it('is a prop only where the resolved type has it', () => {
    expect(names('Picker')).toContain('size');
    expect(names('Picker')).not.toContain('selected');
    expect(names('Picker')).not.toContain('messageKind');
    expect(entries.Picker).not.toMatch(/selected|messageKind/);
    expect(api.components.Picker?.variants.map((v) => v.name)).toEqual(['size']);
  });

  it('is a boolean where the engine takes a boolean, and carries no filler sentence', () => {
    expect(prop('Pill', 'pulse')?.type).toBe('boolean');
    expect(prop('Pill', 'pulse')?.description).toBe('');
    expect(entries.Pill).not.toContain('Controls the');
    expect(entries.Pill).not.toContain('Available options');
  });

  it('lends a prop of the same name nothing the type of that prop does not take', () => {
    // `error` is a text; the axis switches the look on while there is one.
    expect(prop('Picker', 'error')?.type).toBe('string');
    expect(prop('Picker', 'error')?.defaultValue).toBeUndefined();
    expect(api.components.Picker?.variants.map((v) => v.name)).not.toContain('error');
  });

  it('is spelled out where a prop takes its type from the variants type', () => {
    expect(prop('Picker', 'markSize')?.type).toBe("'sm' | 'md'");
    expect(prop('Picker', 'tinted')?.type).toBe('boolean');
  });

  it('is listed by its rows, not by a placeholder for the variants type', () => {
    expect(names('Pill').some((n) => n.includes('Variants'))).toBe(false);
  });
});

describe('what only the component says', () => {
  it("takes a default from the $props() pattern, past the tv() config's", () => {
    // defaultVariants says 'sm'; the component resolves the theme, then 'md'.
    expect(prop('Picker', 'size')?.defaultValue).toBe("'md'");
    expect(prop('Pill', 'size')?.defaultValue).toBe("'md'");
    expect(prop('Strip', 'wraps')?.defaultValue).toBe('true');
    expect(row('Picker', 'size')).toContain("| 'md' |");
    expect(entries.Picker).toContain('- size: sm, md (default: md)');
  });

  it('marks a bindable prop, and gives a bound DOM attribute its own row', () => {
    expect(prop('Picker', 'open')?.bindable).toBe(true);
    expect(row('Picker', 'open')).toContain('`boolean` (bindable)');
    expect(prop('Picker', 'multiple')?.bindable).toBeUndefined();
    expect(prop('Strip', 'value')?.bindable).toBe(true);
    // The other attributes stay behind the one row.
    expect(names('Strip')).not.toContain('placeholder');
    expect(names('Strip')).toContain('...HTMLInputAttributes');
  });

  it('names no default that only stands for "not set"', () => {
    expect(prop('Strip', 'slotClasses')?.type).toBe('Record<string, string>');
    expect(prop('Strip', 'slotClasses')?.defaultValue).toBeUndefined();
  });

  it('leaves the description of an undocumented prop empty', () => {
    expect(prop('Strip', 'gap')?.description).toBe('');
    expect(row('Strip', 'gap')).toBe('| gap | `number` | no | 4 |  |');
  });
});

describe('the parts of a compound component', () => {
  it('has their props in the entry of the parent: name, type, default, one sentence', () => {
    const entry = entries.Strip ?? '';
    const parts = entry.slice(entry.indexOf('### Subcomponents'));
    expect(parts).toContain(`**Import:** \`import { StripItem } from '${NAME}';\``);
    expect(parts).toContain('#### StripItem');
    expect(parts).toContain('One cell of a strip.');
    expect(parts).toContain('| value | `string` | yes |  | Which cell this is. |');
    expect(parts).toContain(
      '| pressable | `boolean` | no | true | Whether the cell can be pressed. |'
    );
    expect(parts).toContain('...HTMLAttributes<HTMLButtonElement>');
    // Exported, but with no props type a consumer can name: a piece of the
    // parent's own markup.
    expect(entry).not.toContain('StripRuler');
  });

  it('is found under the name a consumer types', () => {
    const strip = catalog.find((e) => e.name === 'Strip');
    expect(strip?.exports).toEqual(['Strip', 'StripItem']);
  });
});

describe('the import line', () => {
  it('names what the package exports, where the component is documented under another name', () => {
    expect(entries.Notice).toContain(`import { Noticer } from '${NAME}';`);
    const notice = catalog.find((e) => e.name === 'Notice');
    expect(notice?.import).toBe(`import { Noticer } from '${NAME}';`);
    expect(notice?.exports).toEqual(['Noticer']);
    expect(entries.Pill).toContain(`import { Pill } from '${NAME}';`);
  });
});

describe('a type a cell names', () => {
  const types = () => (entries.Strip ?? '').slice((entries.Strip ?? '').indexOf('### Types'));

  it('is defined in the entry, for a prop of a part as well', () => {
    expect(types()).toMatch(/interface StripMark \{[^}]*until\?: StripStop;/);
    expect(types()).toContain('interface StripStop {');
    // The part's props are declared in a file the component's own does not import.
    expect(entries.Grid).toContain('interface CellBadge {');
  });

  it('is defined wherever the prop has it from', () => {
    // Not exported, imported in place, and read off another component's prop.
    expect(types()).toContain("type StripStart = 'left' | 'right' | number");
    expect(types()).toContain('interface StripFirst {');
    expect(types()).toContain('interface CellBadge {');
  });

  it('is defined under the name a consumer imports', () => {
    expect(types()).toMatch(/interface StripSpan \{[^}]*stops: StripStop\[\];/);
    // Where another type names it as well.
    expect(types()).toMatch(/interface StripMark \{[^}]*within\?: StripSpan;/);
    expect(types()).not.toContain('RawSpan');
  });

  it('has a path where it is the props type of another component', () => {
    expect(types()).toContain(
      '- `interface GridProps` — 1 member. In full: `node_modules/@fixture/typed-api/dist/types/primitives/Grid/index.d.ts`'
    );
  });

  it('has a path where it is long, and a caller only receives it', () => {
    expect(types()).toContain('- `interface StripState` — 14 members. In full: `node_modules/');
    expect(types()).not.toContain('reading1');
  });
});

describe('a type past the size limit', () => {
  it('lists its members with type and first sentence, and a path a consumer has', () => {
    const types = (entries.Grid ?? '').slice((entries.Grid ?? '').indexOf('### Types'));
    expect(types).toContain('interface GridColumn');
    expect(types).toContain('id: string; // Names the column.');
    // A sentence runs over the line break, and "e.g." does not end one.
    expect(types).toContain(
      "// Reads the cell's value, so that a sort and a filter see what the cell shows."
    );
    expect(types).toContain('priority?: number; // Lower number wins, e.g. `1` beats `2`.');
    expect(types).toContain('title?: string; // The heading.');
    expect(types).not.toContain('Second line');
    expect(types).toContain(
      'node_modules/@fixture/typed-api/dist/types/primitives/Grid/index.d.ts'
    );
    expect(types).not.toContain('src/lib');
  });
});
