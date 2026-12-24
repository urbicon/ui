/**
 * The component-catalog schema — the shape of the version-pinned
 * `component-catalog.json` that `@urbicon-ui/design-content` ships and `docs-gen`
 * assembles. It lives in the engine (not the content package) so the search logic
 * and every consumer — the `urbicon` CLI's `find`/`get-component` — share one
 * authoritative type, while `design-content` stays a pure path locator.
 */

export interface ComponentCatalogVariant {
  name: string;
  values: string[];
  default?: string;
  /**
   * What a value means, keyed by value — the JSDoc block above the value in the
   * component's tv() config. Only values that carry one; absent when none does.
   */
  valueDescriptions?: Record<string, string>;
}

/** The hand-written JSDoc of one prop, split the way the source splits it. */
export interface ComponentCatalogPropDoc {
  /** The contract — may run to a paragraph. */
  description?: string;
  /** The prop's `@summary`: the one line a playground shows beside the knob. Rare by design. */
  summary?: string;
}

export interface ComponentCatalogEntry {
  name: string;
  slug: string;
  package: string;
  group: 'primitives' | 'components' | 'core' | 'auth';
  /** The long form — the `@description` of the *Props interface; the contract an agent reads. */
  description: string;
  /**
   * The one human sentence — `@summary`. Absent while a component still has none;
   * fall back to `description`.
   */
  summary?: string;
  /** Editorial maturity, from `@stability`. */
  stability?: 'experimental' | 'beta' | 'stable' | 'deprecated';
  tags: string[];
  /**
   * What other libraries call this component, from `@synonym` — `modal` for Dialog.
   * Read by the ranker and by nothing a person sees; absent when there is none.
   */
  synonyms?: string[];
  import: string;
  /**
   * The component names a consumer can import that this entry documents: the component
   * itself — `Toaster` for `Toast` — and the parts written inside it (`TabItem`).
   */
  exports?: string[];
  llmTxtPath: string;
  variants: ComponentCatalogVariant[];
  /** The first eight direct props, by name — a display list, not the prop surface. */
  keyProps: string[];
  /** Direct + variant props, inherited HTML attributes excluded; `keyProps.length` caps at eight. */
  propCount?: number;
  /**
   * The type of each direct or variant prop, by name — as declared, minus a
   * trailing `| undefined`: `ComponentIntent`, `'sm' | 'md'`,
   * `(value: string) => void`. Plain `string`/`boolean`/`number` (and unions of
   * only those), `Snippet`, `MintProp` and the style-override props are left out.
   * A type expression and nothing else, so it parses and pastes as TypeScript;
   * what a named type stands for is in `keyPropValues`.
   */
  keyPropTypes: Record<string, string>;
  /**
   * The literal values of each `keyPropTypes` entry that has any, by name — for
   * `ComponentIntent` as for a written `'sm' | 'md'`. A union that mixes literals
   * with a non-literal (`number | 'auto'`) lists its literals only. The same values
   * the component's `llm.txt` Api row prints beside a named type.
   */
  keyPropValues: Record<string, string[]>;
  /**
   * The hand-written JSDoc of the component's own (direct) props, by name. What
   * lets discovery reach a component through what a prop says — "dense settings
   * rows" lives in Toggle's `variant` prop, not in its description. Absent when
   * no direct prop carries JSDoc.
   */
  propDocs?: Record<string, ComponentCatalogPropDoc>;
  slots: string[];
  hasExamples: boolean;
  relatedComponents: string[];
}

/** A file a recipe's code imports from beside it. */
export interface RecipeFile {
  name: string;
  code: string;
}

export interface RecipeEntry {
  id: string;
  title: string;
  description: string;
  components: string[];
  code: string;
  /** The other files of the recipe. Absent where `code` is all of it. */
  files?: RecipeFile[];
  features: string[];
  /** Layer-4 composition pattern this recipe is an instance of (e.g. "dashboard"). Cross-links to `urbicon pattern`. */
  pattern?: string;
}

export interface ComponentCatalog {
  generated: string;
  version: string;
  components: ComponentCatalogEntry[];
  recipes: RecipeEntry[];
  tags: string[];
}
