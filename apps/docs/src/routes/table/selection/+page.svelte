<script lang="ts">
  import { Button } from '@urbicon-ui/blocks';
  import {
    CodeExample,
    DocsLayout as DocsPageLayout,
    Note,
    NoteList,
    Section
  } from '@urbicon-ui/docs';
  import { Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { basicColumns, employees, scriptClose, scriptOpenTs } from '../_data';

  let multiSelected = $state<typeof employees>([]);
  let controlledIds = $state<Array<string | number>>([1, 3]);

  const codeMultiSelect = `${scriptOpenTs}
  import { Table, type Column } from '@urbicon-ui/table';

  type Employee = { id: number; name: string; role: string };

  const items: Employee[] = [
    { id: 1, name: 'Emma Wilson', role: 'Staff Engineer' },
    { id: 2, name: 'Liam Chen', role: 'Product Designer' }
    // …
  ];
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'role', title: 'Role' }
  ];

  let selected = $state<Employee[]>([]);
${scriptClose}

<Table
  {items}
  {columns}
  selectionMode="multi"
  viewDefaults={{ pageSize: 4 }}
  onSelectionChange={(rows) => (selected = rows)}
/>

<p>{selected.length} selected</p>`;

  const codeSingle = `<!-- items, columns and selected as in the first example -->
<Table
  {items}
  {columns}
  selectionMode="single"
  onSelectionChange={(rows) => (selected = rows)}
/>`;

  const codeControlled = `${scriptOpenTs}
  import { Button } from '@urbicon-ui/blocks';
  import { Table } from '@urbicon-ui/table';

  // items and columns as in the first example
  let selectedIds = $state<Array<string | number>>([1, 3]);
${scriptClose}

<Table
  {items}
  {columns}
  selectionMode="multi"
  {selectedIds}
  onSelectionChange={(rows, ids) => (selectedIds = ids)}
/>

<Button onclick={() => (selectedIds = [])}>Clear selection</Button>`;
</script>

<SeoMeta
  title="Row Selection - Table"
  description="Checkbox selection for one row or many, with a select-all across every filtered page. The table owns the selected set until you pass selectedIds."
/>

<DocsPageLayout
  title="Row Selection"
  description="Checkbox selection for one row or many, with a select-all across every filtered page. The table owns the selected set until you pass selectedIds."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
  showToc={true}
>
  <Section id="modes" title="Selection Modes">
    <p class="text-text-secondary mb-6 text-sm">
      <code class="text-text-primary">selectionMode</code> switches on a checkbox column.
      <code class="text-text-primary">"multi"</code> lets the user mark any number of rows and adds
      a select-all checkbox to the header. <code class="text-text-primary">"single"</code> keeps one row
      at a time: selecting a row clears the one before.
    </p>

    <CodeExample title="Select-all spans both pages" code={codeMultiSelect}>
      <div class="w-full space-y-4">
        <Table
          cardsBelow="32rem"
          items={employees.slice(0, 8)}
          columns={basicColumns}
          selectionMode="multi"
          onSelectionChange={(items) => (multiSelected = items)}
          enableSmartFilter={false}
          viewDefaults={{ pageSize: 4 }}
        />
        <p class="text-text-secondary text-sm">{multiSelected.length} selected</p>
      </div>
    </CodeExample>

    <p class="text-text-secondary mt-8 text-sm">
      Select-all covers every row that matches the current search and filters, on every page. With
      <a href={resolve('/table/server-processing')}>server processing</a> the table holds one page,
      so select-all takes the rows of that page. Every row gets a checkbox;
      <a href="#controlled">controlled selection</a> can keep some rows out.
    </p>

    <p class="text-text-secondary mt-8 text-sm">
      The selection is a set of ids, keyed by <code class="text-text-primary">item.id</code>. A row
      without one goes by its position in the <code class="text-text-primary">items</code> array you
      passed, as <code class="text-text-primary">'__index:0'</code>,
      <code class="text-text-primary">'__index:1'</code> and so on. Rows that share an id are
      selected together. Sorting, paging and filtering change what is on screen, not the set: a
      selected row that moves to another page stays selected, and the id of a row you delete stays
      in the set until you take it out.
      <code class="text-text-primary">onSelectionChange</code> reports each change, with the selected
      rows and their ids; paging or sorting is not a change and does not fire it. A selection the table
      starts with is reported once.
    </p>
  </Section>

  <Section id="row-clicks" title="Selecting by Row Click">
    <p class="text-text-secondary mb-6 text-sm">
      In <code class="text-text-primary">"single"</code> mode a click anywhere on the row selects
      it: the checkbox is not the only target. In
      <code class="text-text-primary">"multi"</code> mode, and wherever
      <code class="text-text-primary">onRowClick</code> or expandable rows already give a click
      another meaning, only the checkbox selects.
      <code class="text-text-primary">rowClickSelects</code> decides it explicitly in either mode. Where
      the table shows cards, only the checkbox selects.
    </p>

    <CodeExample title="Single select: click the row" code={codeSingle}>
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 4)}
        columns={basicColumns}
        selectionMode="single"
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 4 }}
      />
    </CodeExample>

    <p class="text-text-secondary mt-8 text-sm">
      A row you only show somewhere else, the master/detail pattern, is not a selection.
      <code class="text-text-primary">activeRowId</code> highlights the row your
      <code class="text-text-primary">onRowClick</code> handler opened, without bringing the checkbox
      column along.
    </p>
  </Section>

  <Section id="controlled" title="Controlled Selection">
    <p class="text-text-secondary mb-6 text-sm">
      The table owns the selection until you pass
      <code class="text-text-primary">selectedIds</code>; from then on your code does. Take it over
      when the set has a life outside the table: preselected from the URL, cleared after a bulk
      action, shared with another view. If all you need is a starting value,
      <code class="text-text-primary">{'initialSelectedIds={[1, 3]}'}</code> seeds the table-owned
      selection once. Later changes to that prop are ignored, and it is ignored altogether when
      <code class="text-text-primary">selectedIds</code> is set.
    </p>

    <p class="text-text-secondary mb-6 text-sm">
      Write the <em>ids</em> from <code class="text-text-primary">onSelectionChange</code> back, not
      the rows. The ids are the whole selection. The rows are only those the table holds, which with
      <a href={resolve('/table/server-processing')}>server processing</a> is one page: ids taken from
      them would drop what is selected on the others.
    </p>

    <CodeExample title="Buttons and checkboxes write the same set" code={codeControlled}>
      <div class="w-full space-y-4">
        <div class="flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            onclick={() => (controlledIds = employees.slice(0, 6).map((e) => e.id))}
          >
            Select all six
          </Button>
          <Button size="sm" onclick={() => (controlledIds = [])}>Clear</Button>
          <span class="text-text-secondary text-sm">{controlledIds.length} selected</span>
        </div>
        <Table
          cardsBelow="32rem"
          items={employees.slice(0, 6)}
          columns={basicColumns}
          selectionMode="multi"
          selectedIds={controlledIds}
          onSelectionChange={(items, ids) => (controlledIds = ids)}
          enableSmartFilter={false}
          viewDefaults={{ pageSize: 6 }}
        />
      </div>
    </CodeExample>

    <p class="text-text-secondary mt-8 text-sm">
      An empty array means nothing is selected, <code class="text-text-primary">undefined</code>
      hands the selection back to the table. Setting
      <code class="text-text-primary">selectedIds</code> yourself, as the Clear button does, calls
      <code class="text-text-primary">onSelectionChange</code> too; ids the table already has do
      not. To keep a selection across reloads, let the table own it and turn on
      <code class="text-text-primary">persistSelection</code> in the
      <a href={`${resolve('/table/customization')}#persistence`}>preferences</a>: a controlled one
      is never stored.
    </p>

    <p class="text-text-secondary mt-8 text-sm">
      The table has no setting for rows that cannot be selected. Filter the ids instead, and the
      checkbox of such a row stays empty:
      <code class="text-text-primary"
        >{'onSelectionChange={(rows, ids) => (selectedIds = ids.filter(isAllowed))}'}</code
      >, where <code class="text-text-primary">isAllowed</code> is your own test of an id. While such
      a row is among the matches, select-all never counts as complete, so it no longer clears the selection:
      give the user a button for that.
    </p>

    <NoteList variant="flush" class="mt-8">
      <Note title="Write every change back">
        When <code>onSelectionChange</code> does not feed
        <code>selectedIds</code>, clicks still change the screen and nothing warns; the next change
        to the prop then throws the user's clicks away.
      </Note>
    </NoteList>

    <p class="text-text-secondary mt-8 text-sm">
      Every prop with its default is in the
      <a href={`${resolve('/table/table')}#api`}>API reference</a> on the Table page.
    </p>
  </Section>
</DocsPageLayout>
