<script lang="ts">
  import { Button, SegmentGroup, SegmentItem, Slider, SpecTable } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import { Table } from '@urbicon-ui/table';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { basicColumns, employees } from '../_data';

  let stickyMode = $state<'false' | 'toolbar' | 'header' | 'both'>('both');
  let stickyOffset = $state(48);

  const stickyProp = $derived(stickyMode === 'false' ? false : stickyMode);

  // Generate enough rows so the user has something to scroll through
  const manyEmployees = $derived([
    ...employees,
    ...employees.map((e) => ({ ...e, id: e.id + 100 })),
    ...employees.map((e) => ({ ...e, id: e.id + 200 })),
    ...employees.map((e) => ({ ...e, id: e.id + 300 }))
  ]);

  const codeChoice = `<script lang="ts">
  import { Table, type Column } from '@urbicon-ui/table';

  type Employee = { id: number; name: string; role: string };

  const items: Employee[] = [
    { id: 1, name: 'Emma Wilson', role: 'Staff Engineer' }
    // … enough rows to scroll
  ];
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'role', title: 'Role' }
  ];
<\/script>

<!-- A narrow table: the page scrolls, the header stays. -->
<Table {items} {columns} sticky />

<!-- A wide table, or a page that is one list:
     the rows scroll in a box of their own. -->
<Table {items} {columns} fit="viewport" />`;

  const codeToolbar = `<script>
  import { Button } from '@urbicon-ui/blocks';
  import { Table } from '@urbicon-ui/table';

  // items, columns and exportCsv are yours
<\/script>

<Table {items} {columns} sticky>
  {#snippet toolbar()}
    <div class="flex items-center justify-between p-3">
      <h3 class="text-base font-semibold">Active employees</h3>
      <Button size="sm" onclick={exportCsv}>Export CSV</Button>
    </div>
  {/snippet}
</Table>`;

  const codeUnstyledCss = `/* in your global stylesheet */
.my-toolbar,
.my-head,
.my-group {
  position: sticky;
  background: var(--color-surface-base); /* rows pass behind it */
}
.my-toolbar {
  z-index: 3;
  top: var(--blocks-table-sticky-top);
}
.my-head {
  z-index: 2;
  top: calc(
    var(--blocks-table-sticky-top) +
    var(--blocks-table-toolbar-h, 0px)
  );
}
.my-group {
  z-index: 1;
  top: calc(
    var(--blocks-table-sticky-top) +
    var(--blocks-table-toolbar-h, 0px) +
    var(--blocks-table-thead-h, 0px)
  );
}`;

  const codeUnstyled = `<!-- items and columns as above -->
<Table
  {items}
  {columns}
  unstyled
  sticky
  slotClasses={{
    toolbar: 'my-toolbar',
    thead: 'my-head',
    groupHeader: 'my-group'
  }}
/>`;
</script>

<SeoMeta
  title="Sticky Pinning - Table"
  description="Keep the toolbar, the column header and the group header in view while a long list scrolls."
/>

<DocsPageLayout
  title="Sticky Pinning"
  description="Keep the toolbar, the column header and the group header in view while a long list scrolls."
  showToc={true}
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
>
  <Section id="overview" title="Which One You Need">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        If the columns fit on the page, set <code class="text-text-primary">sticky</code>: the page
        scrolls and the headers stop at its top. If they do not, or if the page is nothing but the
        list, set <code class="text-text-primary">fit="viewport"</code>: the rows scroll inside the
        table, down and sideways. <code class="text-text-primary">sticky</code> on a table that is too
        wide makes the whole page scroll sideways.
      </p>

      <CodeExample title="One prop or the other" code={codeChoice} preview={false} />

      <p class="text-text-secondary text-sm">
        With both set, <code class="text-text-primary">fit="viewport"</code> decides. Columns do not
        pin: none can stay at the left or right edge. Both props are in the
        <a href={`${resolve('/table/table')}#api`}>API reference</a> on the Table page.
      </p>
    </div>
  </Section>

  <Section id="playground" title="Playground" intent="primary">
    <div class="space-y-6">
      <div
        class="bg-surface-base border-border-default rounded-contain flex flex-wrap items-end gap-6 border p-4"
      >
        <div class="min-w-60 flex-1">
          <div class="text-text-secondary mb-2 block text-xs font-medium tracking-wide uppercase">
            sticky
          </div>
          <SegmentGroup bind:value={stickyMode} size="sm" ariaLabel="sticky mode">
            <SegmentItem value="false">none</SegmentItem>
            <SegmentItem value="toolbar">toolbar</SegmentItem>
            <SegmentItem value="header">header</SegmentItem>
            <SegmentItem value="both">both</SegmentItem>
          </SegmentGroup>
        </div>

        <div class="min-w-60 flex-1">
          <div class="text-text-secondary mb-2 block text-xs font-medium tracking-wide uppercase">
            stickyOffset: {stickyOffset}px
          </div>
          <Slider bind:value={stickyOffset} min={0} max={120} step={4} aria-label="sticky offset" />
        </div>
      </div>

      <p class="text-text-secondary text-xs">
        <code class="text-text-primary">stickyOffset</code> leaves room for a fixed bar at the top of
        the page.
      </p>

      <Table
        cardsBelow="32rem"
        items={manyEmployees}
        columns={basicColumns}
        enableSmartFilter={true}
        searchPlaceholder="Search employees..."
        viewDefaults={{ pageSize: 50, groupBy: 'department' }}
        sticky={stickyProp}
        {stickyOffset}
      />
    </div>
  </Section>

  <Section id="modes" title="Pinning to the Page">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">sticky</code> takes a value if not everything should pin. The
        toolbar is the bar with the search field and the filters; the group header is there while the
        table is grouped. What pins stacks up: each header stops below the one above it.
      </p>

      <SpecTable caption="Which layers each value pins" captionHidden>
        <thead>
          <tr>
            <th>Value</th>
            <th>Toolbar</th>
            <th>Column header</th>
            <th>Group header</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th><code>false</code> (default)</th>
            <td>scrolls</td>
            <td>scrolls</td>
            <td>scrolls</td>
          </tr>
          <tr>
            <th><code>sticky</code> / <code>"both"</code></th>
            <td>pins</td>
            <td>pins</td>
            <td>pins</td>
          </tr>
          <tr>
            <th><code>"toolbar"</code></th>
            <td>pins</td>
            <td>scrolls</td>
            <td>scrolls</td>
          </tr>
          <tr>
            <th><code>"header"</code></th>
            <td>scrolls</td>
            <td>pins</td>
            <td>pins</td>
          </tr>
        </tbody>
      </SpecTable>

      <p class="text-text-secondary text-sm">
        Where the table shows <a href={`${resolve('/table/accessibility')}#narrow-tables`}>cards</a
        >, there is no column header. The toolbar still pins, and the group headers scroll with
        their cards.
      </p>

      <CodeExample
        title="Below a fixed top bar"
        description="Pass the height of the bar in pixels, and the pinned headers stop below it."
        code={`<!-- items and columns as above -->
<Table {items} {columns} sticky stickyOffset={64} />`}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        If the header does not pin, look for an <code class="text-text-primary">overflow</code> on
        an element around the table. <code class="text-text-primary">auto</code>,
        <code class="text-text-primary">scroll</code>
        and <code class="text-text-primary">hidden</code> all make the header pin to that element
        instead of the page. Inside a Drawer, which scrolls, that is what you want. On a wrapper
        that does not scroll, the header leaves with the rows: take the
        <code class="text-text-primary">overflow</code> off.
      </p>
    </div>
  </Section>

  <Section id="contained-scroll" title={'Scrolling Inside the Table: fit="viewport"'}>
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        The table takes the height the window has left below whatever stands above it, so a heading
        and the table fill the window and the page does not scroll. You set no height. The column
        header and the group header pin to the top of the box, a total summary row to its bottom,
        and the toolbar and the pagination stay outside it. Cards scroll in the box the same way.
      </p>

      <CodeExample
        title="Full-height list page"
        code={`<!-- items and columns as above -->
<Table {items} {columns} fit="viewport" />`}
      >
        <div class="space-y-2">
          <!-- The demo runs in a frame because the model assumes the table IS
               the page: the box is `100dvh` minus what sits above it in the
               document. Inline in this very section that is thousands of pixels,
               more than a viewport, and the box would show the least height for
               its rows instead of the model. The frame gives the demo a document
               of its own, where the assumption holds — and the frame's size is
               that document's viewport, which is what makes the cap inside it a
               real one. -->
          <iframe
            src={resolve('/table/sticky-pinning/contained')}
            title="Contained scroll demo: a full-height list page"
            loading="lazy"
            class="border-border-default rounded-contain bg-surface-base block h-[26rem] w-full border"
          ></iframe>
          <p class="text-text-tertiary text-xs">
            Scroll the rows inside the frame. Switch it to
            <code class="text-text-primary">content</code>, the default of
            <code class="text-text-primary">fit</code>, to see the page in the frame scroll instead,
            or
            <a
              href={resolve('/table/sticky-pinning/contained')}
              class="text-primary-text underline underline-offset-2">open the demo full-screen</a
            >.
          </p>
        </div>
      </CodeExample>

      <p class="text-text-secondary text-sm">
        On a phone, a heading and filters can leave little room for the list. The rows then keep 40%
        of the window and at least <code class="text-text-primary">10rem</code>, and the page
        scrolls to them.
      </p>

      <CodeExample
        title="No second scrollbar"
        description="The box ends at the bottom of the window. Padding below it makes the page scroll as well, so take the padding away on pages with such a table."
        language="css"
        code={`main:has([data-fit='viewport']) {
  padding-block-end: 0;
}`}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        A fixed top bar needs no <code class="text-text-primary">stickyOffset</code> here as long as
        your page starts below the bar. A
        <a href={resolve('/table/virtual-scrolling')}>virtualized</a>
        table has a box of its own already, sized by
        <code class="text-text-primary">virtualHeight</code>, and ignores
        <code class="text-text-primary">fit</code>.
      </p>
    </div>
  </Section>

  <Section id="custom-toolbar" title="Custom Toolbar">
    <CodeExample
      title="Your own toolbar"
      description="The toolbar snippet takes the place of the filter bar and pins like it. To keep the search and the filters beside your button, put SmartFilterBar from @urbicon-ui/table into the snippet."
      code={codeToolbar}
    >
      <Table cardsBelow="32rem" items={employees.slice(0, 4)} columns={basicColumns} sticky>
        {#snippet toolbar()}
          <div class="flex items-center justify-between p-3">
            <h3 class="text-base font-semibold">Active employees</h3>
            <Button size="sm">Export CSV</Button>
          </div>
        {/snippet}
      </Table>
    </CodeExample>
  </Section>

  <Section id="unstyled" title="Pinning an Unstyled Table">
    <div class="space-y-8">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">unstyled</code> takes the pinning classes away with the
        rest, so bring your own. The table measures its toolbar and its column header and publishes
        the heights as custom properties;
        <code class="text-text-primary">--blocks-table-sticky-top</code>
        is your <code class="text-text-primary">stickyOffset</code>, or
        <code class="text-text-primary">0px</code>
        without one. Keep
        <code class="text-text-primary">sticky</code> set, because without it the table does not
        measure. <code class="text-text-primary">fit="viewport"</code> has no effect on an unstyled table:
        its box is made of the classes you removed.
      </p>

      <CodeExample title="The CSS" language="css" code={codeUnstyledCss} preview={false} />

      <CodeExample title="The table" code={codeUnstyled} preview={false} />
    </div>
  </Section>
</DocsPageLayout>
