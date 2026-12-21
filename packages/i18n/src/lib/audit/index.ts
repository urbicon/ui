/**
 * `@urbicon-ui/i18n/audit` — the dependency-free data-level audit (Feature A,
 * also on the main entry) plus the source-scanning unused-key detector
 * (Feature B). The scanner parses `.svelte`, `.ts` and `.js` sources with a lazily
 * imported `svelte/compiler`, so this subpath stays out of the i18n runtime entry
 * and the compiler loads only when a scan actually runs.
 *
 * The CLI (`urbicon i18n`) is the filesystem front end over this pure core: it
 * globs sources, reads bundles, then calls `scanSources` + `findUnusedKeys` +
 * `auditTranslations` here.
 */

export type { I18nMissingKey, Locale, PackageSource } from '#lib/i18n/types.js';
export { isLocaleSupported, SUPPORTED_LOCALES } from '#lib/i18n/types.js';
// Re-exported so the CLI can derive defined keys from a bundle and validate
// locale tags without importing the main (Svelte-bearing) entry — keeps the node
// CLI free of Svelte runtime.
export { collectDeepKeys } from '#lib/utils/deep-keys.js';
export { makeGlobMatcher } from './glob';
export type { MissingKeyCollector, MissingKeyRecord } from './missing-key-collector';
export { createMissingKeyCollector } from './missing-key-collector';
// The data-level audit over a `createPackageI18n` package, against the base the
// package names.
export { auditPackage } from './package-audit';
export type { FindHardcodedOptions, HardcodedFinding } from './scan/hardcoded';
export { findHardcodedStrings } from './scan/hardcoded';
export type { ScanSourcesResult } from './scan/scanner';
// Usage scanner (Feature B) + hardcoded-string lint (Feature C).
export { scanSource, scanSources } from './scan/scanner';
export type { KeyUsageSite, ScanOptions, UsageScan } from './scan/types';
export type {
  AuditTranslationsOptions,
  TranslationAuditReport,
  TranslationFinding,
  TranslationFindingCode,
  TranslationFindingSeverity
} from './translations';
// Data-level translation audit (Feature A).
export { auditTranslations } from './translations';
export type {
  DynamicPrefixCoverage,
  FindUnusedOptions,
  UnusedKeyFinding,
  UnusedReport,
  UsedButUndefinedFinding
} from './unused';
export { findUnusedKeys } from './unused';
