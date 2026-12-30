<script lang="ts">
  import type { StreamingMarkdownProps } from '../index';
  import StreamingMarkdown from '../StreamingMarkdown.svelte';

  let props: StreamingMarkdownProps = $props();
</script>

{#snippet link({
  href,
  children,
  text
}: {
  href: string;
  children: import('svelte').Snippet;
  text: string;
})}<a data-link {href} aria-label={text}>{@render children()}</a>{/snippet}

<StreamingMarkdown {...props} renderers={{ link }} />
