import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LLMDocumentationGenerator } from '../src/generators/llm/LLMDocumentationGenerator';
import type {
  APIData,
  ComponentAPIData,
  EnrichedComponentInfo,
  PropInfo,
  TypeDefinition
} from '../src/types';

// ---------------------------------------------------------------------------
// llm.txt "### Types" section — per-type size cap.
//
// llm.txt is the token-efficiency surface: a helper type whose rendering exceeds
// MAX_TYPE_DEFINITION_LINES (40) is shortened to one line a member where a caller
// writes values of it, and to one line in all where a caller only receives it, or no
// prop leads to it. Small helpers keep their full fenced definition. api.ts /
// TypesReference stay uncapped — the docs page renders definitions collapsed behind
// its row expansion.
// ---------------------------------------------------------------------------

const NO_STATS = { totalProps: 0, directProps: 0, variantProps: 0, inheritedProps: 0 };

function enriched(name: string): EnrichedComponentInfo {
  return {
    name,
    packageName: '@urbicon-ui/blocks',
    // Non-existent path -> no docs.svelte -> default config -> component included.
    filePath: `/nonexistent/${name}/index.ts`,
    description: `${name} component`,
    props: [],
    variants: [],
    inheritance: [],
    stats: { ...NO_STATS },
    crossReferences: [],
    examples: []
  };
}

const SMALL_TYPE: TypeDefinition = {
  name: 'SmallHelper',
  type: 'interface',
  definition: '/** Anchor id. */\n  target?: string;',
  package: '@urbicon-ui/blocks',
  members: 1,
  sourcePath: 'packages/blocks/src/lib/utils/small.ts'
};

// 60 members -> 60+ rendered lines -> must be summarized.
const BIG_TYPE: TypeDefinition = {
  name: 'HugeLocale',
  type: 'interface',
  definition: Array.from({ length: 60 }, (_, i) => `  key${i}: string;`).join('\n'),
  package: '@urbicon-ui/blocks',
  members: 60,
  sourcePath: 'packages/blocks/src/lib/locales/huge.ts'
};

// Oversized type WITHOUT size metadata (e.g. produced by an older extractor):
// the summary must still be honest, falling back to the line count.
const BIG_TYPE_NO_META: TypeDefinition = {
  name: 'HugeBare',
  type: 'type',
  definition: Array.from({ length: 60 }, (_, i) => `| 'variant-${i}'`).join('\n'),
  package: '@urbicon-ui/blocks'
};

const prop = (type: string): PropInfo => ({
  name: 'locale',
  type,
  required: false,
  description: '',
  source: { type: 'direct', name: 'CapedProps' }
});

function apiFor(types: TypeDefinition[], props: PropInfo[]): APIData {
  const component: ComponentAPIData = {
    name: 'Caped',
    props,
    variants: [],
    inheritance: [],
    examples: [],
    stats: { ...NO_STATS },
    group: 'primitives',
    types
  };
  return {
    components: { Caped: component },
    types: [],
    metadata: {
      generated: new Date().toISOString(),
      version: '0.0.0-test',
      totalComponents: 1,
      totalProps: 0,
      generator: 'test'
    }
  };
}

describe('LLMDocumentationGenerator — per-type size cap in the Types section', () => {
  let root: string;
  let scopeDir: string;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'llmtypescap-'));
    scopeDir = path.join(root, 'blocks');
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await fs.rm(root, { recursive: true, force: true });
  });

  async function generateAndRead(types: TypeDefinition[], props: PropInfo[] = []): Promise<string> {
    const generator = new LLMDocumentationGenerator({
      enabled: true,
      outputPath: scopeDir,
      format: 'text'
    });
    await generator.generate([enriched('Caped')], apiFor(types, props));
    return fs.readFile(path.join(scopeDir, 'primitives', 'caped', 'llm.txt'), 'utf-8');
  }

  it('keeps small helper types as full fenced definitions', async () => {
    const content = await generateAndRead([SMALL_TYPE, BIG_TYPE]);
    expect(content).toContain('### Types');
    expect(content).toContain('interface SmallHelper {');
    expect(content).toContain('target?: string;');
  });

  it('names an oversized type no prop leads to, with its size and where it ships', async () => {
    const content = await generateAndRead([SMALL_TYPE, BIG_TYPE]);
    expect(content).toContain(
      '- `interface HugeLocale` — 60 members. In full: `node_modules/@urbicon-ui/blocks/dist/types/locales/huge.d.ts`'
    );
    expect(content).not.toContain('key0: string;');
  });

  it('counts the lines of one that carries no size metadata', async () => {
    const content = await generateAndRead([BIG_TYPE_NO_META]);
    expect(content).toContain('- `type HugeBare` — 60 lines. In full in the package');
    expect(content).not.toContain("'variant-0'");
  });

  it('lists the members of one a prop leads to, directly or through another type', async () => {
    const holder: TypeDefinition = {
      name: 'Holder',
      type: 'type',
      definition: 'Record<string, HugeLocale>',
      package: '@urbicon-ui/blocks'
    };
    const content = await generateAndRead([holder, BIG_TYPE], [prop('Holder')]);
    expect(content).toContain('key0: string;');
    expect(content).toContain('key59: string;');
  });

  it('names one whose members are mostly too long to print', async () => {
    const tree: TypeDefinition = {
      name: 'Tree',
      type: 'interface',
      definition: [0, 1, 2, 3, 4, 5]
        .map((i) => {
          const leaves = Array.from({ length: 12 }, (_, k) => `    leaf${k}: string;`);
          return [`  branch${i}: {`, ...leaves, '  };'].join('\n');
        })
        .join('\n'),
      package: '@urbicon-ui/blocks',
      members: 6,
      sourcePath: 'packages/blocks/src/lib/locales/tree.ts'
    };
    const content = await generateAndRead([tree], [prop('Tree')]);
    expect(content).toContain('- `interface Tree` — 6 members. In full: `node_modules/');
    expect(content).not.toContain('branch0');
  });

  it('says what a second type shares with the first by name', async () => {
    const sibling: TypeDefinition = {
      ...BIG_TYPE,
      name: 'HugeSibling',
      definition: `${BIG_TYPE.definition}\n  own: number;`
    };
    const content = await generateAndRead([BIG_TYPE, sibling], [prop('HugeLocale | HugeSibling')]);
    expect(content.match(/key7: string;/g)).toHaveLength(1);
    const second = content.slice(content.indexOf('interface HugeSibling {'));
    expect(second).toContain('own: number;');
    expect(second).toMatch(/\/\/ As in HugeLocale: key0, key1, .*key59/);
  });
});
