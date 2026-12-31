<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
  import {
    CodeExample,
    DocsLayout as DocsPageLayout,
    Note,
    NoteList,
    Section
  } from '@urbicon-ui/docs';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { resolve } from '$app/paths';
  import { scriptClose, scriptOpen } from '../_data';
  import UrlStateDemo from './UrlStateDemo.svelte';

  const codeUrlSync = `${scriptOpen}
  import { createTableView, Table } from '@urbicon-ui/table';
  import { bindViewToUrl } from '@urbicon-ui/sveltekit-utils/url.svelte';

  // items and columns: your rows, as on the Client Processing page
  const view = createTableView({ defaults: { pageSize: 5 } });
  bindViewToUrl(view, { prefix: 'demo_' });
${scriptClose}

<Table
  {items}
  {columns}
  {view}
  searchPlaceholder="Search employees…"
/>`;

  const codeStorage = `${scriptOpen}
  import {
    bindViewToStorage,
    createTableView,
    Table
  } from '@urbicon-ui/table';
  import { bindViewToUrl } from '@urbicon-ui/sveltekit-utils/url.svelte';

  // items and columns as in the first example
  const view = createTableView({ defaults: { pageSize: 25 } });
  bindViewToUrl(view);
  bindViewToStorage(view, { key: 'invoices' });
${scriptClose}

<Table {items} {columns} {view} prefs={{ storage: 'invoices' }} />`;

  const codeFlush = `// in the script above; the second line replaces its bindViewToStorage
import { beforeNavigate } from '$app/navigation';

const saved = bindViewToStorage(view, { key: 'invoices' });
beforeNavigate(() => saved.flush());`;
</script>

<SeoMeta
  title="URL State & Persistence - Table"
  description="Write the table's view state to the URL, so a view can be reloaded, shared as a link and read by the server. Plus what localStorage keeps on top of it."
/>

<DocsPageLayout
  title="URL State & Persistence"
  description="Write the table's view state to the URL, so a view can be reloaded, shared as a link and read by the server. Plus what localStorage keeps on top of it."
  breadcrumbs={[{ label: 'Table', href: resolve('/table/table') }]}
  showToc={true}
>
  <Section id="url-sync" title="View State in the URL">
    <p class="text-text-secondary mb-6 text-sm">
      Six settings decide <em>which</em> rows someone sees:
      <code class="text-text-primary">search</code>, <code class="text-text-primary">sort</code>,
      <code class="text-text-primary">page</code>, <code class="text-text-primary">pageSize</code>,
      <code class="text-text-primary">filters</code> and
      <code class="text-text-primary">groupBy</code>. They live in one object, the
      <a href={`${resolve('/table/table')}#types`}>view</a> (a TableView), which you create and the
      table reads.
      <code class="text-text-primary">bindViewToUrl</code> writes that object to the URL as query parameters,
      so reloading restores the view and the address opens the same view for whoever you send it to.
    </p>

    <p class="text-text-secondary mb-6 text-sm">
      <code class="text-text-primary">bindViewToUrl</code> comes from a package of its own, for
      SvelteKit apps: <code class="text-text-primary">bun add @urbicon-ui/sveltekit-utils</code>. If
      your server sorts and pages the rows, start with
      <a href={`${resolve('/table/server-processing')}#load`}>Rows from a SvelteKit load</a>, which
      uses the same binding.
    </p>

    <CodeExample
      title="Live: the table and the address bar"
      description="Running against this page's own address bar. Every key carries the demo_ prefix (?demo_q=…), which is what keeps one table's parameters apart from anything else on the page."
      code={codeUrlSync}
    >
      <UrlStateDemo />
    </CodeExample>

    <p class="text-text-secondary mt-6 mb-6 text-sm">
      Call <code class="text-text-primary">bindViewToUrl</code> at the top level of your component's
      <code class="text-text-primary">{'<script>'}</code>, next to the view it binds: it reads the
      URL right there, which puts a shared link's sort into the server-rendered HTML. It ends with
      the component.
    </p>

    <h3 class="text-text-primary mt-8 mb-2 text-base font-semibold">defaults</h3>
    <p class="text-text-secondary mb-4 text-sm">
      The table starts with these <code class="text-text-primary">defaults</code>, and the URL
      leaves out every setting that still equals its default. A table nobody has touched adds
      nothing to the address. Every setting takes one:
      <code class="text-text-primary"
        >{"createTableView({ defaults: { pageSize: 25, sort: { column: 'date', direction: 'desc' } } })"}</code
      >.
    </p>

    <h3 class="text-text-primary mb-2 text-base font-semibold">What gets written</h3>
    <p class="text-text-secondary mb-6 text-sm">
      Writes are debounced (300 ms) and replace the current history entry, so a burst of sort clicks
      does not flood the back button. <code class="text-text-primary">replaceState: false</code>
      adds an entry for each write instead, so also for each pause while typing a search.
      <code class="text-text-primary">{"axes: ['search', 'sort']"}</code> binds only the settings you
      name.
    </p>
  </Section>

  <Section id="phases" title="Defaults, URL, Storage">
    <p class="text-text-secondary mb-6 text-sm">
      Three places can supply a setting: the defaults you passed, the URL, and (with the storage
      binding from the next section) what the user left behind last time. For each setting on its
      own, they apply in this order:
    </p>

    <ol>
      <li>
        <strong class="text-text-primary">The defaults.</strong>
        <code>createTableView({'{ defaults }'})</code> is the state the table starts in, during server
        rendering too.
      </li>
      <li>
        <strong class="text-text-primary">The URL, on arrival and on every navigation.</strong> A parameter
        sets its setting. A setting without one keeps its default on arrival. On a later navigation, the
        back button included, it goes back to the default.
      </li>
      <li>
        <strong class="text-text-primary">Storage, once, after hydration.</strong> It fills the settings
        the arriving URL does not name. From then on it is only written to. What a link sets is not stored,
        only what the user changes.
      </li>
    </ol>

    <p class="text-text-secondary mb-4 text-sm">Which setting travels under which name:</p>

    <SpecTable caption="Where each setting is kept" captionHidden class="mb-6">
      <thead>
        <tr>
          <th>Setting</th>
          <th>In the URL</th>
          <th>In storage</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <th><code>search</code></th>
          <td><code>q</code></td>
          <td>yes</td>
        </tr>
        <tr>
          <th><code>sort</code></th>
          <td><code>sort</code> + <code>dir</code></td>
          <td>yes</td>
        </tr>
        <tr>
          <th><code>page</code></th>
          <td><code>page</code></td>
          <td>never</td>
        </tr>
        <tr>
          <th><code>pageSize</code></th>
          <td><code>size</code></td>
          <td>yes</td>
        </tr>
        <tr>
          <th><code>filters</code></th>
          <td>
            <code>filter=column:operator:value</code>, one per filter
          </td>
          <td>yes</td>
        </tr>
        <tr>
          <th><code>groupBy</code></th>
          <td><code>group</code></td>
          <td>yes</td>
        </tr>
        <tr>
          <th>column visibility, column order, summaries</th>
          <td>never</td>
          <td><code>prefs</code>, its own entries</td>
        </tr>
      </tbody>
    </SpecTable>

    <NoteList variant="flush">
      <Note title="A shared link can open differently">
        A link leaves out every setting at its default, and storage fills those in. Someone with a
        stored search opens your link and sees their own search applied. If links have to match,
        store fewer settings: <code>{"axes: ['pageSize']"}</code> on the storage binding.
      </Note>
      <Note title="An empty value is a value">
        <code>?sort=</code> means "unsorted" and <code>?filter=</code> "no filters". You see them when
        the user clears a setting that has a default, so it stays cleared after a reload.
      </Note>
      <Note title="Two URL bindings need distinct prefixes">
        Two bindings that write the same URL key throw an error, so a second bound table on the page
        needs a <code>prefix</code>.
      </Note>
    </NoteList>
  </Section>

  <Section id="between-visits" title="Keeping It Between Visits">
    <p class="text-text-secondary mb-6 text-sm">
      Someone who opens the page without parameters starts with the defaults. A second binding
      brings back yesterday's filters instead:
    </p>

    <CodeExample title="Two bindings, one view" code={codeStorage} preview={false} />

    <p class="text-text-secondary mt-6 mb-6 text-sm">
      When the rows come from <code class="text-text-primary">load</code>, the URL binding needs an
      option:
      <code class="text-text-primary">{'bindViewToUrl(view, { reflectExternal: true })'}</code>.
      Stored settings are applied in the browser, after <code class="text-text-primary">load</code>
      has run, and without the option they stay out of the URL: the search field shows the stored term
      above rows that nobody searched. With it they are written to the URL, and
      <code class="text-text-primary">load</code> runs again.
    </p>

    <h3 class="text-text-primary mt-8 mb-2 text-base font-semibold">What is stored</h3>
    <p class="text-text-secondary mb-4 text-sm">
      Every setting except <code class="text-text-primary">page</code>: a returning user starts on
      page 1. Narrow the set with the same
      <code class="text-text-primary">{"axes: ['search', 'sort']"}</code> option, or hand in
      <code class="text-text-primary">sessionStorage</code> via
      <code class="text-text-primary">storage</code>; see
      <a href={resolve('/table/customization')}>Customization</a>.
    </p>
    <p class="text-text-secondary mb-6 text-sm">
      Only values the user chose are written:
      <strong class="text-text-primary">a default nobody touched is never stored</strong>. Change
      <code class="text-text-primary">pageSize</code> from 25 to 50 in a later release and everyone
      who never picked a size gets 50; the users who did keep theirs. Give each table a
      <code class="text-text-primary">key</code>
      of its own, because two tables with the same key overwrite each other.
      <code class="text-text-primary">prefs</code> keeps separate entries, so it can use the same name.
    </p>

    <h3 class="text-text-primary mb-2 text-base font-semibold">clear and flush</h3>
    <p class="text-text-secondary mb-4 text-sm">
      The binding hands back <code class="text-text-primary">{'{ clear, flush }'}</code>.
      <code class="text-text-primary">clear()</code> is for a “reset saved view” button: it empties the
      entry and leaves the table as it is.
    </p>
    <p class="text-text-secondary mb-6 text-sm">
      A change is written 500 ms after it was made. If the user leaves the page sooner, it is lost,
      unless you call <code class="text-text-primary">flush()</code> first.
      <code class="text-text-primary">beforeNavigate</code> also runs when the user closes the tab or
      reloads:
    </p>

    <CodeExample
      title="Saving a change made just before leaving"
      code={codeFlush}
      language="typescript"
      preview={false}
    />

    <h3 class="text-text-primary mt-8 mb-2 text-base font-semibold">The prefs channel</h3>
    <p class="text-text-secondary mb-6 text-sm">
      Column visibility, column order and summaries are <em>not</em> view settings. They are
      presentation rather than selection, so they travel in
      <code class="text-text-primary">prefs</code>
      and never enter the URL: nobody wants to share a link that hides columns on the other end, and the
      server renders every column.
      <code class="text-text-primary"
        >{"prefs={{ storage: 'invoices', persistSelection: true }}"}</code
      > takes the selection along.
    </p>
  </Section>

  <Section id="server" title="What the Server Renders">
    <p class="text-text-secondary mb-6 text-sm">
      A <code class="text-text-primary">?sort=salary&amp;dir=desc</code> link is already sorted in
      the HTML that arrives. The server cannot read
      <code class="text-text-primary">localStorage</code>, so a stored view is applied after
      hydration, and the rows can change order once.
    </p>

    <p class="text-text-secondary mb-6 text-sm">
      On a prerendered route there is no query string to read, so the HTML holds the defaults and
      the URL applies in the browser.
    </p>

    <p class="text-text-secondary mb-6 text-sm">
      When your backend sorts and pages, <code class="text-text-primary">load</code> reads the same
      parameters with
      <code class="text-text-primary">searchParamsToViewSnapshot(url.searchParams, defaults)</code>.
      Pass a <code class="text-text-primary">prefix</code> as its third argument if the binding has
      one. <a href={`${resolve('/table/server-processing')}#load`}>Rows from a SvelteKit load</a> has
      the whole example, from the URL to the rows.
    </p>

    <p class="text-text-secondary text-sm">
      <code class="text-text-primary">searchParamsToViewSnapshot</code> comes from
      <code class="text-text-primary">@urbicon-ui/sveltekit-utils/table-view</code>
      and works without SvelteKit; <code class="text-text-primary">bindViewToUrl</code> needs it.
    </p>
  </Section>
</DocsPageLayout>
