<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import { type Column, Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { type Employee, employees, scriptClose } from '../_data';

  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'department', title: 'Department', groupable: true },
    { accessor: 'salary', title: 'Salary', dataType: 'number', align: 'right' }
  ];

  type Task = { id: number; title: string; priority: 'low' | 'medium' | 'high' };

  const levels = ['low', 'medium', 'high'];

  const tasks: Task[] = [
    { id: 1, title: 'Renew the certificate', priority: 'high' },
    { id: 2, title: 'Rename the staging bucket', priority: 'low' },
    { id: 3, title: 'Update the runbook', priority: 'medium' },
    { id: 4, title: 'Fix the login redirect', priority: 'high' }
  ];

  const taskColumns: Column<Task>[] = [
    { accessor: 'title', title: 'Task' },
    {
      id: 'priority',
      title: 'Priority',
      accessor: (task) => levels.indexOf(task.priority),
      formatter: (_value, task) => task.priority,
      searchable: false
    }
  ];

  // One row per entry HeaderMenu renders, with the predicate behind it from
  // utils/column-capabilities.ts. The toolbar's tools ask the same predicates.
  const menuActions = [
    { action: 'Sort ascending / descending', gate: 'always, unless sortable: false' },
    { action: 'Remove filter', gate: 'a filter on this column is active' },
    {
      action: 'Group by column / Remove grouping',
      gate: 'groupable: true, or sortable: true when groupable is unset (never while virtualized)'
    },
    {
      action: 'Summary → Sum / Average / Count / Minimum / Maximum / None',
      gate: "summable: true, or dataType: 'number' when summable is unset"
    },
    {
      action: 'Hide column',
      gate: 'always, unless hideable: false or enableColumnVisibility={false} on the table'
    },
    { action: 'Show "Salary"', gate: 'one entry per currently hidden column, named after it' }
  ];

  const codeStartSorted = `${'<' + 'script lang="ts">'}
  import { type Column, Table } from '@urbicon-ui/table';

  type Employee = {
    id: number;
    name: string;
    department: string;
    salary: number;
  };

  let { items }: { items: Employee[] } = $props();

  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'department', title: 'Department', groupable: true },
    {
      accessor: 'salary',
      title: 'Salary',
      dataType: 'number', // also offers summaries
      align: 'right'
    }
  ];
${scriptClose}

<Table
  {items}
  {columns}
  viewDefaults={{
    sort: { column: 'salary', direction: 'desc' },
    pageSize: 5
  }}
  enableSmartFilter={false}
/>`;

  const codeOwnOrder = `${'<' + 'script lang="ts">'}
  import { type Column, Table } from '@urbicon-ui/table';

  type Task = {
    id: number;
    title: string;
    priority: 'low' | 'medium' | 'high';
  };

  let { items }: { items: Task[] } = $props();

  const levels = ['low', 'medium', 'high'];

  const columns: Column<Task>[] = [
    { accessor: 'title', title: 'Task' },
    {
      id: 'priority',
      title: 'Priority',
      accessor: (task) => levels.indexOf(task.priority), // sorts by this
      formatter: (_value, task) => task.priority, // shows this
      searchable: false // search and filters would see the number
    }
  ];
${scriptClose}

<Table
  {items}
  {columns}
  viewDefaults={{ sort: { column: 'priority', direction: 'desc' } }}
  enableSmartFilter={false}
/>`;

  const codeGrouping = `<!-- items and columns: as in the first example -->
<Table
  {items}
  {columns}
  viewDefaults={{ groupBy: 'department' }}
  groupOrder={['Platform', 'Product', 'Design', 'Data']}
  enableSmartFilter={false}
/>`;

  const codeSummaries = `<!-- items and columns: as in the first example -->
<Table
  {items}
  {columns}
  viewDefaults={{ groupBy: 'department' }}
  prefs={{ defaults: { summaries: [{ column: 'salary', type: 'sum' }] } }}
  enableSmartFilter={false}
/>`;
</script>

<SeoMeta
  title="Sorting, Grouping & Summaries - Table"
  description="Sort by clicking column headers, group rows by a column, and add up numeric columns in summary rows."
/>

<DocsPageLayout
  title="Sorting, Grouping & Summaries"
  description="Sort by clicking column headers, group rows by a column, and add up numeric columns in summary rows."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
  showToc={true}
>
  <Section id="sorting" title="Sorting">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        A click on a column header sorts ascending, a second one descending, a third one clears the
        sort. One column sorts at a time.
        <code class="text-text-primary">sortDescFirst: true</code> on the column starts with
        descending, for a date, a rating or a count, and
        <code class="text-text-primary">sortable: false</code> turns sorting off for it.
      </p>

      <CodeExample
        title="Start Sorted"
        description="`viewDefaults` sets what the table starts with. Readers can still change or clear the sort."
        code={codeStartSorted}
      >
        <Table
          cardsBelow="32rem"
          items={employees}
          {columns}
          viewDefaults={{ sort: { column: 'salary', direction: 'desc' }, pageSize: 5 }}
          enableSmartFilter={false}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        A sort that comes with a shared link, or that was stored for this reader, wins over the one
        in
        <code class="text-text-primary">viewDefaults</code>;
        <a href={`${resolve('/table/url-state')}#phases`}>URL State &amp; Persistence</a> has the order.
      </p>

      <p class="text-text-secondary text-sm">
        Text sorts by the alphabet of your app's language: in English and German, <em>Ärzte</em>
        stands next to
        <em>anna</em>, and <em>Room 9</em> before <em>Room 10</em>. Rows without a value come last
        in both directions. If your numbers or dates arrive as strings, set
        <code class="text-text-primary">dataType: 'number'</code> or
        <code class="text-text-primary">dataType: 'date'</code> on the column, and
        <code class="text-text-primary">'4.70'</code> sorts as the number it is.
      </p>

      <CodeExample
        title="An Order of Your Own"
        description="A column takes no compare function. It sorts by what its accessor returns, so return the position."
        code={codeOwnOrder}
      >
        <Table
          cardsBelow="24rem"
          items={tasks}
          columns={taskColumns}
          viewDefaults={{ sort: { column: 'priority', direction: 'desc' } }}
          enableSmartFilter={false}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        To let readers filter by such a column, give them a field of your own, as in
        <a href={`${resolve('/table/filtering')}#filter-operators`}>One of Several Values</a>.
      </p>
    </div>
  </Section>

  <Section id="grouping" title="Grouping">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">groupBy</code> starts the table grouped by a column or by
        any field of your rows. It needs no flag on the column.
        <code class="text-text-primary">groupable: true</code> is for your readers: it offers the
        column in the <a href="#header-menu">header menu</a> and in the filter bar.
      </p>

      <CodeExample
        title="Grouped, in a Fixed Order"
        description="`groupOrder` names the groups that come first. The others follow, and a name without rows is skipped."
        code={codeGrouping}
      >
        <Table
          cardsBelow="32rem"
          items={employees}
          {columns}
          viewDefaults={{ groupBy: 'department' }}
          groupOrder={['Platform', 'Product', 'Design', 'Data']}
          enableSmartFilter={false}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        A grouped table shows all its rows at once: the pager goes away, and
        <code class="text-text-primary">pageSize</code> has no effect. Only when
        <a href={`${resolve('/table/server-processing')}#controls`}>your server does the paging</a> does
        the pager stay, and then each page is grouped on its own.
      </p>

      <p class="text-text-secondary text-sm">
        Groups start open, and there is no setting to start them collapsed. Readers fold one by its
        header, or all of them with the button at the left end of the column headers. In the card
        list of a narrow container, groups cannot be folded.
      </p>

      <p class="text-text-secondary text-sm">
        A sort orders the rows inside each group. It also orders the groups, by their first row,
        except those named in <code class="text-text-primary">groupOrder</code>. Rows where the
        value is <code class="text-text-primary">null</code> or missing form a group of their own.
        Its heading is translated, but <code class="text-text-primary">groupOrder</code> calls it
        <code class="text-text-primary">'Unassigned'</code> in every language.
      </p>

      <p class="text-text-secondary text-sm">
        A group is headed by what the accessor returns, not by the
        <code class="text-text-primary">formatter</code>'s text: grouped by the
        <em>Priority</em> column above, the groups are called 2, 1 and 0. For the words, give that
        column another <code class="text-text-primary">id</code>, such as
        <code class="text-text-primary">'rank'</code>, and
        <code class="text-text-primary">groupBy: 'priority'</code> reads the field instead.
      </p>

      <p class="text-text-secondary text-sm">
        Columns sort without a flag, but one with
        <code class="text-text-primary">sortable: true</code> written out is offered for grouping
        too. Set
        <code class="text-text-primary">groupable: false</code> where that makes no sense: an email
        or a note would give one group per row. The defaults of all flags are on
        <a href={resolve('/table/column-config')}>Column Configuration</a>.
      </p>

      <p class="text-text-secondary text-sm">
        A <a href={resolve('/table/virtual-scrolling')}>virtualized</a> table is never grouped. It
        ignores <code class="text-text-primary">groupBy</code>, wherever it comes from, and the
        menus do not offer it.
      </p>
    </div>
  </Section>

  <Section id="summaries" title="Summaries">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        A summary shows the sum, average, minimum, maximum or count of a column. A grouped table has
        a summary row under every group and no total for the whole table; an ungrouped one has a
        single total at the end.
      </p>

      <CodeExample
        title="Per-Group Summaries"
        description="Readers can change the summary in the header menu, or in the filter bar where there is one."
        code={codeSummaries}
      >
        <Table
          cardsBelow="32rem"
          items={employees}
          {columns}
          viewDefaults={{ groupBy: 'department' }}
          prefs={{ defaults: { summaries: [{ column: 'salary', type: 'sum' }] } }}
          enableSmartFilter={false}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        Summaries go into <code class="text-text-primary">prefs</code>, not into
        <code class="text-text-primary">viewDefaults</code>: a shared link carries the sort and the
        grouping, but not the summaries. To keep a reader's choice across reloads, name a storage
        key:
        <code class="text-text-primary"
          >{"prefs={{ storage: 'employees', defaults: { summaries: […] } }}"}</code
        >. The stored choice then wins over your defaults, even when the reader removed every
        summary. See
        <a href={`${resolve('/table/customization')}#persistence`}>What the table remembers</a>.
      </p>

      <p class="text-text-secondary text-sm">
        A summary covers every row matching the current search and filters, not the page on screen.
        A table that leaves the work to the server only holds the page it was handed, so there the
        total is that page's:
        <a href={`${resolve('/table/server-processing')}#controls`}>Server Processing</a> says what to
        do instead.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">type</code> is
        <code class="text-text-primary">sum</code>, <code class="text-text-primary">avg</code>,
        <code class="text-text-primary">min</code>, <code class="text-text-primary">max</code> or
        <code class="text-text-primary">count</code>, one per column.
        <code class="text-text-primary">count</code> counts the rows that have a value. The other
        four skip rows whose value is not a number, and show a dash when none is. The full shape is
        <code class="text-text-primary">SummaryConfig</code>, under
        <a href={`${resolve('/table/table')}#types`}>Types</a>.
      </p>

      <p class="text-text-secondary text-sm">
        The result is written like the column: a
        <code class="text-text-primary">TableColumns.number()</code> column with
        <code class="text-text-primary">format: 'currency'</code> shows its sum as an amount, and on
        a column you write by hand <code class="text-text-primary">column.formatter</code> formats
        the cells and the total. A count stays a plain number. To write a summary differently, give
        its entry in <code class="text-text-primary">summaries</code> a
        <code class="text-text-primary">formatter</code>:
        <code class="text-text-primary">{'(value: number) => string'}</code>.
      </p>

      <p class="text-text-secondary text-sm">
        Readers are offered summaries on columns with
        <code class="text-text-primary">dataType: 'number'</code>.
        <code class="text-text-primary">summable: true</code> adds a column,
        <code class="text-text-primary">summable: false</code> takes one out.
      </p>
    </div>
  </Section>

  <Section id="header-menu" title="Header Menu">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        Every column header has a <code class="text-text-primary">⋮</code> menu, visible on hover
        and keyboard focus. It is there without the filter bar, which the tables above turn off with
        <code class="text-text-primary">{'enableSmartFilter={false}'}</code>. The card list in a
        narrow container has no headers and no such menu, so there readers need the filter bar to
        sort and group.
      </p>

      <SpecTable caption="Entries of the header menu" captionHidden>
        <thead>
          <tr>
            <th>Entry</th>
            <th>Shown when</th>
          </tr>
        </thead>
        <tbody>
          {#each menuActions as item (item.action)}
            <tr>
              <th>{item.action}</th>
              <td>{item.gate}</td>
            </tr>
          {/each}
        </tbody>
      </SpecTable>

      <p class="text-text-secondary text-sm">
        A column without an <code class="text-text-primary">accessor</code>, such as one for
        buttons, has no value to sort, group or sum. Hiding and restoring columns is covered in
        <a href={`${resolve('/table/column-config')}#column-visibility`}>Column Visibility</a>.
      </p>
    </div>
  </Section>
</DocsPageLayout>
