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
  import listRoute from '../notification-center/examples/routes/list.ts?raw';
  import handlersCode from '../notification-center/examples/routes/notifications.ts?raw';
  import streamRoute from '../notification-center/examples/routes/stream.ts?raw';
  import { componentData } from './api';
  import BasicExample from './examples/Basic.svelte';
  import basicCode from './examples/Basic.svelte?raw';
  import storeCode from './examples/Store.svelte?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const serverCode = [handlersCode, listRoute, streamRoute].join('\n').trimEnd();
</script>

<SeoMeta
  title="NotificationBadge - Auth"
  description="An unread-count badge that renders nothing when the count is 0."
/>

<DocsPageLayout
  title="NotificationBadge"
  description="An unread-count badge that renders nothing when the count is 0."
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
      <code>NotificationBadge</code> is the number on a bell. It disappears when nothing is unread,
      so put the click on the bell, not on the badge: otherwise nobody can open the older
      notifications. The bell is a button of your own. The
      <a href="#server">count comes from your server</a>.
    </p>
    <CodeExample
      title="On a bell"
      description="Click the bell to clear the count."
      code={basicCode}
      language="svelte"
    >
      <BasicExample />
    </CodeExample>
    <p class="mt-4">
      The badge does not position itself; the classes put it on the corner of the wrapper.
      <code>pointer-events-none</code> lets a click on the number reach the bell.
    </p>
  </Section>

  <Section marker id="server" title="A live count from the server">
    <div class="space-y-6">
      <p>
        <code>createNotificationStore</code> loads the user's notifications and counts the unread
        ones in <code>unreadCount</code>. <code>NotificationListener</code> adds new ones as they
        arrive, but
        <a href="{resolve('/auth/components/notification-listener')}#connection">gives up</a>
        when the server is away for more than half a minute. This bell links to a page with the list;
        one that opens it in place is on the
        <a href="{resolve('/auth/components/notification-center')}#bell">NotificationCenter page</a
        >.
      </p>
      <CodeExample title="A bell that counts" code={storeCode} language="svelte" preview={false} />
      <p>
        Put it in your root layout
        <a href="{resolve('/auth/components/notification-center')}#bell">for signed-in users only</a
        >. Behind it are two routes and the file that defines your notifications. That file imports
        <code>repos</code>, the repositories you pass to
        <code>createAuthDeps</code>; export them from that file. With Prisma, your schema also needs
        the <code>Notification</code> model from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>.
      </p>
      <CodeExample
        title="Handlers and route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        How to create a notification, and the routes for reading and deleting, are on the
        <a href="{resolve('/auth/components/notification-center')}#server"
          >NotificationCenter page</a
        >. If you only need the number in a <code>load</code> function, ask for it there with
        <code>await notifications.getUnreadCount(locals.user.id)</code>.
      </p>
      <p>
        The page with the list has a store of its own, so the number does not go down while someone
        reads there. <a href="{resolve('/auth/components/notification-center')}#store"
          >Share one store</a
        > between the two.
      </p>
    </div>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Name the bell">
        <p>
          An icon says nothing to a screen reader, so the bell needs the
          <code>aria-label</code>. The badge has its own name, “Unread notifications: 3”.
        </p>
      </Note>
      <Note title="The first notification may go unheard">
        <p>
          A screen reader reads a changed count out, but not reliably the first one, because the
          badge only appears with it. If your users must not miss it, also show a
          <a href="{resolve('/auth/components/notification-listener')}#usage">toast</a>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/notification-badge/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
