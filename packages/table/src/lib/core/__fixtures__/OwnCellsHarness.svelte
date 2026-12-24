<script lang="ts">
  import { CustomCell, LinkCell, UserAvatar } from '#lib/cells/index.js';
  import Table from '../table/Table.svelte';
  import LinkAndText from './LinkAndText.svelte';

  /**
   * The built-in cells inside what a consumer draws, in columns with a `width`.
   * They end their text in an ellipsis; what stands beside them does not. With
   * `late` the neighbour arrives after the first render.
   */
  type Row = { id: number; name: string; email: string };

  let { late = false }: { late?: boolean } = $props();

  const items: Row[] = [{ id: 1, name: 'Ada', email: 'ada@example.com' }];
  const width = '8rem';
</script>

{#snippet link(row: Row)}<LinkCell item={row} href="/x" text={row.name} />{/snippet}
{#snippet linkAndText(row: Row)}<LinkCell item={row} href="/x" text="Open" /> {row.email}{/snippet}
{#snippet textAndLink(row: Row)}{row.email} <LinkCell item={row} href="/x" text="Open" />{/snippet}
{#snippet avatarAndText(row: Row)}<UserAvatar item={row} /> {row.email}{/snippet}
{#snippet custom(row: Row)}<CustomCell item={row} content={(r) => r.name} />{/snippet}
{#snippet lateSibling(row: Row)}
  <LinkCell item={row} href="/x" text={row.name} />{#if late}<button type="button">Undo</button
    >{/if}
{/snippet}

<Table
  {items}
  ariaLabel="Own cells"
  enableSmartFilter={false}
  columns={[
    { id: 'link', title: 'Link', width, cell: link },
    { id: 'linkAndText', title: 'Link and text', width, cell: linkAndText },
    { id: 'textAndLink', title: 'Text and link', width, cell: textAndLink },
    { id: 'avatarAndText', title: 'Avatar and text', width, cell: avatarAndText },
    { id: 'custom', title: 'Custom', width, cell: custom },
    { id: 'lateSibling', title: 'Late', width, cell: lateSibling },
    { id: 'wrapper', title: 'Wrapper', width, component: LinkAndText },
    {
      id: 'wrapperAndText',
      title: 'Wrapper and text',
      width,
      component: LinkAndText,
      componentProps: (row) => ({ extra: row.email })
    },
    // Control: the same component as the column's own.
    {
      id: 'held',
      title: 'Held',
      width,
      component: LinkCell,
      componentProps: () => ({ href: '/x', text: 'Open' })
    },
    // A snippet goes before the component, so its content is what counts.
    { id: 'snippetFirst', title: 'Snippet first', width, cell: link, component: LinkCell }
  ]}
/>
