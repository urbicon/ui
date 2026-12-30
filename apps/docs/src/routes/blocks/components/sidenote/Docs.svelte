<script lang="ts">
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';
  import { GlossaryTerms, NumberedNotes } from './examples';
  import glossaryTermsCode from './examples/GlossaryTerms.svelte?raw';
  import numberedNotesCode from './examples/NumberedNotes.svelte?raw';
</script>

<Section marker id="margin" title="Give the notes a margin">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      A note goes into the margin once you say where that is. Put
      <code>@container/sidenotes</code> on an element around the text. From 56rem of its width on, the
      notes stand beside the text; below that each one opens from its marker. Without the container they
      always do.
    </p>
    <p>
      A note in the margin is 14rem wide, with a gap of 2rem.
      <code>@4xl/sidenotes:me-64</code> on the text column keeps that room free. The container takes
      no width from its content, so give it <code>w-full</code> inside a flex row.
    </p>
    <p>
      In a Dialog or a table cell a note cannot reach that margin. Put
      <code>@container/sidenotes</code> on an element in there as well: it is narrow, so the note
      opens from its marker. In a cell that element needs a width of its own, such as
      <code>min-w-40</code>, or the column closes. In print every note follows its marker in
      brackets.
    </p>
  </div>
</Section>

<Section marker id="examples" title="Examples">
  <div class="space-y-10">
    <CodeExample
      title="Numbered notes"
      description="index shows the number in the text and in front of the note. You count, so a number means the same note wherever you mention it. Without index the marker is an asterisk."
      code={numberedNotesCode}
    >
      <NumberedNotes />
    </CodeExample>

    <CodeExample
      title="Glossary terms in a Markdown text"
      description="term makes a word of the sentence the marker. Here the link renderer of StreamingMarkdown turns every link to /glossary into one, and passes the rendered words on, so the emphasis in them stays."
      code={glossaryTermsCode}
    >
      <GlossaryTerms />
    </CodeExample>
  </div>
</Section>

<Section marker id="customization" title="Customization">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      For wider notes, change width and margin of the <code>note</code> slot together:
      <code>{`slotClasses={{ note: 'w-72 -me-80' }}`}</code>. The margin is the width plus the gap.
      Give the text column the same room.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="In the margin">
      <p>
        The note is a <code>role="note"</code> right after its marker, so a screen reader reads it where
        the sentence mentions it. There is nothing to open, and no tab stop.
      </p>
    </Note>
    <Note title="Behind the marker">
      <p>
        The marker is a button named "Note 1", or by its word when you use <code>term</code>. The
        panel has the same name. Opening, Escape and the return of focus are those of
        <a href={resolve('/blocks/primitives/popover')}>Popover</a>.
      </p>
    </Note>
    <Note title="Inline content only">
      <p>
        A note stands inside your paragraph. Text, links and emphasis are fine; a paragraph or a
        list in it would end yours in the HTML from the server.
      </p>
    </Note>
  </NoteList>
</Section>
