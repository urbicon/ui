<script lang="ts">
  import { CodeExample, DocsLayout as DocsPageLayout, Note, NoteList } from '@urbicon-ui/docs';
  import { type Column, Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { type Employee, employees } from '../_data';

  // 10,000 rows, cycled from the shared fixture: the page claims a row count
  // the DOM never sees, and a preview is the only place a reader can check
  // that. The row number is a column of its own so scrolling shows progress;
  // without it the repeating names read as a table that is not moving.
  const largeDataset: Employee[] = Array.from({ length: 10000 }, (_, index) => ({
    ...employees[index % employees.length],
    id: index + 1
  }));

  // Widths are a choice here, not a requirement: header and rows are one
  // `<table>` with one set of column tracks, so a column without a width lines
  // up either way. The row number keeps a narrow track so the names get the
  // room.
  const virtualColumns: Column<Employee>[] = [
    { accessor: 'id', title: '#', dataType: 'number', width: '4rem' },
    { accessor: 'name', title: 'Name', sortable: true, searchable: true, width: '13rem' },
    { accessor: 'role', title: 'Role', sortable: true, searchable: true, width: '13rem' },
    { accessor: 'department', title: 'Department', sortable: true, width: '11rem' },
    { accessor: 'location', title: 'Location', sortable: true, width: '9rem' }
  ];
  const codeHeights = `<!-- text of any length: one line, then an ellipsis -->
{#snippet note(item: Order)}
  <span class="block truncate">{item.note}</span>
{/snippet}

<!-- a button in some rows only: on a touch screen it is 44 px high,
     and the class makes the cells without it as high -->
{#snippet actions(item: Order)}
  <div class="blocks-touch-height">
    {#if item.open}
      <Button size="sm">Close</Button>
    {/if}
  </div>
{/snippet}`;
</script>

<SeoMeta
  title="Virtual Scrolling - Table"
  description="Render only visible rows for large datasets with a lightweight zero-dependency virtualizer."
/>

<DocsPageLayout
  title="Virtual Scrolling"
  description="Render only visible rows for large datasets with a lightweight zero-dependency virtualizer."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
>
  <!-- No <Section> wrapper: this page has one unnamed topic, so there is
       nothing to name, no table of contents to feed and no anchor pointing
       here. A Section that renders no heading is a `<div class="relative">`
       plus an unnamed landmark. The pages in this group with more than one
       topic (filtering, selection, sorting-grouping, column-config,
       live-updates, sticky-pinning) do carry titled sections and a nav.

       `headingLevel={2}` on the examples below is load-bearing, not a
       leftover: with no section heading on the page they are the only h2,
       and dropping them to the default h3 puts an h1 -> h3 skip on the
       page (measured, 2026-08). -->
  <div class="space-y-8">
    <p class="text-text-secondary text-sm">
      <code class="text-text-primary">virtualized</code> puts all rows into one scrolling box and renders
      only those in view, about twenty in the box below. It pays from around 300 rows in one list. A table
      with pages draws only the rows of one page and does not need it.
    </p>

    <CodeExample
      headingLevel={2}
      title="10,000 Rows"
      description="Scroll the container, sort a column, search. Only the rows in view are drawn."
      code={`<!-- largeDataset: 10,000 rows, columns: theirs -->
<Table
  items={largeDataset}
  {columns}
  virtualized
  virtualHeight="400px"
/>`}
    >
      <Table
        cardsBelow="32rem"
        items={largeDataset}
        columns={virtualColumns}
        virtualized
        virtualHeight="400px"
      />
    </CodeExample>

    <p class="text-text-secondary text-sm">
      <code class="text-text-primary">virtualHeight</code> is the height of the box, column header
      and
      <a href={`${resolve('/table/sorting-grouping')}#summaries`}>summary row</a> included. It takes
      any CSS length, such as <code class="text-text-primary">'60vh'</code> or
      <code class="text-text-primary">'calc(100vh - 200px)'</code>, and is
      <code class="text-text-primary">'600px'</code> if you leave it out. The header stays at the top
      of the box and the summary row at its bottom, or under the last row when a filter leaves too few
      to fill the box.
    </p>

    <p class="text-text-secondary text-sm">
      The box holds every row, so there are no pages. With
      <a href={resolve('/table/server-processing')}>server processing</a> it holds the page that is
      loaded, and the pagination stays. Sorting, filtering, search and selection work as in any
      table. So does the keyboard, except that without pages Page Up and Page Down move by the
      height of the box. Where the table shows
      <a href={`${resolve('/table/accessibility')}#narrow-tables`}>cards</a>, nothing is
      virtualized: the cards come in pages, and <code class="text-text-primary">virtualHeight</code>
      has no effect. Both props are in the
      <a href={`${resolve('/table/table')}#api`}>API reference</a> on the Table page.
    </p>

    <CodeExample
      headingLevel={2}
      title="Equally High Rows"
      description="The table measures one row and takes that height for all. The text it writes stays on one line and ends in an ellipsis. In cells you draw yourself, keep the height equal like this:"
      code={codeHeights}
      preview={false}
    />

    <p class="text-text-secondary text-sm">
      If rows have to differ, because a text wraps or a panel opens, leave
      <code class="text-text-primary">virtualized</code> off.
    </p>

    <NoteList variant="flush">
      <Note title="No grouping">
        A virtualized table does not group, also not with server processing. It hides the grouping
        controls and shows the plain rows, whether the grouping comes from
        <code>viewDefaults</code>, the URL or storage, and warns in development. To keep the rows of
        a group together, sort by that column; to group, drop <code>virtualized</code>. A grouping
        in the URL or in storage is kept, and applies again without <code>virtualized</code>.
      </Note>

      <Note title="No sideways scrolling">
        Columns whose widths add up to more than the table are cut off at the right edge. Give them
        a <a href={`${resolve('/table/column-config')}#column-config`}>width</a> that fits, or none.
      </Note>
    </NoteList>
  </div>
</DocsPageLayout>
