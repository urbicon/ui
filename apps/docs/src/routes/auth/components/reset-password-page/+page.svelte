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
  title="ResetPasswordPage - Auth"
  description="A form to set a new password from a reset link, with a confirmation field."
/>

<DocsPageLayout
  title="ResetPasswordPage"
  description="A form to set a new password from a reset link, with a confirmation field."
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
    <CodeExample title="Basic" code={basicCode} language="svelte">
      <BasicDemo />
    </CodeExample>
  </Section>

  <Section marker id="accessibility" title="Accessibility">
    <NoteList>
      <Note title="Both failures land in the same place">
        <p>
          The mismatch check runs in the browser before anything is sent, and it writes to the same
          page-level <code class="text-text-primary">role="alert"</code> region as the server's
          invalid-token error. One region means a reader learns every way this page can fail from
          one spot, instead of having to hunt for which of two messages appeared. The confirmation
          after a successful reset uses the polite
          <code class="text-text-primary">role="status"</code> region beside it, so a success never interrupts.
        </p>
      </Note>
      <Note title="A mismatch is reported at the page level">
        <p>
          A confirm-password mismatch shows as page-level text rather than an
          <code class="text-text-primary">error</code> on either field, so the reader hears
          <em>that</em> the passwords differ, not <em>which</em> field to fix. With exactly two fields
          that is easy to recover from.
        </p>
      </Note>
      <Note title="Autofill hints">
        <p>
          Both fields are <code class="text-text-primary">autoComplete="new-password"</code>, so a
          password manager offers to generate and then store the new secret rather than refilling
          the old one. Pass <code class="text-text-primary">email</code> and it also knows for which
          account: the address stands read-only above the fields, as
          <code class="text-text-primary">autoComplete="username"</code>.
          <code class="text-text-primary">findResetTokenEmail(authDeps, token)</code> gets it in the
          page's server <code class="text-text-primary">load</code>.
        </p>
      </Note>
    </NoteList>
  </Section>

  <ReferenceSections {componentData} />

  <Section marker id="installation" title="Installation">
    <CodeExample
      title="Import"
      code={`import { ResetPasswordPage } from '@urbicon-ui/auth';`}
      language="typescript"
      preview={false}
    />
  </Section>

  <div class="mt-6 text-right">
    <a
      class="text-text-tertiary hover:text-text-secondary text-sm underline"
      href={asset('auth/components/reset-password-page/llm.txt')}
      rel="noopener">llm.txt</a
    >
  </div>
</DocsPageLayout>
