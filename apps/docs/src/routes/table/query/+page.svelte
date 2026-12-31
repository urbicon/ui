<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
  import {
    CodeExample,
    DocsLayout as DocsPageLayout,
    InfoCard,
    Note,
    NoteList,
    Section
  } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { scriptClose } from '../_data';
  import QueryDemo from './QueryDemo.svelte';

  // `<script lang="ts">` as an opener is safe inside a template literal (the
  // parser only looks for the closing tag); the closer comes from `_data`.
  const scriptOpenTs = '<' + 'script lang="ts">';

  // Display-only specifier. Interpolated so vite's dep-scanner — which
  // regex-extracts imports from the raw script of a lang="ts" svelte file —
  // does not try to resolve a path that only exists in the reader's project.
  const viewPath = `'./view-defaults'`;

  const codeManaged = `// view-defaults.ts: read by the table and by your endpoint
export const userView = { pageSize: 25 };

// +page.svelte
${scriptOpenTs}
  import {
    createTableView,
    Table,
    type Column,
    type TablePage,
    type TableViewSnapshot
  } from '@urbicon-ui/table';
  import {
    viewSnapshotToSearchParams
  } from '@urbicon-ui/sveltekit-utils/table-view';
  import { userView } from ${viewPath};

  const columns: Column[] = [
    { accessor: 'name', title: 'Name', sortable: true },
    { accessor: 'team', title: 'Team', sortable: true }
  ];

  const view = createTableView({ defaults: userView });

  async function loadUsers(
    wanted: TableViewSnapshot,
    { signal }: { signal: AbortSignal }
  ): Promise<TablePage> {
    // search, sort, page, page size, filters and grouping
    const params = viewSnapshotToSearchParams(wanted, view.defaults);
    const response = await fetch(\`/api/users?\${params}\`, { signal });
    // fetch resolves for a 500; throw to reach the table's error state
    if (!response.ok) {
      throw new Error(\`Request failed: \${response.status}\`);
    }
    return await response.json(); // { items, total }
  }
${scriptClose}

<Table
  {columns}
  {view}
  source={{ processing: 'server', query: loadUsers }}
/>`;

  const codeParams = `import type { TableViewSnapshot } from '@urbicon-ui/table';

function toParams(view: TableViewSnapshot) {
  const params = new URLSearchParams({
    page: String(view.page), // 1-based
    size: String(view.pageSize),
    q: view.search // exactly what was typed, spaces and all
  });

  // sort is null while nothing is sorted — no column, no direction
  if (view.sort) {
    params.set('sort', view.sort.column);
    params.set('dir', view.sort.direction); // 'asc' | 'desc'
  }

  if (view.groupBy) params.set('group', view.groupBy);

  // one filter: { column: 'status', operator: 'equals', value: 'active' }
  for (const filter of view.filters) {
    const column = encodeURIComponent(filter.column);
    const value = encodeURIComponent(filter.value); // it can hold a colon
    params.append('filter', \`\${column}:\${filter.operator}:\${value}\`);
  }

  return params;
}`;
</script>

<SeoMeta
  title="Query Function - Table"
  description="Give source a query function and the table calls your backend itself, whenever the user searches, sorts, filters or pages."
/>

<DocsPageLayout
  title="Query Function"
  description="Give source a query function and the table calls your backend itself, whenever the user searches, sorts, filters or pages."
  showToc={true}
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
>
  <Section id="overview" title="Letting the table fetch">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        With a <code class="text-text-primary">query</code> function the table fetches for you: it
        calls the function whenever the user searches, sorts, filters or turns the page. It is one
        of the ways to run <a href={resolve('/table/server-processing')}>server processing</a>.
      </p>

      <CodeExample
        title="A table that fetches its own pages"
        description="The table builds its pager from the total the call returns."
        code={codeManaged}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        The first call goes out when the table mounts, with the defaults of the view. Your backend
        sorts too: the table keeps the order you return.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">viewSnapshotToSearchParams</code> writes all six settings
        into the query string. It comes from a package of its own:
        <code class="text-text-primary">bun add @urbicon-ui/sveltekit-utils</code>.
        <a href={`${resolve('/table/server-processing')}#endpoint`}>The endpoint</a>
        that reads them is on Server Processing.
      </p>

      <p class="text-text-secondary text-sm">
        While a request is open the table shows its loading state, and a rejected promise puts it
        into the error state with the rejection's
        <code class="text-text-primary">message</code>. You render neither yourself.
      </p>

      <InfoCard title="The rows already arrive some other way?">
        <p>
          A <code class="text-text-primary">query</code> function fetches in the browser, so the
          server's HTML shows the loading state. When the rows come from a SvelteKit
          <code class="text-text-primary">load</code>, a store or a cache of your own, you hand the
          table finished rows instead:
          <a href={resolve('/table/server-processing')}>Server Processing</a>.
        </p>
      </InfoCard>
    </div>
  </Section>

  <Section id="demo" title="Demo">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Set the latency to 1.2 s and click through three sorts: only the last answer is shown.
      </p>

      <QueryDemo />
    </div>
  </Section>

  <Section id="params" title="From the view to your parameters">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">query</code> receives two arguments: the view, which is the
        six settings the user can change, and the <code class="text-text-primary">signal</code> for that
        request. If your endpoint is not the one linked above, write the parameters by hand and rename
        them to what it reads:
      </p>

      <CodeExample
        title="Translating the view into your parameters"
        description="All six settings as URL parameters."
        code={codeParams}
        language="typescript"
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">sort.column</code> is the column's
        <code class="text-text-primary">id</code>, or its
        <code class="text-text-primary">accessor</code>
        if it has none.
        <code class="text-text-primary">operator</code> is one of
        <code class="text-text-primary">contains</code>,
        <code class="text-text-primary">equals</code>,
        <code class="text-text-primary">startsWith</code>,
        <code class="text-text-primary">endsWith</code>,
        <code class="text-text-primary">greaterThan</code> or
        <code class="text-text-primary">lessThan</code>, and
        <code class="text-text-primary">value</code> is always a string, so convert it before you
        compare numbers or dates. The full type is
        <a href={`${resolve('/table/table')}#types`}>TableViewSnapshot</a>.
      </p>

      <p class="text-text-secondary text-sm">
        The user can put anything into these requests by hand. On the server, look each column up in
        a list and cap the page size: <a href={`${resolve('/table/server-processing')}#load`}
          >From the view to SQL</a
        > shows both.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">groupBy</code> is the one setting the table still acts on
        itself: it groups the rows of the page you return. Order your result by it first, and the
        rows of a group stay together (<a href={`${resolve('/table/server-processing')}#controls`}
          >grouping on the server</a
        >).
      </p>

      <p class="text-text-secondary text-sm">
        Return a <code class="text-text-primary">TablePage</code>:
        <code class="text-text-primary">{'{ items, total }'}</code>, where
        <code class="text-text-primary">items</code> is the page you were asked for and
        <code class="text-text-primary">total</code> counts every row matching the search and
        filters. An empty result is
        <code class="text-text-primary">{'{ items: [], total: 0 }'}</code>, and the table shows its
        empty state. Give every row a stable <code class="text-text-primary">id</code>: selection
        and live updates go by it.
      </p>

      <NoteList variant="flush">
        <Note title="Pass the signal on">
          When a newer request replaces one that is still running, the table aborts the old one.
          Handing <code>signal</code> to <code>fetch</code> is what cancels it on the network. The table
          ignores whatever an aborted request returns, errors included.
        </Note>
      </NoteList>
    </div>
  </Section>

  <Section id="wait" title="How long it waits">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        The first request goes out at once. Every later one goes out 300 ms after the user's last
        change, so fast typing sends one request. Two props change that wait:
      </p>

      <SpecTable caption="Which prop sets which wait" captionHidden>
        <thead>
          <tr>
            <th>Prop</th>
            <th>Applies to</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><code>debounceMs</code> in <code>source</code></td>
            <td>every change, search included (300 by default)</td>
          </tr>
          <tr>
            <td><code>searchDebounceMs</code> on <code>&lt;Table&gt;</code></td>
            <td>the search field only, in place of <code>debounceMs</code> (unset by default)</td>
          </tr>
        </tbody>
      </SpecTable>
      <p class="text-text-secondary text-sm">
        With <code class="text-text-primary">{'searchDebounceMs={0}'}</code> every letter sends a request.
      </p>
    </div>
  </Section>

  <Section id="limits" title="Refresh and retry">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Only a change to the view starts a request. After an error the table shows the message,
        without a button, and waits for the next change.
      </p>

      <p class="text-text-secondary text-sm">
        For a retry, a refresh button or a poll, do the fetch yourself: <a
          href={`${resolve('/table/server-processing')}#observe`}
          >Fetching in the browser yourself</a
        >
        is this table with a function you can call at any time. SvelteKit's
        <a href={`${resolve('/table/server-processing')}#data-layer`}>remote functions</a> add a cache.
      </p>

      <p class="text-text-secondary text-sm">
        If the server pushes single rows, put them into the table instead of refetching: <a
          href={resolve('/table/live-updates')}>Live Updates</a
        >.
      </p>
    </div>
  </Section>
</DocsPageLayout>
