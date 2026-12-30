// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Locale } from './types';

type Fixture = 'SsrHarness' | 'BaseLocaleHarness';

/** Mounts a fixture on a page with that `lang`; the module says it once, so each call loads its own. */
async function warnings(lang: string, fixture: Fixture, locale?: Locale, times = 1) {
  vi.resetModules();
  const { flushSync, mount, unmount } = await import('svelte');
  const { default: Harness } = await import(`./__fixtures__/${fixture}.svelte`);
  document.documentElement.lang = lang;
  for (let i = 0; i < times; i++) {
    const app = mount(Harness, { target: document.body, props: { locale } });
    flushSync();
    await unmount(app);
  }
  return vi.mocked(console.warn).mock.calls.map(([message]) => String(message));
}

describe('a page in another language, and no provider', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
    document.documentElement.removeAttribute('lang');
  });

  it('is reported once, with the provider to mount', async () => {
    const said = await warnings('de-AT', 'SsrHarness', undefined, 2);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('lang="de-AT"');
    expect(said[0]).toContain('<I18nProvider locale="de">');
  });

  it('names the missing texts for a language the packages do not bring', async () => {
    expect((await warnings('fr', 'SsrHarness'))[0]).toContain('"Supported Locales"');
    expect((await warnings('de', 'SsrHarness'))[1]).not.toContain('"Supported Locales"');
  });

  it.each(['', 'en', 'en-GB', 'EN'])('says nothing for lang="%s"', async (lang) => {
    expect(await warnings(lang, 'SsrHarness')).toEqual([]);
  });

  it('says nothing for a language the provider does not have', async () => {
    expect(await warnings('ja', 'SsrHarness')).toEqual([]);
  });

  it('says nothing under a provider, whatever its locale', async () => {
    expect(await warnings('de', 'SsrHarness', 'de')).toEqual([]);
    expect(await warnings('de', 'SsrHarness', 'en')).toEqual([]);
  });

  it('says nothing for a package whose own base is that language', async () => {
    expect(await warnings('de', 'BaseLocaleHarness')).toEqual([]);
  });

  it('is reported by the hook of a package with an English base too', async () => {
    vi.resetModules();
    const { createPackageI18n } = await import('./package-integration');
    const { mount } = await import('svelte');
    document.documentElement.lang = 'de';
    const english = createPackageI18n('missing-provider-fixture', { en: { save: 'Save' } });
    mount(
      () => {
        english.useTranslate();
        return {};
      },
      { target: document.body }
    );
    expect(console.warn).toHaveBeenCalledTimes(1);
  });
});
