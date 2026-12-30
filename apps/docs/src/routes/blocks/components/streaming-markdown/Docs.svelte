<script lang="ts">
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { CustomRenderer, LongText, UrlPolicy, WithCitations } from './examples';
  import customRendererCode from './examples/CustomRenderer.svelte?raw';
  import longTextCode from './examples/LongText.svelte?raw';
  import urlPolicyCode from './examples/UrlPolicy.svelte?raw';
  import withCitationsCode from './examples/WithCitations.svelte?raw';
</script>

<Section marker id="examples" title="Examples">
  <div class="space-y-10">
    <CodeExample
      title="A long text with its contents"
      description="size=&quot;lg&quot; gives an article or a guide larger headings with more room around them; the body keeps the font size around it. headingIdPrefix gives each heading an anchor, and markdownHeadings lists the same anchors for a table of contents. The link snippet gets the rendered content of a link as children, so the emphasis inside it stays. headingLevelStart continues the page outline: at 3, ## renders as an h4 under this example's h3 title."
      code={longTextCode}
    >
      <LongText />
    </CodeExample>

    <CodeExample
      title="Citations from sources"
      description="Ids in the sources prop activate the matching [n] markers in the text; each becomes a CitationChip whose popover shows the title, snippet, and a policy-checked link. Markers without a matching id stay plain text."
      code={withCitationsCode}
    >
      <WithCitations />
    </CodeExample>

    <CodeExample
      title="Untrusted input stays inert"
      description="The renderer never emits an HTML string, so untrusted model output cannot inject markup. With the default URL policy, scheme-smuggled links become inert text, external images become an alt-text chip, and raw HTML stays literal text. So does markup nested deeper than 32 levels."
      code={urlPolicyCode}
    >
      <UrlPolicy />
    </CodeExample>

    <CodeExample
      title="Custom node renderer"
      description="A renderers snippet replaces the built-in renderer for one node type. Use it for syntax highlighting, lightboxes, or router-aware links; here, a custom code-block presentation."
      code={customRendererCode}
    >
      <CustomRenderer />
    </CodeExample>
  </div>
</Section>

<Section marker id="customization" title="Customization">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      Every element maps to a named slot (<code>paragraph</code>, <code>heading1</code>–<code
        >heading6</code
      >, <code>inlineCode</code>, <code>codeBlock</code>, <code>table</code>, …). Restyle any of
      them via <code>slotClasses</code>, or register a reusable look as a
      <code>preset</code> on <code>BlocksProvider</code>. Use <code>renderers</code> only when you
      need to replace a whole node type (highlighting, custom links); use
      <code>slotClasses</code> for pure styling.
    </p>
    <p>
      The <code>urlPolicy</code> is strict by default. Widen it narrowly: allow a specific image CDN
      via <code>allowedImagePrefixes</code> rather than a broad prefix. Keep the policy object referentially
      stable; a new reference re-parses the whole content.
    </p>
    <p>
      Markdown that another tool compiles, such as mdsvex, takes the same look from
      <code>streamingMarkdownVariants</code>: each element of a page is one of its slots, so your
      component for an <code>h2</code> gets the class
      <code>streamingMarkdownVariants(&#123; size: 'lg' &#125;).heading2()</code>.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="Heading hierarchy">
      <p>
        Markdown <code class="text-text-primary">#</code> maps to the DOM level set by
        <code class="text-text-primary">headingLevelStart</code> (deeper levels shift along, clamped
        at <code class="text-text-primary">h6</code>). Set it to the rank that continues the outline
        the message sits in — <code class="text-text-primary">3</code> under a chat panel's
        <code class="text-text-primary">&lt;h2&gt;</code>. No level keeps a message's headings out
        of the page outline; one set too deep leaves a gap in it instead. Visual sizing keeps
        following the author's level independently.
      </p>
    </Note>
    <Note title="Streaming cursor">
      <p>
        The pulsing cursor shown while <code class="text-text-primary">streaming</code> is
        <code class="text-text-primary">true</code> is decorative and carries
        <code class="text-text-primary">aria-hidden="true"</code>, so screen readers announce only
        the text. Its pulse is gated on
        <code class="text-text-primary">motion-safe:</code>, so it holds still under
        <code class="text-text-primary">prefers-reduced-motion</code>.
      </p>
    </Note>
    <Note title="Scrollable tables">
      <p>
        Wide tables scroll inside a focusable region (<code class="text-text-primary"
          >tabindex="0"</code
        >) labelled by <code class="text-text-primary">tableRegionLabel</code>, so keyboard users
        can reach and scroll the overflow (WCAG 2.1.1). Horizontal scroll stays inside the block —
        never the page.
      </p>
    </Note>
    <Note title="Blocked links and images">
      <p>
        A policy-blocked link renders as inert text with a dotted underline as the "this was a link"
        cue; a blocked image becomes an alt-text chip. The blocked state is visible, so the reader
        can tell something was withheld.
      </p>
    </Note>
  </NoteList>
</Section>
