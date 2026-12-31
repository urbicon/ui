<script lang="ts">
  import { Badge } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout } from '@urbicon-ui/docs';
  import { type Column, resolveColumnId, Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { basicColumns, type Employee, employees, scriptClose, scriptOpenTs } from '../_data';
  import HeatCell from './HeatCell.svelte';
  import heatCellSource from './HeatCell.svelte?raw';

  const formatterColumns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    {
      accessor: 'salary',
      title: 'Salary',
      dataType: 'number',
      align: 'right',
      formatter: (value, _item, locale) =>
        Number(value).toLocaleString(locale, {
          style: 'currency',
          currency: 'EUR',
          maximumFractionDigits: 0
        })
    },
    {
      accessor: 'projects',
      title: 'Projects',
      formatter: (value) => (value === 1 ? '1 project' : `${value} projects`)
    }
  ];

  const codeFormatter = `${scriptOpenTs}
  import { Table, type Column } from '@urbicon-ui/table';

  type Employee = {
    id: number; name: string; salary: number; projects: number;
  };

  const items: Employee[] = [
    { id: 1, name: 'Emma Wilson', salary: 142000, projects: 12 },
    { id: 2, name: 'Liam Chen', salary: 98000, projects: 8 }
    // …
  ];

  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    {
      accessor: 'salary',
      title: 'Salary',
      dataType: 'number',
      align: 'right',
      formatter: (value, item, locale) =>
        Number(value).toLocaleString(locale, {
          style: 'currency',
          currency: 'EUR',
          maximumFractionDigits: 0
        })
    },
    {
      accessor: 'projects',
      title: 'Projects',
      formatter: (value) =>
        value === 1 ? '1 project' : \`\${value} projects\`
    }
  ];
${scriptClose}

<Table {items} {columns} />`;

  const codeHeatUse = `${scriptOpenTs}
  import { Table, type Column } from '@urbicon-ui/table';
  import HeatCell from './HeatCell.svelte';

  // Employee and items: your rows, with a number in \`projects\`
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    {
      accessor: 'projects',
      title: 'Projects',
      component: HeatCell,
      componentProps: (item) => ({ max: 18 })
    }
  ];
${scriptClose}

<Table {items} {columns} />`;
</script>

{#snippet statusCell(_item: unknown, value: unknown)}
  <Badge
    intent={value === 'active' ? 'success' : value === 'on-leave' ? 'warning' : 'danger'}
    size="xs"
  >
    {value}
  </Badge>
{/snippet}

{#snippet projectsCell(_item: unknown, value: unknown)}
  {const count = $derived(Number(value) || 0)}
  <div class="flex items-center gap-2">
    <div class="bg-surface-subtle h-1.5 w-16 overflow-hidden rounded-full">
      <div
        class="bg-primary h-full rounded-full"
        style="width: {Math.min((count / 20) * 100, 100)}%"
      ></div>
    </div>
    <span class="text-text-secondary text-xs">{count}</span>
  </div>
{/snippet}

{#snippet employeeCell(item: { name: string; email: string })}
  <div class="flex items-center gap-3">
    <div
      class="bg-primary-subtle text-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold"
    >
      {item.name
        .split(' ')
        .map((n: string) => n[0])
        .join('')}
    </div>
    <div class="min-w-0">
      <p class="text-text-primary truncate text-sm font-medium">{item.name}</p>
      <p class="text-text-tertiary truncate text-xs">{item.email}</p>
    </div>
  </div>
{/snippet}

<SeoMeta
  title="Custom Cells - Table"
  description="Draw the cells of a column yourself: as formatted text, with a snippet, or with a component of your own."
/>

<DocsPageLayout
  title="Custom Cells"
  description="Draw the cells of a column yourself: as formatted text, with a snippet, or with a component of your own."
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
      A column takes a <code class="text-text-primary">formatter</code> for text, a
      <code class="text-text-primary">cell</code> snippet for markup, or a
      <code class="text-text-primary">component</code>. Whatever they draw, search, sort, grouping
      and summaries keep working on the accessor's output. For currencies, dates, links and badges
      there may already be a
      <a href={`${resolve('/table/table')}#column-factories`}>column factory</a>.
    </p>

    <CodeExample
      headingLevel={2}
      title="Formatted Text"
      description="A formatter gets the value, the row and the language of the table, and returns the text of the cell."
      code={codeFormatter}
    >
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 4)}
        columns={formatterColumns}
        enableSmartFilter={false}
      />
    </CodeExample>

    <p class="text-text-secondary text-sm">
      The formatter also writes the column's sum, average, minimum and maximum in the
      <a href={`${resolve('/table/sorting-grouping')}#summaries`}>summary row</a>. A total belongs
      to no row, so <code class="text-text-primary">item</code> is an empty object there: a
      formatter that reads <code class="text-text-primary">item.currency</code> needs a fallback.
      Where it returns <code class="text-text-primary">null</code>, the table writes the value as it
      does without a formatter.
    </p>

    <CodeExample
      headingLevel={2}
      title="Status Badges & Progress Bars"
      description="A snippet gets the row and the value of the accessor."
      code={`<script lang="ts">
  import { Table, type Column } from '@urbicon-ui/table';
  import { Badge } from '@urbicon-ui/blocks';

  type Employee = {
    id: number; name: string; role: string;
    status: string; projects: number;
  };

  const items: Employee[] = [
    {
      id: 1, name: 'Emma Wilson', role: 'Staff Engineer',
      status: 'active', projects: 12
    }
    // …
  ];

  // The snippets below are in scope here.
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'role', title: 'Role' },
    { accessor: 'status', title: 'Status', cell: statusCell },
    { accessor: 'projects', title: 'Projects', cell: projectsCell }
  ];
<\/script>

{#snippet statusCell(item: Employee, value: unknown)}
  <Badge
    intent={value === 'active' ? 'success' : 'warning'}
    size="xs"
  >{value}</Badge>
{/snippet}

{#snippet projectsCell(item: Employee, value: unknown)}
  <div class="flex items-center gap-2">
    <div class="h-1.5 w-16 rounded-full bg-surface-subtle">
      <div
        class="h-full rounded-full bg-primary"
        style="width: {(Number(value) / 20) * 100}%"
      ></div>
    </div>
    <span class="text-xs">{value}</span>
  </div>
{/snippet}

<Table {items} {columns} />`}
    >
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 6)}
        columns={[
          { accessor: 'name', title: 'Name', sortable: true },
          { accessor: 'role', title: 'Role' },
          { accessor: 'status', title: 'Status', cell: statusCell },
          { accessor: 'projects', title: 'Projects', cell: projectsCell }
        ] as Column<Employee>[]}
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 6 }}
      />
    </CodeExample>

    <CodeExample
      headingLevel={2}
      title="Several Fields in One Cell"
      description="The snippet has the whole row, so a cell can show more than its own field. The column still sorts by its accessor, here the name."
      code={`<script lang="ts">
  import { Table, type Column } from '@urbicon-ui/table';

  // Employee and items: your rows, with name, email and department
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Employee', cell: employeeCell },
    { accessor: 'department', title: 'Department' }
  ];
<\/script>

{#snippet employeeCell(item: Employee)}
  <div class="flex items-center gap-3">
    <div class="bg-primary-subtle text-primary flex h-8 w-8 shrink-0
             items-center justify-center rounded-full text-xs font-bold">
      {item.name.split(' ').map((n) => n[0]).join('')}
    </div>
    <div class="min-w-0">
      <p class="text-sm font-medium truncate">{item.name}</p>
      <p class="text-xs text-text-tertiary truncate">{item.email}</p>
    </div>
  </div>
{/snippet}

<Table {items} {columns} />`}
    >
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 6)}
        columns={[
          { accessor: 'name', title: 'Employee', cell: employeeCell },
          { accessor: 'department', title: 'Department' }
        ] as Column<Employee>[]}
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 6 }}
      />
    </CodeExample>

    <p class="text-text-secondary text-sm">
      A button or a link in a cell keeps its click: <code class="text-text-primary">onRowClick</code
      >
      does not fire for it, and you need no
      <code class="text-text-primary">stopPropagation</code>.
    </p>

    <CodeExample
      headingLevel={2}
      title="A Component as Cell"
      description="A cell that grows past a few lines is easier to keep in a file of its own. The component gets the row as item, not the value. This one is HeatCell.svelte."
      code={heatCellSource}
      preview={false}
    />

    <CodeExample
      headingLevel={2}
      title="Using the Component"
      description="componentProps returns the other props, for each row."
      code={codeHeatUse}
    >
      <Table
        cardsBelow="24rem"
        items={employees}
        columns={[
          { accessor: 'name', title: 'Name' },
          {
            accessor: 'projects',
            title: 'Projects',
            component: HeatCell,
            componentProps: () => ({ max: 18 })
          }
        ] as Column<Employee>[]}
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 6 }}
      />
    </CodeExample>

    <p class="text-text-secondary text-sm">
      Give every prop except <code class="text-text-primary">item</code> a default, as
      <code class="text-text-primary">max</code> has here: with a required one TypeScript rejects
      the component. The names <code class="text-text-primary">size</code> and
      <code class="text-text-primary">align</code> are taken: outside of cards the table overwrites
      them with its own. The colours in this cell are fixed
      <code class="text-text-primary">oklch()</code> values and stay the same in dark mode; use design
      tokens for a cell that should follow the theme.
    </p>

    <CodeExample
      headingLevel={2}
      title="One Snippet for Every Column"
      description="A cell snippet inside the table draws all columns and gets the column as its third argument. resolveColumnId returns the column's id, or its accessor where it has none."
      code={`<script lang="ts">
  import { resolveColumnId, Table, type Column } from '@urbicon-ui/table';
  import { Badge } from '@urbicon-ui/blocks';

  // Employee, items and columns: your rows and their columns
<\/script>

<Table {items} {columns}>
  {#snippet cell(item: Employee, value: unknown, column: Column<Employee>)}
    {#if resolveColumnId(column) === 'department'}
      <Badge variant="outlined" intent="neutral" size="xs">{value}</Badge>
    {:else}
      <span class="text-sm">{value}</span>
    {/if}
  {/snippet}
</Table>`}
    >
      <Table
        cardsBelow="32rem"
        items={employees.slice(0, 4)}
        columns={basicColumns}
        enableSmartFilter={false}
        viewDefaults={{ pageSize: 4 }}
      >
        {#snippet cell(_item: Employee, value: unknown, column: Column<Employee>)}
          {#if resolveColumnId(column) === 'department'}
            <Badge variant="outlined" intent="neutral" size="xs">{value}</Badge>
          {:else}
            <span class="text-sm">{value}</span>
          {/if}
        {/snippet}
      </Table>
    </CodeExample>

    <p class="text-text-secondary text-sm">
      With this snippet in place, the columns' own <code class="text-text-primary">cell</code>,
      <code class="text-text-primary">component</code> and
      <code class="text-text-primary">formatter</code> no longer draw anything, an actions column
      included. To keep a column's own snippet, render it in a branch:
      <code class="text-text-primary"
        >{'{:else if column.cell}{@render column.cell(item, value)}'}</code
      >. If only some columns need drawing, give those a
      <code class="text-text-primary">cell</code> instead. When one column has several, the order is
      <code class="text-text-primary">cell</code>,
      <code class="text-text-primary">component</code>,
      <code class="text-text-primary">formatter</code>. The types are under
      <a href={`${resolve('/table/table')}#types`}>Types</a> on the Table page.
    </p>
  </div>
</DocsPageLayout>
