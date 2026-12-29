<script lang="ts">
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';
  import { JustNumbers, LinkedTiles, NeedsALook, WithATrend } from './examples';
  import justNumbersCode from './examples/JustNumbers.svelte?raw';
  import linkedTilesCode from './examples/LinkedTiles.svelte?raw';
  import needsALookCode from './examples/NeedsALook.svelte?raw';
  import withATrendCode from './examples/WithATrend.svelte?raw';

  const defaultsExample = `<BlocksProvider defaults={{ StatTile: { variant: 'elevated', padding: 'md' } }}>
  {@render children()}
</BlocksProvider>`;
</script>

<Section marker id="examples" title="Examples">
  <div class="space-y-10">
    <CodeExample
      title="A way to what is behind the number"
      description="href makes the whole tile a link. The icon is decoration; a screen reader hears the name and the number."
      code={linkedTilesCode}
    >
      <LinkedTiles />
    </CodeExample>

    <CodeExample
      title="A number that needs a look"
      description="intent colours the value, and sublabel says what is the matter. Leave the others neutral, so the colour still points somewhere."
      code={needsALookCode}
    >
      <NeedsALook />
    </CodeExample>

    <CodeExample
      title="Just the numbers"
      description="Counting is enough here: no target, no year before, no arrow. size makes the figures large, and without padding and background they stand on the page itself."
      code={justNumbersCode}
    >
      <JustNumbers />
    </CodeExample>

    <CodeExample
      title="With a trend"
      description="trend sits in front of sublabel, which names what you compare with. Content between the tags goes below the figures."
      code={withATrendCode}
    >
      <WithATrend />
    </CodeExample>
  </div>
</Section>

<Section marker id="trend" title="Do you need a trend?">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      Often not. An arrow asks the reader to judge the change, so show one where they can act on it.
      A count of films or flats is complete without.
    </p>
    <p>
      The colour says whether the change is good, not which way it went. Fewer open invoices are
      good news. Write the sign into the text as well, for readers who do not see the colour.
    </p>
  </div>
</Section>

<Section marker id="customization" title="Customization">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      The tile stands on a <a href={resolve('/blocks/primitives/card')}>Card</a> and takes its
      <code>variant</code>, <code>tier</code> and <code>padding</code>. Set them once for the whole
      app in the provider:
    </p>
    <CodeExample title="+layout.svelte" code={defaultsExample} language="svelte" preview={false} />
    <p>
      If a value changes while you look at it, <code
        >{`slotClasses={{ value: 'tabular-nums' }}`}</code
      >
      gives all digits the same width, so the number does not jitter.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="Reading order">
      <p>
        Name, value, trend, context: "Revenue in May, €42,150, +12.4%, vs. April". A linked tile has
        this text as its name.
      </p>
    </Note>
    <Note title="No heading">
      <p>
        The label is plain text and does not appear in the page outline. If a row of tiles needs a
        title, put a heading above it.
      </p>
    </Note>
  </NoteList>
</Section>
