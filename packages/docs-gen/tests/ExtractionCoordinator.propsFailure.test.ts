import * as path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { ExtractionCoordinator } from '../src/core/extraction/ExtractionCoordinator';
import { ErrorHandler } from '../src/core/pipeline/ErrorHandler';
import { ExamplesExtractor } from '../src/extractors/typescript/ExamplesExtractor';
import { InheritanceExtractor } from '../src/extractors/typescript/InheritanceExtractor';
import { LocalTypesExtractor } from '../src/extractors/typescript/LocalTypesExtractor';
import { PropsExtractor } from '../src/extractors/typescript/PropsExtractor';
import { VariantsExtractor } from '../src/extractors/variants/VariantsExtractor';
import type { ComponentManifest, ProcessingConfig } from '../src/types';

/**
 * A component of which a part cannot be extracted is a pipeline error — the run's
 * error barrier fails `docs:gen` on it — never a component published without the part.
 */

const PKG = path.join(import.meta.dirname, 'fixtures', 'cross-file-pkg');
const CONFIG = path.join(PKG, 'tsconfig.json');
const CHAINY = path.join(PKG, 'src', 'Chainy', 'index.ts');
const SYNONYMS = path.join(PKG, 'src', 'Synonyms', 'index.ts');

function processingConfig(): ProcessingConfig {
  return {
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
}

function manifest(name: string, file: string): ComponentManifest {
  return {
    component: { name, filePath: file, packageName: '@fixture/pkg' },
    files: { main: file },
    packageInfo: { name: '@fixture/pkg', version: '0.0.0' }
  } as unknown as ComponentManifest;
}

async function extract(name: string, file = CHAINY) {
  const errors = new ErrorHandler({ failFast: false, logLevel: 'error' });
  const coordinator = new ExtractionCoordinator(processingConfig(), errors, { configPath: CONFIG });
  const component = await coordinator.extractComponent(manifest(name, file));
  return { component, summary: errors.getSummary(), report: errors.generateReport() };
}

beforeAll(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ExtractionCoordinator — a failed props extraction', () => {
  it('reports an error and drops the component', async () => {
    const { component, summary, report } = await extract('BareChain');
    expect(component).toBeNull();
    expect(summary.totalErrors).toBe(1);
    expect(report).toContain('Props extraction failed for BareChain');
    expect(report).toContain("'tone'");
  });

  it('leaves a component whose props extract alone', async () => {
    const { component, summary } = await extract('Chainy');
    expect(summary.totalErrors).toBe(0);
    expect(component?.props.map((p) => p.name)).toContain('tone');
  });
});

describe('ExtractionCoordinator — a @synonym no query can match', () => {
  it.each([
    ['Unnamed', '@synonym without a name'],
    ['Listed', '@synonym "modal, sheet" is a list']
  ])('reports it with the component: %s', async (name, message) => {
    const { component, summary, report } = await extract(name, SYNONYMS);
    expect(component).toBeNull();
    expect(summary.totalErrors).toBe(1);
    expect(report).toContain(`JSDoc extraction failed for ${name}: ${message}`);
  });

  it('leaves one name per tag alone', async () => {
    const { component, summary } = await extract('Named', SYNONYMS);
    expect(summary.totalErrors).toBe(0);
    expect(component?.synonyms).toEqual(['modal', 'alert dialog']);
  });
});

describe('ExtractionCoordinator — a failure of any other extractor', () => {
  const failed = {
    success: false,
    data: [],
    errors: [{ type: 'extraction_failed', message: 'no luck' }],
    warnings: [],
    metadata: { duration: 0, extractorVersion: '', sourceFile: CHAINY, timestamp: '' }
  };

  it.each([
    ['Types', LocalTypesExtractor],
    ['Variants', VariantsExtractor],
    ['Inheritance', InheritanceExtractor],
    ['Examples', ExamplesExtractor]
  ])('reports it and drops the component: %s', async (what, extractor) => {
    const spy = vi.spyOn(extractor.prototype, 'extract').mockResolvedValue(failed);
    const { component, report } = await extract('Chainy');
    spy.mockRestore();
    expect(component).toBeNull();
    expect(report).toContain(`${what} extraction failed for Chainy: no luck`);
  });

  it.each([
    ['Slots', 'extractSlotNames', VariantsExtractor],
    ['JSDoc', 'extractDescription', PropsExtractor],
    ['JSDoc', 'extractSummary', PropsExtractor],
    ['JSDoc', 'extractTags', PropsExtractor],
    ['JSDoc', 'extractRelated', PropsExtractor],
    ['JSDoc', 'extractStability', PropsExtractor]
  ])('reports it and drops the component: %s, %s', async (what, method, extractor) => {
    const spy = vi
      .spyOn(extractor.prototype as unknown as Record<string, () => Promise<unknown>>, method)
      .mockRejectedValue(new Error('no luck'));
    const { component, report } = await extract('Chainy');
    spy.mockRestore();
    expect(component).toBeNull();
    expect(report).toContain(`${what} extraction failed for Chainy: no luck`);
  });
});
