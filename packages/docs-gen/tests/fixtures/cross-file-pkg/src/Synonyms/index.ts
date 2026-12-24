/**
 * @description Fixture component with synonyms the catalog can use.
 * @tag form
 * @synonym modal
 * @synonym alert dialog
 */
export interface NamedProps {
  own?: string;
}

/**
 * @description Fixture component whose tag names nothing.
 * @tag form
 * @synonym modal
 * @synonym
 */
export interface UnnamedProps {
  own?: string;
}

/**
 * @description Fixture component with two names in one tag.
 * @tag form
 * @synonym modal, sheet
 */
export interface ListedProps {
  own?: string;
}
