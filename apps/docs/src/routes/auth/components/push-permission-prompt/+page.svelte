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
  import BasicDemo from './examples/BasicDemo.svelte';
  import promptCode from './examples/PushPrompt.svelte?raw';
  import envCode from './examples/routes/env.ts?raw';
  import handlersCode from './examples/routes/notifications.ts?raw';
  import subscriptionRoute from './examples/routes/push-subscription.ts?raw';
  import workerCode from './examples/routes/service-worker.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const keysCode = `// at the end of src/hooks.server.ts, for one start of the dev server
import { generateVapidKeys } from '@urbicon-ui/auth/server';
console.log(await generateVapidKeys());`;

  const serverCode = [handlersCode, subscriptionRoute].join('\n').trimEnd();
</script>

<SeoMeta
  title="PushPermissionPrompt - Auth"
  description="Dismissible prompt asking the user to enable push notifications."
/>

<DocsPageLayout
  title="PushPermissionPrompt"
  description="A dismissible prompt that asks the user to enable push notifications, then registers the VAPID subscription with your server."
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
      <code>PushPermissionPrompt</code> asks a signed-in user whether they want notifications while
      your app is closed, and registers their browser for them. Before it can, you need
      <a href="#server">a key pair, a service worker and a route</a>.
    </p>
    <CodeExample
      title="Ask once"
      description="This site has none of the three, so Enable ends in the prompt's error message after ten seconds."
      code={promptCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
    <p class="mt-4">
      The prompt does not know what the user answered last time and shows whenever it is mounted.
      That is why the example remembers every answer. Put it where the user sees the point of it, on
      the page of an order for example, and give your own reason with
      <code>{"t={{ notifications: { push: { prompt: 'Hear when it ships?' } } }}"}</code>.
    </p>
  </Section>

  <Section marker id="server" title="Keys, service worker and route">
    <div class="space-y-6">
      <p>
        <strong>1. The keys.</strong> They identify your server to the browsers' push services.
        <code>generateVapidKeys</code> only runs inside your app, so add these lines, start the dev server
        and open any page:
      </p>
      <CodeExample
        title="Generate the keys"
        code={keysCode}
        language="typescript"
        preview={false}
      />
      <p>
        Copy the two values from the terminal into <code>.env</code> as
        <code>VAPID_PUBLIC_KEY</code> and <code>VAPID_PRIVATE_KEY</code>, delete the lines again and
        declare both in <code>src/env.ts</code>, where SvelteKit 3 expects your variables. The build
        needs them too and stops without them.
      </p>
      <p>
        Keep the pair. Browsers stay registered with the key they were given, and messages signed
        with another one are refused. If you have to change it, call <code
          >unsubscribeFromPush()</code
        >
        from
        <code>@urbicon-ui/auth</code> in each browser before you show the prompt again: otherwise Enable
        looks as if it worked, and nothing arrives.
      </p>
      <CodeExample title="Declare the keys" code={envCode} language="typescript" preview={false} />
      <p>
        <strong>2. The service worker.</strong> It shows the message while no tab is open, and opens
        your app on a click. SvelteKit registers a file with this name by itself. If you have
        switched that off, call <code>registerServiceWorker()</code> from
        <code>@urbicon-ui/auth</code> in your root layout.
      </p>
      <CodeExample
        title="The service worker"
        code={workerCode}
        language="typescript"
        preview={false}
      />
      <p>
        <strong>3. The route.</strong> It stores the subscription the browser hands out. The file in
        front of it defines your notifications and sends the push messages. If you already have that
        file from the
        <a href="{resolve('/auth/components/notification-center')}#server"
          >NotificationCenter page</a
        >, add everything here that mentions push, and the imports of the two keys. The file imports
        <code>repos</code>, the repositories you pass to <code>createAuthDeps</code>; export them
        from that file. With Prisma, your schema needs the models <code>Notification</code> and
        <code>PushSubscription</code> from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>.
      </p>
      <CodeExample
        title="Handlers and route file"
        code={serverCode}
        language="typescript"
        preview={false}
      />
    </div>
  </Section>

  <Section marker id="sending" title="Sending a push message">
    <div class="space-y-4">
      <p>
        There is no extra call.
        <code>{"notifications.send('order_shipped', { orderId, userId })"}</code> stores the
        notification and then decides: a user with an open tab gets it there, through
        <a href={resolve('/auth/components/notification-listener')}>NotificationListener</a>, and
        everyone else gets a push message in each browser they registered. A tab counts as open in
        the background and on another device too: someone who left your app open at work gets
        nothing on their phone.
      </p>
      <p>
        So to see one yourself, press Enable, close every tab of your app, and send. With a tab open
        that has a listener, no push message goes out.
      </p>
      <p>
        <code>send</code> waits for the push services, for up to ten seconds each. Leave out the
        <code>await</code> and add a <code>.catch</code> if a request should not wait for it. Failed messages
        are in the log.
      </p>
      <p>
        A click on the message opens the <code>url</code> of the notification, even if it leads to
        another website. So build it from ids, as above, and never from something a user typed.
        Without a <code>url</code> the click only closes the message.
      </p>
    </div>
  </Section>

  <Section marker id="answers" title="After the user has answered">
    <NoteList>
      <Note title="Enable">
        <p>
          The browser asks for permission. Once your server has stored the subscription, the prompt
          closes and <code>onSubscribed</code> runs. If something fails, it stays open with a message
          and the user can try again; for a missing service worker or a wrong key, the reason is in the
          browser's console.
        </p>
      </Note>
      <Note title="Not now, or refused">
        <p>
          The prompt closes and calls <code>onDismissed</code> or <code>onUnavailable</code>. After
          someone has blocked notifications in the browser, only they can allow them again, in the
          browser's settings.
        </p>
      </Note>
      <Note title="Browsers without push">
        <p>
          Pressing Enable there closes the prompt, so the example does not show it in the first
          place. On an iPhone or iPad this includes every site the user has not added to the Home
          Screen.
        </p>
      </Note>
      <Note title="Signing out">
        <p>
          The browser keeps getting the user's messages after they have signed out, and the next
          person at that computer sees them. If your app runs on shared computers, call
          <code>await unsubscribeFromPush()</code> from <code>@urbicon-ui/auth</code> before you
          sign out, and remove <code>push-asked</code> so the next person is asked. A “Turn off” button
          needs the same call. Your server removes the subscription when it sends the next message.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Focus">
        <p>
          When the prompt closes, the focus goes back to where it was before, or to the next button
          or link. To send it somewhere else, set it in your callback. Errors are read out.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/push-permission-prompt/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
