<script lang="ts">
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import { type Column, Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { type Employee, employees, richColumns } from '../_data';

  // How the six per-column flags relate — which is page material, not per-prop
  // material: three of them fall back to another flag, and a reader deciding
  // what to declare needs them side by side. The per-flag contract is the JSDoc
  // on `DerivableMixin` / `BaseColumn` in packages/table, which is what an
  // editor shows on hover. It does not reach the generated Types section:
  // docs-gen slices an interface's own members and does not follow `extends`,
  // so `Column` there resolves to `id` + `accessor` and nothing else.
  const columnFlags = [
    {
      name: 'sortable',
      unset: 'sorts',
      governs: 'the header click, the header menu, the toolbar’s sort tool'
    },
    {
      name: 'sortDescFirst',
      unset: 'the first click sorts ascending',
      governs:
        'the direction of the first sort step — on a header click, and when the sort tool’s column list picks this column'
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

  const visibilityColumns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name', sortable: true, hideable: false },
    { accessor: 'role', title: 'Role', sortable: true },
    { accessor: 'department', title: 'Department', sortable: true },
    {
      accessor: 'salary',
      title: 'Salary',
      sortable: true,
      dataType: 'number',
      align: 'right'
    }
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
        description="Width constraints, responsive priority levels, groupable/summable flags, and data type hints."
        code={`import type { Column } from '@urbicon-ui/table';

const columns: Column<Employee>[] = [
  {
    accessor: 'name',
    title: 'Name',
    sortable: true,
    searchable: true,
    width: '200px',        // longer text ends in an ellipsis
    minWidth: '120px',     // floor for it in a narrow table
    priority: 1            // 1 or unset: primary, and reaches the mobile card
  },
  {
    accessor: 'role',
    title: 'Role',
    sortable: true,
    searchable: true,
    priority: 2            // secondary, and reaches the card too
  },
  {
    accessor: 'department',
    title: 'Department',
    sortable: true,
    groupable: true,       // offer the column in the grouping tool
    dataType: 'text'       // 'text' | 'number' | 'date' | 'boolean' | 'email' | 'url'
  },
  {
    accessor: 'salary',
    title: 'Salary',
    sortable: true,
    summable: true,        // offer Sum / Avg / Min / Max / Count
    sortDescFirst: true,   // the first header click puts the highest on top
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
    priority: 3            // desktop-only: dropped from the mobile card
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
        Text longer than the column's <code class="text-text-primary">width</code> ends in an
        ellipsis, and hovering shows it whole. When the table has room to spare, the column gets
        wider and the text uses it. Columns with
        <code class="text-text-primary">dataType: 'number'</code>, dates from
        <code class="text-text-primary">TableColumns.date()</code>, buttons, the header and whatever
        your own cell draws are never cut: the column grows for them. To let a text column grow as
        well, leave <code class="text-text-primary">width</code> out. Use a length such as
        <code class="text-text-primary">'20rem'</code>: a column with a percentage still grows to
        its longest text. In a <a href={resolve('/table/virtual-scrolling')}>virtualized table</a> columns
        are fixed and never grow.
      </p>

      <p class="text-text-secondary text-sm">
        A column takes one of three shapes, discriminated by <code class="text-text-primary"
          >accessor</code
        >: a <strong class="text-text-primary">string accessor</strong> naming a primitive-valued
        row property (<code class="text-text-primary">id</code> defaults to the accessor name), a
        <strong class="text-text-primary">function accessor</strong> deriving the value from the row
        (explicit <code class="text-text-primary">id</code> required), or a
        <strong class="text-text-primary">synthetic column</strong> without any accessor, typically
        action buttons. Synthetic columns are structurally excluded from
        <code class="text-text-primary">sortable</code>/<code class="text-text-primary"
          >searchable</code
        >/<code class="text-text-primary">groupable</code>/<code class="text-text-primary"
          >summable</code
        >/<code class="text-text-primary">dataType</code>: there is no value to operate on. A
        literal typed as <code class="text-text-primary">SyntheticColumn</code> rejects those flags
        at compile time; against the <code class="text-text-primary">Column</code> union they pass unnoticed,
        and the capability predicates answer for an accessor-less column at runtime.
      </p>

      <p class="text-text-secondary text-sm">
        An actions column is the usual synthetic one:
        <code class="text-text-primary"
          >{`{ id: 'actions', title: '', menuTitle: 'Actions', hideable: false, component: RowActions }`}</code
        >. The empty <code class="text-text-primary">title</code> keeps the header cell blank,
        <code class="text-text-primary">menuTitle</code> gives the column a readable name in the
        visibility and header menus, and
        <code class="text-text-primary">component</code> receives the row as
        <code class="text-text-primary">item</code>.
      </p>

      <p class="text-text-secondary text-sm">
        Search, sort, grouping and summaries always operate on the accessor's output, whichever of
        <code class="text-text-primary">cell</code>,
        <code class="text-text-primary">column.cell</code>,
        <code class="text-text-primary">column.component</code>
        and
        <code class="text-text-primary">column.formatter</code> renders the cell (first match wins,
        in that order). A badge or a currency format therefore never changes what a column sorts by.
        <a href={resolve('/table/custom-cells')}>Custom Cells</a> has the snippet and component recipes.
      </p>

      <p class="text-text-secondary text-sm">
        Six flags decide what a column can be asked to do, and how. They are not independent: two of
        them, <code class="text-text-primary">groupable</code> and
        <code class="text-text-primary">summable</code>, are off until something turns them on, and
        <code class="text-text-primary">sortDescFirst</code> only has an effect while the column sorts
        at all.
      </p>

      <div class="border-border-hairline overflow-x-auto border-y">
        <table class="w-full text-left text-sm">
          <thead class="text-text-primary border-border-hairline border-b">
            <tr>
              <th class="py-2 pr-4 font-semibold">Flag</th>
              <th class="py-2 pr-4 font-semibold">Unset means</th>
              <th class="py-2 font-semibold">What it governs</th>
            </tr>
          </thead>
          <tbody class="text-text-secondary divide-border-hairline divide-y">
            {#each columnFlags as flag (flag.name)}
              <tr>
                <td class="py-2 pr-4"><code class="text-text-primary">{flag.name}</code></td>
                <td class="py-2 pr-4">{flag.unset}</td>
                <td class="py-2">{flag.governs}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </div>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">dataType</code> is the one to set first: it picks the filter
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
        <code class="text-text-primary">dataType: 'date'</code> counts days in UTC. If its cell
        shows the reader's day, add
        <code class="text-text-primary">timezone: 'local'</code>; if it shows a time zone of its
        own, the name of that one.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">priority</code> decides only whether a column reaches the
        mobile card: <code class="text-text-primary">1</code> and unset and
        <code class="text-text-primary">2</code> do, <code class="text-text-primary">3</code> stays
        behind on the desktop table. Which of the ones that reach it becomes the card's title and
        subtitle is their order in the array, not their number. The card layout takes over when the
        table's <strong class="text-text-primary">own container</strong> is narrower than
        <code class="text-text-primary">cardsBelow</code>
        (default <code class="text-text-primary">'48rem'</code>), so a table in a narrow column
        switches while the window stays wide.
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
        code={`const columns: Column<Employee>[] = [
  { accessor: 'name', title: 'Name', sortable: true, hideable: false }, // always visible
  { accessor: 'role', title: 'Role', sortable: true },
  { accessor: 'department', title: 'Department', sortable: true },
  { accessor: 'salary', title: 'Salary', sortable: true, dataType: 'number', align: 'right' }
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
        Hiding a column narrows what the tools offer, not what they do. The sort, filter, grouping
        and summary tools list the columns the reader can currently see, so a hidden column drops
        out of them. What is already running does not: a sort, filter, grouping or summary on a
        hidden column keeps acting on the rows and keeps its row in its tool, still under the
        column's title and moved to the end of the list. Restore the column and that row returns to
        its place in the column order.
      </p>

      <p class="text-text-secondary text-sm">
        Hide every column a tool can act on, with nothing of its own running, and the tool has
        nothing left to offer. Its button in the toolbar then stops opening. It keeps its place in
        the tab order and says why in its tooltip and to a screen reader:
        <em>No column can be sorted</em>. In the narrow bar the same sentence sits in that tool's
        section of the sheet.
      </p>
    </div>
  </Section>
</DocsPageLayout>
