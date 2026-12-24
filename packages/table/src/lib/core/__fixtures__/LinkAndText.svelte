<script lang="ts">
  import { LinkCell } from '#lib/cells/index.js';

  /** A consumer's own `component`: a built-in cell, alone or with text beside it. */
  let { item, extra = '' }: { item: { id: number }; extra?: string } = $props();
</script>

<LinkCell {item} href="https://example.com" text="Open" />
{extra}
