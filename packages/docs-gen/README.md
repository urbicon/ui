# @urbicon-ui/docs-gen

The documentation generator of this repository. It runs on Node, from the workspace, and reads the
packages next to it; it has no command to install in another project. Node, because it asks
TypeScript 7 for the types, and that API does not start on Bun. Extracts props, variants, and inheritance from TypeScript/Svelte components and generates API data files and LLM-friendly documentation.

## Usage

### From workspace root

```bash
# Generate docs for all packages (blocks, docs, table, auth)
bun run docs:gen:all

# Generate for a specific package
bun run docs:gen:blocks
bun run docs:gen:docs
bun run docs:gen:table
bun run docs:gen:auth
```

> Only `docs:gen:all` (and `build`) additionally runs the `CatalogAssembler`,
> which globs every per-target `_catalog.json` into the aggregated
> `component-catalog.json` and design-content bundle. A per-target run
> (`docs:gen:blocks`, …) does not — this is why regenerating after a JSDoc edit
> is a **two-step** operation, not a single per-target run.

### From this package

```bash
bun run docs:gen           # Generate all targets
```

### CLI

```
node --import ./scripts/resolve-sources.mjs src/cli/index.ts [command] [options]

Commands:
  generate, build    Generate documentation (default)
  help              Show help

Options:
  --target <type>   Target: 'blocks', 'docs', 'table', 'auth', or 'all' (default: 'all')
```

## Architecture

The pipeline follows a strict sequence: **Discovery → Extraction → Enrichment → Generation**.

```
Phase 1: Discovery      → Find components via glob patterns (ComponentFinder)
Phase 2: Extraction     → Extract props, variants, inheritance from TypeScript
Phase 3: Enrichment     → Resolve cross-refs, calculate stats, produce APIData
Phase 4: Generation     → Write API file first, then LLM docs
```

Discovery yields one component per `index.ts` (named after its directory). A
multi-component `index.ts` can opt additional exports into their own catalog
entries via an `@standalone` JSDoc tag on the export's `<Name>Props` interface
(plus a matching `export { default as Name } from './Name.svelte'`) — used by
the Guide surfaces. Exports without the tag are parts
(`TabItem`): their props are listed under Subcomponents in the directory component's entry.

What a component's props are is the checker's answer for its resolved `*Props` type. The syntax
adds what a type does not carry: JSDoc from the declarations, defaults and `$bindable` from the
`$props()` pattern, values and `defaultVariants` from the `tv()` config. Import lines name what the
package exports.

### Key modules

| Path                                              | Purpose                      |
| ------------------------------------------------- | ---------------------------- |
| `src/core/pipeline/PipelineOrchestrator.ts`       | Main pipeline coordinator    |
| `src/core/discovery/ComponentFinder.ts`           | Component discovery          |
| `src/core/extraction/ExtractionCoordinator.ts`    | Orchestrates extractors      |
| `src/extractors/typescript/PropsExtractor.ts`     | Props from the resolved type |
| `src/extractors/typescript/ComponentSurface.ts`   | Package exports and parts    |
| `src/extractors/svelte/props-pattern.ts`          | Defaults and `$bindable`     |
| `src/core/enrichment/APIDataGenerator.ts`         | API data generation          |
| `src/core/generation/GenerationCoordinator.ts`    | Output coordination          |
| `src/generators/api/APIFileGenerator.ts`          | Per-component `api.ts` files |
| `src/generators/llm/LLMDocumentationGenerator.ts` | LLM text output              |

## Configuration

Configuration is built via `DocsConfigurationBuilder` and `ConfigurationFactory`. Presets:

- `ConfigurationFactory.blocks()` — `@urbicon-ui/blocks`
- `ConfigurationFactory.docs()` — `@urbicon-ui/docs`
- `ConfigurationFactory.table()` — `@urbicon-ui/table`
- `ConfigurationFactory.auth()` — `@urbicon-ui/auth`

### Output paths

| Target | API output                     | LLM output                 |
| ------ | ------------------------------ | -------------------------- |
| blocks | `apps/docs/src/routes/blocks/` | `apps/docs/static/blocks/` |
| docs   | `apps/docs/src/routes/docs/`   | `apps/docs/static/docs/`   |
| table  | `apps/docs/src/routes/table/`  | `apps/docs/static/table/`  |
| auth   | `apps/docs/src/routes/auth/`   | `apps/docs/static/auth/`   |

## Scripts

| Script               | Description            |
| -------------------- | ---------------------- |
| `bun run docs:gen`   | Generate documentation |
| `bun run test`       | Run Vitest             |
| `bun run test:watch` | Watch mode tests       |
| `bun run build`      | Build TypeScript       |
| `bun run check`      | Type check only        |
