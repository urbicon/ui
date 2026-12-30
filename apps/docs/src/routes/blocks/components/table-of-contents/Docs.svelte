<script lang="ts">
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';
  import { BesideAText, SharedPosition } from './examples';
  import besideATextCode from './examples/BesideAText.svelte?raw';
  import sharedPositionCode from './examples/SharedPosition.svelte?raw';
</script>

<Section marker id="examples" title="Examples">
  <div class="space-y-10">
    <CodeExample
      title="Beside a Markdown text"
      description="markdownHeadings returns the headings of a text with the ids StreamingMarkdown gives them. subheadings=&quot;current&quot; lists the lower headings only for the section you are in. Scroll the text to see it."
      code={besideATextCode}
    >
      <BesideAText />
    </CodeExample>

    <CodeExample
      title="One position for several parts of the page"
      description="When something else shows the current section too, create a ScrollSpy, read its active and pass that as activeId. The list then stops tracking on its own, and both always agree."
      code={sharedPositionCode}
    >
      <SharedPosition />
    </CodeExample>
  </div>
</Section>

<Section marker id="current" title="Which section is the current one">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      The last heading that has passed the upper third of the visible area, and none while the first
      is still below it. If the page ends before the last heading gets there, that line comes down
      to meet it, so a short section at the end gets its turn as well.
    </p>
    <p>
      After a click on an entry, that entry is the current one until the reader scrolls on, even
      where the page is too short to bring its section to the top.
    </p>
    <p>
      If a header covers the top of the page, give the headings a <code>scroll-margin-top</code> of its
      height. A jump ends below the header then.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="Named navigation">
      <p>
        The list is a <code>&lt;nav&gt;</code> named "Page contents". Has it a visible heading, pass
        that heading's id as <code>aria-labelledby</code>.
      </p>
    </Note>
    <Note title="The current section">
      <p>
        Its link carries <code>aria-current="location"</code>, and a dot besides the colour. The
        mark follows the scrolling and never moves the focus.
      </p>
    </Note>
    <Note title="Without JavaScript">
      <p>
        The links are in the page from the server and work without script. Nothing is marked then,
        and
        <code>subheadings="current"</code> shows the top level only.
      </p>
    </Note>
  </NoteList>
</Section>

<Section marker id="related" title="Related">
  <p class="text-text-secondary text-sm leading-relaxed">
    For the navigation between pages, use
    <a href={resolve('/blocks/primitives/sidebar')}>Sidebar</a>. For steps the reader works through,
    use <a href={resolve('/blocks/primitives/stepper')}>Stepper</a>.
  </p>
</Section>
