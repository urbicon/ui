# @urbicon-ui/i18n

Svelte 5 runes-based internationalization. SSR-correct, package-scoped, type-safe, zero runtime dependencies.

## Why a custom i18n package

Urbicon UI is zero-dependency by design, and existing i18n libraries either predate Svelte 5 runes (`svelte-i18n`), ship a large generic runtime (`i18next`), or compile per-app and so can't ship as a reusable component-library locale source (Paraglide). This package provides exactly what the design system needs: reactive translations via `$state`/`$derived`, a **request-scoped** locale (correct under SSR), and a registry each Urbicon package (blocks, table, auth) plugs into.

The locale lives in **context**, not a module-global singleton — so concurrent SSR requests with different locales never leak into each other. Static translation data stays module-global (it's request-identical); only the mutable active locale is per-request.

## Installation

```bash
bun add @urbicon-ui/i18n
```

`@urbicon-ui/blocks`, `table`, `auth` and `docs` depend on this package and install it themselves. Add it to your own `package.json` once your code imports from it — the provider, `useI18n`, `resolveLocale`. npm and Bun may resolve the import without that entry; pnpm and Bun's isolated linker do not.

Peer dependencies: `svelte` (^5.57.1 — uses runes + `createContext`-era context). No SvelteKit needed: the package imports neither `$app/*` nor `@sveltejs/kit`, so it works in any Svelte 5 project — the request-scoped locale below is what keeps it SSR-correct wherever you render.

### One copy per app

The provider's context belongs to the copy it was imported from. When your app and blocks load two copies, `<I18nProvider locale="de">` does not reach the blocks components: they stay English. In development the browser console says so once, if `<html lang>` names another language.

**Keep every `@urbicon-ui/*` package at the same version, in every app of a workspace.** When a component ignores the locale, list the copies:

```bash
npm ls @urbicon-ui/i18n
pnpm why @urbicon-ui/i18n
bun pm ls --all | grep @urbicon-ui/i18n
```

Three cases still lead to a second one:

- **i18n has another major than the packages.** npm, Bun and Yarn 1 install both. Add i18n again at the version of the packages.
- **Two apps of a workspace are at different versions.** With Bun and Yarn 1 one of them gets two copies. Bring both to the same version and install.
- **Bun's lockfile holds another i18n for blocks than the one you add**, for instance because blocks is pinned below the latest release. `bun update` does not merge the two. Set the same version for all, delete `bun.lock` and `node_modules`, then run `bun install`.

## Quick Start

**1. Mount one provider at your app root** and feed it the initial locale.

```svelte
<!-- +layout.svelte -->
<script>
  import { I18nProvider } from '@urbicon-ui/i18n';
  let { data, children } = $props();
</script>

<I18nProvider locale={data.locale}>
  {@render children()}
</I18nProvider>
```

<!-- typecheck -->

```ts
// +layout.server.ts — resolve the locale per request (SSR), cookie + Accept-Language
import { resolveLocale } from '@urbicon-ui/i18n';
import type { LayoutServerLoad } from './$types';
export const load: LayoutServerLoad = ({ request }) => ({ locale: resolveLocale(request) });
```

**2. Read translations in components through a hook** — `useI18n()` for the global surface, or a package's `use<Package>I18n()` for its typed keys.

```svelte
<script>
  import { useI18n } from '@urbicon-ui/i18n';
  const i18n = useI18n();
</script>

<p>{i18n.t('greeting', { name: 'Ada' })}</p><p>{i18n.formatNumber(1234.5)}</p>
```

Without a provider, reads resolve against the **base locale** (`en`) — a `<Button>` renders its ARIA strings out of the box, SSR-safe, no setup. Switching the locale (below) requires a provider.

## Read-tolerant, write-strict

- **Reading** without a provider → the constant base locale (`en`). Zero-config, SSR-safe, identical on server and client (no hydration mismatch). In development the browser console warns once when `<html lang>` names another supported language, so set `lang` to the language of the page.
- **Writing** (`setLocale`) without a provider → **throws**. There is no request-scoped state to mutate — you forgot the provider. Loud by design.

## Locale switching

`setLocale` mutates the request-scoped state and re-renders reactively in place (no reload). The built-in `<LocaleSwitcher>` (from `@urbicon-ui/blocks`) does this for you; programmatically:

```svelte
<script>
  import { useI18n } from '@urbicon-ui/i18n';
  const i18n = useI18n();
</script>

<button onclick={() => i18n.setLocale('de')}>Deutsch</button>
```

Persist the choice so the next SSR request renders it — the provider's `onLocaleChange` is the hook (write the cookie `resolveLocale` reads):

```svelte
<I18nProvider
  locale={data.locale}
  onLocaleChange={(l) =>
    (document.cookie = `urbicon-locale=${l}; path=/; max-age=31536000; samesite=lax`)}
>
  {@render children()}
</I18nProvider>
```

### Root layout that itself renders translated chrome

A child `<I18nProvider>` can't serve the parent that mounts it (context only flows downward). When the **same** root component both provides i18n and renders translated chrome (header/footer), call `provideI18n` in its own script instead:

```svelte
<script>
  import { provideI18n, useI18n } from '@urbicon-ui/i18n';
  let { data, children } = $props();
  provideI18n(() => data.locale); // controlled by the load function
  const i18n = useI18n();
</script>

<header>{i18n.t('chrome.appTitle')}</header>
{@render children()}
```

## Package-scoped translations

Each Urbicon package registers its own namespaced keys so consumers get a merged, consistent translation surface without collisions. The factory returns a **hook**, `useTranslate`, re-exported as `use<Package>I18n`:

```ts
// Inside @urbicon-ui/blocks — src/lib/i18n/index.ts
import { createPackageI18n } from '@urbicon-ui/i18n';
import en from '../translations/en';

// en is the eager base; de is a lazy dynamic-import loader (see "Locale
// code-splitting" below), so English-only apps never bundle the de catalog.
export const blocksI18n = createPackageI18n(
  'blocks',
  { en },
  {
    loaders: { de: () => import('../translations/de').then((m) => m.default) }
  }
);

// The context-scoped hook (re-exported for components)
export const useBlocksI18n = blocksI18n.useTranslate;
```

```svelte
<!-- In a blocks component -->
<script>
  import { useBlocksI18n } from '#lib/i18n/index.js';
  const bt = useBlocksI18n(); // call during component init
</script>

<button aria-label={bt('dialog.close')}>×</button>
```

`bt('dialog.close')` reads the context locale **at call time**, so wrapping it in markup / `$derived` re-renders on locale change. A package key resolves through the active locale, then the provider's `fallbackLocale`, then the package's own base bundle (complete by construction, so a declared key never renders raw), then the global namespace.

### A package whose base is not English

The base bundle is `en` unless `base` names another locale. A German-only product keeps no English bundle at all:

<!-- typecheck -->

```ts
import { createPackageI18n } from '@urbicon-ui/i18n';

const de = { save: 'Speichern', greeting: 'Hallo {{name}}' } as const;

export const machI18n = createPackageI18n('mach', { de }, { base: 'de' });

machI18n.t('greeting', { name: 'Ada' }); // 'Hallo Ada' — keys are typed from the de bundle
```

`base` is a property of the package, not of the app: the provider's `fallbackLocale` and `resolveLocale`'s `defaultLocale` stay as they are. A `de`-based package under an app whose locale and fallback are `en` renders its `de` strings rather than raw keys, and without a provider its hook, `t` and `exists` resolve against `de`. Any further locales are checked against the `de` structure, exactly as they are against `en` by default.

## Type-safe keys

`createPackageI18n` is generic over the base bundle (`en`, or the locale `base` names): with `as const` (or a plain literal object) the key **and** parameter types flow straight through to the hook's `t`, so keys autocomplete and typos are compile errors.

```ts
const en = {
  dialog: { close: 'Close' },
  greeting: 'Hello {{name}}'
} as const;

const blocks = createPackageI18n('blocks', { en /*, de */ });
const t = blocks.useTranslate(); // inside a component

t('dialog.close'); // ✓ autocompletes
t('dialog.nonexistent'); // ✗ compile error — unknown key
t('greeting', { name: 'Ada' }); // ✓ param `name` inferred from {{name}}
t('greeting'); // ✗ compile error — missing required param
```

Additional **eager** locales are checked against the base structure, so a missing or misspelled key in `de` is a compile error too (key parity by construction). For **lazy** locales (below) parity is a runtime check — assert [`auditPackage`](#parity-validation-ci) on the package in a test.

> `createTypedPackage` is **deprecated** — `createPackageI18n` gives the same type safety directly.

## Pluralization

`useI18n().plural` selects the CLDR category via `Intl.PluralRules` (correct for any BCP-47 locale). Provide a `<key>_plural` entry as a JSON object of categories:

```ts
// translations
{ apple: '{{count}} apple', apple_plural: '{"one":"{{count}} apple","other":"{{count}} apples"}' }
```

```svelte
<script>
  const i18n = useI18n();
</script>

<span>{i18n.plural('apple', { count: 3 })}</span> <!-- 3 apples -->
```

Plural rules follow [Unicode CLDR](https://cldr.unicode.org/index/cldr-spec/plural-rules); `en`/`de` collapse to `one`/`other`, Slavic locales add `few`/`many`, Arabic uses the full set. Without a `_plural` object the base string is returned as-is (fail-honest — no anglocentric `+'s'` guessing).

## SSR — resolving the initial locale

`resolveLocale` derives the request's locale server-side from the persisted cookie, then `Accept-Language`, then a default. Framework-agnostic (`Request` or a `{ cookie, acceptLanguage }` object):

```ts
import { resolveLocale } from '@urbicon-ui/i18n';

resolveLocale(request); // -> 'de'
resolveLocale(request, {
  supportedLocales: ['en', 'de'],
  defaultLocale: 'en',
  cookieName: 'urbicon-locale'
});
```

`supportedLocales` defaults to the locales the registry actually has data for. Feed the result to `<I18nProvider locale={…}>` so SSR and the first client render agree (no hydration mismatch, no `navigator.language` guess).

> Fully **prerendered** (static) sites have no per-request server, so resolve the locale on the client after mount instead (read a cookie/`localStorage`, then `setLocale`). The provider's base-locale-first render keeps hydration stable.

## Formatting with `Intl` — `resolveDateLocale`

Building your own date or number component? Never hand `Intl` an `undefined` locale: it follows the _runtime_, which is your server process during SSR and the user's browser after hydration, so the same value renders two ways across the boundary. `resolveDateLocale` is the chain the library's own components use:

```ts
import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';

const i18n = useI18n();
// `explicit prop → provider locale → BASE_LOCALE`
const locale = $derived(resolveDateLocale(localeProp, i18n.locale));
new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(value);
```

The two rungs are treated differently on purpose. An explicit prop is **trusted** — any BCP 47 tag is fair game, including ones this package ships no translations for (`'ja-JP'`), and a malformed one throws from `Intl` at the call site that caused it. A provider value is **verified**, because `<I18nProvider locale={x}>` does not validate `x`: `'de_DE'` and `''` would throw at render time (an SSR 500 in a component that never saw the value), while `'xx'` and `'english'` do not throw at all — `Intl` silently resolves them to the runtime default, reintroducing the divergence through the back door. Unsupported values therefore fall back to `BASE_LOCALE` and say so in DEV.

Pass `'auto'` (or `undefined`) as the prop to mean "no explicit choice".

## Locale code-splitting (opt-in)

By default a package registers all its locale bundles eagerly. To keep non-base locales out of the initial bundle, register them as dynamic-import loaders — the base/fallback locale stays eager, the rest load on activation:

```ts
export const blocksI18n = createPackageI18n(
  'blocks',
  { en }, // eager base
  {
    loaders: {
      de: () => import('../translations/de').then((m) => m.default),
      fr: () => import('../translations/fr').then((m) => m.default)
    }
  }
);
```

Vite/Rollup splits each dynamic import into its own chunk, so only the active locale is in the initial bundle. The provider loads the active + fallback locale on mount; `setLocale` loads a target on switch. A lazy non-base initial locale renders the fallback until its chunk lands, then re-resolves reactively.

> **`@urbicon-ui/blocks` ships this way** — `en` eager, `de` lazy — so an English-only app doesn't bundle the `de` catalog.

### SSR: eager-register the lazy locale for non-base apps

The provider's on-mount load runs in a **client-only** `$effect`. So under SSR a lazy non-base initial locale (e.g. a German app) renders the _fallback_ (English) on the server and the first client paint, then flips to German once the chunk lands — a text flash and a possible hydration text mismatch. That is not acceptable as the default for a server-rendered app in that locale.

The fix is to register the bundle **eagerly, once at server/app start**. The registry is module-global and holds only static, request-identical translation data, so a single startup registration is SSR-safe (it carries no per-request state). Every package factory returns `registerLocale(locale, bundle)` for this; `@urbicon-ui/blocks` re-exports it as `registerBlocksLocale`:

<!-- typecheck -->

```ts
// src/hooks.server.ts (or any module evaluated once at server start)
import { registerBlocksLocale } from '@urbicon-ui/blocks';
import de from '@urbicon-ui/blocks/i18n/de'; // the public per-locale subpath

registerBlocksLocale('de', de);
```

`registerLocale` is **additive** (it merges the locale in without dropping the eager base) and **write-strict** (throws on an unsupported locale or a non-object bundle). The `de` catalog stays out of English-only client bundles — you only pull it in where it is actually rendered. Worth the loader split past a handful of locales; a fully eager `createPackageI18n(name, { en, de })` is simpler when you always ship both.

## Coexisting with an app-level i18n (e.g. Paraglide)

If your app uses Paraglide (or any other i18n) for its **own** strings, you don't run two locale states — you make Urbicon's provider follow the app's locale. Pass the app-i18n locale into the provider as a controlled (reactive) value:

```svelte
<!-- +layout.svelte -->
<script>
  import { I18nProvider } from '@urbicon-ui/i18n';
  import { getLocale } from '#lib/paraglide/runtime.js'; // Paraglide's reactive locale
  let { children } = $props();
</script>

<!-- getLocale() is reactive → the provider re-syncs when the app switches language -->
<I18nProvider locale={getLocale()}>
  {@render children()}
</I18nProvider>
```

When the app switches language (Paraglide's `setLocale`), `getLocale()` updates, the provider's controlled-sync pushes it into Urbicon's state, and every Urbicon component re-renders in the new language — one switch, both layers. (If you also expose an Urbicon `<LocaleSwitcher>`, route its `onLocaleChange` back into the app's `setLocale` so the two never diverge.)

> Map locale codes if they differ between systems (e.g. Paraglide `en-US` → Urbicon `en`) before passing them in.

## Error handling

Loader failures and unsupported-locale switches default to `console.warn`. Route them to telemetry by configuring an app-global handler **once at startup** (it lives on the process-wide registry — do not set it per request):

```ts
import { configureI18n } from '@urbicon-ui/i18n';
configureI18n({ onError: (e) => reportToSentry(e) });
```

## Parity validation (CI)

`auditPackage` (on the dev-only `@urbicon-ui/i18n/audit` subpath) takes the object `createPackageI18n` returned, loads its lazy `loaders` locales, then runs [`auditTranslations`](#translation-auditing) over all of its bundles against its base — `en`, or the locale `base` names. A missing nested key is an error, an extra one a warning. Assert it in a vitest test to fail CI on drift — it complements the compile-time parity the generic factory enforces for eager bundles, and covers the lazy ones:

```ts
import { auditPackage } from '@urbicon-ui/i18n/audit';
import { blocksI18n } from '#lib/i18n/index.js';

it('translations pass the audit', async () => {
  expect((await auditPackage(blocksI18n)).findings).toEqual([]);
});
```

It reads the name, the base and the bundles from the package's `source`, so it takes no `baseLocale`; it does take `auditTranslations`' `checks` and `ignoreKeys`. Bundles that are not a `createPackageI18n` package go to `auditTranslations` directly, and the `urbicon i18n` CLI, which reads bundle files rather than your package, takes `--base-locale de` (or `"baseLocale"` in `i18n.audit.json`).

> **Removed in 8.34.0:** `validatePackageTranslations`. `auditPackage` checks the same key parity, plus empty values, `{{param}}` drift and `_plural` shape. Replace `validatePackageTranslations('shop', { en, de }).errors` with `(await auditPackage(shopI18n)).errors`; `isValid` is now `ok`, and `errors` and `warnings` hold `TranslationFinding` objects (the old message is `.detail`).

## API Surface

<!-- typecheck -->

```ts
// Provider + hooks + server helper
import {
  I18nProvider, // <I18nProvider locale fallbackLocale? onLocaleChange?>
  provideI18n, // provide from a component's own script (root layouts)
  useI18n, // { locale, setLocale, availableLocales, isLoading, t, plural, exists, formatNumber, ... }
  configureI18n, // app-global error sink
  resolveLocale, // server-side initial-locale resolution
  T, // <T key params? fallback? package? />
  BASE_LOCALE, // 'en'
  SUPPORTED_LOCALES,
  isLocaleSupported
} from '@urbicon-ui/i18n';

// Package integration
import {
  createPackageI18n, // (name, { en }, { base?, loaders? }?) -> { useTranslate, t, exists, getLocales, source, ... }
  createComponentI18n,
  registerTranslationLoaders,
  registerPackages
} from '@urbicon-ui/i18n';

// Test-time audit (dev-only subpath)
import { auditPackage, auditTranslations } from '@urbicon-ui/i18n/audit';

// Deep-key utilities + types
import { getDeepValue, hasDeepKey, collectDeepKeys } from '@urbicon-ui/i18n';
import type {
  Locale,
  I18nApi,
  PackageI18n,
  CreatePackageI18nOptions,
  I18nConfigureOptions,
  LocaleSource,
  ResolveLocaleOptions,
  TranslationParams,
  TranslationOptions,
  PluralParams,
  PluralRules,
  TypedTranslationFunction,
  DeepKeys,
  DeepValue
} from '@urbicon-ui/i18n';
```

> **Breaking (major):** the module-level singleton (`i18n`, the free `t` / `plural`, `I18nService`) was **removed** — it leaked the locale across SSR requests. Mount `<I18nProvider>` / `provideI18n` and read through the hooks; replace `i18n.t(k)` → `useI18n().t(k)`, `bt(k)` → `const bt = useBlocksI18n()`.

## Supported Locales (Core)

`en`, `de` ship data. `fr`, `es`, `it`, `nl` are declared target locales (in the `Locale` union / `SUPPORTED_LOCALES`) — register your own bundles for them via `createPackageI18n`.

## Translation Auditing

Three layers catch i18n problems — untranslated strings, unused keys, and copy that bypassed i18n entirely. The data-level audit and the runtime sink ship from the main entry (dependency-free, usable in a Vitest test); the source scanner lives on the dev-only `@urbicon-ui/i18n/audit` subpath; the `urbicon i18n` CLI (`@urbicon-ui/design`) is the filesystem front end over all three.

**1. Data-level parity & quality** — `auditTranslations(packageName, bundles)` diffs locale bundles for missing/extra keys, empty values, interpolation-param drift (`{{name}}` in one locale but not another), value-equals-key placeholders, and malformed / CLDR-incomplete `_plural` objects. Pure and deterministic — run it as a test. For a `createPackageI18n` package, [`auditPackage`](#parity-validation-ci) passes the package's own bundles and base:

```ts
import { auditTranslations } from '@urbicon-ui/i18n';
import { appTranslations } from '#lib/i18n.js';

it('translations are in parity', () => {
  expect(auditTranslations('app', appTranslations).ok).toBe(true);
});
```

**2. Runtime missing-key sink** — `onMissingKey` (via `configureI18n`) fires when a key resolves nowhere and would render as its raw string. `createMissingKeyCollector()` packages it for tests/E2E — assert that nothing rendered a raw key, including dynamically-built keys a static scan can't see:

```ts
import { configureI18n, createMissingKeyCollector } from '@urbicon-ui/i18n';

const misses = createMissingKeyCollector();
configureI18n({ onMissingKey: misses.onMissingKey });
// … render / exercise the app …
expect(misses.isClean()).toBe(true);
```

**3. Source scan & CLI** — `urbicon i18n` scans your sources for **unused** keys (defined but referenced nowhere), **used-but-undefined** keys (a typo that renders raw), and **hardcoded** UI strings. Run it under Bun (it loads `.ts` locale bundles):

```bash
urbicon i18n audit src/ --translations src/lib/translations  # parity + unused + hardcoded
urbicon i18n unused --dynamic-keys 'errors.*' --json         # just the scan, allowlisting dynamic key families
```

It gates (exit 1) on parity errors, used-but-undefined keys and any source it cannot parse; unused keys and hardcoded strings are advisory (`--strict` gates them too). It reads `.svelte`, `.ts` and `.js` sources, not `.tsx`/`.jsx`, and parses `.ts`/`.js` the way `svelte/compiler` reads `<script lang="ts">`. That rejects some valid TypeScript (`using`/`await using`, `import defer`, `const` type parameters in method signatures and function types, an anonymous `export default abstract class`, `a ? (b) : c => d`); `"ignoreFiles"` in `i18n.audit.json` leaves such a file out (a trailing `*` matches every path with that prefix, subdirectories included). The pure scanner core — `scanSources`, `findUnusedKeys`, `findHardcodedStrings` — is on the `@urbicon-ui/i18n/audit` subpath for programmatic use; it parses every source with a lazily imported `svelte/compiler` and needs no TypeScript install. See the [CI gate template](https://github.com/urbicon/ui/blob/main/packages/design/templates/ci-github.yml).

## Development

```bash
bun --filter='@urbicon-ui/i18n' run dev        # svelte-package watch
bun --filter='@urbicon-ui/i18n' run build      # svelte-package
bun --filter='@urbicon-ui/i18n' run test       # vitest
```

## Related

- [`@urbicon-ui/blocks`](https://github.com/urbicon/ui/blob/main/packages/blocks/README.md) — consumes this package; exports `useBlocksI18n`, `<LocaleSwitcher>`
- [`@urbicon-ui/table`](https://github.com/urbicon/ui/blob/main/packages/table/README.md) — ships its own namespace (`table.*`), exports `useTableI18n`
- [`@urbicon-ui/auth`](https://github.com/urbicon/ui/blob/main/packages/auth/README.md) — ships EN/DE bundles; exports `useAuthLocale`
- [Architecture Overview](https://github.com/urbicon/ui/blob/main/docs/ARCHITECTURE.md#i18n)

```

```
