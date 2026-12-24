/**
 * Public API of the search module — the component-catalog schema, the discovery
 * rankers (components + icons), and the `llm.txt` section parser, behind the
 * `urbicon` CLI's `find` / `get-component` / `icons`. Pure and dependency-free;
 * consumers own the file I/O (locating the bundle via `@urbicon-ui/design-content`,
 * reading it themselves).
 */

export { ICON_CATEGORY_ORDER, type IconEntry, matchIcons, nameIcons } from './icons.js';
export {
  CLOSEST_NOTE,
  type ComponentSearch,
  isBooleanAxis,
  matchComponents,
  matchRecipes,
  searchComponents
} from './match.js';
export {
  extractSection,
  LLM_TXT_SECTIONS,
  type LlmTxtSection,
  listSections
} from './section.js';
export type {
  ComponentCatalog,
  ComponentCatalogEntry,
  ComponentCatalogPropDoc,
  ComponentCatalogVariant,
  RecipeEntry,
  RecipeFile
} from './types.js';
