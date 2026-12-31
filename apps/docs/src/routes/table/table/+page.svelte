<script lang="ts">
  import { Accordion, AccordionItem, SpecTable } from '@urbicon-ui/blocks';
  import {
    CodeExample,
    DocsLayout as DocsPageLayout,
    InlineCode,
    ReferenceSections,
    Section
  } from '@urbicon-ui/docs';
  import { Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { asset, resolve } from '$app/paths';
  import { employees, factoryColumns, scriptClose, scriptOpenTs } from '../_data';
  import { componentData, subcomponents } from './api';
  import Playground from './Playground.svelte';

  const codeFactoryTable = `${scriptOpenTs}
  import { Table, TableColumns, type Column } from '@urbicon-ui/table';

  type Employee = {
    id: number;
    name: string;
    email: string;
    role: string;
    status: string;
    salary: number;
    joinedAt: string;
  };

  // Give every row an \`id\` of its own: it is what a row is selected by.
  const items: Employee[] = [
    {
      id: 1, name: 'Emma Wilson', email: 'emma@acme.dev',
      role: 'Staff Engineer', status: 'active',
      salary: 142000, joinedAt: '2021-03-15'
    }
    // …
  ];

  // Column<Employee>[] checks the first argument: a name that is no field
  // of the row is a type error. Without the annotation nothing checks it.
  const cols: Column<Employee>[] = [
    // Shows the row's \`name\`, with its \`email\` below. Fields of
    // another name go into \`nameKey\` and \`emailKey\`.
    TableColumns.userAvatar('name', 'Employee'),
    TableColumns.text('role', 'Role'),
    // Known statuses: active, inactive, pending, online, offline,
    // processing, completed, failed, draft, published, archived.
    // Any other reads "Unknown" until you name it here.
    TableColumns.status('status', 'Status', {
      statusMap: {
        'on-leave': { intent: 'warning', text: 'On leave', icon: true },
        offboarding: { intent: 'neutral', text: 'Offboarding', icon: false }
      }
    }),
    TableColumns.number('salary', 'Salary', {
      format: 'currency', currency: 'EUR', decimals: 0
    }),
    TableColumns.date('joinedAt', 'Joined'),
    // Each button appears with its handler, which receives the row.
    // Without onDelete there is no delete button.
    TableColumns.actions('Actions', {
      onView: (employee) => {},
      onEdit: (employee) => {}
    })
  ];
${scriptClose}

<Table
  {items}
  columns={cols}
  cardsBelow="36rem"
  viewDefaults={{ pageSize: 6 }}
  enableSmartFilter={false}
/>`;

  // A factory hands its options to a cell component, so the options are that component's
  // props, generated from their types into `./api`. `filledIn` is the prop the factory
  // sets from its first argument.
  const factories: { name: string; does: string; cell?: string; filledIn?: string }[] = [
    { name: 'text', does: 'Plain text, with an optional formatter' },
    {
      name: 'number',
      does: 'Decimals, currency or percentages, right-aligned',
      cell: 'NumberCell',
      filledIn: 'valueKey'
    },
    {
      name: 'date',
      does: 'Dates in the language of your app',
      cell: 'DateCell',
      filledIn: 'dateKey'
    },
    {
      name: 'status',
      does: 'A coloured badge',
      cell: 'StatusBadge',
      filledIn: 'statusKey'
    },
    { name: 'userAvatar', does: 'An avatar with a name and a second line', cell: 'UserAvatar' },
    {
      name: 'link',
      does: 'A link: the field is the address, text or textKey the label',
      cell: 'LinkCell',
      filledIn: 'urlKey'
    },
    {
      name: 'copy',
      does: 'A button that copies the value',
      cell: 'CopyButton',
      filledIn: 'valueKey'
    },
    {
      name: 'custom',
      does: 'Text computed from the row, or a component of your own; sorts by the field',
      cell: 'CustomCell'
    },
    { name: 'actions', does: 'View, edit and delete buttons', cell: 'ActionButtons' }
  ];

  // The table passes these three itself, after the options. Its cards pass `item` only,
  // so `size` and `align` would change nothing but a card.
  const FROM_THE_TABLE = ['item', 'size', 'align'];

  function optionsOf({ cell, filledIn }: (typeof factories)[number]) {
    const props = subcomponents.find((part) => part.name === cell)?.props ?? [];
    return props.filter(({ name }) => name !== filledIn && !FROM_THE_TABLE.includes(name));
  }
</script>

<SeoMeta
  title="Table Component"
  description="A data table that sorts, filters, groups and pages your rows, in the browser or against your backend. Becomes a card list when its own container gets too narrow for a grid."
/>

<DocsPageLayout
  title="Table"
  description="A data table that sorts, filters, groups and pages your rows, in the browser or against your backend. Becomes a card list when its own container gets too narrow for a grid."
  maxWidth="2xl"
  showToc={true}
  stability={componentData?.stability}
  breadcrumbs={[{ label: 'Home', href: resolve('/') }]}
>
  <!-- The former "Full Setup" box is gone: it held a second, hand-maintained
       copy of the columns and the data as text, which neither reflected the
       live settings nor showed the table itself. The playground now prints
       both from the very objects it renders. -->
  <Section id="playground" title="Playground" titleHidden intent="primary">
    <Playground />
  </Section>

  <Section marker id="stylesheet" title="The table's stylesheet">
    <CodeExample
      title="In app.css"
      description="The table has a stylesheet of its own. Import it after the one from blocks, in the CSS file that imports Tailwind. An import in the <script> of a component instead leaves out classes the table needs, and each row shows twice."
      code={`@import 'tailwindcss';
@import '@urbicon-ui/blocks/style/index.css';
@import '@urbicon-ui/table/style/index.css';`}
      language="css"
      preview={false}
    />
  </Section>

  <Section marker id="column-factories" title="Column Factories">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">TableColumns</code> builds a column with the cell component,
        the alignment and the flags already set, so a typed column is one call. For a column no
        factory covers, write the object yourself:
        <a href={resolve('/table/column-config')}>Column Configuration</a>.
      </p>

      <CodeExample
        title="Factory-Powered Table"
        description="A factory takes the field, the title and its options. TableColumns.actions() reads no field, so it starts with the title."
        code={codeFactoryTable}
      >
        <Table
          items={employees}
          columns={factoryColumns}
          cardsBelow="36rem"
          viewDefaults={{ pageSize: 6 }}
          enableSmartFilter={false}
        />
      </CodeExample>

      <p class="text-text-secondary text-sm">
        All nine with their options. Each of them also takes the properties of a column that decide
        its width, its alignment and what it can do (<code class="text-text-primary">width</code>,
        <code class="text-text-primary">align</code>,
        <code class="text-text-primary">sortable</code> and so on, see
        <a href={resolve('/table/column-config')}>Column Configuration</a>). An actions column has
        no value, so <code class="text-text-primary">sortable</code> and the like do nothing there, and
        its buttons always stand on the right.
      </p>

      <Accordion>
        {#each factories as factory (factory.name)}
          {const options = $derived(optionsOf(factory))}
          <AccordionItem value={factory.name}>
            {#snippet trigger()}
              <span class="text-left text-sm">
                <code class="text-text-primary">{factory.name}</code>
                <span class="text-text-secondary ml-2">{factory.does}</span>
              </span>
            {/snippet}
            {#if options.length > 0}
              <SpecTable caption={`Options of TableColumns.${factory.name}()`} captionHidden>
                <thead>
                  <tr>
                    <th>Option</th>
                    <th>Type</th>
                    <th>Default</th>
                    <th>What it does</th>
                  </tr>
                </thead>
                <tbody>
                  {#each options as option (option.name)}
                    <tr>
                      <th><code class="text-text-primary">{option.name}</code></th>
                      <td><code>{option.type}</code></td>
                      <td
                        >{#if option.defaultValue}<code>{option.defaultValue}</code>{/if}</td
                      >
                      <td><InlineCode text={option.description} /></td>
                    </tr>
                  {/each}
                </tbody>
              </SpecTable>
            {:else}
              <p class="text-text-secondary text-sm">
                <code class="text-text-primary">formatter</code> turns the value into the text of
                the cell: <a href={resolve('/table/custom-cells')}>Custom Cells</a>.
              </p>
            {/if}
          </AccordionItem>
        {/each}
      </Accordion>
    </div>
  </Section>

  <Section marker id="next" title="Where to go next">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        <strong class="text-text-primary">Who does the work.</strong> A few hundred rows sort,
        filter and page in the browser:
        <a href={resolve('/table/client-processing')}>Client Processing</a>. Past a few thousand it
        becomes the backend's job, and you hand the table one page at a time:
        <a href={resolve('/table/server-processing')}>Server Processing</a>. Give it a
        <code class="text-text-primary">query</code> function and it runs the fetch itself:
        <a href={resolve('/table/query')}>Query Function</a>.
      </p>

      <p class="text-text-secondary text-sm">
        <strong class="text-text-primary">What the reader can change.</strong> Six settings decide
        which rows they see: search, sort, page, page size, filters and grouping. They live in one
        <code class="text-text-primary">view</code> object, and
        <code class="text-text-primary">viewDefaults</code> sets where it starts. Build the view
        yourself with <code class="text-text-primary">createTableView</code> when your own code
        reads or changes it.
        <a href={resolve('/table/url-state')}>URL State</a>
        puts it in the address bar, so a view can be reloaded, shared and read by the server. What each
        setting does is on
        <a href={resolve('/table/filtering')}>Filtering &amp; Search</a>
        and
        <a href={resolve('/table/sorting-grouping')}>Sorting, Grouping &amp; Summaries</a>.
      </p>

      <p class="text-text-secondary text-sm">
        <strong class="text-text-primary">Once the rows are on screen.</strong>
        <a href={resolve('/table/selection')}>Row Selection</a>
        for acting on rows,
        <a href={resolve('/table/custom-cells')}>Custom Cells</a>
        for rendering them your way,
        <a href={resolve('/table/virtual-scrolling')}>Virtual Scrolling</a>
        and
        <a href={resolve('/table/sticky-pinning')}>Sticky Pinning</a> for long lists.
      </p>
    </div>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('table/table/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
