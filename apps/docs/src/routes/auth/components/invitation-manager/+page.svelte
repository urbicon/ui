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
  import registerCode from './examples/Register.svelte?raw';
  import collectionRoute from './examples/routes/collection.ts?raw';
  import handlersCode from './examples/routes/handlers.ts?raw';
  import itemRoute from './examples/routes/item.ts?raw';

  const relatedLinks = buildRelatedLinks(componentData);

  const serverCode = [handlersCode, collectionRoute, itemRoute].join('\n').trimEnd();
</script>

<SeoMeta
  title="InvitationManager - Auth"
  description="Lists sent invitations and lets an admin send new ones or delete unused ones."
/>

<DocsPageLayout
  title="InvitationManager"
  description="Lists sent invitations with their status and lets an admin invite someone new or delete an unused invitation."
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
      New users of <code>@urbicon-ui/auth</code> register with an invitation.
      <code>InvitationManager</code> is where an admin sends them, sees who has registered and
      withdraws the rest. It needs <a href="#server">three files on the server</a>, and those decide
      who counts as an admin.
    </p>
    <CodeExample
      title="On an admin page"
      description="The preview runs on demo data. Untick “Send invitation email” before you send to see the link an admin can pass on."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="server" title="Server routes">
    <div class="space-y-6">
      <p>
        Create the handlers once and mount them on two paths. <code>authDeps</code> is the object
        your login route already uses; adjust the import if yours lives elsewhere. With Prisma, your
        schema also needs the <code>Invitation</code> model from
        <code>@urbicon-ui/auth/prisma/auth-schema.prisma</code>.
      </p>
      <CodeExample
        title="Handlers and route files"
        code={serverCode}
        language="typescript"
        preview={false}
      />
      <p>
        <code>authorize</code> runs on every request, so an ordinary user who finds the page sees an
        error and no invitations. Still keep them off the page in its own <code>load</code>. The
        roles are strings you choose. Each <code>value</code> you offer in the component also has to
        be in the server's <code>roles</code>, or sending is refused.
      </p>
      <p>
        Nobody can invite the first admin. Create that user once on the server with
        <code>{"authDeps.repos.user.create({ email, name, role: 'ADMIN', passwordHash })"}</code>;
        <code>hashPassword</code> from <code>@urbicon-ui/auth/server</code> makes the hash.
      </p>
      <p>
        The invitation link opens <code>/auth/register</code> on your <code>appUrl</code>. The page
        there has to hand the token from the link to <code>RegisterPage</code>:
      </p>
      <CodeExample
        title="The page behind the link"
        code={registerCode}
        language="svelte"
        preview={false}
      />
      <p>
        <code>RegisterPage</code> posts to <code>/api/auth/register</code>. If your app has no such
        route yet, export <code>POST</code> from <code>createRegisterHandler(authDeps)</code> there;
        it throws without a mail transport. If you pass your own <code>publicRoutes</code> to
        <code>createAuthHandle</code>, list <code>/auth/register</code> and <code>/api/auth/</code>,
        or the invitee ends up at the login page.
      </p>
    </div>
  </Section>

  <Section marker id="effects" title="What happens to an invitation">
    <NoteList>
      <Note title="Sent by mail, or passed on by hand">
        <p>
          With “Send invitation email” ticked, the invitee gets the link by mail. Unticked, the
          panel shows the link with a copy button. It does the same when the mail could not be sent
          or you have no mail transport. The link is shown only this once: if it gets lost, delete
          the invitation and send a new one.
        </p>
      </Note>
      <Note title="Expiry">
        <p>
          An invitation works for seven days. Pass <code>invitationTtlMs</code> to
          <code>createInvitationHandlers</code> for another span. An expired one still reads “Pending”.
          There is no resend: an address with a pending invitation is refused until you delete that one.
        </p>
      </Note>
      <Note title="Delete">
        <p>
          Deleting takes effect at once and does not ask first; the link stops working. Only pending
          invitations have the button. A registered row stays, and its address cannot be invited
          again, even after the account was deleted. To allow it, call
          <code>authDeps.repos.invitation.delete(id)</code> on the server.
        </p>
      </Note>
      <Note title="After registering">
        <p>
          The invitee gets the role from the invitation and is signed in. They also get a mail to
          verify their address. For invitations that went out by mail you can skip that with
          <a href="{resolve('/auth/guide')}#stage-3--advanced"><code>autoVerifyInvited</code></a>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Heading level">
        <p>
          The title is an <code>h2</code>. If the component sits below an <code>h2</code> of your
          own, pass <code>{'headingLevel={3}'}</code>. A screen reader hears each Delete button with
          the address it belongs to, and errors are announced wherever the focus is.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { InvitationManager } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/invitation-manager/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
