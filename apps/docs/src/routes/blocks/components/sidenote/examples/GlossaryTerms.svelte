<script lang="ts">
  import { Link, Sidenote, StreamingMarkdown } from '@urbicon-ui/blocks';
  import type { Snippet } from 'svelte';

  const glossary: Record<string, string> = {
    cavitation: 'Bubbles of vapour that collapse on the metal and pit it.',
    head: 'The height a pump can lift water to, in metres.'
  };

  const content = `A pump with too little [head](/glossary/head) runs hot, and the
[bubbles it *draws*](/glossary/cavitation) eat the wheel. The
[manual](https://example.com/manual) has the curves.`;
</script>

{#snippet link({ href, children }: { href: string; children: Snippet })}
  {const note = $derived(glossary[href.replace('/glossary/', '')])}
  {#if note}<Sidenote term={children}>{note}</Sidenote>{:else}<Link {href}
      >{@render children()}</Link
    >{/if}
{/snippet}

<div class="@container/sidenotes w-full">
  <div class="max-w-[50ch] @4xl/sidenotes:me-64">
    <StreamingMarkdown {content} renderers={{ link }} />
  </div>
</div>
