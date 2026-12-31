<script lang="ts">
  import { Kbd } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout } from '@urbicon-ui/docs';
  import { Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { basicColumns, employees } from '../_data';

  const codeKeep = `<script lang="ts">
  import { Table, type Column } from '@urbicon-ui/table';

  type Employee = {
    id: number; name: string; role: string; department: string;
  };

  const items: Employee[] = [/* your rows */];
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'role', title: 'Role' },
    { accessor: 'department', title: 'Department' }
  ];
<\/script>

<Table
  {items}
  {columns}
  enableColumnReorder
  prefs={{
    // the name under which the browser keeps the order
    storage: 'employees',
    // the order for a user who has not moved anything yet
    defaults: { columnOrder: ['department', 'name'] }
  }}
/>`;
</script>

<SeoMeta
  title="Column Reorder - Table"
  description="Drag-and-drop column reordering with keyboard support."
/>

<DocsPageLayout
  title="Column Reorder"
  description="Drag-and-drop column reordering with keyboard support."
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
      Set <code class="text-text-primary">enableColumnReorder</code> and users can drag column
      headers into a new order. From the keyboard, focus a header and press
      <Kbd keys="Shift" />+<Kbd keys="Arrow Left/Right" /> to move that column one step.
    </p>

    <CodeExample
      headingLevel={2}
      title="Reorderable Columns"
      description="Without a storage name, as here, a reload puts the columns back."
      code={`<Table
  {items}
  {columns}
  enableColumnReorder
/>`}
    >
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 5)}
        columns={basicColumns}
        enableColumnReorder
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 5 }}
      />
    </CodeExample>

    <p class="text-text-secondary text-sm">
      Dragging takes a mouse; a finger on a touch screen does not move a column. Where the table
      shows <a href={`${resolve('/table/accessibility')}#narrow-tables`}>cards</a>, there are no
      headers to drag, and the cards list the fields in the order of
      <code class="text-text-primary">columns</code>, whatever the user has chosen for the table.
    </p>

    <CodeExample
      headingLevel={2}
      title="Keep the Order"
      description="With a storage name the order survives a reload. columnOrder lists column ids; a column you leave out follows at the end."
      code={codeKeep}
      preview={false}
    />

    <p class="text-text-secondary text-sm">
      The id of a column is its <code class="text-text-primary">id</code>, or its
      <code class="text-text-primary">accessor</code>
      where it has none. A stored order wins over
      <code class="text-text-primary">defaults</code>, which the table reads once, when it is
      created. If you pass new <code class="text-text-primary">columns</code> later, the user's
      order stays, and a column that was not there before lands at the end. The other settings of
      <code class="text-text-primary">prefs</code> are under
      <a href={`${resolve('/table/customization')}#persistence`}>What the table remembers</a>.
    </p>

    <p class="text-text-secondary text-sm">
      <code class="text-text-primary">enableColumnReorder</code> counts for the whole table: you
      cannot lock a single column, such as one with buttons, in its place. The table does not report
      a new order either, so you can store it in the browser but not send it to your server. Nor is
      there a button or a call that restores the default order. To start everyone over, give
      <code class="text-text-primary">storage</code>
      a new name; hidden columns and summaries start over with it. The prop is in the
      <a href={`${resolve('/table/table')}#api`}>API reference</a> on the Table page.
    </p>
  </div>
</DocsPageLayout>
