import type { Locale } from '@urbicon-ui/i18n';
import type { SelectSingleProps } from '#lib';

/**
 * Props interface for LocaleSwitcher component
 *
 * @summary Lets the user pick the interface language.
 * @description Convenience wrapper around Select to switch UI locales.
 * Single-select only — locale is always exactly one value. Options, value,
 * form integration, multi-select, and null-option are all owned internally
 * and intentionally not forwarded to the underlying Select. A `placeholder` or
 * `aria-label` you pass replaces the localized default. The placeholder shows
 * only while the active locale is not among `locales`, and while a locale
 * loads it is the localized loading text.
 *
 * @tag form
 * @synonym language switch
 * @related Select
 *
 * @example
 * ```svelte
 * <LocaleSwitcher />
 * ```
 *
 * @example
 * ```svelte
 * <LocaleSwitcher showFlag variant="filled" size="sm" />
 * ```
 */
export interface LocaleSwitcherProps
  extends Omit<
    SelectSingleProps<string>,
    // Owned by LocaleSwitcher's internal options/value pipeline:
    | 'options'
    | 'groups'
    | 'value'
    | 'onValueChange'
    | 'multiple'
    | 'multiPlaceholder'
    | 'nullOption'
    | 'closeOnSelect'
    | 'name'
    | 'label'
    | 'helper'
    | 'error'
    | 'field'
  > {
  /** Show flag emoji alongside locale name. @default false */
  showFlag?: boolean;

  // Redeclared from SelectSingleProps so the inheritance is a documented
  // contract rather than an accident of the Omit list.
  /**
   * Micro-interaction preset, forwarded to the inner Select trigger.
   * @default 'none'
   */
  mint?: SelectSingleProps<string>['mint'];

  /**
   * Control size, forwarded to the inner Select.
   * @default 'sm'
   */
  size?: SelectSingleProps<string>['size'];

  /**
   * Corner-radius tier, forwarded to the inner Select. Read from the wrapping
   * `TierContext` when unset.
   * @default 'modify'
   */
  tier?: SelectSingleProps<string>['tier'];

  /**
   * Text shown while the active locale is not among `locales`, in place of the
   * localized default. While a locale loads, the localized loading text is
   * shown instead.
   */
  placeholder?: string;

  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ LocaleSwitcher: {...} }}>`.
   * Resolved against the **`LocaleSwitcher`** key, not `Select`: a preset written
   * for the locale picker would otherwise style every select under the provider.
   * `defaults.Select` still applies — the resolved preset reaches Select as
   * instance `slotClasses`, so it wins over the provider's select-wide defaults
   * and loses to `slotClasses` / `class` written on this component.
   * A preset's `overrides` rules are matched against what you wrote here plus
   * Select's own variant defaults; an axis Select derives for itself (`tier`,
   * `messageType`, `error`, `open`) can match the wrong state — #360.
   */
  preset?: string;

  /** Restrict the displayed locales. Defaults to all locales registered in i18n. */
  locales?: Locale[];

  /** Called after the locale has been changed successfully. */
  onLocaleChange?: (locale: Locale) => void;
}

export { default as LocaleSwitcher } from './LocaleSwitcher.svelte';
