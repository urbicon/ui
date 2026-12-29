<!-- @component The desktop side column of DocsLayout: the page's sections, related pages and the
     switch for all code examples. Internal to the layout. -->
<script lang="ts">
  import {
    CodeIcon,
    EyeOffIcon,
    TableOfContents,
    type TableOfContentsHeading
  } from '@urbicon-ui/blocks';
  import { useDocsI18n, useDocsLocale } from '#lib/i18n/index.js';
  import { getCodeVisibilityContext } from '#lib/stores/code-visibility.svelte.js';
  import type { RelatedLink } from './index.js';
  import { pageRailVariants } from './page-rail.variants';

  let {
    headings,
    activeId,
    related,
    showCodeToggle
  }: {
    headings: TableOfContentsHeading[];
    activeId: string;
    related?: RelatedLink[];
    showCodeToggle: boolean;
  } = $props();

  const dt = useDocsI18n();

  // `lang` goes on the kickers alone: they come from `dt`, which falls back to English
  // for a locale the docs package has no texts for, while the entries are the page's own
  // headings in the page's language.
  const locale = useDocsLocale();

  const codeVisibility = getCodeVisibilityContext();
  const styles = pageRailVariants();
</script>

<!-- Named, because every InfoCard is an <aside> too. `data-docs-toc` is part of the data-docs-*
     contract: the strip shows its own list only while this rail exists. -->
<aside class={styles.aside()} aria-label={dt('tocLandmarkLabel')} data-docs-toc>
  <p class={styles.title()}>
    <span class="meta-marker" lang={locale()}>{dt('tocOnThisPage')}</span>
  </p>
  <TableOfContents
    {headings}
    {activeId}
    subheadings="current"
    aria-label={dt('tocOnThisPage')}
    slotClasses={{ link: styles.link() }}
  />

  {#if related && related.length > 0}
    <p class={styles.kicker()}>
      <span class="meta-marker" lang={locale()}>{dt('tocRelated')}</span>
    </p>
    <nav class={styles.relatedNav()} aria-label={dt('tocRelated')}>
      {#each related as link (link.href)}
        <a href={link.href} class={styles.relatedLink()}>{link.label}</a>
      {/each}
    </nav>
  {/if}

  {#if codeVisibility && showCodeToggle}
    <p class={styles.kicker()}>
      <span class="meta-marker" lang={locale()}>{dt('tocCode')}</span>
    </p>
    <button
      type="button"
      class={styles.codeToggle()}
      onclick={() => codeVisibility.toggle()}
      aria-pressed={codeVisibility.expanded}
    >
      {#if codeVisibility.expanded}
        <EyeOffIcon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {:else}
        <CodeIcon class="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      {/if}
      <span class={styles.codeToggleLabel()} lang={locale()}>
        {codeVisibility.expanded ? dt('hideAllCode') : dt('showAllCode')}
      </span>
    </button>
  {/if}
</aside>
