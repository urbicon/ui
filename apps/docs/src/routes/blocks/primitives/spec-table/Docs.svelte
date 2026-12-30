<script lang="ts">
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';
  import { NumbersAndTotals, Shortcuts } from './examples';
  import numbersAndTotalsCode from './examples/NumbersAndTotals.svelte?raw';
  import shortcutsCode from './examples/Shortcuts.svelte?raw';
</script>

<Section marker id="examples" title="Examples">
  <div class="space-y-10">
    <CodeExample
      title="Names and what they mean"
      description="You write the rows in plain HTML. The first cell names its row, so it is a `<th>`."
      code={shortcutsCode}
    >
      <Shortcuts />
    </CodeExample>

    <CodeExample
      title="Numbers and a total"
      description="A class on a cell of yours wins over the look of the table. Here it moves the numbers to the end of their column."
      code={numbersAndTotalsCode}
    >
      <NumbersAndTotals />
    </CodeExample>
  </div>
</Section>

<Section marker id="which" title="SpecTable or Table?">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      Use SpecTable for a table you write yourself and a reader takes in at a glance: settings,
      shortcuts, a comparison of three options. Use
      <a href={resolve('/table')}>Table</a> once the rows are data, or once someone wants to sort, filter
      or select them. It does all that, and brings far more code.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="The caption">
      <p>
        A screen reader says it when it reaches the table and in its list of tables. Under a heading
        that says the same, add <code>captionHidden</code>: the name stays, and nobody reads it
        twice.
      </p>
    </Note>
    <Note title="Wide tables">
      <p>
        A table that does not fit scrolls sideways inside its frame. Only then is the frame a tab
        stop, so the arrow keys can scroll it.
      </p>
    </Note>
  </NoteList>
</Section>
