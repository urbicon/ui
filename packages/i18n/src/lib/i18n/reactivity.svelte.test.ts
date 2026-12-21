// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { describe, expect, it } from 'vitest';
import { I18nState } from './context.svelte';
import { I18nRegistry } from './registry.svelte';

/**
 * Reactivity invariants of the split between registry data and the request-scoped
 * locale.
 *
 * Three independent reactive sources must keep `$derived` resolution live:
 *  - the registry's `SvelteMap` of package translations (re-resolve when a
 *    package registers more keys, e.g. a lazily-loaded sub-package),
 *  - its locale-keyed map of global bundles (re-resolve when a global loader's
 *    bundle arrives), and
 *  - the request-scoped `I18nState.locale` `$state` (re-resolve on `setLocale`).
 *
 * All run inside `$effect.root` + `flushSync`, no component context — but they
 * do need the DOM environment, which is why the docblock above is not optional.
 * Without it the file runs under vitest's node default, and only the web
 * transform mode consults `resolve.conditions`: Svelte resolves to its server
 * build, where `$effect.root` is a no-op that discards its callback unread. The
 * two tests that assert inside that callback then pass with `setLocale`
 * sabotaged to `return false`; only the bundle test, which asserts outside it,
 * fails.
 */
describe('reactivity', () => {
  it('$derived(registry.translate(...)) re-computes when a package registers', () => {
    const registry = new I18nRegistry();
    const cleanup = $effect.root(() => {
      let seen = '';
      const label = $derived(registry.translate('rxpkg.k', 'en', 'en'));
      $effect(() => {
        seen = label;
      });

      flushSync();
      expect(seen).toBe('rxpkg.k'); // not registered yet → raw key

      registry.registerPackage('rxpkg', { en: { k: 'REGISTERED' } });
      flushSync();
      expect(seen).toBe('REGISTERED'); // derived re-ran on the SvelteMap mutation
    });
    cleanup();
  });

  it('$derived(registry.translate(...)) re-computes when a lazily loaded bundle arrives', async () => {
    // The global loader path writes only the locale-keyed bundle map — no
    // package registers, so nothing else this read tracks would announce it.
    const registry = new I18nRegistry();
    registry.registerTranslationLoader('de', async () => ({ greeting: { hello: 'Hallo' } }));
    let seen = '';
    const cleanup = $effect.root(() => {
      const label = $derived(registry.translate('greeting.hello', 'de', 'de'));
      $effect(() => {
        seen = label;
      });
    });

    flushSync();
    expect(seen).toBe('greeting.hello');

    await registry.loadLocale('de');
    flushSync();
    expect(seen).toBe('Hallo');
    cleanup();
  });

  it('$derived over I18nState.locale re-computes on setLocale', () => {
    const registry = new I18nRegistry();
    registry.registerPackage('rxloc', { en: { k: 'EN' }, de: { k: 'DE' } });
    const state = new I18nState('en');

    const cleanup = $effect.root(() => {
      let seen = '';
      const label = $derived(registry.translate('rxloc.k', state.locale, state.fallbackLocale));
      $effect(() => {
        seen = label;
      });

      flushSync();
      expect(seen).toBe('EN');

      state.setLocale('de');
      flushSync();
      expect(seen).toBe('DE');
    });
    cleanup();
  });
});
