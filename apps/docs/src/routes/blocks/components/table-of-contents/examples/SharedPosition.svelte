<script lang="ts">
  import { ScrollSpy, TableOfContents, type TableOfContentsHeading } from '@urbicon-ui/blocks';

  const headings: TableOfContentsHeading[] = [
    { id: 'spring', level: 2, text: 'The spring' },
    { id: 'works', level: 2, text: 'The waterworks' },
    { id: 'pipes', level: 2, text: 'The pipes' }
  ];

  const spy = new ScrollSpy(() => headings.map((heading) => heading.id));
  const current = $derived(headings.findIndex((heading) => heading.id === spy.active) + 1);
</script>

<p class="text-text-tertiary mb-4 text-sm tabular-nums">Part {current} of {headings.length}</p>

<div class="flex h-64 gap-8 overflow-y-auto">
  <TableOfContents {headings} activeId={spy.active} class="sticky top-0 w-44 shrink-0 self-start" />
  <div>
    {#each headings as { id, text } (id)}
      <h4 {id} class="text-text-primary font-semibold">{text}</h4>
      <p class="text-text-secondary mt-2 mb-32 text-sm">What there is to say about it.</p>
    {/each}
  </div>
</div>
