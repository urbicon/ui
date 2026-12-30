<!--
  A shipped guide (`#lib/server/guide.ts`): the section nav from its h2s, then the
  document. The page around it brings the header, because the document's own h1 is
  dropped.
-->
<script lang="ts">
  import { Link, StreamingMarkdown } from '@urbicon-ui/blocks';
  import type { Snippet } from 'svelte';
  import type { Guide } from '#lib/server/guide.js';

  let {
    content,
    headings,
    rewriteLink = (href) => href
  }: Pick<Guide, 'content' | 'headings'> & {
    /**
     * Where a link in the document points on this site. A link that resolves in
     * the tarball (`../README.md`, `./docs/…`) does not resolve here, so each
     * route maps its document's relative links; anything else passes through.
     */
    rewriteLink?: (href: string) => string;
  } = $props();
</script>

{#snippet link({ href, children }: { href: string; children: Snippet })}
  <Link href={rewriteLink(href)}>{@render children()}</Link>
{/snippet}

{#if headings.length > 0}
  <nav aria-label="Sections" class="border-border-subtle mt-8 rounded-lg border p-4">
    <p class="text-text-tertiary font-mono text-xs tracking-[0.2em] uppercase">// Sections</p>
    <ul class="mt-3 grid gap-1.5 sm:grid-cols-2">
      {#each headings as heading (heading.id)}
        <li>
          <a href="#{heading.id}" class="text-text-secondary hover:text-primary text-sm">
            {heading.text}
          </a>
        </li>
      {/each}
    </ul>
  </nav>
{/if}

<article class="mt-10" data-docs-content>
  <StreamingMarkdown
    {content}
    size="lg"
    headingIdPrefix=""
    renderers={{ link }}
    class="text-[length:var(--docs-prose-size)]"
  />
</article>
