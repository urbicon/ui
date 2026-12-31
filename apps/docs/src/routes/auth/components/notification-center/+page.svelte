<script lang="ts">
  import {
    CodeExample,
    DocsLayout as DocsPageLayout,
    Note,
    NoteList,
    ReferenceSections,
    Section
  } from '@urbicon-ui/docs';
  import { buildRelatedLinks } from '#lib/component-links.js';
  import SeoMeta from '#lib/SeoMeta.svelte';
  import { asset, resolve } from '$app/paths';
  import { componentData } from './api';
  import basicCode from './examples/Basic.svelte?raw';
  import BasicDemo from './examples/BasicDemo.svelte';
  import bellCode from './examples/Bell.svelte?raw';
  import BellDemo from './examples/BellDemo.svelte';
  import layoutCode from './examples/Layout.svelte?raw';
  import itemRoute from './examples/routes/item.ts?raw';
  import listRoute from './examples/routes/list.ts?raw';
  import handlersCode from './examples/routes/notifications.ts?raw';
  import readRoute from './examples/routes/read.ts?raw';
  import readAllRoute from './examples/routes/read-all.ts?raw';
  import sendCode from './examples/routes/send.ts?raw';
  import streamRoute from './examples/routes/stream.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const reposCode = `// src/lib/server/auth-setup.ts
export const repos = createPrismaRepos(prisma);

export const authDeps = createAuthDeps({
  repos
  // config and email stay as they are
});`;

  const serverCode = [handlersCode, listRoute, readAllRoute, readRoute, itemRoute, streamRoute]
    .join('\n')
    .trimEnd();
</script>

<SeoMeta
  title="NotificationCenter - Auth"
  description="A notification list with mark-as-read, delete and an empty state."
/>

<DocsPageLayout
  title="NotificationCenter"
  description="A notification list with per-item mark-as-read and delete, an empty state, and each entry rendered as a clickable card with its timestamp."
  maxWidth="2xl"
  showToc={true}
  breadcrumbs={[
    { label: 'Auth', href: resolve('/auth') },
    { label: 'Components', href: resolve('/auth') }
  ]}
  stability={componentData?.stability}
  sourceHref={componentData?.sourceHref}
  related={relatedLinks}
>
  <Section marker id="usage" title="Usage" intent="primary">
    <p class="mb-4">
      <code>NotificationCenter</code> lists a user's notifications and lets them mark them as read
      or delete them. <code>createNotificationStore</code> loads the list and sends every change to
      your server, which needs <a href="#server">six files</a> for it. If you came for a bell that
      shows a count and opens this list, add those files and go on to <a href="#bell">the bell</a>.
    </p>
    <CodeExample
      title="On a page of its own"
      description="The preview runs on demo data."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
    <p id="store" class="mt-4">
      <code>store.load()</code> fetches all of the user's notifications, newest first.
      <code>{'store.load({ limit: 50 })'}</code> fetches the latest 50, and
      <code>unreadCount</code> then counts only those. Every <code>createNotificationStore()</code>
      keeps its own list: what is read here stays unread in a bell in your layout until the bell loads
      again. To share one store, create it in a component that wraps both the bell and the page, hand
      it on with Svelte's <code>createContext</code>, and put that component inside
      <code>{'{#key data.user?.id}'}</code>, for the reason in <a href="#bell">the layout below</a>.
    </p>
  </Section>

  <Section marker id="server" title="Server routes">
    <div class="space-y-6">
      <p>
        Your login already works, so you have a file that builds <code>authDeps</code>, as in the
        <a href="{resolve('/auth')}#setup">setup guide</a>. Export the repositories from it as well,
        because notifications need them on their own:
      </p>
      <CodeExample
        title="Export the repositories"
        code={reposCode}
        language="typescript"
        preview={false}
      />
      <p>
        With Prisma, your schema also needs the <code>Notification</code> model from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>. Then describe what your app sends
        and mount the routes. If your file is not called <code>auth-setup.ts</code>, adjust the
        import.
      </p>
      <CodeExample
        title="Handlers and route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>Now call <code>send</code> wherever something happens that a user should hear about:</p>
      <CodeExample
        title="Create a notification"
        code={sendCode}
        language="typescript"
        preview={false}
      />
      <p>
        <code>send</code> stores one notification for each recipient and passes it to their open tabs.
        Someone who is away finds it in the list later. A type you have not registered throws. If storing
        fails for one user, the error goes to the log and the others still get theirs.
      </p>
      <p>
        Live delivery stays inside one server process. With several instances, or on serverless, the
        notification is in the list all the same, but an open tab may only show it the next time it
        loads the list (<a href="{resolve('/auth/guide')}#known-limitations--security-gaps"
          >details</a
        >).
      </p>
    </div>
  </Section>

  <Section marker id="bell" title="A bell with a count">
    <div class="space-y-6">
      <p>
        One store feeds all three parts. <code>NotificationListener</code> adds what arrives,
        <code>NotificationBadge</code> shows how many are unread, and the list opens in a
        <code>Popover</code>.
      </p>
      <CodeExample
        title="The bell"
        description="In the preview, the button on the left takes the place of your server."
        code={bellCode}
        language="svelte"
      >
        <BellDemo />
      </CodeExample>
      <p>
        Keep <code>sanitizeRedirect</code> in the click. <code>url</code> comes from your database
        and may point anywhere, so never pass it to <code>goto</code> or <code>location</code> as it
        is. <code>sanitizeRedirect</code> returns it only if it is a path inside your app.
      </p>
      <p>
        Put the bell in your root layout and show it to signed-in users only.
        <code>data.user</code> comes from
        <code>src/routes/+layout.server.ts</code>, whose <code>load</code> returns
        <code>{'{ user: locals.user }'}</code>.
      </p>
      <CodeExample title="In the root layout" code={layoutCode} language="svelte" preview={false} />
      <p>
        SvelteKit does not load the layout's data again when you navigate. After signing in or out,
        go on with <code>{"goto('/', { refreshAll: true })"}</code>. With a plain
        <code>goto('/')</code> the bell is missing until the next reload, and after signing out it
        stays, with the last user's list in it. A second open tab keeps its bell
        <a href="{resolve('/auth/components/notification-listener')}#connection"
          >and keeps receiving</a
        >.
      </p>
    </div>
  </Section>

  <Section marker id="behavior" title="Reading, deleting and errors">
    <NoteList>
      <Note title="Reading">
        <p>
          A click on an unread row marks it as read and then calls <code>onNotificationClick</code>.
          There is no separate button for a single one.
        </p>
      </Note>
      <Note title="Deleting">
        <p>
          The × deletes at once and does not ask first. It is on every row, even if you leave
          <code>onDelete</code> out; then it does nothing.
        </p>
      </Note>
      <Note title="When a request fails">
        <p>
          The store changes a row only after the server has confirmed it. If that fails, the row
          stays as it was and <code>store.lastError</code> says why. Show it, as the bell does: when the
          first load fails, the list itself only says “No notifications”.
        </p>
      </Note>
      <Note title="Without the store">
        <p>
          <code>NotificationCenter</code> never changes <code>notifications</code> itself. In each callback,
          call your server and then update the array you pass.
        </p>
      </Note>
      <Note title="Your own rows">
        <p>
          The <code>item</code> snippet replaces everything inside a row, including the click that
          marks it as read and the ×. Call
          <code>store.markAsRead(id)</code> and <code>store.delete(id)</code> from your own. The
          dates have been through JSON and are strings by then, whatever the type says: write
          <code>new Date(notification.createdAt)</code>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Heading level">
        <p>
          The title is an <code>h2</code>. If the list sits below an <code>h2</code> of your own,
          pass <code>{'headingLevel={3}'}</code>. A screen reader hears “Unread” before the title of
          an unread row, and each delete button with the title it belongs to.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/notification-center/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
