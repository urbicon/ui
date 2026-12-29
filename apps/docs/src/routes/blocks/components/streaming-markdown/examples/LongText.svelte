<script lang="ts">
  import { Link, markdownHeadings, StreamingMarkdown } from '@urbicon-ui/blocks';
  import type { Snippet } from 'svelte';

  const content = `Water leaves the tap at the pressure of the tower, not of the pump.

## The tower does the work

A pump only has to fill the tank. After that, **ten metres of height** make about one bar,
day and night, whether the pump runs or not.

| Height | Pressure at the tap |
| ------ | ------------------- |
| 20 m   | 2 bar               |
| 40 m   | 4 bar               |

## What the pump is for

It refills the tank when demand is low. How often it starts depends on
[the height of the tank](#the-tower-does-the-work), and on
[the *daily* curve](https://example.com/curves) of the town.
`;

  // One prefix for both, so that the list and the headings carry the same ids.
  const prefix = 'water-';
  const headings = markdownHeadings(content, { idPrefix: prefix });
</script>

{#snippet link({ href, children }: { href: string; children: Snippet })}
  <Link {href}>{@render children()}</Link>
{/snippet}

<div class="max-w-prose">
  <nav aria-label="Contents" class="mb-6 flex flex-col gap-1">
    {#each headings as heading (heading.id)}
      <Link href="#{heading.id}" variant="standalone">{heading.text}</Link>
    {/each}
  </nav>

  <StreamingMarkdown
    {content}
    size="lg"
    headingIdPrefix={prefix}
    headingLevelStart={3}
    renderers={{ link }}
  />
</div>
