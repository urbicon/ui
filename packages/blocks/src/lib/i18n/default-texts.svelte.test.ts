// @vitest-environment jsdom
import type { Locale } from '@urbicon-ui/i18n';
import { type Component, createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import FileUpload from '#lib/components/FileUpload/FileUpload.svelte';
import Combobox from '#lib/primitives/Combobox/Combobox.svelte';
import Select from '#lib/primitives/Select/Select.svelte';
import Spinner from '#lib/primitives/Spinner/Spinner.svelte';
import SplitPane from '#lib/primitives/SplitPane/SplitPane.svelte';
import deTranslations from '#lib/translations/de.js';
import LocaleHost from './__fixtures__/LocaleHost.svelte';
import { registerBlocksLocale } from './index';

// The texts a component falls back to when the caller passes none.

let dispose: (() => void) | undefined;

beforeAll(() => registerBlocksLocale('de', deTranslations));

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

const pane = createRawSnippet(() => ({ render: () => '<p>pane</p>' }));
const pending = () => new Promise<never>(() => {});

const CASES: {
  title: string;
  component: Component<any>;
  props?: Record<string, unknown>;
  prop: string;
  en: string;
  de: string;
  /** Where the text ends up, when it is not text content. */
  read?: (body: HTMLElement) => string | null | undefined;
}[] = [
  {
    title: 'Spinner',
    component: Spinner,
    prop: 'label',
    en: 'Loading...',
    de: 'Wird geladen...',
    read: (body) => body.querySelector('[role="status"]')?.getAttribute('aria-label')
  },
  {
    title: 'Select',
    component: Select,
    props: { options: [] },
    prop: 'placeholder',
    en: 'Select...',
    de: 'Auswählen...'
  },
  {
    title: 'Combobox',
    component: Combobox,
    props: { options: [] },
    prop: 'placeholder',
    en: 'Search…',
    de: 'Suchen…',
    read: (body) => body.querySelector('input')?.placeholder
  },
  {
    title: 'Combobox without a match',
    component: Combobox,
    props: { options: [], open: true },
    prop: 'noResultsText',
    en: 'No results found',
    de: 'Keine Ergebnisse gefunden'
  },
  {
    title: 'Combobox while it searches',
    component: Combobox,
    props: { queryFn: pending, open: true },
    prop: 'loadingText',
    en: 'Loading…',
    de: 'Wird geladen…'
  },
  {
    title: 'SplitPane',
    component: SplitPane,
    props: { start: pane, end: pane },
    prop: 'handleLabel',
    en: 'Resize panes',
    de: 'Bereichsgröße ändern',
    read: (body) => body.querySelector('[role="separator"]')?.getAttribute('aria-label')
  },
  {
    title: 'FileUpload',
    component: FileUpload,
    prop: 'title',
    en: 'Drop files here or click to browse',
    de: 'Dateien hier ablegen oder zum Auswählen klicken'
  }
];

function shown(c: (typeof CASES)[number], locale: Locale, props = {}) {
  const host = mount(LocaleHost, {
    target: document.body,
    props: { locale, component: c.component, props: { ...c.props, ...props } }
  });
  dispose = () => unmount(host);
  flushSync();
  const text = (c.read ?? ((body) => body.textContent))(document.body);
  dispose();
  dispose = undefined;
  return text;
}

describe('a default text', () => {
  it.each(CASES)('of $title follows the locale, and a text passed as $prop wins', (c) => {
    expect(shown(c, 'en')).toContain(c.en);
    expect(shown(c, 'de')).toContain(c.de);
    expect(shown(c, 'de', { [c.prop]: 'Eigener Text' })).toContain('Eigener Text');
    expect(shown(c, 'de', { [c.prop]: 'Eigener Text' })).not.toContain(c.de);
  });
});
