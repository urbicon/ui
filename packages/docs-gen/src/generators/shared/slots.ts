import type { ComponentAPIData } from '../../types';

/**
 * The slot names of a component, as the extraction read them off the type of its
 * `slotClasses` prop. Both catalog surfaces take them from here: the per-component
 * `llm.txt` (`LLMDocumentationGenerator`) and the component catalog (`CatalogGenerator`).
 *
 * Names only: tv() `slots:` values are class-name arrays with no per-key documentation,
 * so there is no description to add.
 */
export function resolveSlotNames(compApi: ComponentAPIData): string[] {
  return [...new Set(compApi.slots)];
}
