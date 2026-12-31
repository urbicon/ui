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
  import handlersCode from './examples/routes/handlers.ts?raw';
  import listRoute from './examples/routes/list.ts?raw';
  import revokeRoute from './examples/routes/revoke.ts?raw';
  import revokeOthersRoute from './examples/routes/revoke-others.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const configCode = `// src/lib/server/auth-setup.ts, in the config you pass to createAuthDeps
// Both values are the defaults
refreshToken: { accessTokenTtl: '15m', refreshTokenTtl: '30d' },`;

  const serverCode = [handlersCode, listRoute, revokeRoute, revokeOthersRoute].join('\n').trimEnd();
</script>

<SeoMeta
  title="SessionManager - Auth"
  description="Lists the user's active sessions and lets them sign out individual or all other devices."
/>

<DocsPageLayout
  title="SessionManager"
  description="Lists the user's active sessions, one row per signed-in device with a device label, last-active time and a 'this device' badge, and lets them sign out one session or all other devices. Requires refresh-token rotation on the server."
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
      <code>SessionManager</code> shows a signed-in user every device that is signed in to their
      account and lets them sign the others out. Put it on your account page. It needs
      <a href="#server">refresh tokens and four files on the server</a>; without refresh tokens it
      only says that the list is not available.
    </p>
    <CodeExample
      title="On your account page"
      description="The preview runs on demo data; signing a device out updates the list."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server setup">
    <div class="space-y-6">
      <p>
        A session can only be listed and ended if the server keeps a record of it. That is what
        refresh tokens add. Switch them on in the auth config:
      </p>
      <CodeExample title="Refresh tokens" code={configCode} language="typescript" preview={false} />
      <p>
        If that config sets <code>jwt.expiresIn</code>, remove it. It wins over
        <code>accessTokenTtl</code>: with <code>'7d'</code>, a device you sign out keeps access for
        up to seven days. With Prisma, your schema also needs the
        <code>RefreshToken</code> model from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>. Your login and logout routes stay
        as they are, and
        <code>createAuthHandle</code> renews the tokens.
      </p>
      <p>
        Devices that signed in before you switched refresh tokens on stay signed in until their old
        token expires, after seven days by default. Until they sign in again they are missing from
        the list, and “Sign out other devices” does not reach them; a new password does.
      </p>
      <p>
        Then create the handlers and mount them on three paths. <code>authDeps</code> is the object your
        login route already uses; adjust the import if yours lives elsewhere.
      </p>
      <CodeExample
        title="Handlers and route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
    </div>
  </Section>

  <Section marker id="effects" title="What signing out does">
    <NoteList>
      <Note title="The device keeps access for up to 15 minutes">
        <p>
          A device that is signed out here can go on until its access token expires. That takes
          <code>accessTokenTtl</code> at most, 15 minutes by default. After that, protected pages
          send it to the login page. A shorter <code>accessTokenTtl</code> narrows the gap. If
          someone else has access, have the user delete passkeys they do not recognise and then
          change their password: that
          <a href="{resolve('/auth/guide')}#what-a-new-password-ends"
            >ends every other session at once</a
          >.
        </p>
      </Note>
      <Note title="No question first">
        <p>
          “Sign out” ends one device and “Sign out other devices” all but this one, both without
          asking. The current device has no button. It signs out through your logout route.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="rows" title="What a row shows">
    <NoteList>
      <Note title="Device and last activity">
        <p>
          Browser and system are read from the user agent; one that is not recognised is listed as
          “Unknown device”. “Last active” is when the device last renewed its token, so it can lag
          behind by <code>accessTokenTtl</code>.
        </p>
      </Note>
      <Note title="IP address">
        <p>
          Shown only if you set <code>{'sessions: { storeIp: true }'}</code> in the auth config,
          because it is personal data. It is the address from the sign-in, so devices that signed in
          earlier have none. Behind a proxy, <code>adapter-node</code> needs
          <code>ADDRESS_HEADER</code>, or every row shows the proxy.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Heading level">
        <p>
          The title is an <code>h2</code>. If the component sits below an <code>h2</code> of your
          own, pass <code>{'headingLevel={3}'}</code>. A screen reader hears each “Sign out” button
          with the device it belongs to.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { SessionManager } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/session-manager/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
