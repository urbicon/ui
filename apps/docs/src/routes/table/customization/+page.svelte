<script lang="ts">
  import { SearchIcon } from '@urbicon-ui/blocks';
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
  import { basicColumns, employees, scriptClose, scriptOpen } from '../_data';

  const employeeRows = employees.slice(0, 4);

  const codeEmptyState = `${scriptOpen}
  import { Table } from '@urbicon-ui/table';
  import { SearchIcon } from '@urbicon-ui/blocks';

  // items and columns: your rows and their columns
${scriptClose}

<Table
  {items}
  {columns}
  noDataText={items.length === 0
    ? 'No employees yet'
    : 'No results found'}
>
  {#snippet emptyState()}
    <tr>
      <!-- colspan 99 spans whatever the column count turns out to be -->
      <td colspan="99" class="py-12 text-center">
        <SearchIcon size={40} class="text-text-tertiary mx-auto mb-3" />
        {#if items.length === 0}
          <p class="text-lg font-semibold">No employees yet</p>
        {:else}
          <p class="text-lg font-semibold">No results found</p>
          <p class="text-text-secondary mt-1 text-sm">
            Try adjusting your filters or search term.
          </p>
        {/if}
      </td>
    </tr>
  {/snippet}
</Table>`;

  const codeLoading = `<!-- items, loading (true or false) and error (a text or null)
     come from your own fetch -->
<Table
  {columns}
  source={{ processing: 'client', items, loading, error }}
  loadingText="Loading employees…"
  errorText="Could not load the employees"
/>`;

  const codeSlots = `<!-- items and columns: your rows and their columns -->
<Table
  {items}
  {columns}
  slotClasses={{
    container: 'my-custom-container',
    headerRow: 'bg-surface-elevated',
    cell: 'px-6', // the cells of your columns
    row: '[&>td:first-child]:bg-primary-subtle', // see below
    filterBar: 'mb-6'
  }}
/>`;

  const codeProvider = `${scriptOpen}
  import { BlocksProvider } from '@urbicon-ui/blocks';
  import { Table } from '@urbicon-ui/table';

  // items and columns: your rows and their columns
  const defaults = {
    Table: {
      slotClasses: { headerCell: 'text-text-tertiary tracking-wider' },
      // only for tables with variant="framed";
      // class takes slots, as slotClasses does
      overrides: [
        { variant: 'framed', class: { scrollArea: 'shadow-none' } }
      ]
    }
  };
  const presets = {
    Table: {
      brand: { slotClasses: { headerRow: 'bg-primary-subtle' } }
    }
  };
${scriptClose}

<BlocksProvider {defaults} {presets}>
  <!-- every table in here gets the header; this one is branded too -->
  <Table {items} {columns} variant="framed" preset="brand" />
</BlocksProvider>`;

  const codePersistence = `${scriptOpen}
  import {
    Table, createTableView, bindViewToStorage
  } from '@urbicon-ui/table';

  // items and columns: your rows and their columns

  // The view: which rows the reader is looking at.
  const view = createTableView({ defaults: { pageSize: 25 } });
  bindViewToStorage(view, { key: 'team-roster' });
${scriptClose}

<!-- The preferences: how the table looks. -->
<Table {items} {columns} {view} prefs={{ storage: 'team-roster' }} />`;

  const codePersistenceScope = `${scriptOpen}
  import {
    Table, createTableView, bindViewToStorage
  } from '@urbicon-ui/table';

  // items and columns: your rows and their columns
  const view = createTableView();

  const saved = bindViewToStorage(view, {
    key: 'team-roster',
    // 'search' | 'sort' | 'page' | 'pageSize' | 'filters' | 'groupBy'
    axes: ['sort', 'pageSize'], // forget the search and the filters
    // until the tab closes; the server has no sessionStorage
    storage: typeof window === 'undefined' ? undefined : sessionStorage
  });
${scriptClose}

<Table
  {items}
  {columns}
  {view}
  prefs={{ storage: { key: 'team-roster', kind: 'sessionStorage' } }}
/>

<button onclick={() => saved.clear()}>Forget the saved view</button>`;
</script>

<SeoMeta
  title="Customization - Table"
  description="Texts for an empty table, your own classes, a look for every table, and what the table remembers across reloads."
/>

<DocsPageLayout
  title="Customization"
  description="Texts for an empty table, your own classes, a look for every table, and what the table remembers across reloads."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
  showToc={true}
>
  <!-- Four topics, so four titled sections and a nav — the rule the sibling
       pages follow. The single-topic pages in this group (column-reorder,
       expandable-rows, custom-cells, virtual-scrolling, accessibility) carry
       neither, and their examples keep `headingLevel={2}` because with no
       section heading they are the page's only h2. Here the sections supply
       that level, so the examples stay at their default h3. -->
  <Section id="states" title="Empty, loading and error states">
    <div class="space-y-8">
      <CodeExample
        title="Custom Empty State"
        description="The snippet stands in the table's body, so it has to be a table row. The demo starts with a search that finds nothing."
        code={codeEmptyState}
      >
        <Table
          cardsBelow="32rem"
          items={employeeRows}
          columns={basicColumns}
          viewDefaults={{ search: 'Zoe' }}
          noDataText={employeeRows.length === 0 ? 'No employees yet' : 'No results found'}
        >
          {#snippet emptyState()}
            <tr>
              <td colspan="99" class="py-12 text-center">
                <SearchIcon size={40} class="text-text-tertiary mx-auto mb-3" />
                {#if employeeRows.length === 0}
                  <p class="text-text-primary text-lg font-semibold">No employees yet</p>
                {:else}
                  <p class="text-text-primary text-lg font-semibold">No results found</p>
                  <p class="text-text-secondary mt-1 text-sm">
                    Try adjusting your filters or search term.
                  </p>
                {/if}
              </td>
            </tr>
          {/snippet}
        </Table>
      </CodeExample>

      <p class="text-text-secondary text-sm">
        Where the table shows <a href={`${resolve('/table/accessibility')}#narrow-tables`}>cards</a
        >, on a phone for example, there is no table row to put the snippet in, and the table shows
        <code class="text-text-primary">noDataText</code> instead. That is why the example tells the two
        cases apart there too.
      </p>

      <CodeExample
        title="Loading and Error"
        description="If you fetch the rows yourself, tell the table how that is going."
        code={codeLoading}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        While <code class="text-text-primary">loading</code> is true, the loading text stands in
        place of the rows. Cards already on screen stay until the new rows arrive, but an
        <code class="text-text-primary">error</code>
        takes their place, so set it back to <code class="text-text-primary">null</code> when you
        try again. The text you pass as
        <code class="text-text-primary">error</code>
        stands below <code class="text-text-primary">errorText</code>.
        <code class="text-text-primary">loadingState</code>
        and <code class="text-text-primary">errorState</code> are snippets like
        <code class="text-text-primary">emptyState</code>: table rows, and not used for cards. With
        a <code class="text-text-primary">query</code> the table fetches and sets both states itself
        (<a href={resolve('/table/query')}>Query Function</a>); the whole fetch is under
        <a href={`${resolve('/table/client-processing')}#fetching`}>While the rows are loading</a>.
      </p>
    </div>
  </Section>

  <Section id="slots" title="Style slot overrides">
    <div class="space-y-8">
      <CodeExample
        title="Style Slot Overrides"
        description="A slot is one element of the table. Your class replaces the built-in one that sets the same thing: with `px-6` the default padding is gone, and you need no `!important`."
        code={codeSlots}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        The slots, from the frame around the table to <code class="text-text-primary"
          >mobileCard</code
        >
        for a single card, are listed under <a href={`${resolve('/table/table')}#types`}>Types</a>
        on the Table page: open <code class="text-text-primary">TableSlotClasses</code>.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">cell</code> and
        <code class="text-text-primary">headerCell</code>
        reach the cells of your columns only. The table's own cells, for the checkbox, the chevron and
        the indent of a group, keep their widths. To style one of them, go through the row:
        <code class="text-text-primary">[&>td:first-child]</code>
        is the first cell in it, which with <code class="text-text-primary">selectionMode</code> is the
        checkbox and in a grouped table the indent.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">unstyled</code> removes the built-in classes and leaves what
        you pass in <code class="text-text-primary">slotClasses</code>, so plan on styling borders,
        padding, backgrounds and row states yourself. The switch to cards stays. The classes that
        pin the headers go;
        <a href={`${resolve('/table/sticky-pinning')}#unstyled`}>Sticky Pinning</a> shows how to bring
        them back.
      </p>
    </div>
  </Section>

  <Section id="provider" title="Presets and provider defaults">
    <div class="space-y-8">
      <CodeExample
        title="A Look Every Table Shares"
        description="A `BlocksProvider` styles every table below it; `preset` names one of its looks for this table."
        code={codeProvider}
        preview={false}
      />

      <div class="text-text-secondary space-y-3 text-sm">
        <p>
          The provider's <code class="text-text-primary">defaults</code> and its
          <code class="text-text-primary">presets</code>
          take the same slots as <code class="text-text-primary">slotClasses</code> on a table. If
          two places set the same thing, the padding of <code class="text-text-primary">cell</code> for
          example, the later one in this list wins:
        </p>
        <ol class="list-decimal space-y-1 pl-5">
          <li><code class="text-text-primary">defaults.Table.slotClasses</code> of the provider</li>
          <li>its <code class="text-text-primary">overrides</code> that match the table</li>
          <li><code class="text-text-primary">slotClasses</code> of the preset</li>
          <li>the preset's own <code class="text-text-primary">overrides</code></li>
          <li><code class="text-text-primary">slotClasses</code> on the table itself</li>
        </ol>
        <p>
          More on this is under
          <a href={`${resolve('/customization/blocks-provider')}#merge-behavior`}>Merge behavior</a
          >.
        </p>
      </div>

      <p class="text-text-secondary text-sm">
        An <code class="text-text-primary">overrides</code> rule applies to the tables whose props
        match it. It can name <code class="text-text-primary">variant</code>,
        <code class="text-text-primary">size</code>
        and <code class="text-text-primary">cardsBelow</code>. Two more conditions have names of
        their own: <code class="text-text-primary">{'contained: true'}</code> matches a table with
        <code class="text-text-primary">fit="viewport"</code>, and
        <code class="text-text-primary">{'stickyToolbar: true'}</code>
        one whose toolbar pins to the page. <code class="text-text-primary">unstyled</code> on the provider
        works like the prop, and also strips the search field in the toolbar.
      </p>
    </div>
  </Section>

  <Section id="persistence" title="What the table remembers">
    <div class="space-y-8">
      <CodeExample
        title="State Persistence"
        description="A reload forgets everything until you name a place for it. There are two: one for the view, one for the preferences."
        code={codePersistence}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        The view decides which rows a reader sees: search, sort, page, page size, filters and
        grouping. You create it, and <code class="text-text-primary">bindViewToStorage</code> stores
        it. Call it while the component is being set up, as above. The preferences decide how the
        table looks: hidden columns, column order and summaries. They belong to the table and go
        through <code class="text-text-primary">prefs</code>. One name is safe for both; give every
        other table a name of its own.
      </p>

      <p class="text-text-secondary text-sm">
        To keep the selection as well, add <code class="text-text-primary"
          >persistSelection: true</code
        >
        to <code class="text-text-primary">prefs</code>. Rows are stored by
        <code class="text-text-primary">item.id</code>. Without ids the position counts, and after a
        change in the order other rows come back selected.
      </p>

      <CodeExample
        title="Store Less, or for One Tab"
        description="axes names the settings of the view to store."
        code={codePersistenceScope}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        Changes are written half a second after the last one; <code class="text-text-primary"
          >debounceMs</code
        >
        changes that on both sides. If the reader follows a link within that time, the last change to
        the view is lost. In SvelteKit, write it first:
        <code class="text-text-primary">{'beforeNavigate(() => saved.flush())'}</code>, imported
        from <code class="text-text-primary">$app/navigation</code>.
        <code class="text-text-primary">saved.clear()</code> removes the stored view and leaves the table
        on screen as it is.
      </p>

      <NoteList variant="flush">
        <Note title="The page number is not stored">
          A new visit starts on page one, with the page size of the last one. To store the page too,
          name it in <code>axes</code>, or put the view in the URL (<a
            href={resolve('/table/url-state')}>URL State</a
          >).
        </Note>
        <Note title="Only what the reader changed is stored">
          A value from your <code>defaults</code> is not, so if you change it later, everyone gets it
          who has not chosen something else. A view that came with a link is not stored either.
        </Note>
        <Note title="Empty counts as a choice">
          A sort, a filter, a grouping or a summary the reader takes away stays away after a reload,
          even if your <code>defaults</code> set one. The same goes for a hidden column the reader shows
          again.
        </Note>
        <Note title="The server does not know it">
          Storage exists only in the browser. The server's HTML shows your defaults, and the stored
          values take over when the page starts.
        </Note>
      </NoteList>
    </div>
  </Section>
</DocsPageLayout>
