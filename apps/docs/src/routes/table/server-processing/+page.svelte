<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
  import { CodeExample, DocsLayout as DocsPageLayout, Section } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { scriptClose } from '../_data';

  // `<script lang="ts">` as an opener is safe inside a template literal (the
  // parser only looks for the closing tag); the closer comes from `_data`.
  const scriptOpenTs = '<' + 'script lang="ts">';

  // Display-only specifiers. Interpolated so vite's dep-scanner — which
  // regex-extracts imports from the raw script of a lang="ts" svelte file —
  // does not try to resolve paths that only exist in the reader's project.
  const columnsPath = `'./columns'`;
  const viewPath = `'./view-defaults'`;
  const usersPath = `'./users.server'`;
  const typesPath = `'./$types'`;
  const endpointUsersPath = `'../../users/users.server'`;
  const endpointViewPath = `'../../users/view-defaults'`;
  const dbPath = `'./db.server'`;
  const remotePath = `'./users.remote'`;
  const serverPath = `'$app/server'`;
  const zodPath = `'zod'`;

  const codeShape = `<Table {columns} source={{ processing: 'server', items, total }} />`;

  const codeLoad = `// view-defaults.ts: one declaration, read by the page and by load
export const userView = { pageSize: 25 };

// columns.ts
import type { Column } from '@urbicon-ui/table';

export const columns: Column[] = [
  { accessor: 'name', title: 'Name' },
  { accessor: 'team', title: 'Team', groupable: true }
];

// +page.server.ts
import {
  searchParamsToViewSnapshot
} from '@urbicon-ui/sveltekit-utils/table-view';
import type { PageServerLoad } from ${typesPath};
import { fetchUsers } from ${usersPath};
import { userView } from ${viewPath};

export const load: PageServerLoad = async ({ url }) => {
  // { search, sort, page, pageSize, filters, groupBy }
  const view = searchParamsToViewSnapshot(url.searchParams, userView);
  return fetchUsers(view); // { items, total }
};

// +page.svelte
${scriptOpenTs}
  import { Table, createTableView } from '@urbicon-ui/table';
  import { bindViewToUrl } from '@urbicon-ui/sveltekit-utils/url.svelte';
  import { navigating } from '$app/state';
  import type { PageProps } from ${typesPath};
  import { columns } from ${columnsPath};
  import { userView } from ${viewPath};

  let { data }: PageProps = $props();

  const view = createTableView({ defaults: userView });
  bindViewToUrl(view);
${scriptClose}

<Table
  {columns}
  {view}
  source={{
    processing: 'server',
    items: data.items,
    total: data.total,
    loading: !!navigating.to
  }}
/>`;

  const codeSql = `// users.server.ts
import type {
  FilterOperator,
  TableViewSnapshot
} from '@urbicon-ui/table';
import { db } from ${dbPath}; // node:sqlite or better-sqlite3

type User = { id: number; name: string; team: string };

// Column id → SQL column. An unlisted id never reaches the query.
const columns = new Map([
  ['name', 'name'],
  ['team', 'team']
]);

// A typed % or _ is a character to find, not a wildcard.
const like = "LIKE ? ESCAPE '!'";
const plain = (text: string) => text.replace(/[!%_]/g, '!$&');

// A value is always a string: '100000' for a number, '2021-03-15' for
// a day. Convert it here if your database does not do it itself. On a
// column with a time of day, compare with the start and end of the day.
type Bind = (value: string) => string;
const operators: Record<FilterOperator, [string, Bind]> = {
  equals: ['= ?', (value) => value],
  contains: [like, (value) => \`%\${plain(value)}%\`],
  startsWith: [like, (value) => \`\${plain(value)}%\`],
  endsWith: [like, (value) => \`%\${plain(value)}\`],
  greaterThan: ['> ?', (value) => value],
  lessThan: ['< ?', (value) => value]
};

export function fetchUsers(view: TableViewSnapshot) {
  const where = [\`(name \${like} OR team \${like})\`];
  const term = \`%\${plain(view.search)}%\`;
  const values = [term, term];
  for (const filter of view.filters) {
    const column = columns.get(filter.column);
    if (!column || !filter.value.trim()) continue; // empty: no filter
    const [test, bind] = operators[filter.operator];
    where.push(\`\${column} \${test}\`);
    values.push(bind(filter.value));
  }

  const order: string[] = [];
  const group = columns.get(view.groupBy ?? '');
  if (group) order.push(group); // keeps the rows of a group together
  const sort = columns.get(view.sort?.column ?? '');
  const direction = view.sort?.direction === 'desc' ? 'DESC' : 'ASC';
  if (sort) order.push(\`\${sort} \${direction}\`);
  order.push('id'); // equal values keep their order between pages

  const matching = \`FROM users WHERE \${where.join(' AND ')}\`;
  const { total } = db
    .prepare(\`SELECT count(*) AS total \${matching}\`)
    .get(...values) as { total: number };

  const size = Math.min(view.pageSize, 100); // ?size=9999 gets 100 rows
  const lastPage = Math.max(1, Math.ceil(total / size));
  const page = Math.min(view.page, lastPage); // ?page=99: the last one
  const items = db
    .prepare(
      \`SELECT id, name, team \${matching}
       ORDER BY \${order.join(', ')} LIMIT ? OFFSET ?\`
    )
    .all(...values, size, (page - 1) * size) as User[];

  return { items, total };
}`;

  const codeError = `// in load, in place of the plain return
try {
  return { ...(await fetchUsers(view)), error: null };
} catch {
  return { items: [], total: 0, error: 'Could not load the users' };
}

// on the page, as one more field of source
error: data.error`;

  const codeEndpoint = `// src/routes/api/users/+server.ts, for a table in src/routes/users
import { json } from '@sveltejs/kit';
import {
  searchParamsToViewSnapshot
} from '@urbicon-ui/sveltekit-utils/table-view';
import type { RequestHandler } from ${typesPath};
import { fetchUsers } from ${endpointUsersPath};
import { userView } from ${endpointViewPath};

export const GET: RequestHandler = async ({ url }) => {
  const view = searchParamsToViewSnapshot(url.searchParams, userView);
  return json(await fetchUsers(view)); // { items, total }
};`;

  const codeObserve = `${scriptOpenTs}
  import { Button } from '@urbicon-ui/blocks';
  import {
    createTableView,
    observeView,
    Table,
    type TableItem
  } from '@urbicon-ui/table';
  import {
    viewSnapshotToSearchParams
  } from '@urbicon-ui/sveltekit-utils/table-view';
  import { columns } from ${columnsPath};
  import { userView } from ${viewPath};

  const view = createTableView({ defaults: userView });

  let items = $state.raw<TableItem[]>([]);
  let total = $state(0);
  let loading = $state(true);
  let error = $state<string | null>(null);
  let latest = 0;

  async function refresh() {
    const run = ++latest;
    loading = true;
    try {
      const params = viewSnapshotToSearchParams(
        view.snapshot(),
        view.defaults
      );
      const response = await fetch(\`/api/users?\${params}\`);
      if (!response.ok) throw new Error(\`Status \${response.status}\`);
      const result = await response.json(); // { items, total }
      if (run !== latest) return; // a newer request is under way
      items = result.items;
      total = result.total;
      error = null;
    } catch (e) {
      if (run !== latest) return;
      error = e instanceof Error ? e.message : 'Could not load users';
    } finally {
      if (run === latest) loading = false;
    }
  }

  // once after mount, then after every change of the view
  observeView(view, refresh);
${scriptClose}

<Button onclick={refresh}>{error ? 'Try again' : 'Refresh'}</Button>

<Table
  {columns}
  {view}
  source={{ processing: 'server', items, total, loading, error }}
/>`;

  const codeRemote = `// users.remote.ts
import { query } from ${serverPath};
import {
  TABLE_VIEW_FILTER_OPERATORS
} from '@urbicon-ui/sveltekit-utils/table-view';
import { z } from ${zodPath};
import { fetchUsers } from ${usersPath};

const viewSchema = z.object({
  search: z.string(),
  sort: z
    .object({ column: z.string(), direction: z.enum(['asc', 'desc']) })
    .nullable(),
  page: z.number().int().positive(),
  pageSize: z.number().int().positive(),
  filters: z.array(
    z.object({
      column: z.string(),
      operator: z.enum(TABLE_VIEW_FILTER_OPERATORS),
      value: z.string()
    })
  ),
  groupBy: z.string().nullable()
});

// Resolves to { items, total }
export const listUsers = query(viewSchema, (view) => fetchUsers(view));

// +page.svelte
${scriptOpenTs}
  import { Button } from '@urbicon-ui/blocks';
  import { Table, createTableView, observeView } from '@urbicon-ui/table';
  import { bindViewToUrl } from '@urbicon-ui/sveltekit-utils/url.svelte';
  import { columns } from ${columnsPath};
  import { listUsers } from ${remotePath};
  import { userView } from ${viewPath};

  const view = createTableView({ defaults: userView });
  bindViewToUrl(view);

  let snapshot = $state.raw(view.snapshot());
  observeView(view, (next) => {
    snapshot = next; // once the user stops typing
  });

  const { items, total } = $derived(await listUsers(snapshot));
${scriptClose}

<Button onclick={() => listUsers(snapshot).refresh()}>Refresh</Button>

<Table
  {columns}
  {view}
  source={{
    processing: 'server',
    items,
    total,
    loading: $effect.pending() > 0
  }}
/>`;

  const codeCommand = `// users.remote.ts, below listUsers; import db as in users.server.ts
import { command, requested } from ${serverPath};

const renameSchema = z.object({ id: z.number(), name: z.string() });

export const renameUser = command(renameSchema, async ({ id, name }) => {
  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, id);
  // Runs the query that .updates() names below, and accepts only one
  await requested(listUsers, 1).refreshAll();
});

// +page.svelte, in a handler
await renameUser({ id, name }).updates(listUsers(snapshot));`;
</script>

<SeoMeta
  title="Server Processing - Table"
  description="Your backend sorts, filters and pages. You hand the table one page of rows at a time, and every control becomes a request."
/>

<DocsPageLayout
  title="Server Processing"
  description="Your backend sorts, filters and pages. You hand the table one page of rows at a time, and every control becomes a request."
  showToc={true}
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
>
  <Section id="decision" title="Who does the work">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">processing: 'server'</code> switches the table's own searching,
        filtering, sorting and paging off. Your backend does that work, and the table renders the page
        it is handed:
      </p>

      <CodeExample
        title="A page of rows, and how many there are"
        code={codeShape}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">total</code> counts every row your endpoint matched for the
        current search and filters, not just the ones on this page. The pager divides it by the page
        size. Give every row an <code class="text-text-primary">id</code>: selection goes by it. All
        fields of <code class="text-text-primary">source</code> are listed under
        <a href={`${resolve('/table/table')}#types`}>ServerManualSource</a>.
      </p>

      <p class="text-text-secondary text-sm">
        A few thousand rows need none of this. Pass them to <code class="text-text-primary"
          >items</code
        >
        and let the table sort and page them in the browser:
        <a href={resolve('/table/client-processing')}>Client Processing</a>.
      </p>
    </div>
  </Section>

  <Section id="routes" title="Which route is yours">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Pick the line that fits and skip the other sections.
      </p>

      <SpecTable caption="Which route fits" captionHidden>
        <thead>
          <tr>
            <th>What you have</th>
            <th>Take</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>A SvelteKit <code>load</code>, and a view worth sharing as a link</td>
            <td><a href="#load">Rows from a SvelteKit load</a></td>
          </tr>
          <tr>
            <td>An HTTP endpoint you call from the browser</td>
            <td><a href={resolve('/table/query')}>Query Function</a>: the table fetches for you</td>
          </tr>
          <tr>
            <td>The same endpoint, plus a refresh button, a retry or a poll</td>
            <td><a href="#observe">Fetching in the browser yourself</a></td>
          </tr>
          <tr>
            <td>SvelteKit remote functions</td>
            <td><a href="#data-layer">Rows from a remote function</a></td>
          </tr>
        </tbody>
      </SpecTable>
    </div>
  </Section>

  <Section id="load" title="Rows from a SvelteKit load">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        The view is what the user has set: search, sort, page, page size, filters and grouping. Put
        it in the URL, and every change becomes a navigation that <code class="text-text-primary"
          >load</code
        > answers with the next page. The first page arrives in the HTML.
      </p>

      <p class="text-text-secondary text-sm">
        The two helpers come from a package of their own: <code class="text-text-primary"
          >bun add @urbicon-ui/sveltekit-utils</code
        >.
      </p>

      <CodeExample
        title="The view in the URL, the rows from load"
        code={codeLoad}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        Both sides read the same <code class="text-text-primary">userView</code>, so a parameter
        missing from the URL means the same to the page and to
        <code class="text-text-primary">load</code>.
        <a href={resolve('/table/url-state')}>URL State</a> lists the parameters, and shows how to bring
        back a user's last view.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">fetchUsers</code> is your part: it turns the view into a
        query and a count. Anyone can edit the URL, so it checks what arrives.
        <code class="text-text-primary">searchParamsToViewSnapshot</code>
        only makes sure that <code class="text-text-primary">page</code> and
        <code class="text-text-primary">pageSize</code> are positive whole numbers and that a filter has
        a known operator. The column names and the largest page size are yours to check:
      </p>

      <CodeExample
        title="From the view to SQL"
        code={codeSql}
        language="typescript"
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        If your backend speaks HTTP instead, <a href={`${resolve('/table/query')}#params`}
          >From the view to your parameters</a
        > builds the query string.
      </p>

      <p class="text-text-secondary text-sm">
        For <code class="text-text-primary">?page=99</code> the pager shows the last page, as
        <code class="text-text-primary">fetchUsers</code>
        does. It cannot know your cap, though: with 256 users,
        <code class="text-text-primary">?size=9999</code>
        reads “1–256 of 256” although only 100 rows came, and no button leads to the rest. So apply the
        cap on the page as well, right after
        <code class="text-text-primary">bindViewToUrl(view)</code>:
        <code class="text-text-primary">{'if (view.pageSize > 100) view.pageSize = 100;'}</code>.
      </p>

      <p class="text-text-secondary text-sm">
        <code class="text-text-primary">navigating.to</code> is set for as long as
        <code class="text-text-primary">load</code>
        runs, so the table shows its loading state. A refresh button calls SvelteKit's
        <code class="text-text-primary">invalidateAll()</code>. When
        <code class="text-text-primary">load</code> throws, SvelteKit shows your error page. To keep the
        table on screen, catch the failure and return it. The table shows the text in place of the rows:
      </p>

      <CodeExample
        title="An error inside the table"
        code={codeError}
        language="typescript"
        preview={false}
      />
    </div>
  </Section>

  <Section id="observe" title="Fetching in the browser yourself">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        Fetch yourself when more than the view has to trigger a request. <code
          class="text-text-primary">observeView</code
        > calls your function once after mount and then 300 ms after the last change; a button or a timer
        calls the same function whenever you like.
      </p>

      <CodeExample
        title="A table with a refresh button"
        description="The counter drops a response that a newer request has overtaken."
        code={codeObserve}
        preview={false}
      />

      <p
        id="endpoint"
        class="text-text-secondary scroll-mt-[var(--docs-anchor-offset,0rem)] text-sm"
      >
        The two files and the package are those of the <a href="#load">load route</a>. The endpoint
        turns the parameters back into a view and hands it to the same
        <code class="text-text-primary">fetchUsers</code>. A setting at its default is not sent, so
        both sides need the same
        <code class="text-text-primary">userView</code>:
      </p>

      <CodeExample title="The endpoint" code={codeEndpoint} language="typescript" preview={false} />

      <p class="text-text-secondary text-sm">
        Another wait goes in as a third argument: <code class="text-text-primary"
          >{'observeView(view, refresh, { debounceMs: 100 })'}</code
        >. The table's <code class="text-text-primary">searchDebounceMs</code> would add to that
        wait, so leave it unset. Call <code class="text-text-primary">observeView</code> in the
        component's <code class="text-text-primary">{'<script>'}</code>; it ends with the component.
        The rows arrive after mount, so the server's HTML shows the loading state.
      </p>
    </div>
  </Section>

  <Section id="data-layer" title="Rows from a remote function">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        SvelteKit's <a href="https://svelte.dev/docs/kit/remote-functions">remote functions</a>
        bring a cache and a refresh with them. They are experimental: switch on
        <code class="text-text-primary">experimental.remoteFunctions</code>
        in your Kit options and <code class="text-text-primary">experimental.async</code> in your compiler
        options first.
      </p>

      <p class="text-text-secondary text-sm">
        The files <code class="text-text-primary">fetchUsers</code>,
        <code class="text-text-primary">columns</code>
        and <code class="text-text-primary">userView</code> come from are those of the
        <a href="#load">load route</a>, and so is the package
        <code class="text-text-primary">@urbicon-ui/sveltekit-utils</code>.
      </p>

      <CodeExample
        title="The view is the argument"
        description="The first page arrives in the HTML, and the button asks for the same page again."
        code={codeRemote}
        preview={false}
      />

      <p class="text-text-secondary text-sm">
        Anyone can call the query with an argument of their own. The schema checks its shape; <code
          class="text-text-primary">fetchUsers</code
        > checks the column names and caps the page size.
      </p>

      <p class="text-text-secondary text-sm">
        Pass <code class="text-text-primary">snapshot</code>, not
        <code class="text-text-primary">view.snapshot()</code>, to the query. With the latter every
        letter is a request, and letters typed while one is running disappear from the search field.
      </p>

      <p class="text-text-secondary text-sm">
        To change a row, name the query the change makes stale. The command runs it again, and the
        new rows come back in the same request.
      </p>

      <CodeExample title="A change that brings the new rows" code={codeCommand} preview={false} />

      <p class="text-text-secondary text-sm">
        A query that throws shows your error page instead of the table. Catch what the user can act
        on in <code class="text-text-primary">listUsers</code>, return it next to the rows as
        <a href="#load">the load example</a>
        does, and pass it on as <code class="text-text-primary">error</code>.
      </p>
    </div>
  </Section>

  <Section id="controls" title="What changes for the user">
    <div class="space-y-4">
      <p class="text-text-secondary text-sm">
        The controls look the same, but each one only changes the view. One your endpoint ignores
        does nothing, so take it away: <code class="text-text-primary">sortable: false</code> on a
        column removes its sorting, <code class="text-text-primary">groupable: false</code> its
        grouping and <code class="text-text-primary">searchable: false</code> its filters. The search
        field stays either way, and your endpoint decides which columns the term is matched against.
      </p>

      <p class="text-text-secondary text-sm">
        Grouping is the one setting the table still carries out itself, on the rows of the current
        page. A group header counts those rows and says so: <code class="text-text-primary"
          >(3 items on this page)</code
        >. Order your result by <code class="text-text-primary">groupBy</code> first, as
        <code class="text-text-primary">fetchUsers</code> does above; otherwise a group is scattered over
        many pages. A group the user collapses stays collapsed on the next page.
      </p>

      <p class="text-text-secondary text-sm">
        A new search, filter or grouping takes the user back to page 1. Sorting keeps the page.
      </p>

      <p class="text-text-secondary text-sm">
        Summary rows also cover this page only, and their labels do not say so. If your users need
        the total of the whole result, compute it on the server and render it yourself.
      </p>

      <p class="text-text-secondary text-sm">
        Select-all marks the rows of the loaded page. Rows ticked on other pages stay selected, and <code
          class="text-text-primary">onSelectionChange</code
        >
        reports all their ids:
        <a href={`${resolve('/table/selection')}#controlled`}>controlled selection</a>. For an
        action across the whole result, send the view to your server instead of the ids.
      </p>
    </div>
  </Section>
</DocsPageLayout>
