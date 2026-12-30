<!-- Block-node dispatcher for StreamingMarkdown. Internal — not exported. -->
<script lang="ts">
  import { headingTag } from '#lib/utils/heading.js';
  import CodeBlock from '../CodeBlock/CodeBlock.svelte';
  import type { BlockNode } from '../markdown/types';
  import MdBlockSelf from './MdBlock.svelte';
  import MdInline from './MdInline.svelte';
  import type { MdRenderContext } from './md-context';

  let { block, ctx }: { block: BlockNode; ctx: MdRenderContext } = $props();

  const uid = $props.id();

  const tag = $derived(
    block.kind === 'heading' ? headingTag(ctx.headingLevelStart, { offset: block.level - 1 }) : 'h2'
  );

  // The same array while the table grows, so its cells do not run again.
  const align = $derived(block.kind === 'table' ? block.align : []);

  function alignClass(side: 'left' | 'center' | 'right' | null): string {
    if (side === 'center') return 'text-center';
    if (side === 'right') return 'text-end';
    return 'text-start';
  }
</script>

{#if block.kind === 'paragraph'}
  <p class={ctx.classes.paragraph}><MdInline nodes={block.children} {ctx} /></p>
{:else if block.kind === 'heading'}
  <svelte:element
    this={tag}
    id={ctx.headingIds?.get(block)?.id}
    class={ctx.classes[`heading${block.level}`]}
    ><MdInline nodes={block.children} {ctx} /></svelte:element
  >
{:else if block.kind === 'code-block'}
  {#if ctx.renderers?.codeBlock}
    {@render ctx.renderers.codeBlock({
      code: block.code,
      lang: block.lang,
      meta: block.meta,
      open: block.open
    })}
  {:else}
    <CodeBlock class={ctx.classes.codeBlock} code={block.code} lang={block.lang} />
  {/if}
{:else if block.kind === 'list'}
  <svelte:element
    this={block.ordered ? 'ol' : 'ul'}
    start={block.ordered ? block.start : undefined}
    class={block.ordered ? ctx.classes.listOrdered : ctx.classes.listUnordered}
  >
    {#each block.items as item, i (i)}
      <li class={item.checked === undefined ? ctx.classes.listItem : ctx.classes.taskItem}>
        {#if item.checked !== undefined}
          <!-- Named by the item's first block only: labelling by the whole item
               would read a nested sub-list into the parent checkbox's name. -->
          <input
            type="checkbox"
            checked={item.checked}
            disabled
            class={ctx.classes.taskCheckbox}
            aria-labelledby={item.children.length > 0 ? `${uid}-task-${i}` : undefined}
          />
          <div class="min-w-0 flex-1">
            {#each item.children as child, c (c)}
              {#if c === 0}
                <div id={`${uid}-task-${i}`}><MdBlockSelf block={child} {ctx} /></div>
              {:else}
                <MdBlockSelf block={child} {ctx} />
              {/if}
            {/each}
          </div>
        {:else}
          {#each item.children as child, c (c)}
            <MdBlockSelf block={child} {ctx} />
          {/each}
        {/if}
      </li>
    {/each}
  </svelte:element>
{:else if block.kind === 'blockquote'}
  <blockquote class={ctx.classes.blockquote}>
    {#each block.children as child, c (c)}
      <MdBlockSelf block={child} {ctx} />
    {/each}
  </blockquote>
{:else if block.kind === 'table'}
  <!-- Focusable scroll container (axe: scrollable-region-focusable) -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- biome-ignore-start lint/a11y/noNoninteractiveTabindex lint/a11y/useSemanticElements: a scroll container takes tabindex=0 so keyboard users can scroll it; tests and consumers select `[role="region"]`; a section would drop that attribute or repeat it as a redundant role -->
  <div
    class={ctx.classes.tableWrapper}
    role="region"
    aria-label={ctx.tableRegionLabel}
    tabindex="0"
  >
    <!-- biome-ignore-end lint/a11y/noNoninteractiveTabindex lint/a11y/useSemanticElements: closes the range above -->
    <table class={ctx.classes.table}>
      <thead>
        <tr class={ctx.classes.tableRow}>
          {#each block.header as cell, col (col)}
            <th scope="col" class={[ctx.classes.tableHeadCell, alignClass(align[col] ?? null)]}
              ><MdInline nodes={cell} {ctx} /></th
            >
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each block.rows as row, r (r)}
          <tr class={ctx.classes.tableRow}>
            {#each row as cell, col (col)}
              <td class={[ctx.classes.tableCell, alignClass(align[col] ?? null)]}
                ><MdInline nodes={cell} {ctx} /></td
              >
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{:else if block.kind === 'hr'}
  <hr class={ctx.classes.hr} />
{/if}
