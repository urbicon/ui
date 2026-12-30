<script lang="ts">
  import { markdownHeadings, StreamingMarkdown, TableOfContents } from '@urbicon-ui/blocks';

  const content = `Water leaves the tap at the pressure of the tower, not of the pump.

## The tower does the work

A pump only has to fill the tank. After that the height of the water does the rest, day and
night, whether the pump runs or not.

### Height and pressure

Ten metres of height make about one bar. A tower of forty metres serves a town of
three-storey houses without another pump in between.

### The reserve for a fire

The lowest part of the tank is not for the town. Its outlet sits higher than the bottom, and
only the fire brigade can open the one below it.

## What the pump is for

It refills the tank when demand is low. That is at night, and power is cheaper then too.
`;

  const idPrefix = 'tower-';
  const headings = markdownHeadings(content, { idPrefix });
</script>

<div class="flex h-80 gap-8 overflow-y-auto">
  <!-- `sticky` keeps the list in view while the text scrolls. -->
  <TableOfContents
    {headings}
    subheadings="current"
    class="sticky top-0 w-44 shrink-0 self-start max-sm:hidden"
  />
  <StreamingMarkdown {content} size="lg" headingIdPrefix={idPrefix} class="max-w-[50ch]" />
</div>
