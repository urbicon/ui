import * as path from 'node:path';
import type {
  ComponentInfo,
  InheritanceInfo,
  PropInfo,
  VariantInfo
} from '@urbicon-ui/shared-types';
import { ExtractorFactory } from '../../extractors/ExtractorFactory';
import { ComponentSurface } from '../../extractors/typescript/ComponentSurface';
import {
  assertResolvablePublicExports,
  assertUsableTsConfig
} from '../../extractors/typescript/ProgramCache';
import type { PropsExtractor } from '../../extractors/typescript/PropsExtractor';
import type { VariantsExtractor } from '../../extractors/variants/VariantsExtractor';
import type {
  ComponentManifest,
  ExtractionResult,
  ProcessingConfig,
  TypeDefinition,
  TypeScriptConfig,
  TypeScriptExtractionConfig
} from '../../types';
import { type ErrorHandler, withErrorHandling } from '../index';

/**
 * Coordinates all extraction operations for components
 * Reduces complexity in PipelineOrchestrator and enables better parallelization
 */
export class ExtractionCoordinator {
  private extractorFactory: ExtractorFactory;
  private config: ProcessingConfig;
  private errorHandler: ErrorHandler;
  private configPath: string | undefined;
  /** What the package exports; null without a tsconfig, where nothing says so. */
  private surface: ComponentSurface | null = null;

  constructor(
    config: ProcessingConfig,
    errorHandler: ErrorHandler,
    inputTypeScript?: TypeScriptConfig
  ) {
    this.config = config;
    this.errorHandler = errorHandler;
    const tsConfig = ExtractionCoordinator.resolveTsExtractionConfig(config, inputTypeScript);
    this.configPath = tsConfig?.configPath;
    this.extractorFactory = ExtractorFactory.getInstance(tsConfig);
  }

  /**
   * Merge + validate the TypeScript extraction config — the single path for
   * both the constructor and `updateConfig`, so a later update cannot
   * diverge from construction.
   *
   * The tsconfig path is authored on `input.typescript` (TypeScriptConfig);
   * merge it into the extraction config the extractors actually receive.
   * Historically this field was never handed through, so the extractors
   * always ran on an empty TypeScript program (single-file mode).
   *
   * Fail loud *before* extraction starts: a configured-but-broken tsconfig
   * must abort the run, not degrade into per-component warnings with
   * cross-file types silently missing from the artifacts.
   *
   * The same reasoning covers the package's public export surface, and for
   * the same mechanical reason: everything below this point is constructed
   * inside the per-extractor `try/catch` further down this file, which
   * converts any throw into `{ success: false, data: [] }` and drops the
   * error. A package whose typed `exports` targets no longer map onto
   * `src/lib/…` therefore produced a green run over 0 props / 0 variants /
   * 0 types. Both assertions must happen here, at the one level where an
   * error still escapes.
   */
  private static resolveTsExtractionConfig(
    config: ProcessingConfig,
    inputTypeScript?: TypeScriptConfig
  ): TypeScriptExtractionConfig | undefined {
    const tsExtractionConfig = ExtractionCoordinator.mergeTsConfig(
      config.extraction?.typescript,
      inputTypeScript
    );
    if (tsExtractionConfig?.configPath) {
      assertUsableTsConfig(tsExtractionConfig.configPath);
      assertResolvablePublicExports(tsExtractionConfig.configPath);
    }
    return tsExtractionConfig;
  }

  private static mergeTsConfig(
    extraction: TypeScriptExtractionConfig | undefined,
    input: TypeScriptConfig | undefined
  ): TypeScriptExtractionConfig | undefined {
    if (!extraction) return undefined;
    const configPath = input?.configPath ?? extraction.configPath;
    if (!configPath) return extraction;
    return { ...extraction, configPath: path.resolve(configPath) };
  }

  /**
   * Extract all components in parallel with proper error handling
   */
  async extractAllComponents(manifests: ComponentManifest[]): Promise<ComponentInfo[]> {
    console.log(`🔍 Extracting data for ${manifests.length} components...`);

    const richComponents: ComponentInfo[] = [];
    // Needs the whole list: a part belongs to the documented component beside it.
    // Throws when a documented component has no export, which fails the run.
    this.surface = this.configPath
      ? new ComponentSurface(
          this.configPath,
          manifests.map((m) => m.component)
        )
      : null;
    if (this.surface && this.surface.undocumented.length > 0) {
      console.log(
        `ℹ️  Exported without a props type, so in no entry: ${this.surface.undocumented.join(', ')}`
      );
    }

    // Parallel extraction with error isolation
    if (this.config.parallel?.enabled) {
      const results = await this.extractInParallel(manifests);
      richComponents.push(...results.filter((c): c is ComponentInfo => Boolean(c)));
    } else {
      // Sequential extraction
      for (const manifest of manifests) {
        const result = await this.extractComponent(manifest);
        if (result) {
          richComponents.push(result);
        }
      }
    }

    console.log(
      `✅ Successfully extracted ${richComponents.length}/${manifests.length} components`
    );
    return richComponents;
  }

  /**
   * Extract single component with all extractors
   */
  async extractComponent(manifest: ComponentManifest): Promise<ComponentInfo | null> {
    const componentName = manifest.component.name;

    return withErrorHandling(
      async () => {
        console.log(`  🔍 Extracting: ${componentName}`);

        const context = {
          filePath: manifest.component.filePath,
          componentName
        };
        const variantsContext = {
          componentPath: manifest.component.filePath,
          componentName,
          // Left out where absent: the extractor then looks for the file itself.
          ...(manifest.files?.variants ? { variantsFilePath: manifest.files.variants } : {})
        };
        const variantsExtractor =
          (await this.extractorFactory.createVariantsExtractor()) as VariantsExtractor;
        const inheritanceExtractor = await this.extractorFactory.createInheritanceExtractor();
        const examplesExtractor = await this.extractorFactory.createExamplesExtractor();
        const propsExtractor =
          (await this.extractorFactory.createPropsExtractor()) as PropsExtractor;

        // The slot names are the keys of tv()'s `slots:`, in order. Which of them
        // `slotClasses` takes is for its type to say (`ComponentSurface.slotNamesOf`).
        const [variants, inheritance, interfaceExamples, slotNames] = await Promise.all([
          this.extracted<VariantInfo>('Variants', componentName, () =>
            variantsExtractor.extract(variantsContext)
          ),
          this.extracted<InheritanceInfo>('Inheritance', componentName, () =>
            inheritanceExtractor.extract(context)
          ),
          this.extracted<string>('Examples', componentName, () =>
            examplesExtractor.extract(context)
          ),
          this.named('Slots', componentName, () =>
            variantsExtractor.extractSlotNames(variantsContext)
          )
        ]);

        // An axis of the component's own tv() config needs no JSDoc and no `@default`.
        const variantKeys = variants.map((variant) => variant.name);
        const exported = this.surface?.exportOf(manifest.component) ?? null;
        const pattern = exported ? this.surface?.patternOf(exported.file)?.props : undefined;
        const props = await this.extracted<PropInfo>('Props', componentName, () =>
          propsExtractor.extract({ ...context, variantKeys, ...(pattern ? { pattern } : {}) })
        );

        // The JSDoc of the *Props interface.
        const [description, summary, tags, synonyms, relatedComponents, stability] =
          await this.named('JSDoc', componentName, () =>
            Promise.all([
              propsExtractor.extractDescription(context),
              propsExtractor.extractSummary(context),
              propsExtractor.extractTags(context),
              propsExtractor.extractSynonyms(context),
              propsExtractor.extractRelated(context),
              propsExtractor.extractStability(context)
            ])
          );

        if (!description) {
          console.warn(
            `⚠️  Missing @description on ${componentName}Props — add a @description JSDoc tag to ${manifest.component.filePath}`
          );
        }

        const subcomponents = this.surface?.partsOf(manifest.component, propsExtractor) ?? [];

        // Local types (type/interface definitions) from index.ts
        const typesExtractor = await this.extractorFactory.createLocalTypesExtractor();
        const localTypes = await this.extracted<TypeDefinition>('Types', componentName, () =>
          typesExtractor.extract({
            ...context,
            packageName: manifest.component.packageName,
            propsTypes: [componentName, ...subcomponents.map((part) => part.name)].flatMap(
              (name) => this.surface?.propsDeclaration(name) ?? []
            ),
            cells: [...props, ...subcomponents.flatMap((part) => part.props)].map(
              (prop) => prop.type
            )
          })
        );

        // Build rich component info
        const richComponent = {
          ...manifest.component,
          ...(description ? { description } : {}),
          ...(summary ? { summary } : {}),
          ...(tags.length > 0 ? { tags } : {}),
          ...(synonyms.length > 0 ? { synonyms } : {}),
          ...(relatedComponents.length > 0 ? { relatedComponents } : {}),
          ...(stability ? { stability } : {}),
          ...(exported && exported.name !== componentName ? { exportName: exported.name } : {}),
          ...(subcomponents.length > 0 ? { subcomponents } : {}),
          props,
          variants,
          inheritance,
          localTypes,
          interfaceExamples,
          slots: this.surface?.slotNamesOf(componentName, slotNames) ?? slotNames
        } as ComponentInfo & {
          localTypes?: TypeDefinition[];
          interfaceExamples?: string[];
          slots?: string[];
        };

        // Log extraction summary
        const counts = {
          props: richComponent.props.length,
          variants: richComponent.variants.length,
          inheritance: richComponent.inheritance.length,
          docSections: 0
        };

        console.log(
          `    ✅ ${componentName}: ${counts.props} props, ${counts.variants} variants, ${counts.inheritance} inheritance, ${counts.docSections} doc sections`
        );

        return richComponent;
      },
      this.errorHandler,
      {
        phase: 'extraction',
        packageName: componentName,
        operation: 'extract_component'
      }
    );
  }

  // ==========================================
  // INDIVIDUAL EXTRACTOR METHODS
  // ==========================================

  /**
   * Generate extraction statistics for reporting
   */
  generateExtractionStats(richComponents: ComponentInfo[]): {
    totalComponents: number;
    totalProps: number;
    totalVariants: number;
    averagePropsPerComponent: number;
    componentsWithVariants: number;
    componentsWithDocumentation: number;
    extractionErrors: number;
  } {
    const totalProps = richComponents.reduce((sum, comp) => sum + comp.props.length, 0);
    const totalVariants = richComponents.reduce((sum, comp) => sum + comp.variants.length, 0);
    const componentsWithVariants = richComponents.filter((comp) => comp.variants.length > 0).length;
    const componentsWithDocumentation = richComponents.filter((comp) => comp.documentation).length;

    return {
      totalComponents: richComponents.length,
      totalProps,
      totalVariants,
      averagePropsPerComponent: Math.round(totalProps / richComponents.length || 0),
      componentsWithVariants,
      componentsWithDocumentation,
      extractionErrors: 0 // Could be tracked via errorHandler
    };
  }

  /**
   * Clear all extractor caches
   */
  clearCache(): void {
    this.extractorFactory.clearCache();
  }

  /**
   * Update configuration (reusing one coordinator across runs).
   *
   * Threads `input.typescript.configPath` exactly like the constructor —
   * merged into the extraction config and eagerly validated *before* the
   * extractors are rebuilt. Pre-fix this path forwarded only the raw
   * `ProcessingConfig`, so an update silently dropped the tsconfig and every
   * subsequent run fell back to single-file extraction (cross-file types
   * missing from the artifacts, no error). Callers that carry a
   * `GeneratorConfig` must pass its `input.typescript` here, mirroring the
   * construction call in PipelineOrchestrator.extractionPhase().
   */
  updateConfig(newConfig: ProcessingConfig, inputTypeScript?: TypeScriptConfig): void {
    this.config = newConfig;
    const tsConfig = ExtractionCoordinator.resolveTsExtractionConfig(newConfig, inputTypeScript);
    this.configPath = tsConfig?.configPath;
    this.surface = null;
    this.extractorFactory.updateTsConfig(tsConfig);
  }

  /**
   * What an extractor found. A failure becomes an error of the run that names the
   * component: published without the part, its entry would look complete.
   */
  private async extracted<T>(
    what: string,
    componentName: string,
    run: () => Promise<unknown>
  ): Promise<T[]> {
    return this.named(what, componentName, async () => {
      const result = (await run()) as ExtractionResult<T[]>;
      if (!result.success) throw new Error(result.errors.map((e) => e.message).join('; '));
      return result.data ?? [];
    });
  }

  private async named<T>(what: string, componentName: string, run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`${what} extraction failed for ${componentName}: ${reason}`, {
        cause: error
      });
    }
  }

  // ==========================================
  // EXTRACTION STATISTICS
  // ==========================================

  // Documentation extraction removed in hybrid architecture

  private async extractInParallel(
    manifests: ComponentManifest[]
  ): Promise<(ComponentInfo | null)[]> {
    const maxConcurrency = this.config.parallel?.maxConcurrency || 4;
    const batches = this.createBatches(manifests, maxConcurrency);

    console.log(
      `  🔄 Processing ${manifests.length} components in ${batches.length} batches (concurrency: ${maxConcurrency})`
    );

    const results: (ComponentInfo | null)[] = [];

    for (let i = 0; i < batches.length; i++) {
      const batch = batches[i] || [];
      console.log(`  📦 Processing batch ${i + 1}/${batches.length} (${batch.length} components)`);

      const batchResults = await Promise.all(
        batch.map((manifest) => this.extractComponent(manifest))
      );

      results.push(...batchResults);
    }

    return results;
  }

  private createBatches<T>(items: T[], batchSize: number): T[][] {
    const batches: T[][] = [];

    for (let i = 0; i < items.length; i += batchSize) {
      batches.push(items.slice(i, i + batchSize));
    }

    return batches;
  }
}
