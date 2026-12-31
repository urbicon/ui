<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import { type Column, Table, TableColumns } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { type Employee, employees, richColumns, scriptClose, scriptOpenTs } from '../_data';

  // How the six flags relate: two of them fall back to another property, and a reader
  // deciding what to declare needs them side by side. The contract of each one is its
  // JSDoc, which the Types section of /table/table shows.
  const columnFlags = [
    {
      name: 'sortable',
      unset: 'sorts',
      governs: 'the header click, the header menu, the toolbar’s sort tool'
    },
    {
      name: 'sortDescFirst',
      unset: 'the first click sorts ascending',
      governs: 'the direction of the first header click, and of the toolbar’s sort tool'
    },
    {
      name: 'searchable',
      unset: 'matches',
      governs: 'the search field and the column’s own filter entry (one flag for both)'
    },
    {
      name: 'groupable',
      unset: 'off, unless the column declares sortable: true',
      governs: 'the header menu and the toolbar’s grouping tool'
    },
    {
      name: 'summable',
      unset: "off, unless the column declares dataType: 'number'",
      governs: 'whether Sum / Avg / Min / Max / Count are offered for the column'
    },
    {
      name: 'hideable',
      unset: 'can be hidden',
      governs: 'the visibility menu and the header menu’s hide action'
    }
  ];

  type Order = {
    id: number;
    customer: { name: string };
    quantity: number;
    price: number;
  };

  const orders: Order[] = [
    { id: 1, customer: { name: 'Nordwind' }, quantity: 3, price: 40 },
    { id: 2, customer: { name: 'Atelier Sohn' }, quantity: 10, price: 9 },
    { id: 3, customer: { name: 'Kranich' }, quantity: 1, price: 250 }
  ];

  let opened = $state('');

  const orderColumns: Column<Order>[] = [
    { id: 'customer', title: 'Customer', accessor: (order) => order.customer.name },
    {
      id: 'total',
      title: 'Total',
      accessor: (order) => order.quantity * order.price,
      dataType: 'number',
      align: 'right'
    },
    TableColumns.actions('Actions', {
      onView: (order) => {
        opened = order.customer.name;
      }
    })
  ];

  const codeOrders = `${scriptOpenTs}
  import { Table, TableColumns, type Column } from '@urbicon-ui/table';

  type Order = {
    id: number;
    customer: { name: string };
    quantity: number;
    price: number;
  };

  const orders: Order[] = [
    { id: 1, customer: { name: 'Nordwind' }, quantity: 3, price: 40 },
    { id: 2, customer: { name: 'Atelier Sohn' }, quantity: 10, price: 9 },
    { id: 3, customer: { name: 'Kranich' }, quantity: 1, price: 250 }
  ];

  let opened = $state('');

  const columns: Column<Order>[] = [
    // a field inside an object
    {
      id: 'customer',
      title: 'Customer',
      accessor: (order) => order.customer.name
    },
    // a computed value
    {
      id: 'total',
      title: 'Total',
      accessor: (order) => order.quantity * order.price,
      dataType: 'number',
      align: 'right'
    },
    // no value at all, only buttons
    TableColumns.actions('Actions', {
      onView: (order) => {
        opened = order.customer.name;
      }
    })
  ];
${scriptClose}

<Table items={orders} {columns} />

<p>Opened: {opened || 'none'}</p>`;

  const visibilityColumns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name', hideable: false },
    { accessor: 'role', title: 'Role' },
    { accessor: 'department', title: 'Department' },
    { accessor: 'salary', title: 'Salary', dataType: 'number' }
  ];
</script>

<SeoMeta
  title="Column Configuration - Table"
  description="Column properties that control width and alignment, sorting, filtering, grouping, summaries, visibility, and what reaches the mobile card."
/>

<DocsPageLayout
  title="Column Configuration"
  description="Column properties that control width and alignment, sorting, filtering, grouping, summaries, visibility, and what reaches the mobile card."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
  showToc={true}
>
  <Section id="column-config" title="Column Properties">
    <div class="space-y-8">
      <CodeExample
        title="A Configured Column Set"
        code={`// Employee is the type of your rows
import type { Column } from '@urbicon-ui/table';

const columns: Column<Employee>[] = [
  {
    accessor: 'name',
    title: 'Name',
    sortable: true,
    searchable: true,
    width: '200px',        // longer text ends in an ellipsis
    minWidth: '120px'      // floor for it in a narrow table
  },
  {
    accessor: 'role',
    title: 'Role',
    sortable: true,
    searchable: true       // in the search field, and has a filter
  },
  {
    accessor: 'department',
    title: 'Department',
    sortable: true,
    groupable: true,       // offer the column in the grouping tool
    // 'text' | 'number' | 'date' | 'boolean' | 'email' | 'url'
    dataType: 'text'
  },
  {
    accessor: 'salary',
    title: 'Salary',
    sortable: true,
    summable: true,        // offer Sum / Avg / Min / Max / Count
    sortDescFirst: true,   // first header click: highest on top
    dataType: 'number',
    align: 'right'         // 'left' (default) | 'center' | 'right'
  },
  {
    accessor: 'status',
    title: 'Status',
    sortable: true
  },
  {
    accessor: 'location',
    title: 'Location',
    sortable: true,
    priority: 3            // left out when the table shows cards
  }
];`}
        language="typescript"
      >
        <Table
          cardsBelow="32rem"
          items={employees}
          columns={richColumns}
          viewDefaults={{ pageSize: 5 }}
          enableSmartFilter={true}
          searchPlaceholder="Try grouping, summaries..."
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        Every property with its default is in the
        <a href={`${resolve('/table/table')}#types`}>Types section</a> of the Table page: open
        <code class="text-text-primary">DataColumnString</code>. For numbers, dates, links and
        badges, the
        <a href={`${resolve('/table/table')}#column-factories`}>column factories</a> set most of them
        for you.
      </p>

      <CodeExample
        title="Nested, Computed and Action Columns"
        description="An accessor names a field of the row, or is a function that returns the value. A function needs an id beside it."
        code={codeOrders}
      >
        <div class="w-full space-y-4">
          <Table
            cardsBelow="24rem"
            items={orders}
            columns={orderColumns}
            enableSmartFilter={false}
          />
          <p class="text-text-secondary text-sm">Opened: {opened || 'none'}</p>
        </div>
      </CodeExample>

      <p class="text-text-secondary text-sm">
        Search, sort, grouping and summaries work on what the accessor returns, not on what the cell
        shows, so a badge or a currency format never changes the order. To change what the cell
        shows, see <a href={resolve('/table/custom-cells')}>Custom Cells</a>. If two columns show
        the same field, give one an <code class="text-text-primary">id</code> of its own, or the
        table fails with <code class="text-text-primary">each_key_duplicate</code>.
      </p>

      <p class="text-text-secondary text-sm">
        For buttons of your own, leave the <code class="text-text-primary">accessor</code> out and
        draw the cell with a snippet:
        <code class="text-text-primary"
          >{`{ id: 'actions', title: '', menuTitle: 'Actions', hideable: false, cell: rowActions }`}</code
        >. The snippet receives the row; <a href={resolve('/table/custom-cells')}>Custom Cells</a>
        shows how to write one. The empty <code class="text-text-primary">title</code>
        keeps the header blank, and <code class="text-text-primary">menuTitle</code> names the column
        in the table's menus. Without a value such a column cannot sort, search, group or sum, even if
        you set the flag.
      </p>

      <p class="text-text-secondary text-sm">
        Six flags decide what the reader can do with a column. Sorting, searching and hiding are on
        until you turn them off; grouping and summaries are off until something turns them on.
      </p>

      <SpecTable caption="Column flags" captionHidden>
        <thead>
          <tr>
            <th>Flag</th>
            <th>Unset means</th>
            <th>What it governs</th>
          </tr>
        </thead>
        <tbody>
          {#each columnFlags as flag (flag.name)}
            <tr>
              <th><code class="text-text-primary">{flag.name}</code></th>
              <td>{flag.unset}</td>
              <td>{flag.governs}</td>
            </tr>
          {/each}
        </tbody>
      </SpecTable>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">dataType</code> is the one to set first, since a column
        without it is filtered as text and sorted by the values as they are. It picks the filter
        operators the menu offers (<em>contains</em> for text, <em>after</em> / <em>before</em> for
        dates), the quick-values list, how a string sorts (<code class="text-text-primary"
          >'4.70'</code
        >
        as a number, an ISO date as a date), and, unless
        <code class="text-text-primary">summable</code> says otherwise, whether the column offers summaries.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">TableColumns.date()</code> shows its dates in the reader's
        time zone, and its filter counts days in the same one. To pin both, name a time zone:
        <code class="text-text-primary"
          >TableColumns.date('bookedAt', 'Booked', &#123; timezone: 'UTC' &#125;)</code
        >. A column you write by hand with
        <code class="text-text-primary">dataType: 'date'</code> counts days in UTC. If you draw its
        dates in the reader's time zone, add
        <code class="text-text-primary">timezone: 'local'</code>; if you draw them in a fixed one,
        add its name.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">width</code> is where longer text ends in an ellipsis;
        hovering shows it whole. Without a <code class="text-text-primary">width</code> the column
        grows to its longest text, and takes the room the others leave. Use a length such as
        <code class="text-text-primary">'20rem'</code>, since a percentage does not cut text.
        Columns with
        <code class="text-text-primary">dataType: 'number'</code>, dates from
        <code class="text-text-primary">TableColumns.date()</code>, buttons and the header are never
        cut: the column grows for them. Text in a cell you draw yourself breaks into lines. In a
        <a href={resolve('/table/virtual-scrolling')}>virtualized table</a> columns never grow.
      </p>

      <p class="text-text-secondary text-sm">
        A table narrower than <code class="text-text-primary">cardsBelow</code> (default
        <code class="text-text-primary">'48rem'</code>, measured on its own container, not the
        window) shows each row as a card.
        <code class="text-text-primary">priority: 3</code> leaves a column out of it;
        <code class="text-text-primary">1</code>, <code class="text-text-primary">2</code> and unset are
        the same. The first of the other visible columns becomes the title of the card, the second its
        subtitle. A column of buttons is never the title.
      </p>
    </div>
  </Section>

  <Section id="column-visibility" title="Column Visibility">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        Users can hide and restore columns at runtime, through the eye icon in the SmartFilterBar,
        which lists every hideable column with a checkbox, or through each column's
        <code class="text-text-primary">⋮</code> header menu, which offers
        <em>Hide column</em> plus <em>Show "Column"</em> entries for currently hidden ones. Both are
        there on a plain <code class="text-text-primary">{'<Table>'}</code>: column visibility and
        the filter bar are on by default. Visibility choices persist across reloads once the table
        is given a
        <a href={resolve('/table/customization')}> preferences storage key</a>.
      </p>

      <CodeExample
        title="Always-Visible Columns and the Table-Level Switch"
        description={'Name carries hideable: false, so it has no hide action and is left out of the visibility menu. Set enableColumnVisibility={false} to turn the whole feature off.'}
        code={`// Employee and items: your rows
const columns: Column<Employee>[] = [
  { accessor: 'name', title: 'Name', hideable: false }, // always visible
  { accessor: 'role', title: 'Role' },
  { accessor: 'department', title: 'Department' },
  { accessor: 'salary', title: 'Salary', dataType: 'number' }
];

<Table {items} {columns} />

<!-- disable hiding entirely -->
<Table {items} {columns} enableColumnVisibility={false} />`}
      >
        <Table
          cardsBelow="32rem"
          items={employees}
          columns={visibilityColumns}
          viewDefaults={{ pageSize: 5 }}
          enableSmartFilter={true}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        A sort, filter, grouping or summary that is already running on a column keeps running when
        the reader hides it, and stays listed in the toolbar. To start with a column hidden, pass
        its id in <code class="text-text-primary"
          >{`prefs={{ defaults: { hiddenColumns: ['salary'] } }}`}</code
        >.
      </p>
    </div>
  </Section>
</DocsPageLayout>
