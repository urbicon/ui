<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';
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
  import handlersCode from '../notification-center/examples/routes/notifications.ts?raw';
  import sendCode from '../notification-center/examples/routes/send.ts?raw';
  import streamRoute from '../notification-center/examples/routes/stream.ts?raw';
  import { componentData } from './api';
  import basicCode from './examples/Basic.svelte?raw';
  // The preview shows `BasicDemo`: the real listener opens a stream on mount,
  // against an endpoint this site does not have.
  import BasicDemo from './examples/BasicDemo.svelte';

  const relatedLinks = buildRelatedLinks(componentData);

  const serverCode = [handlersCode, streamRoute].join('\n').trimEnd();
</script>

<SeoMeta
  title="NotificationListener - Auth"
  description="Headless SSE listener that connects to the notification stream."
/>

<DocsPageLayout
  title="NotificationListener"
  description="A headless SSE listener that fires a callback on each incoming notification and renders no DOM."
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
      <code>NotificationListener</code> tells the page about a notification the moment your server
      sends it, so you can show a toast or raise a count. It renders nothing itself and needs
      <a href="#server">a stream route</a> to listen to.
    </p>
    <CodeExample
      title="A toast for each notification"
      description="In the preview, the button takes the place of your server."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
    <p class="mt-4">
      Put it in your root layout, where it stays connected while the user moves around. Wrap it in
      <code>{'{#if data.user}'}</code> and <code>{'{#key data.user.id}'}</code>
      <a href="{resolve('/auth/components/notification-center')}#bell">as shown for the bell</a>:
      without the key, someone who signs in after another user can get that user's toasts. To feed a
      list and a count as well, copy that bell, which has a listener built in. One is enough: each
      open listener is a connection of its own.
    </p>
  </Section>

  <Section marker id="server" title="Server routes">
    <div class="space-y-6">
      <p>
        One file defines the notifications your app sends, one route holds the stream open. The file
        imports <code>repos</code>, the repositories you pass to <code>createAuthDeps</code>; export
        them from that file. With Prisma, your schema also needs the
        <code>Notification</code>
        model from <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>.
      </p>
      <CodeExample
        title="Handlers and route file"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>Then send one. It reaches every tab the recipient has open:</p>
      <CodeExample title="Send" code={sendCode} language="typescript" preview={false} />
      <p>
        The stream works inside one server process. A notification sent by another instance is
        stored, but tabs connected to this one do not get it (<a
          href="{resolve('/auth/guide')}#known-limitations--security-gaps">details</a
        >).
      </p>
    </div>
  </Section>

  <Section marker id="connection" title="When the connection drops">
    <div class="space-y-6">
      <p>
        The listener reconnects by itself, but not forever. What it does depends on why the stream
        ended:
      </p>
      <SpecTable caption="What the listener does when the stream ends" captionHidden>
        <thead>
          <tr>
            <th>What happened</th>
            <th>What the listener does</th>
            <th>What you get</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th>Connection lost, server restarted</th>
            <td>Tries five times within half a minute, then stops</td>
            <td><code>onError</code>, and <code>onReconnect</code> before each try</td>
          </tr>
          <tr>
            <th>Server answers with a 5xx</th>
            <td>The same five tries</td>
            <td><code>onRefused</code>, and <code>onReconnect</code> before each try</td>
          </tr>
          <tr>
            <th>Not signed in</th>
            <td>Asks again every 30 seconds</td>
            <td><code>onRefused('not_authenticated', 401)</code></td>
          </tr>
          <tr>
            <th>Sixth connection of the same user</th>
            <td>Stops</td>
            <td><code>onRefused('connection_limit', 429)</code></td>
          </tr>
          <tr>
            <th>No stream at that address</th>
            <td>Stops</td>
            <td><code>onRefused</code> with the status</td>
          </tr>
        </tbody>
      </SpecTable>
      <p>
        A deployment can take longer than half a minute. With
        <code>{'maxReconnectAttempts={Infinity}'}</code> the listener keeps trying, at least once a minute.
        Once it has stopped, only mounting it again or reloading the page starts it.
      </p>
      <p>
        What was sent in between does not arrive later. It is stored, so load the list again when
        the user opens it, with <code>store.load()</code> from <code>createNotificationStore</code>.
      </p>
      <p>
        The server checks the session when the stream opens, not again after that. A tab that stays
        open keeps receiving after the user has signed out in another one. To end a user's streams
        at once, call <code>sse.closeUser(userId)</code> on the server when they sign out or
        <a href="{resolve('/auth/guide')}#what-a-new-password-ends">set a new password</a>. Tabs
        that are still signed in connect again.
      </p>
    </div>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Say that something arrived">
        <p>
          A new notification is silent until you show it. A toast is read out by a screen reader; a
          row added to a list is not.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/notification-listener/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
