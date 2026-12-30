<script lang="ts" module>
  import type { TableOfContentsHeading } from './index';

  interface Entry extends TableOfContentsHeading {
    children: Entry[];
  }

  /** Nests the headings by rank. A skipped rank (h2, then h4) is one step, not two. */
  function nest(headings: TableOfContentsHeading[]): Entry[] {
    const top: Entry[] = [];
    const open: Entry[] = [];
    for (const heading of headings) {
      const entry: Entry = { ...heading, children: [] };
      while (open.length > 0 && open[open.length - 1].level >= entry.level) open.pop();
      (open.at(-1)?.children ?? top).push(entry);
      open.push(entry);
    }
    return top;
  }

  const holds = (entry: Entry, id: string): boolean =>
    entry.id === id || entry.children.some((child) => holds(child, id));
</script>

<script lang="ts">
  import { useBlocksI18n } from '#lib/i18n/index.js';
  import { getBlocksConfig, resolveSlotClasses } from '#lib/provider/index.js';
  import { ScrollSpy } from '#lib/utils/scroll-spy.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { TableOfContentsProps } from './index';
  import { type TableOfContentsSlots, tableOfContentsVariants } from './table-of-contents.variants';

  const bt = useBlocksI18n();

  let {
    headings,
    activeId,
    subheadings = 'all',
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    ...rest
  }: TableOfContentsProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const styles = $derived(unstyled ? undefined : tableOfContentsVariants());
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'TableOfContents',
      preset,
      { subheadings },
      slotClassesProp,
      tableOfContentsVariants.config
    )
  );

  const slot = (name: TableOfContentsSlots, extra?: string) => {
    const overrides = resolveClassChain(slotClasses?.[name], extra);
    return styles?.[name]({ class: overrides }) ?? overrides;
  };

  // A heading that is still being streamed has no text yet, and its link would have no name.
  const named = $derived(headings.filter(({ text }) => typeof text !== 'string' || text.trim()));
  const entries = $derived(nest(named));

  // Read only while nobody passes `activeId`, and a spy nobody reads does not listen.
  const spy = new ScrollSpy(() => named.map((heading) => heading.id));
  const current = $derived(activeId ?? spy.active);
</script>

{#snippet list(items: Entry[], name: 'list' | 'sublist')}
  <ul class={slot(name)}>
    {#each items as entry (entry.id)}
      <li>
        <a
          href="#{entry.id}"
          aria-current={entry.id === current ? 'location' : undefined}
          class={slot('link')}
        >
          {#if typeof entry.text === 'string'}{entry.text}{:else}{@render entry.text()}{/if}
        </a>
        {#if entry.children.length > 0 && (subheadings === 'all' || holds(entry, current))}
          {@render list(entry.children, 'sublist')}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<nav
  {...rest}
  aria-label={ariaLabel ?? (ariaLabelledby ? undefined : bt('tableOfContents.label'))}
  aria-labelledby={ariaLabelledby}
  class={slot('base', className)}
>
  {@render list(entries, 'list')}
</nav>
