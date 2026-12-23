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

  const relatedLinks = buildRelatedLinks(componentData);
</script>

<SeoMeta
  title="PasskeyManager - Auth"
  description="Lists a user's registered passkeys and lets them add, rename or remove one."
/>

<DocsPageLayout
  title="PasskeyManager"
  description="Lists a user's registered passkeys (WebAuthn credentials) and lets them register a new one, rename one in place, or delete one."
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
    <CodeExample
      title="Basic"
      description="The live preview runs against a mocked demo API (injected via the fetcher prop): renaming and deleting passkeys work, and adding one opens the confirmation, takes any password and then explains that it needs a real backend. The snippet shows the production setup."
      code={basicCode}
      language="svelte"
    >
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Every row button says which passkey it acts on">
        <p>
          The visible text is just "Rename" or "Delete", but each button carries
          <code class="text-text-primary">aria-label</code> with the passkey's name appended. A reader
          tabbing the list hears "Delete — MacBook Pro" rather than four identical buttons, and because
          the accessible name still begins with the visible word, voice control ("click Delete") keeps
          working.
        </p>
      </Note>
      <Note title="Renaming keeps the keyboard where it was">
        <p>
          "Rename" swaps the row's name for a labelled text field and moves focus into it with the
          current name selected, so typing replaces it. Enter or "Save" commits;
          <kbd class="text-text-primary">Escape</kbd> or "Cancel" restores the stored name. The form
          handles Escape, not the field, so it still cancels once focus has moved on to "Save", and
          it does not bubble — the panel can sit inside a dialog without the rename form and the
          dialog closing together. Focus returns to that row's "Rename" button either way. While a
          rename is being saved the field goes <code class="text-text-primary">readonly</code>
          rather than
          <code class="text-text-primary">disabled</code>: a disabled element loses focus to the
          document body, which would strand a keyboard user at the top of the page for the length of
          the request, and permanently if the server refuses. A refused rename keeps the field open,
          focused, with the draft intact.
        </p>
      </Note>
      <Note title="Adding a passkey starts with a labelled form">
        <p>
          "Add passkey" opens a form named by its own heading and moves focus into the password
          field, which carries <code class="text-text-primary">autocomplete="current-password"</code
          >
          for password managers. An account that already has a passkey can use it instead of the password.
          <kbd class="text-text-primary">Escape</kbd> or "Cancel" closes the form and returns focus to
          "Add passkey"; like the rename form it keeps the key from a surrounding dialog, and its field
          stays focusable while a request runs. A refused password leaves the field as it was. After a
          cancelled browser prompt focus sits on "Try again", which opens the prompt once more without
          another confirmation, until the server's options run out. A device that already holds a passkey
          for the account is reported as such; the form closes, because another attempt on it would end
          the same way.
        </p>
      </Note>
      <Note title="Errors announce in place">
        <p>
          WebAuthn failures (a cancelled prompt, an unsupported authenticator, a rejected
          registration) land in the always-mounted
          <code class="text-text-primary">role="alert"</code> region above the list, so the outcome
          of a flow that ran inside the browser's own credential UI is announced back on the page. A
          completed rename and an added passkey report through the polite
          <code class="text-text-primary">role="status"</code> region beside it — the list changes without
          a word otherwise, and neither is worth interrupting for.
        </p>
      </Note>
      <Note title="The list is a list">
        <p>
          Registered passkeys render as <code class="text-text-primary">&lt;ul&gt;</code> /
          <code class="text-text-primary">&lt;li&gt;</code> with the name and the creation/last-used dates
          as text.
        </p>
      </Note>
      <Note title="The credential prompt is the browser’s">
        <p>
          Once registration starts, the platform takes over with its own dialog for Touch ID,
          Windows Hello or a security key. That dialog's accessibility belongs to the operating
          system, not this component; what comes back from it is announced through the live region.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { PasskeyManager } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/passkey-manager/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
