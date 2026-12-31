<script lang="ts">
  import { Kbd } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, Note, NoteList } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';

  const codeYours = `<script lang="ts">
  import { Button, TrashIcon } from '@urbicon-ui/blocks';
  import { Table, type Column } from '@urbicon-ui/table';

  type Employee = { id: number; name: string; email: string };

  const items: Employee[] = [
    { id: 1, name: 'Emma Wilson', email: 'emma@acme.dev' }
  ];
  const columns: Column<Employee>[] = [
    { accessor: 'name', title: 'Name' },
    { accessor: 'email', title: 'Email' },
    // no visible title: menuTitle names it in the table's menus
    { id: 'actions', title: '', menuTitle: 'Actions', cell: actions }
  ];

  function remove(employee: Employee) { /* … */ }
<\/script>

{#snippet actions(item: Employee)}
  <Button
    size="sm"
    variant="ghost"
    aria-label={\`Delete \${item.name}\`}
    onclick={() => remove(item)}
  >
    <TrashIcon />
  </Button>
{/snippet}

<h1>Employees</h1>
<Table
  {items}
  {columns}
  ariaLabel="Employees"
  headingLevel={2}
/>`;

  const shortcuts = [
    { key: 'Arrow Up/Down', action: 'Navigate between rows' },
    { key: 'Home / End', action: 'First / last row on the page' },
    { key: 'Space', action: 'Toggle row selection' },
    { key: 'Enter', action: 'Expand row, or onRowClick when rows do not expand' },
    { key: 'Page Up/Down', action: 'Previous / next page' },
    { key: 'Escape', action: 'Clear selection' }
  ];
</script>

<SeoMeta
  title="Accessibility - Table"
  description="What you set so that everyone can use the table, and the keys it knows."
/>

<DocsPageLayout
  title="Accessibility"
  description="What you set so that everyone can use the table, and the keys it knows."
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
    <CodeExample
      headingLevel={2}
      title="Your Part"
      description="Name the table, continue the headings of your page, and label every button that shows only an icon."
      code={codeYours}
      preview={false}
    />

    <NoteList>
      <Note headingLevel={2} title="Names and Headings">
        <p>
          <code class="text-text-primary">ariaLabel</code> is what a screen reader calls the table,
          and tells two tables on a page apart. It does not reach the
          <a href="#narrow-tables">cards</a> a narrow table turns into, so on pages people open on a phone
          put a visible heading above it too.
        </p>
        <p class="mt-3">
          <code class="text-text-primary">headingLevel</code> is the rank of the headings the table
          writes: the titles of the empty, loading and error states, and the group names and totals
          between cards. It is
          <code class="text-text-primary">3</code> by default, which fits below an
          <code class="text-text-primary">&lt;h2&gt;</code>. If you replace one of these states with
          a snippet, its heading is yours.
        </p>
        <p class="mt-3">
          The checkboxes, toggles, menus and buttons the table draws have names already, in English
          or German after your app's <a href={resolve('/i18n')}>locale</a>.
        </p>
      </Note>
      <Note headingLevel={2} title="Keyboard Navigation">
        <p class="mb-3">
          With selection, expandable rows or <code class="text-text-primary">onRowClick</code> the
          table becomes a
          <code class="text-text-primary">role="grid"</code>. Tab then reaches one of its rows, and
          these keys lead from there.
        </p>
        <div class="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
          {#each shortcuts as shortcut (shortcut.key)}
            <div class="flex items-baseline gap-2">
              <Kbd keys={shortcut.key} />
              <span class="text-text-secondary">{shortcut.action}</span>
            </div>
          {/each}
        </div>
        <p class="mt-3">
          Without pages, as with grouping or <a href={resolve('/table/virtual-scrolling')}
            >virtual scrolling</a
          >, Home and End lead to the ends of the whole list.
        </p>
        <p class="mt-3">
          The keys also work while the focus is on a button or a link in a row, except for Space,
          Enter and Escape, which belong to that control. A text field, a select or a radio button
          in a cell keeps all of them for itself.
        </p>
        <p class="mt-3">
          The column headers do not need a grid. On any table, Tab reaches a header that sorts and
          Enter or Space sorts by it. With <code class="text-text-primary">enableColumnReorder</code
          >, <Kbd keys="Shift" />+<Kbd keys="Arrow Left/Right" /> moves the column.
        </p>
      </Note>
      <Note headingLevel={2} id="narrow-tables" title="Narrow Tables">
        <p>
          A table narrower than <code class="text-text-primary">cardsBelow</code> shows one card per
          row. A closed card holds the first two columns; press it, and it opens the others below
          them. The table measures its own container, not the window: in a sidebar it switches while
          the window stays wide.
          <code class="text-text-primary">cardsBelow</code>
          takes
          <code class="text-text-primary">'24rem'</code>,
          <code class="text-text-primary">'28rem'</code>,
          <code class="text-text-primary">'32rem'</code>,
          <code class="text-text-primary">'36rem'</code>,
          <code class="text-text-primary">'42rem'</code>,
          <code class="text-text-primary">'48rem'</code> (the default) or
          <code class="text-text-primary">'56rem'</code>. You cannot turn the cards off;
          <code class="text-text-primary">'24rem'</code> keeps the table longest. If your columns get
          too tight, choose a higher value, and the cards come earlier.
        </p>
        <p class="mt-3">
          <code class="text-text-primary">priority: 3</code> on a column leaves it out of the cards.
          The keyboard opens a card too, because its first two columns are a button. With
          <code class="text-text-primary">onRowClick</code>
          that button calls your function, and an arrow beside it opens the card. The props are in the
          <a href={`${resolve('/table/table')}#api`}>API reference</a> on the Table page.
        </p>
      </Note>
    </NoteList>
  </div>
</DocsPageLayout>
