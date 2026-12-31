<script lang="ts">
  import { Button } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout } from '@urbicon-ui/docs';
  import { Table, type TableContext } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { basicColumns, employees } from '../_data';

  const codeLoad = `<script lang="ts">
  import { Table } from '@urbicon-ui/table';

  // items and columns: your rows and their columns
  type Details = { phone: string };
  const requests = new Map<number, Promise<Details>>();

  // One request per row, however often the row is opened.
  function loadDetails(id: number) {
    let request = requests.get(id);
    if (!request) {
      request = fetch(\`/api/employees/\${id}\`).then((r) => {
        if (!r.ok) throw new Error(r.statusText);
        return r.json();
      });
      requests.set(id, request);
      // forget a failed one: opening the row again sends a new one
      request.catch(() => requests.delete(id));
    }
    return request;
  }
<\/script>

<Table {items} {columns}>
  {#snippet expandedRowContent(item)}
    {#await loadDetails(item.id)}
      Loading…
    {:then details}
      {details.phone}
    {:catch}
      Could not load the details.
    {/await}
  {/snippet}
</Table>`;

  const codeOpen = `<script lang="ts">
  import { Button } from '@urbicon-ui/blocks';
  import { Table, type TableContext } from '@urbicon-ui/table';

  // items, columns and details (the snippet of the panel) are yours
  let table = $state<TableContext | null>(null);

  function ready(context: TableContext) {
    table = context;
    context.state.expandedItemId = 1; // this row starts open
  }

  function close() {
    if (table) table.state.expandedItemId = null;
  }
<\/script>

<Table {items} {columns} expandedRowContent={details} onReady={ready} />

<Button onclick={close}>Close</Button>
<p>Open: {table?.state.expandedItemId ?? 'none'}</p>`;

  let table = $state<TableContext | null>(null);

  function ready(context: TableContext) {
    table = context;
    context.state.expandedItemId = 1;
  }

  function close() {
    if (table) table.state.expandedItemId = null;
  }
</script>

<SeoMeta
  title="Expandable Rows - Table"
  description="Reveal additional detail for each row via an expand toggle."
/>

<DocsPageLayout
  title="Expandable Rows"
  description="Reveal additional detail for each row via an expand toggle."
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
      Provide an <code class="text-text-primary">expandedRowContent</code> snippet and every row
      gets a toggle that reveals it, with the row's item as its argument. Opening a row closes the
      one before it; add <code class="text-text-primary">multiExpand</code> to the table to keep several
      open at once.
    </p>

    <CodeExample
      headingLevel={2}
      title="Expandable Detail Panel"
      code={`<!-- items and columns: your rows and their columns -->
<Table {items} {columns}>
  {#snippet expandedRowContent(item)}
    <div class="grid grid-cols-1 gap-4 p-4 md:grid-cols-3">
      <div>
        <span class="text-xs text-text-tertiary">Email</span>
        <p class="text-sm">{item.email}</p>
      </div>
      <div>
        <span class="text-xs text-text-tertiary">Salary</span>
        <p class="text-sm">\u20AC{item.salary.toLocaleString('en-US')}</p>
      </div>
      <div>
        <span class="text-xs text-text-tertiary">Projects</span>
        <p class="text-sm">{item.projects}</p>
      </div>
    </div>
  {/snippet}
</Table>`}
    >
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 6)}
        columns={basicColumns}
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 6 }}
      >
        {#snippet expandedRowContent(item)}
          <div class="grid grid-cols-1 gap-4 p-4 md:grid-cols-3">
            <div>
              <span class="text-text-tertiary text-xs">Email</span>
              <p class="text-text-primary text-sm">{item.email}</p>
            </div>
            <div>
              <span class="text-text-tertiary text-xs">Salary</span>
              <p class="text-text-primary text-sm">
                &euro;{item.salary.toLocaleString('en-US')}
              </p>
            </div>
            <div>
              <span class="text-text-tertiary text-xs">Projects</span>
              <p class="text-text-primary text-sm">{item.projects}</p>
            </div>
          </div>
        {/snippet}
      </Table>
    </CodeExample>

    <p class="text-text-secondary text-sm">
      A click anywhere on the row opens it, except on a button, a link or a field in a cell. If you
      also pass <code class="text-text-primary">onRowClick</code>, that click does both. Every row
      gets the toggle; you cannot leave single rows out, so give the snippet a line for a row with
      nothing to show.
    </p>

    <p class="text-text-secondary text-sm">
      Where the table shows
      <a href={`${resolve('/table/accessibility')}#narrow-tables`}>cards</a>, the panel stands at
      the end of the card, below the fields that open with it. In a
      <a href={resolve('/table/virtual-scrolling')}>virtualized table</a> all rows have to be equally
      high, so leave the panel out there.
    </p>

    <CodeExample
      headingLevel={2}
      title="Load the Details When a Row Opens"
      description="The snippet runs when a row opens, so the request can start there. Keep the request per row: the table renders its rows and its cards, and shows the ones that fit, so the snippet runs twice."
      code={codeLoad}
      preview={false}
    />

    <CodeExample
      headingLevel={2}
      title="Open a Row From Code"
      description="onReady hands you the table. Its state.expandedItemId is the item.id of the open row, to read and to set."
      code={codeOpen}
    >
      <div class="w-full space-y-4">
        <Table
          cardsBelow="32rem"
          items={employees.slice(0, 3)}
          columns={basicColumns}
          enableSmartFilter={false}
          expandedRowContent={details}
          onReady={ready}
        />
        <div class="flex items-center gap-4">
          <Button size="sm" onclick={close}>Close</Button>
          <p class="text-text-secondary text-sm">Open: {table?.state.expandedItemId ?? 'none'}</p>
        </div>
      </div>
    </CodeExample>

    <p class="text-text-secondary text-sm">
      <code class="text-text-primary">onReady</code> runs in the browser, so in the server's HTML
      the row is still closed. With
      <code class="text-text-primary">multiExpand</code> the open rows are a set instead:
      <code class="text-text-primary">{'table.state.expandedItemIds = new Set([1, 3])'}</code>.
      Everything on
      <code class="text-text-primary">TableContext</code> is under
      <a href={`${resolve('/table/table')}#types`}>Types</a> on the Table page.
    </p>
  </div>
</DocsPageLayout>

{#snippet details(item: (typeof employees)[number])}
  <p class="text-text-primary text-sm">{item.email}</p>
{/snippet}
