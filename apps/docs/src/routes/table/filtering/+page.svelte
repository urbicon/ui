<script lang="ts">
  import { Input, Select, SpecTable } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import { type Column, createTableView, Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { type Employee, employees, scriptClose } from '../_data';

  // The columns the first example prints.
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'role', title: 'Role' },
    { accessor: 'department', title: 'Department', groupable: true },
    { accessor: 'location', title: 'Location' }
  ];

  const view = createTableView({ defaults: { pageSize: 6 } });

  const cities = ['Berlin', 'Hamburg', 'Munich'].map((city) => ({ value: city, label: city }));

  let locations = $state(['Berlin', 'Munich']);

  const shown = $derived(
    locations.length > 0
      ? employees.filter((employee) => locations.includes(employee.location))
      : employees
  );

  // Which operator the menu offers for which `dataType` is `OPERATORS_BY_TYPE`
  // in SmartFilterBar/FilterPanel.svelte; the matching itself is `useFiltering`.
  const operators = [
    {
      op: 'contains',
      matches: 'The text anywhere in the value',
      offeredFor: 'text (the default)'
    },
    {
      op: 'equals',
      matches: 'The whole value as it is in your rows; on a date column, the whole day',
      offeredFor: 'text, number, date (labelled “on date”)'
    },
    { op: 'startsWith', matches: 'The beginning of the value', offeredFor: 'text' },
    { op: 'endsWith', matches: 'The end of the value', offeredFor: 'text' },
    {
      op: 'greaterThan',
      matches: 'Larger numbers, or later dates',
      offeredFor: 'number, date (labelled “after”)'
    },
    {
      op: 'lessThan',
      matches: 'Smaller numbers, or earlier dates',
      offeredFor: 'number, date (labelled “before”)'
    }
  ];

  const employeeSetup = `  type Employee = {
    id: number;
    name: string;
    role: string;
    department: string;
    location: string;
  };

  let { items }: { items: Employee[] } = $props();

  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'role', title: 'Role' },
    { accessor: 'department', title: 'Department', groupable: true },
    { accessor: 'location', title: 'Location' }
  ];`;

  const codeFilterBar = `${'<' + 'script lang="ts">'}
  import { type Column, Table } from '@urbicon-ui/table';

${employeeSetup}
${scriptClose}

<Table
  {items}
  {columns}
  searchPlaceholder="Search employees..."
  viewDefaults={{ pageSize: 6 }}
/>`;

  const codeStartFiltered = `<!-- items and columns: as in the first example -->
<Table
  {items}
  {columns}
  viewDefaults={{
    filters: [
      { column: 'department', operator: 'equals', value: 'Platform' }
    ]
  }}
/>`;

  const codeOneOf = `${'<' + 'script lang="ts">'}
  import { Select } from '@urbicon-ui/blocks';
  // imports, items and columns: as in the first example

  const cities = ['Berlin', 'Hamburg', 'Munich'].map((city) => ({
    value: city,
    label: city
  }));

  let locations = $state(['Berlin', 'Munich']);

  const shown = $derived(
    locations.length > 0
      ? items.filter((item) => locations.includes(item.location))
      : items
  );
${scriptClose}

<Select
  multiple
  bind:value={locations}
  options={cities}
  label="Location"
/>

<Table items={shown} {columns} />`;

  const codeDateColumns = `import { type Column, TableColumns } from '@urbicon-ui/table';

type Booking = {
  id: number;
  bookedAt: string;
  paidAt: string;
  sentAt: string;
};

const columns: Column<Booking>[] = [
  // Shows and filters days in the reader's time zone
  TableColumns.date<Booking>('bookedAt', 'Booked'),

  // Shows and filters days in UTC, the same for every reader
  TableColumns.date<Booking>('paidAt', 'Paid', { timezone: 'UTC' }),

  // Written by hand: without a timezone, the filter counts days in UTC
  {
    accessor: 'sentAt',
    title: 'Sent',
    dataType: 'date',
    timezone: 'local'
  }
];`;

  const codeExternalSearch = `${'<' + 'script lang="ts">'}
  import { Input } from '@urbicon-ui/blocks';
  import { type Column, createTableView, Table } from '@urbicon-ui/table';

${employeeSetup}

  const view = createTableView({ defaults: { pageSize: 6 } });

  function search(term: string) {
    view.search = term;
    view.page = 1; // writing view.search does not reset the page
  }
${scriptClose}

<Input
  bind:value={() => view.search, search}
  label="Search from outside the table"
  placeholder="Try 'platform' or 'berlin'..."
  clearable
/>

<Table {items} {columns} {view} />`;
</script>

<SeoMeta
  title="Filtering & Search - Table"
  description="The search field and the column filters of the table: what they match, how to start filtered, how days are counted on date columns, and how to search from a field of your own."
/>

<DocsPageLayout
  title="Filtering & Search"
  description="The search field and the column filters of the table: what they match, how to start filtered, how days are counted on date columns, and how to search from a field of your own."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
  showToc={true}
>
  <Section id="filtering" title="Smart Filter Bar">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        Every table has a filter bar above it, with a search field and tools for filters, sorting,
        grouping, summaries and column visibility. You don't have to turn it on;
        <code class="text-text-primary">{'enableSmartFilter={false}'}</code> removes it.
      </p>

      <CodeExample title="Search and Filter" code={codeFilterBar}>
        <Table
          cardsBelow="32rem"
          items={employees}
          {columns}
          searchPlaceholder="Search employees..."
          viewDefaults={{ pageSize: 6 }}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        The search finds a row when one visible column contains the whole term, in upper or lower
        case: <em>emma platform</em> finds nothing, because name and department are two columns. It
        reads the value from your data, not the text in the cell, so an amount shown as
        <em>€1,200.00</em> is found by <code class="text-text-primary">1200</code>.
        <code class="text-text-primary">searchable: false</code> on a
        <a href={resolve('/table/column-config')}>column</a> takes it out of the search and out of the
        filters.
      </p>

      <p class="text-text-secondary text-sm">
        The search starts 300 ms after the last keystroke, and
        <code class="text-text-primary">searchDebounceMs</code> changes that. If the table fetches
        its rows through
        <a href={resolve('/table/server-processing')}><code>source.query</code></a>, the 300 ms are
        the
        <code class="text-text-primary">debounceMs</code> of the
        <code class="text-text-primary">source</code>; for a search,
        <code class="text-text-primary">searchDebounceMs</code> wins over it. All props are in the
        <a href={`${resolve('/table/table')}#api`}>API reference</a>.
      </p>
    </div>
  </Section>

  <Section id="filter-operators" title="Column Filters">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        The filter button lists the visible columns. The
        <code class="text-text-primary">dataType</code> of a column decides which operators it
        offers: text without one, and also for
        <code class="text-text-primary">boolean</code>,
        <code class="text-text-primary">email</code> and
        <code class="text-text-primary">url</code>. Upper and lower case make no difference.
      </p>

      <SpecTable caption="Filter operators" captionHidden>
        <thead>
          <tr>
            <th>Operator</th>
            <th>Matches</th>
            <th>Offered for</th>
          </tr>
        </thead>
        <tbody>
          {#each operators as item (item.op)}
            <tr>
              <th><code class="text-text-primary">{item.op}</code></th>
              <td>{item.matches}</td>
              <td>{item.offeredFor}</td>
            </tr>
          {/each}
        </tbody>
      </SpecTable>

      <p class="text-text-secondary text-sm">
        A row has to match every filter. There is no "one of these": a filter for
        <em>Berlin</em> and another for <em>Munich</em> on the same column leave no rows. Where readers
        need that, filter the rows yourself before you pass them on:
      </p>

      <CodeExample title="One of Several Values" code={codeOneOf}>
        <div class="w-full space-y-4">
          <Select multiple bind:value={locations} options={cities} label="Location" />
          <Table cardsBelow="32rem" items={shown} {columns} />
        </div>
      </CodeExample>

      <p class="text-text-secondary text-sm">
        When fewer rows are left than the reader's page needs, the table shows the last page there
        is. To start at the first one, <a href="#external-search">create the view yourself</a> and
        write
        <code class="text-text-primary">view.page = 1</code> with every change.
      </p>

      <p class="text-text-secondary text-sm">
        For a column with a few fixed values, such as a status, leave the
        <code class="text-text-primary">dataType</code> out or set it to
        <code class="text-text-primary">'text'</code>. The filter then offers up to 20 values from
        your rows to click, under <em>Quick values</em>. A click uses the operator chosen above it,
        at first <code class="text-text-primary">contains</code>, so
        <em>active</em> also finds <em>inactive</em> until the reader picks
        <code class="text-text-primary">equals</code>. On a true/false column readers type
        <code class="text-text-primary">true</code> or
        <code class="text-text-primary">false</code>, although its cells say <em>Yes</em> and
        <em>No</em>; without a <code class="text-text-primary">dataType</code> they can click the two
        instead.
      </p>

      <p class="text-text-secondary text-sm">
        A row without a value matches no filter. "Less than 10" lists the rows with a number below
        10, not the rows where the number is missing.
      </p>
    </div>
  </Section>

  <Section id="start-filtered" title="Start Filtered">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        Pass the filters in <code class="text-text-primary">viewDefaults</code>. Each one shows as a
        chip in the filter bar, and readers can remove it.
      </p>

      <CodeExample title="Only the Platform Department" code={codeStartFiltered}>
        <Table
          cardsBelow="32rem"
          items={employees}
          {columns}
          viewDefaults={{
            filters: [{ column: 'department', operator: 'equals', value: 'Platform' }]
          }}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">column</code> is the
        <code class="text-text-primary">id</code> of a column, or its
        <code class="text-text-primary">accessor</code> if it has none.
        <code class="text-text-primary">operator</code> is one of the six in the table above, and
        <code class="text-text-primary">value</code> is always a string:
        <code class="text-text-primary">'100000'</code> for a number,
        <code class="text-text-primary">'2021-03-15'</code> for a day. A filter with an empty
        <code class="text-text-primary">value</code> keeps every row. The type is
        <code class="text-text-primary">Filter</code>, under
        <a href={`${resolve('/table/table')}#types`}>Types</a>.
      </p>

      <p class="text-text-secondary text-sm">
        With <code class="text-text-primary">{"source={{ processing: 'server', … }}"}</code> the
        table filters nothing itself. It hands the same array to
        <a href={resolve('/table/server-processing')}>your backend</a>.
      </p>
    </div>
  </Section>

  <Section id="date-columns" title="Date Columns">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        On a <code class="text-text-primary">TableColumns.date()</code> column, a filter for a day finds
        the rows whose cells show that day. The whole day counts: a row stamped 09:00 on March 15 is on
        March 15, and neither before nor after it.
      </p>

      <CodeExample
        title="Which Time Zone Counts"
        code={codeDateColumns}
        language="typescript"
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        If your rows hold days without a time, keep them as text:
        <code class="text-text-primary">'2021-03-15'</code> is that day in every time zone.
        <code class="text-text-primary">new Date('2021-03-15')</code> is midnight in UTC, which is
        still March 14 in New York, unless the column has
        <code class="text-text-primary">timezone: 'UTC'</code>.
      </p>

      <p class="text-text-secondary text-sm">If a date filter finds other rows than you expect:</p>

      <ul>
        <li>
          The table reads <code class="text-text-primary">Date</code> objects, epoch milliseconds
          and ISO text such as <code class="text-text-primary">2021-03-15T09:00:00Z</code>. Text in
          another format, such as <code class="text-text-primary">15.03.2021</code>, matches no date
          filter.
        </li>
        <li>
          A filter <code class="text-text-primary">value</code> with a time of day, which only your code
          can set, compares to the moment instead of the day.
        </li>
        <li>
          A server that renders the page does not know the reader's time zone and counts in UTC. A
          table that starts with a date filter can therefore swap a few rows when the page loads. A
          named
          <code class="text-text-primary">timezone</code>, such as
          <code class="text-text-primary">'UTC'</code> or
          <code class="text-text-primary">'Europe/Berlin'</code>, prevents that.
        </li>
      </ul>
    </div>
  </Section>

  <Section id="external-search" title="Search from Outside">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        To search from a field of your own, create the table's view yourself. The view is the object
        that holds the search, sort, filters, page, page size and grouping, and the table follows
        what you write to it.
      </p>

      <CodeExample
        title="External Search Field"
        description="Both fields show the same term, whichever you type into."
        code={codeExternalSearch}
      >
        <div class="w-full space-y-4">
          <Input
            bind:value={
              () => view.search,
              (term) => {
                view.search = term;
                view.page = 1;
              }
            }
            label="Search from outside the table"
            placeholder="Try 'platform' or 'berlin'..."
            clearable
          />
          <Table cardsBelow="32rem" items={employees} {columns} {view} />
        </div>
      </CodeExample>

      <p class="text-text-secondary text-sm">
        Writing <code class="text-text-primary">view.search</code>
        <strong class="text-text-primary">does not reset the page</strong>: a reader on page 3 would
        get page 3 of the results, so write
        <code class="text-text-primary">view.page = 1</code> with it. The same goes for a button of
        your own that filters:
        <code class="text-text-primary"
          >{"view.filters = [{ column: 'location', operator: 'equals', value: 'Berlin' }]"}</code
        >. Rows you pass as <code class="text-text-primary">items</code> follow your field at once, without
        the 300 ms wait.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">view</code> replaces
        <code class="text-text-primary">viewDefaults</code>, and passing both throws: what the table
        starts with goes to <code class="text-text-primary">createTableView</code>. The same view
        can also live in the address bar or in storage; see
        <a href={resolve('/table/url-state')}>URL State &amp; Persistence</a>. To store everything
        but the search, name the rest in
        <code class="text-text-primary">axes</code>:
        <code class="text-text-primary"
          >{"bindViewToStorage(view, { key: 'employees', axes: ['sort', 'filters', 'pageSize', 'groupBy'] })"}</code
        >.
      </p>
    </div>
  </Section>

  <Section id="tools-sheet" title="In a Narrow Container">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        When the filter bar is narrower than about 30rem, its tools move behind one button that
        opens them as a sheet at the bottom of the window; the number on it counts the tools in use.
        What counts is the width of the bar, not of the window, and
        <code class="text-text-primary">cardsBelow</code> does not change it. To keep the icons at
        every width, render the bar yourself, with
        <code class="text-text-primary">SmartFilterBar</code> from
        <code class="text-text-primary">@urbicon-ui/table</code>:
        <code class="text-text-primary"
          >{'{#snippet toolbar()}<SmartFilterBar layout="horizontal" />{/snippet}'}</code
        > inside the table.
      </p>
    </div>
  </Section>
</DocsPageLayout>
