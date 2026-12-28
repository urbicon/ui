// @vitest-environment jsdom
import { screen } from '@testing-library/dom';
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it } from 'vitest';
import CalendarLocaleHarness from './__fixtures__/CalendarLocaleHarness.svelte';

// The locale fallback chain: explicit prop → <I18nProvider> → base locale.
//
// Until 2026-07-31 every date component defaulted to the literal `'de-DE'`, so an English app
// rendered German month names unless it passed `locale` to each one by hand — the i18n provider
// governed translated strings but had no connection to `Intl` formatting. These tests pin the three
// rungs of the chain so the default cannot silently drift back to one language.
//
// Asserted on the header title, which is the shortest observable path from the resolved locale to
// the DOM (Calendar renders `formatMonthYear(year, month, locale)` there). Month names are matched
// by regex on the language-distinguishing part rather than by exact string, so the assertions
// survive an ICU data change that re-punctuates the title.
//
// `defaultMonth`/`defaultYear` pin the rendered month, so the test does not depend on the date it
// runs. March is chosen because its name differs across the three locales under test
// (März / March / mars) while being short enough to avoid abbreviation.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
});

function mountCalendar(props: Record<string, unknown>) {
  const target = document.createElement('div');
  document.body.appendChild(target);
  const component = mount(CalendarLocaleHarness, {
    target,
    props: { defaultMonth: 2, defaultYear: 2026, ...props }
  });
  flushSync();
  dispose = () => {
    unmount(component);
    target.remove();
  };
  return target;
}

/**
 * The VISIBLE header title.
 *
 * Reading the button's whole `textContent` stopped proving anything once the
 * header started reserving its width: it holds all twelve month names of the
 * active locale, hidden, so `/März/` would match on the reservation alone even
 * if the shown title were English. The visible one is the single cell in the
 * reservation stack that is not `.invisible`.
 */
function headerTitle(): string {
  const heading = screen.getByRole('button', { name: /2026/ });
  const stack = heading.querySelector('span.grid');
  if (!stack) return heading.textContent ?? '';
  const visible = [...stack.children].find((el) => !el.classList.contains('invisible'));
  return visible?.textContent ?? '';
}

describe('Calendar locale resolution', () => {
  it('falls back to the base locale (en) when no provider is mounted', () => {
    mountCalendar({});
    // The regression this guards: it used to read "März 2026" here, in an app that never
    // declared German anywhere.
    expect(headerTitle()).toMatch(/March/);
    expect(headerTitle()).not.toMatch(/März/);
  });

  it('follows the provider locale', () => {
    mountCalendar({ initialLocale: 'de' });
    expect(headerTitle()).toMatch(/März/);
  });

  // Deliberately French, not German: `de` was the old hardcoded default, so a `de` provider test
  // stays green even against an implementation that ignores the provider entirely (verified — it
  // does). A third language is the only assertion that actually proves the context is read.
  it('follows a provider locale that was never the default', () => {
    mountCalendar({ initialLocale: 'fr' });
    const title = headerTitle();
    expect(title).toMatch(/mars/i);
    expect(title).not.toMatch(/März|March/);
  });

  it('lets an explicit locale prop win over the provider', () => {
    mountCalendar({ initialLocale: 'de', locale: 'fr-FR' });
    const title = headerTitle();
    expect(title).toMatch(/mars/i);
    expect(title).not.toMatch(/März/);
  });

  it('honours an explicit locale with no provider present', () => {
    mountCalendar({ locale: 'de-DE' });
    expect(headerTitle()).toMatch(/März/);
  });
});

describe('Calendar in a locale with its own calendar', () => {
  it('names the day its cell shows', () => {
    const target = mountCalendar({ locale: 'fa-u-nu-latn' });
    const cell = target.querySelector('[data-date="2026-03-15"]');
    expect(cell?.textContent?.trim()).toBe('15');
    expect(cell?.getAttribute('aria-label')).toMatch(/\b15\b/);
    expect(cell?.getAttribute('aria-label')).toMatch(/2026/);
    expect(headerTitle()).toMatch(/2026/);
  });

  it('names one year in every view', () => {
    const target = mountCalendar({ locale: 'th', view: 'year' });
    expect(target.textContent).toContain('2026');
    expect(target.textContent).not.toContain('2569');
    dispose?.();
    expect(mountCalendar({ locale: 'th' }).textContent).not.toContain('2569');
  });
});
