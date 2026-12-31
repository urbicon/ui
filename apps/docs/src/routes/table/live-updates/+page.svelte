<script lang="ts">
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { scriptClose } from '../_data';
  import LiveUpdatesDemo from './LiveUpdatesDemo.svelte';

  // `<script lang="ts">` as an opener is safe inside a template literal (the
  // parser only looks for the closing tag); the closer comes from `_data`.
  const scriptOpenTs = '<' + 'script lang="ts">';

  // Display-only specifiers. Interpolated so vite's dep-scanner — which
  // regex-extracts imports from the raw script of a lang="ts" svelte file —
  // does not try to resolve paths that only exist in the reader's project.
  const columnsPath = `'./columns'`;
  const typesPath = `'./$types'`;
  const liveFeedPath = `'./LiveFeed.svelte'`;

  const codeLiveFeed = `${scriptOpenTs}
  import { Table, type TableContext } from '@urbicon-ui/table';
  import type { PageProps } from ${typesPath};
  import { columns } from ${columnsPath};

  let { data }: PageProps = $props(); // data.orders, each with an id

  let table = $state<TableContext | null>(null);

  $effect(() => {
    const ctx = table;
    if (!ctx) return;
    const socket = new WebSocket('wss://api.example.com/orders');
    socket.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.type === 'order:created') ctx.pushInsert(message.order);
      if (message.type === 'order:updated') {
        ctx.pushUpdate(message.id, message.changes);
      }
      if (message.type === 'order:deleted') ctx.pushDelete(message.id);
    };
    return () => socket.close();
  });
${scriptClose}

<Table
  items={data.orders}
  {columns}
  enableLiveUpdates
  onReady={(context) => (table = context)}
/>`;

  const codeMount = `<!-- LiveFeed.svelte -->
${scriptOpenTs}
  import { getTableContext } from '@urbicon-ui/table';

  const table = getTableContext();

  $effect(() => {
    const feed = new EventSource('/api/orders/feed');
    feed.onmessage = (event) => table.pushInsert(JSON.parse(event.data));
    return () => feed.close();
  });
${scriptClose}

<!-- +page.svelte: items and columns as above -->
${scriptOpenTs}
  import { Table, SmartFilterBar } from '@urbicon-ui/table';
  import LiveFeed from ${liveFeedPath};
${scriptClose}

<Table {items} {columns} enableLiveUpdates>
  {#snippet toolbar()}
    <LiveFeed />
    <SmartFilterBar />
  {/snippet}
</Table>`;

  const codeAutoApply = `<!-- items and columns as above -->
<Table
  {items}
  {columns}
  enableLiveUpdates
  autoApplyOnNavigation={false}
/>`;
</script>

<SeoMeta
  title="Live Updates - Table"
  description="Rows that change while someone is reading them: changes wait behind a banner until the user applies them."
/>

<DocsPageLayout
  title="Live Updates"
  description="Rows that change while someone is reading them: changes wait behind a banner until the user applies them."
  showToc={true}
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
>
  <Section id="overview" title="Overview">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Rows written straight into a sorted, paged table jump while someone reads them, or vanish
        behind a filter. With <code class="text-text-primary">enableLiveUpdates</code> they wait instead.
        A banner above the rows counts them (“3 new, 2 updated, 1 removed”), and the user applies or dismisses
        them.
      </p>

      <p class="text-text-secondary text-sm">
        You push the changes from a WebSocket, server-sent events or a poll with three methods: <code
          class="text-text-primary">pushInsert(row)</code
        >, <code class="text-text-primary">pushUpdate(id, changes)</code> and
        <code class="text-text-primary">pushDelete(id)</code>. An update merges its
        <code class="text-text-primary">changes</code>
        into the row, so a message with only <code class="text-text-primary">{'{ status }'}</code>
        leaves the other fields alone. Give every row an <code class="text-text-primary">id</code>:
        it is how a change finds its row.
      </p>
    </div>
  </Section>

  <Section id="demo" title="Demo">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        The panel stands in for your backend. Push a few events, and the banner appears above the
        rows. <strong>Apply changes</strong> merges them into the table, <strong>Dismiss</strong>
        drops them. The demo sets
        <code class="text-text-primary">{'autoApplyOnNavigation={false}'}</code>, so
        <a href="#auto-apply">only that click</a> applies them.
      </p>

      <LiveUpdatesDemo />
    </div>
  </Section>

  <Section id="enable" title="Connecting your feed">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">onReady</code> hands you the table's context, which has the three
        methods. Connect once it is there, and close the connection when the component goes:
      </p>

      <CodeExample title="Orders from a WebSocket" code={codeLiveFeed} preview={false} />

      <p class="text-text-secondary text-sm">
        The context's other members are listed under <a href={`${resolve('/table/table')}#types`}
          >TableContext</a
        >. A feed in a component of its own can call
        <code class="text-text-primary">getTableContext()</code>
        instead. It has to render inside the table, and the
        <code class="text-text-primary">toolbar</code>
        snippet is the place for it. That snippet replaces the default toolbar, so put
        <code class="text-text-primary">SmartFilterBar</code> back in to keep the search field:
      </p>

      <CodeExample title="A feed component inside the table" code={codeMount} preview={false} />
    </div>
  </Section>

  <Section id="auto-apply" title="When changes are applied">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Waiting changes are applied when the user clicks the banner, and also when they search,
        sort, filter, group or turn the page, because the rows move then anyway. Set <code
          class="text-text-primary">autoApplyOnNavigation</code
        >
        to <code class="text-text-primary">false</code> to leave it to the banner:
      </p>

      <CodeExample
        title="Only on a click"
        description="Your own code can call applyAllUpdates() and dismissAllUpdates() on the context."
        code={codeAutoApply}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        Changed rows stay where they are and new ones go to the end of <code
          class="text-text-primary">items</code
        >, before sorting. A row that was updated or replaced is highlighted for three seconds. A
        deleted row leaves the selection as well.
      </p>
    </div>
  </Section>

  <Section id="ownership" title="Who holds the rows">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Applying changes the table's own copy of the rows. The array you passed stays as it was.
        When you pass a new <code class="text-text-primary">items</code> array, it replaces everything
        the table holds, applied changes included, so the new array has to contain them. Changes that
        are still waiting keep waiting. A waiting insert whose row is already in the new array does not
        double it.
      </p>

      <p class="text-text-secondary text-sm">
        A new array is also the way back after a lost connection: load the rows again, and what you
        missed is in them. A poll that returns every row can pass them the same way, without the
        banner.
      </p>

      <p class="text-text-secondary text-sm">
        With <a href={resolve('/table/server-processing')}>server processing</a> the table holds one
        page, and live updates work on that page. An applied insert goes to its end and raises the
        total by one. An update or delete for a row on another page is counted in the banner, then
        skipped when it is applied, with a warning in dev. The next page your server sends replaces
        the rows, so it has to know the changes too. If most changes concern rows the user cannot
        see, fetch the page again instead:
        <a href={`${resolve('/table/server-processing')}#observe`}
          >Fetching in the browser yourself</a
        >.
      </p>
    </div>
  </Section>

  <Section id="merge-semantics" title="Several changes to one row">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Push every message as it comes. The banner counts one change per row, and applying it gives
        the same rows as applying the messages one by one. An insert for a row the table already
        holds replaces that row. An update may arrive before the insert of its row.
      </p>

      <p class="text-text-secondary text-sm">
        A dismissed change is gone. The table shows the old value until you push that field again or
        pass new <code class="text-text-primary">items</code>.
      </p>

      <p class="text-text-secondary text-sm">
        If an update changes a row's <code class="text-text-primary">id</code>, keep pushing under
        the old one until the change is applied.
      </p>
    </div>
  </Section>
</DocsPageLayout>
