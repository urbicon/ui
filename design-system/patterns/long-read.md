# Long Read

One text of many paragraphs, set to be read from start to end: a narrow column, a margin for what stands beside the text, the sources at the end.

## When to Use

Use this pattern when:

- The page exists to be read: an article, a report, an essay, a chapter of a manual
- The text is long enough to need headings, roughly from 800 words
- Beside the text there is a little to know (date, author, length, contents) and nothing to operate

Do NOT use when:

- The reader looks something up and leaves. Reference pages need search and a navigation that stays, so use `SidebarLayout`
- The text is a caption, a hint or a description inside an app screen
- The text arrives while it is being read. That is `ai-chat`

## Layout

- **Structure:** one `<article>` with three parts in this order: `<header>` with the title, `<aside>` with the margin, the text. The source order is the reading order on a phone; on wide screens the grid moves the aside into the margin.
- **Measure:** 60–70 characters per line. That is about `50ch`, not 65: a `ch` is the width of a zero, and most letters are narrower. Measured at 19px in Georgia, Newsreader, Helvetica and the macOS system font, with English and German text, `50ch` holds 59–70 characters, `65ch` (Tailwind's `max-w-prose`) 77–90.
- **Margin:** 10rem, then a gap of 3rem, then the text column of at most 35rem. Together that is `max-w-3xl`. Below `lg` (1024px) there is no margin: date and author stand under the title, and the contents list is left out, because a phone shows the text sooner without it.
- **Type:** serif, 18–20px, line height around 1.6. The title is the only large thing on the page.
- **Spacing:** air before a heading is at least twice the air after it, so the heading belongs to what follows.

## Component Selection

| UI Need               | Component                                                 | Configuration                                                                                           |
| --------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A link in the text    | `Link`                                                    | `variant="inline"` (the default): underlined, so it needs no colour                                     |
| Contents list         | `TableOfContents`                                         | `subheadings="current"` keeps a long one short. The links work without script                           |
| Topic and source      | `Badge`                                                   | `purpose="tag" variant="text"` above the title: words, no pills                                         |
| A note on a line      | `Sidenote`                                                | `index` for a footnote, `term` for a word it explains. Give it a margin, see Behavioral Rules           |
| A source in the text  | `CitationChip`, or a superscript `Link` to the list entry | The chip opens the source in place; the list at the end stays complete                                  |
| Source list           | `<ol>` with `Link`                                        | Numbered, ruled with `border-hairline`                                                                  |
| Text from Markdown    | `StreamingMarkdown`                                       | `size="lg"`; `markdownHeadings` gives the contents list. Font and measure sit on the element around it  |
| A break between parts | `Separator`                                               | Inside the text only                                                                                    |
| A figure or a table   | `<figure>` with `<figcaption>`, `Table`                   | May be wider than the text. Numbers in `tabular-nums lining-nums`, because the text sets old-style ones |

## Recipe

```svelte
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Badge, Link, TableOfContents, type TableOfContentsHeading } from '@urbicon-ui/blocks';

  let {
    kicker,
    title,
    standfirst,
    meta,
    contents,
    sources,
    children
  }: {
    /** Topic and source, one or two words each. */
    kicker?: string[];
    title: string;
    standfirst?: string;
    /** Date, author, length: one short line each. */
    meta: string[];
    /** The headings of the text; `id` is the id on the heading. */
    contents: TableOfContentsHeading[];
    sources: { href: string; title: string }[];
    /** The text: paragraphs, and headings from h2 on. */
    children: Snippet;
  } = $props();

  const uid = $props.id();
</script>

<!-- box-content keeps the padding out of the 48rem: 10 margin + 3 gap + 35 text. -->
<article
  class="mx-auto box-content max-w-3xl px-4 py-12 lg:grid lg:grid-cols-[10rem_minmax(0,1fr)] lg:gap-x-12"
>
  <header class="lg:col-start-2">
    {#if kicker}
      <div class="mb-2 flex flex-wrap gap-x-4">
        {#each kicker as word (word)}<Badge purpose="tag" variant="text">{word}</Badge>{/each}
      </div>
    {/if}
    <h1 class="text-text-primary font-serif text-4xl leading-tight font-semibold text-balance">
      {title}
    </h1>
    {#if standfirst}
      <p class="text-text-secondary mt-4 font-serif text-xl text-pretty italic">{standfirst}</p>
    {/if}
  </header>

  <!-- Spans both rows, so the sticky block can travel the whole text. -->
  <aside
    aria-label="About this article"
    class="mt-4 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-2"
  >
    <div class="lg:sticky lg:top-8">
      <ul role="list" class="text-text-tertiary flex flex-wrap gap-x-4 text-sm lg:flex-col">
        {#each meta as line (line)}<li>{line}</li>{/each}
      </ul>

      {#if contents.length > 1}
        <div class="mt-8 max-lg:hidden">
          <h2 id="{uid}-contents" class="text-text-secondary font-serif text-sm italic">
            Contents
          </h2>
          <TableOfContents
            headings={contents}
            subheadings="current"
            aria-labelledby="{uid}-contents"
            class="mt-2"
          />
        </div>
      {/if}
    </div>
  </aside>

  <div class="mt-10 lg:col-start-2">
    <!-- The measure sits on the element that sets the size: ch follows its own font.
         hyphens-auto needs the right lang on <html>. -->
    <div
      class="text-text-primary max-w-[50ch] space-y-5 font-serif text-lg leading-relaxed text-pretty hyphens-auto oldstyle-nums [&_h2]:mt-12 [&_h2]:text-2xl [&_h2]:leading-snug [&_h2]:font-semibold [&_h2]:text-balance [&_h2]:hyphens-manual"
    >
      {@render children()}
    </div>

    {#if sources.length > 0}
      <section aria-labelledby="{uid}-sources" class="border-border-strong mt-16 border-t pt-4">
        <h2 id="{uid}-sources" class="text-text-primary text-sm font-semibold">Sources</h2>
        <ol role="list" class="mt-2">
          {#each sources as source, index (source.href)}
            <li class="border-border-hairline flex gap-3 border-b py-2 text-sm last:border-b-0">
              <span class="text-text-tertiary tabular-nums">{index + 1}</span>
              <Link href={source.href}>{source.title}</Link>
            </li>
          {/each}
        </ol>
      </section>
    {/if}
  </div>
</article>
```

## Behavioral Rules

- **The text works without script.** Contents, sources and notes are links to ids that the server rendered.
- **A jump must not end under a sticky header.** If the app has one, give the headings a `scroll-mt-*` of its height.
- **`lang` decides the hyphenation.** `hyphens-auto` does nothing without it and breaks words wrongly with the wrong one. A quotation in another language gets its own `lang`.
- **The margin only repeats or orders.** Whatever the argument needs stands in the text; on a phone the margin is gone.
- **Notes need a margin on the other side.** `@container/sidenotes` on an element around the text puts each `Sidenote` beside its line from 56rem on; `@4xl/sidenotes:me-64` on the text column keeps its 16rem free. With the contents in the left margin that is a container of `max-w-5xl`, the text 27rem to 35rem wide. Below 56rem a note opens from its marker.

## Anti-Patterns

- Do not use `max-w-prose` or 720px for the text. Both run to about 80–90 characters per line.
- Do not put the text into a `Card`. The page is the surface.
- Do not open the article with a row of `Badge` pills. Topic and source are words: `variant="text"`.
- Do not render the metadata twice, once for the phone and once for the margin. The grid moves one copy.
- Do not justify the text. Browsers stretch the word spaces to fill the line, and in a narrow column that leaves holes.

## Related

- Paradigm: Editorial, in `urbicon principles --topic theming`
- Pattern: `zoned-list`, for the index that leads to the article
- Component: `TableOfContents`, `Sidenote`, `Badge`, `Link`, `CitationChip`, `StreamingMarkdown`, `Separator`
