import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import {
  CLASS_OVER_SLOT_CLASSES,
  linkRecipeNote,
  PROVIDER_BELOW_INSTANCE
} from '@urbicon-ui/design-engine/reference';
import type { ComponentStability, PropInfo, SvelteDocsConfig } from '@urbicon-ui/shared-types';
import { SvelteDocsParser } from '../../parsers/SvelteDocsParser';
import type {
  APIData,
  ComponentAPIData,
  EnrichedComponentInfo,
  GeneratedOutput
} from '../../types';
import type { LLMGuideConfig, LLMOutputConfig } from '../../types/configuration';
import { firstSentence } from '../../utils/first-sentence';
import { formatPropType } from '../../utils/prop-type';
import { toSlug } from '../../utils/slug';
import { STYLE_OVERRIDE_PROPS } from '../catalog/CatalogGenerator';
import { resolveSlotNames } from '../shared/slots';
import {
  outlineDeclaration,
  renderOutline,
  shippedDeclarationPath,
  type TypeOutline
} from './type-outline';

/**
 * The props whose row states the override precedence — no prop JSDoc says what
 * happens when the two meet. Appended at render time rather than written into the
 * description: the description is also what the docs site's API table and the
 * playground knob hints read, and a knob hint is budgeted at 120 characters
 * (`playgrounds:lint`), which the 106-character clause alone would nearly fill.
 */
const PRECEDENCE_PROPS = new Set(['class', 'slotClasses']);

const API_TABLE_HEAD = [
  '| Prop | Type | Required | Default | Description |',
  '| --- | --- | :---: | --- | --- |'
];

/**
 * One row of the `### Api` table. Every agent-facing output renders props through
 * this — `llm.txt` directly, `llms-full.txt` and both `get-component --section api`
 * paths by reading the `llm.txt` — so a clause added here reaches all of them or none.
 *
 * `resolvesProvider` is whether the component declares a `preset` prop: the
 * components that resolve the provider cascade all take one, and the ones that do
 * not (the `@urbicon-ui/docs` components, `FormField` — 11 of the 106 with these
 * rows) merge `class` over `slotClasses` and nothing else, so the sentence about
 * presets and provider defaults would send an agent to a `BlocksProvider` entry
 * nothing reads.
 */
function renderPropRow(prop: PropInfo, resolvesProvider: boolean): string {
  const required = prop.required ? 'yes' : 'no';
  // A `@default` tag may run over several lines; a table cell cannot.
  const def = (prop.defaultValue ?? '').replace(/\s+/g, ' ');
  let desc = (prop.description || '').replace(/\n/g, ' ').trim();
  if (PRECEDENCE_PROPS.has(prop.name)) {
    const lead = desc === '' ? '' : desc.endsWith('.') ? `${desc} ` : `${desc}. `;
    const provider = resolvesProvider ? ` ${PROVIDER_BELOW_INSTANCE}` : '';
    desc = `${lead}${CLASS_OVER_SLOT_CLASSES}${provider}`;
  }
  if (prop.condition) desc = `${desc} ${prop.condition}`.trim();
  // A named type carries its values: an agent reads this row instead of the
  // definition, and `ComponentIntent` alone does not say what the prop accepts.
  const type = `${formatPropType(prop, (t) => `\`${t}\``)}${prop.bindable ? ' (bindable)' : ''}`;
  return `| ${prop.name} | ${type} | ${required} | ${def} | ${desc} |`;
}

/**
 * The stability note a component's `llm.txt` carries. Omitted for `stable` — the
 * default, and 62 of the catalogue's 99 entries, so a line on every one would cost
 * tokens in `llms-full.txt` and say nothing.
 *
 * The wording is the promise from COMPONENT-API-CONVENTIONS.md § Stability; change
 * it there first, then here.
 */
const STABILITY_NOTES: Record<Exclude<ComponentStability, 'stable'>, string> = {
  experimental:
    'experimental — shipped to be used and judged, but the API may change in any release without notice.',
  beta: 'beta — the API shape is settled and documented; behaviour-level fixes may still land as breaking changes in a minor.',
  deprecated: 'deprecated — scheduled for removal; the props JSDoc names the replacement.'
};

/** The note for a level; `undefined` for `stable` and for an absent tag. */
function stabilityNote(stability: ComponentStability | undefined): string | undefined {
  return stability && stability !== 'stable' ? STABILITY_NOTES[stability] : undefined;
}

/**
 * Minimal LLM documentation generator
 * - Focuses on API quick reference; optionally includes variants and examples
 * - Respects SvelteDocsConfig.llm (include, priority, excludeTypes, maxSections)
 * - Supports file or directory output depending on config.llm.outputPath
 */
export class LLMDocumentationGenerator {
  private config: LLMOutputConfig;
  private docsParser = new SvelteDocsParser();
  /**
   * Per-run memo for parsed docs.svelte configs, keyed by component name.
   * Lets the write loop, the `shouldEmit` gate, and the index loop share one
   * parse per component instead of re-reading docs.svelte three times. Cleared
   * at the top of every `generate()` so a reused instance never serves stale
   * config across targets.
   */
  private docsConfigCache = new Map<string, SvelteDocsConfig>();

  constructor(config: LLMOutputConfig) {
    this.config = config;
  }

  async generate(
    enrichedComponents: EnrichedComponentInfo[],
    apiData: APIData
  ): Promise<GeneratedOutput> {
    this.docsConfigCache.clear();
    const outputPath = this.config.outputPath;
    const ext = path.extname(outputPath).toLowerCase();

    // Determine if we write a single file or a directory with per-component files
    const writeAsDirectory = ext === '';

    if (writeAsDirectory) {
      // Clean previous output to prevent stale files from accumulating
      // (e.g. moved components, renamed groups, phantom barrel-export entries)
      try {
        await fs.rm(outputPath, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      await fs.mkdir(outputPath, { recursive: true });
      const writtenFiles: string[] = [];
      for (const component of enrichedComponents) {
        // Single source of truth for "does this component get a file?" — the
        // index loop in generateLlmsTxt() applies the SAME gate, so a skipped
        // component never gets an index link pointing at a missing file.
        if (!(await this.shouldEmit(component, apiData))) continue;
        const componentApi = apiData.components[component.name];
        if (!componentApi) continue; // narrowing; shouldEmit already guaranteed presence

        const docsConfig = await this.loadDocsConfig(component);
        const content = await this.generateComponentContent(component, componentApi, docsConfig);
        // Write to mirrored route structure with fixed file name "llm.txt"
        const group = (componentApi as ComponentAPIData).group;
        const slug = toSlug(component.name);
        const dir = group ? path.join(outputPath, group, slug) : path.join(outputPath, slug);
        await fs.mkdir(dir, { recursive: true });
        const filePath = path.join(dir, 'llm.txt');
        await fs.writeFile(filePath, content, 'utf-8');
        writtenFiles.push(filePath);
      }

      // Copy configured guide documents into the output root. Fail loud on a
      // missing source — a silently skipped guide would leave the published
      // scope index linking a file that was never written (same stance as the
      // global-aggregator write below).
      const guides = this.config.guides ?? [];
      for (const guide of guides) {
        const guideTarget = path.join(outputPath, guide.outputName);
        try {
          await fs.copyFile(guide.sourcePath, guideTarget);
        } catch (error) {
          throw new Error(
            `Failed to copy guide "${guide.title}" from ${guide.sourcePath}: ${
              error instanceof Error ? error.message : String(error)
            }`,
            { cause: error }
          );
        }
        writtenFiles.push(guideTarget);
      }

      // Write a per-scope llms.txt manifest for convenience (llms.txt proposal)
      const indexContent = await this.generateLlmsTxt(enrichedComponents, apiData, guides);
      const indexPath = path.join(outputPath, 'llms.txt');
      await fs.writeFile(indexPath, indexContent, 'utf-8');
      writtenFiles.push(indexPath);

      // The static-root aggregator (one level up, apps/docs/static/llms.txt)
      // is NOT written here: `LlmsAssembler` (CLI.ts's `assembleLlmsFull`,
      // `--target all` only) is its sole writer, from the full component
      // catalog rather than one package's slice of it. A single-target run
      // (`docs:gen:blocks`) therefore leaves it untouched — same contract
      // `llms-full.txt` and the component catalog already have.

      const totalSize = await this.calculateTotalSize(writtenFiles);
      return {
        type: 'llm',
        path: outputPath,
        size: totalSize,
        components: enrichedComponents.map((c) => c.name)
      };
    }

    // Single-file output (markdown|text|json) for backward compatibility
    const format = this.config.format || 'markdown';
    const content = await this.generateSingleFileContent(enrichedComponents, apiData, format);
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, content, 'utf-8');

    const stats = await fs.stat(outputPath);
    return {
      type: 'llm',
      path: outputPath,
      size: stats.size,
      components: enrichedComponents.map((c) => c.name)
    };
  }

  // ==========================================
  // CONTENT GENERATION
  // ==========================================

  private async generateSingleFileContent(
    components: EnrichedComponentInfo[],
    apiData: APIData,
    format: 'markdown' | 'text' | 'json'
  ): Promise<string> {
    if (format === 'json') {
      const payload = await Promise.all(
        components.map(async (c) => {
          const cfg = await this.loadDocsConfig(c);
          const compApi = apiData.components[c.name];
          return this.buildComponentJson(c, compApi, cfg);
        })
      );
      return JSON.stringify({ generated: new Date().toISOString(), components: payload }, null, 2);
    }

    const blocks: string[] = [];
    blocks.push(`# Urbicon UI - LLM Documentation\n`);
    blocks.push(`Generated: ${new Date().toISOString()}\n`);
    blocks.push(this.renderContextHeader());
    blocks.push('');

    for (const component of components) {
      const compApi = apiData.components[component.name];
      if (!compApi) continue;
      const docsConfig = await this.loadDocsConfig(component);
      if (docsConfig.llm?.include === false) continue;
      const md = await this.generateComponentContent(component, compApi, docsConfig);
      blocks.push(md);
      blocks.push('');
    }

    blocks.push(this.renderPatternsSection());

    const markdown = blocks.join('\n');
    if (format === 'text') {
      return markdown.replace(/^#\s+/gm, '').replace(/^##\s+/gm, '');
    }
    return markdown;
  }

  private async generateComponentContent(
    component: EnrichedComponentInfo,
    componentApiData: APIData['components'][string],
    docsConfig: SvelteDocsConfig
  ): Promise<string> {
    const title = docsConfig.meta?.title || component.name;
    const description = docsConfig.meta?.description || component.description || '';

    const sections: Array<{ id: string; type: string; content: string }> = [];

    // Candidate sections
    const overviewAllowed = this.shouldIncludeInLLM('overview', 'overview', docsConfig);
    if (overviewAllowed) {
      sections.push({
        id: 'overview',
        type: 'overview',
        content: this.renderOverviewMarkdown(title, description)
      });
    }

    const apiAllowed = this.shouldIncludeInLLM('api', 'api', docsConfig);
    if (apiAllowed) {
      sections.push({ id: 'api', type: 'api', content: this.renderApiMarkdown(componentApiData) });
    }

    const variants = this.renderVariantsMarkdown(componentApiData);
    const variantsAllowed =
      variants !== '' && this.shouldIncludeInLLM('variants', 'variants', docsConfig);
    if (variantsAllowed) {
      sections.push({
        id: 'variants',
        type: 'variants',
        content: variants
      });
    }

    const examplesAllowed =
      componentApiData.examples.length > 0 &&
      this.shouldIncludeInLLM('examples', 'examples', docsConfig);
    if (examplesAllowed) {
      sections.push({
        id: 'examples',
        type: 'examples',
        content: this.renderExamplesMarkdown(componentApiData)
      });
    }

    // Supporting type definitions (helper types local to the component or
    // resolved from the package sources via the shared ts.Program) — the
    // props interface and variant aliases are already covered by Api/Variants.
    const parts = this.renderSubcomponentsMarkdown(componentApiData, component.packageName);
    if (parts && apiAllowed) {
      sections.push({ id: 'subcomponents', type: 'api', content: parts });
    }

    const typesContent = this.renderTypesMarkdown(componentApiData);
    if (typesContent && this.shouldIncludeInLLM('types', 'types', docsConfig)) {
      sections.push({ id: 'types', type: 'types', content: typesContent });
    }

    // Order and limit by priority
    const ordered = this.orderAndLimitSections(sections, docsConfig);

    const lines: string[] = [];
    lines.push(`\n---\n`);
    lines.push(`## ${title}`);
    // Above the description, not below it: descriptions run several lines and
    // agents truncate these files with `head` (measured, design-eval 2026-08).
    const note = stabilityNote(componentApiData.stability);
    if (note) lines.push(`**Stability:** ${note}`);
    if (description) lines.push(`${description}`);
    // Appended at render time, the way `renderPropRow` appends the precedence
    // clause: the JSDoc `@description` is one string read by the catalog and the
    // search index too, and a pointer into the primer belongs to this entry
    // alone.
    const linkNote = linkRecipeNote(component.name);
    if (linkNote) lines.push(linkNote);
    lines.push('');
    const exportName = componentApiData.exportName ?? component.name;
    lines.push(`**Import:** \`import { ${exportName} } from '${component.packageName}';\``);
    lines.push('');
    for (const sec of ordered) {
      if (sec.id === 'overview') continue;
      lines.push(`### ${this.capitalize(sec.id)}`);
      lines.push(sec.content);
      lines.push('');
    }

    // Add slot classes info if available from variants
    const slotInfo = this.extractSlotInfo(componentApiData);
    if (slotInfo) {
      lines.push('### Slots (slotClasses keys)');
      lines.push(slotInfo);
      lines.push('');
    }

    return lines.join('\n');
  }

  // ==========================================
  // RENDER HELPERS
  // ==========================================

  private renderOverviewMarkdown(title: string, description: string): string {
    const parts: string[] = [];
    parts.push(`**Component**: ${title}`);
    if (description) parts.push(description);
    return parts.join('\n\n');
  }

  private renderApiMarkdown(componentApiData: APIData['components'][string]): string {
    const lines: string[] = [];
    lines.push(...API_TABLE_HEAD);
    const resolvesProvider = componentApiData.props.some((p) => p.name === 'preset');
    for (const prop of componentApiData.props) lines.push(renderPropRow(prop, resolvesProvider));
    return lines.join('\n');
  }

  /**
   * The parts a consumer writes inside the component, in its own entry: `TabItem` is
   * looked up while writing a `Tab`. Shorter than the Api table — one sentence a prop,
   * no style-override trio — because the parent's rows carry the contract they share.
   */
  private renderSubcomponentsMarkdown(
    componentApiData: APIData['components'][string],
    packageName: string
  ): string | null {
    const parts = componentApiData.subcomponents ?? [];
    if (parts.length === 0) return null;
    const names = parts.map((part) => part.name).join(', ');
    const tables = parts
      .map((part) => {
        const [style, rows] = [true, false].map((wanted) =>
          part.props.filter((prop) => STYLE_OVERRIDE_PROPS.has(prop.name) === wanted)
        ) as [PropInfo[], PropInfo[]];
        const table = rows.map((prop) =>
          renderPropRow({ ...prop, description: firstSentence(prop.description) }, false)
        );
        return [
          `#### ${part.name}`,
          ...(part.description ? [part.description] : []),
          '',
          ...(part.props.length === 0 ? ['Takes no props.'] : [...API_TABLE_HEAD, ...table]),
          ...(style.length > 0
            ? ['', `Also ${style.map((prop) => `\`${prop.name}\``).join(', ')}.`]
            : [])
        ].join('\n');
      })
      .join('\n\n');
    return `**Import:** \`import { ${names} } from '${packageName}';\`\n\n${tables}`;
  }

  private renderVariantsMarkdown(componentApiData: APIData['components'][string]): string {
    const lines: string[] = [];
    for (const variant of componentApiData.variants) {
      // An on/off axis has nothing to enumerate: its Api row says `boolean`.
      const isFlag = variant.values.every((value) => value === 'true' || value === 'false');
      if (isFlag && !variant.valueDescriptions) continue;
      const values = isFlag ? 'boolean' : variant.values.join(', ');
      const def = variant.defaultValue ? ` (default: ${variant.defaultValue})` : '';
      lines.push(`- ${variant.name}: ${values}${def}`);
      for (const value of variant.values) {
        const doc = variant.valueDescriptions?.[value];
        if (doc) lines.push(`  - ${value} — ${doc}`);
      }
    }
    return lines.join('\n');
  }

  /**
   * A type definition rendering longer than this many lines is reduced to one line a
   * member (`outlineDeclaration`): the keys have to be here, because a type mistake
   * in a derived value goes unreported, and the prose has a file to live in. The docs
   * page renders the full definition behind its row, and api.ts keeps all of it.
   */
  private static readonly MAX_TYPE_DEFINITION_LINES = 40;

  /**
   * Render the component's supporting type definitions (category 'helper' —
   * business types like `GuideTour` or `MenuItemType`). Props interfaces and
   * variant aliases are excluded: the Api and Variants sections already carry
   * that information. An oversized definition keeps its members and says where
   * the full text is. Returns null when there is nothing worth
   * printing.
   */
  private renderTypesMarkdown(componentApiData: APIData['components'][string]): string | null {
    const typeDefs = (componentApiData.types ?? []) as Array<
      NonNullable<APIData['components'][string]['types']>[number] & { category?: string }
    >;
    const helpers = typeDefs.filter((t) => (t.category ?? 'helper') === 'helper');
    if (helpers.length === 0) return null;

    const reachable = this.typesReachableFromProps(componentApiData);
    const outlines = new Map<string, TypeOutline>();
    const blocks: string[] = [];
    for (const t of helpers) {
      const code =
        t.type === 'type'
          ? `type ${t.name} = ${t.definition}`
          : `${t.type} ${t.name} {\n${t.definition}\n}`;

      const lineCount = code.split('\n').length;
      if (lineCount > LLMDocumentationGenerator.MAX_TYPE_DEFINITION_LINES) {
        // A type no prop leads to is not one a caller writes a value of.
        const outline = reachable.has(t.name) ? outlineDeclaration(code) : null;
        const text = outline ? renderOutline(outline, outlines) : '';
        if (outline) outlines.set(t.name, outline);
        const shipped = shippedDeclarationPath(t.package, t.sourcePath);
        const where = shipped ? `: \`${shipped}\`` : ' in the package';
        blocks.push(
          outline
            ? `\`${t.name}\`, shortened to one line a member. In full${where}\n\`\`\`ts\n${text}\n\`\`\``
            : `- \`${t.type} ${t.name}\` — ${t.members ? `${t.members} members` : `${lineCount} lines`}. In full${where}`
        );
        continue;
      }

      blocks.push(['```ts', code, '```'].join('\n'));
    }
    return blocks.join('\n\n');
  }

  /** The listed types a value for some prop is made of, followed through each other. */
  private typesReachableFromProps(componentApiData: APIData['components'][string]): Set<string> {
    const definitions = new Map((componentApiData.types ?? []).map((t) => [t.name, t.definition]));
    const props = [
      ...componentApiData.props,
      ...(componentApiData.subcomponents ?? []).flatMap((part) => part.props)
    ];
    const reached = new Set<string>();
    const queue = props.map((prop) => prop.type);
    for (let text = queue.pop(); text !== undefined; text = queue.pop()) {
      // Comments name types too; only the code uses them.
      for (const name of text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').match(/\b[A-Z]\w*/g) ??
        []) {
        const definition = definitions.get(name);
        if (definition === undefined || reached.has(name)) continue;
        reached.add(name);
        queue.push(definition);
      }
    }
    return reached;
  }

  private renderExamplesMarkdown(componentApiData: APIData['components'][string]): string {
    // Normalize examples and strip accidental nested fences (e.g., if example already contains ```svelte)
    const blocks = (componentApiData.examples || []).map((raw) => {
      const code = (raw || '').trim();
      // If snippet already starts with a fence, return as-is to avoid nesting
      if (/^```/.test(code)) return code;
      // Also strip any leading ```svelte/``` markers inside the snippet to avoid double markers
      const inner = code.replace(/^```\w*\n([\s\S]*?)```\s*$/m, '$1').trim();
      return ['```svelte', inner, '```'].join('\n');
    });
    return blocks.join('\n\n');
  }

  // ==========================================
  // UTILITIES
  // ==========================================

  /**
   * Whether a component gets its own `llm.txt` — and therefore an index link.
   * Both the per-component write loop and the `llms.txt` index loop gate on
   * this, so the index can never reference a file the write loop skipped
   * (missing API data, or `llm.include === false` in docs.svelte).
   */
  private async shouldEmit(component: EnrichedComponentInfo, apiData: APIData): Promise<boolean> {
    if (!apiData.components[component.name]) return false;
    const docsConfig = await this.loadDocsConfig(component);
    return docsConfig.llm?.include !== false;
  }

  /**
   * Read (and memoise) a component's docs.svelte config.
   *
   * `parseDocsFile` reports a docs.svelte that exists but cannot be read — an
   * unreadable file, or a `docsConfig` that is not a static object literal
   * (`SvelteDocsParser` gives `file:line:column`). Continuing with
   * `mergeWithSvelteDocsDefaults({})` there would silently discard the settings
   * the author actually wrote: `llm.include: false` would flip back to `true`
   * and emit an llm.txt the component opted out of. That is the same silent
   * fallback the AST parser replaced `eval` to remove, one station later — so a
   * *present but broken* config fails the generation.
   *
   * An *absent* docs.svelte is not an error: `parseDocsFile` returns no errors
   * and the component takes the documented defaults (a constant default, not a
   * guess). Warnings are advisory and only logged.
   */
  private async loadDocsConfig(component: EnrichedComponentInfo): Promise<SvelteDocsConfig> {
    const cached = this.docsConfigCache.get(component.name);
    if (cached) return cached;
    const docsFilePath = await this.resolveDocsFilePath(component);
    const result = await this.docsParser.parseDocsFile(component.name, docsFilePath || undefined);

    if (result.errors.length > 0) {
      throw new Error(
        `docsConfig for ${component.name} could not be read (${docsFilePath ?? 'unknown file'}):\n` +
          result.errors.map((error) => `  - ${error}`).join('\n')
      );
    }

    for (const warning of result.warnings) {
      console.warn(`⚠️  [${component.name}] docsConfig: ${warning}`);
    }

    this.docsConfigCache.set(component.name, result.docsConfig);
    return result.docsConfig;
  }

  private async resolveDocsFilePath(component: EnrichedComponentInfo): Promise<string | null> {
    try {
      const baseDir = path.dirname(
        (component as { filePath?: string }).filePath ?? component.filePath
      );
      const candidateA = path.join(baseDir, 'docs.svelte');
      try {
        await fs.access(candidateA);
        return candidateA;
      } catch {
        /* not found */
      }
      const candidateB = path.join(baseDir, 'docs', 'docs.svelte');
      try {
        await fs.access(candidateB);
        return candidateB;
      } catch {
        /* not found */
      }
      return null;
    } catch {
      return null;
    }
  }

  private shouldIncludeInLLM(
    sectionId: string,
    sectionType: string,
    docsConfig: SvelteDocsConfig
  ): boolean {
    if (docsConfig.llm?.include === false) return false;
    if (docsConfig.llm?.excludeTypes?.includes(sectionType)) return false;
    if (docsConfig.llm?.priority && docsConfig.llm.priority.length > 0) {
      return docsConfig.llm.priority.includes(sectionId);
    }
    const defaultExclude = ['playground'];
    return !defaultExclude.includes(sectionType);
  }

  private orderAndLimitSections(
    sections: Array<{ id: string; type: string; content: string }>,
    docsConfig: SvelteDocsConfig
  ) {
    const priority = docsConfig.llm?.priority || ['overview', 'api', 'variants', 'examples'];
    const max = docsConfig.llm?.maxSections ?? sections.length;
    const byId = new Map(sections.map((s) => [s.id, s] as const));
    const ordered: Array<{ id: string; type: string; content: string }> = [];
    for (const id of priority) {
      const s = byId.get(id);
      if (s) ordered.push(s);
    }
    // Append remaining in original order
    for (const s of sections) {
      if (!ordered.find((o) => o.id === s.id)) ordered.push(s);
    }
    return ordered.slice(0, max);
  }

  private async calculateTotalSize(filePaths: string[]): Promise<number> {
    let total = 0;
    for (const fp of filePaths) {
      try {
        const st = await fs.stat(fp);
        total += st.size;
      } catch {
        // ignore
      }
    }
    return total;
  }

  private async generateLlmsTxt(
    components: EnrichedComponentInfo[],
    apiData: APIData,
    guides: LLMGuideConfig[] = []
  ): Promise<string> {
    const lines: string[] = [];
    // H1 title as per llms.txt informal spec
    lines.push('# Urbicon UI');
    lines.push('');
    lines.push('> LLM-friendly documentation files for components.');
    lines.push('');
    // Guides first: the hand-written reference (integration, security,
    // limitations) is what an LLM consumer lacks most — the component files
    // below only carry per-component API context.
    if (guides.length > 0) {
      lines.push('## Guides');
      for (const g of guides) {
        lines.push(`- [${g.title}](./${g.outputName}): ${g.description}`);
      }
      lines.push('');
    }
    lines.push('## Components');
    for (const c of components) {
      // Gate on the SAME predicate as the write loop in generate(): a component
      // the write loop skips (no API data, or llm.include === false) must NOT be
      // indexed, or its link 404s against a file that was never written.
      if (!(await this.shouldEmit(c, apiData))) continue;
      // The per-component file is written to `<group>/<slug>/llm.txt` (or
      // `<slug>/llm.txt` when the component has no group) — see the write loop
      // in generate(). The index link MUST carry the same group segment from
      // apiData or it 404s.
      const group = apiData.components[c.name]?.group;
      const slug = toSlug(c.name);
      const href = group ? `./${group}/${slug}/llm.txt` : `./${slug}/llm.txt`;
      const stability = apiData.components[c.name]?.stability;
      const level = stability && stability !== 'stable' ? ` (${stability})` : '';
      lines.push(`- [${c.name}](${href}): Component LLM context${level}`);
    }
    return lines.join('\n');
  }

  private buildComponentJson(
    component: EnrichedComponentInfo,
    componentApiData: APIData['components'][string] | undefined,
    docsConfig: SvelteDocsConfig
  ) {
    return {
      name: component.name,
      title: docsConfig.meta?.title || component.name,
      description: docsConfig.meta?.description || component.description || '',
      api: {
        props: componentApiData?.props ?? [],
        inheritance: componentApiData?.inheritance ?? [],
        variants: componentApiData?.variants ?? []
      },
      examples: componentApiData?.examples ?? []
    };
  }

  private renderContextHeader(): string {
    return [
      '## Context for LLM Code Generation',
      '',
      'Urbicon UI is a Svelte 5 + Tailwind CSS 4 component library.',
      'All components import from `@urbicon-ui/blocks`.',
      'Components use Svelte 5 runes ($props, $state, $derived) and Snippets (not slots).',
      '',
      '**Shared props:** intent, variant, size, unstyled, slotClasses, mint, class, disabled.',
      '',
      '**Design tokens (use instead of hardcoded values):**',
      '- Surfaces: `bg-surface-base`, `bg-surface-elevated`, `bg-surface-overlay`',
      '- Text: `text-text-primary`, `text-text-secondary`, `text-text-tertiary`',
      '- Borders: `border-border-subtle`, `border-border-default`',
      '- Shadows: `shadow-[var(--blocks-shadow-sm)]` through `shadow-[var(--blocks-shadow-lg)]`',
      '- Z-index: `z-[var(--z-modal)]`, `z-[var(--z-popover)]`, `z-[var(--z-tooltip)]`',
      '',
      '**NEVER use:** `dark:` prefixed classes, hardcoded colors, `focus:` (use `focus-visible:`).',
      ''
    ].join('\n');
  }

  private renderPatternsSection(): string {
    return [
      '---',
      '',
      '## Common Combination Patterns',
      '',
      '### Form with validation',
      '```svelte',
      '<script>',
      "  import { Input, Checkbox, Button } from '@urbicon-ui/blocks';",
      '</script>',
      '',
      '<form onsubmit={handleSubmit}>',
      '  <Input label="Email" type="email" bind:value={email} error={errors.email} required />',
      '  <Input label="Password" type="password" bind:value={password} error={errors.password} required />',
      '  <Checkbox label="Remember me" bind:checked={remember} />',
      '  <Button intent="primary" type="submit" loading={submitting}>Sign In</Button>',
      '</form>',
      '```',
      '',
      '### Confirmation dialog',
      '```svelte',
      '<Dialog bind:open={showConfirm} title="Delete Item?" intent="danger" size="sm">',
      '  <p>This action cannot be undone.</p>',
      '  {#snippet footer()}',
      '    <Button variant="ghost" onclick={() => showConfirm = false}>Cancel</Button>',
      '    <Button intent="danger" onclick={handleDelete}>Delete</Button>',
      '  {/snippet}',
      '</Dialog>',
      '```',
      '',
      '### Card with header and badge',
      '```svelte',
      '<Card variant="outlined" padding="lg">',
      '  {#snippet header()}',
      '    <div class="flex items-center justify-between">',
      '      <h3 class="text-text-primary font-semibold">Revenue</h3>',
      '      <Badge intent="success" variant="soft">+12%</Badge>',
      '    </div>',
      '  {/snippet}',
      '  <p class="text-3xl font-bold text-text-primary">$48,200</p>',
      '</Card>',
      '```',
      '',
      '### Menu with custom items (action pattern)',
      '```svelte',
      '<Menu items={actions} getItemLabel={(a) => a.label} getItemValue={(a) => a.id}>',
      '  {#snippet customItem(action, activate)}',
      '    <button type="button" onclick={activate} class="flex items-center gap-2 p-2">',
      '      <Icon name={action.icon} />',
      '      <span>{action.label}</span>',
      '    </button>',
      '  {/snippet}',
      '</Menu>',
      '```',
      ''
    ].join('\n');
  }

  private extractSlotInfo(componentApiData: APIData['components'][string]): string | null {
    // Shared resolver: tv() `slots:` keys first (authoritative), legacy regex
    // fallbacks second — identical to the component catalog so the two never diverge.
    const slotNames = resolveSlotNames(componentApiData);
    if (slotNames.length === 0) return null;
    return slotNames.map((s) => `\`${s}\``).join(', ');
  }

  private capitalize(input: string): string {
    if (!input) return input;
    return input.charAt(0).toUpperCase() + input.slice(1);
  }
}
