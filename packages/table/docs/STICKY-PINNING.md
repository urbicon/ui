# Urbicon UI – Table Sticky Pinning & Contained Scroll

How `@urbicon-ui/table` keeps context (toolbar, column header, group header) visible
on long lists, and how it contains scroll for wide lists. This guide ships in the
npm tarball (`docs/STICKY-PINNING.md`); the monorepo's token system, slot
conventions and responsive guidelines live in the repo's `docs/` directory.

The table offers **two scroll models**, picked per instance:

| Model                    | Prop             | Scroll context                                                       | Use when                                                                                                   |
| ------------------------ | ---------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Page-relative sticky** | `sticky`         | The page (or nearest scroll ancestor) scrolls; layers pin to its top | The table is one of several blocks on a scrolling page                                                     |
| **Contained scroll**     | `fit="viewport"` | The table is its own scroll box, capped to the viewport              | The table is the primary content of a full-height list page, especially when it is wider than the viewport |

They are mutually exclusive in practice: `fit="viewport"` supersedes `sticky` (see §3).

---

## 1. The core CSS tension

`position: sticky` anchors to the nearest **scrollable** ancestor. But `overflow-x: auto`
(needed for in-table horizontal scroll) turns an element into a scroll ancestor for
**both** axes — so a single element cannot be both a sticky-pin host _and_ an in-table
horizontal scroller. This forces the two-model split:

- **Page-relative sticky** deliberately omits `overflow` on the visible frame, so the
  header pins against the _page_. Trade-off: a table wider than the viewport pushes its
  horizontal overflow onto the page (the whole layout scrolls sideways).
- **Contained scroll** makes the table its own `overflow: auto` box. The header then pins
  against _that box_, and both axes scroll inside it — at the cost of the table no longer
  growing with the page (it is viewport-height-capped).

---

## 2. Page-relative sticky (`sticky`)

Three layers can pin, each offset below the previous one via CSS custom properties:

A pinned `<thead>` draws its underline as a shadow on its header row and carries no collapsed
border: under `border-collapse` the table paints the borders at their static positions, so a
collapsed border stays behind when the thead pins (measured in Chromium, Firefox and WebKit —
the seam shows the passing row's border or nothing). The pinned thead is therefore exactly its
cells' height (40px at `md`), and that is the value `--blocks-table-thead-h` reports.

```
┌─────────────────────────────────────────┐ ─┐ scroll-ancestor top (window or
│  L1: Toolbar  (z-30)                     │  │  app-shell scroll container)
│  sticky top: var(--blocks-table-sticky-top)
├─────────────────────────────────────────┤  │ + --blocks-table-toolbar-h
│  L2: Thead    (z-20)                     │  │
│  sticky top: sticky-top + toolbar-h      │  │
├─────────────────────────────────────────┤  │ + --blocks-table-thead-h
│  L3: Group-Header  (z-10)                │  │
│  sticky top: sticky-top + toolbar-h + thead-h
├─────────────────────────────────────────┤  │
│  Rows (z-0)                              │  │
└─────────────────────────────────────────┘ ─┘
```

`resolveStickyMode(sticky)` (`core/sticky-context.svelte.ts`) maps the prop to per-layer flags:

| `sticky` value    | toolbar | header (thead + group header) |
| ----------------- | ------- | ----------------------------- |
| `false` (default) | ❌      | ❌                            |
| `true` / `'both'` | ✅      | ✅                            |
| `'toolbar'`       | ✅      | ❌                            |
| `'header'`        | ❌      | ✅                            |

Two flags, not three: the group header is the contextual section marker of the "header"
semantic, so L2 and L3 are one decision and no configuration pins one without the other. The L3
group header uses the iOS-`UITableView` pattern: the next group header pushes the previous one
out of view automatically (shared sticky anchor, DOM order wins).

The visible frame (`scrollArea`) never sets `overflow` in this mode — that is what lets the
sticky children pin against the page instead of being trapped by an `overflow` clip.

### Stuck-state feedback

A 1px sentinel before the toolbar feeds an `IntersectionObserver` (`observeStuck`); when the
sentinel scrolls out of view the toolbar gets `data-stuck="true"`, which the variant turns into
a drop shadow. The toolbar is the only layer that has this state: the sentinel pattern does not
transfer to the thead (a `<div>` sentinel is not a valid `<table>` child), so the thead pins
without a pinned-state style and `data-stuck` appears on the toolbar wrapper alone.

---

## 3. Contained scroll (`fit="viewport"`)

`fit="viewport"` makes the table its own scroll container so wide **and** long lists scroll
_within_ the table. It is opt-in (default `fit="content"` keeps the page-relative model).

**It is an assertion, not a measurement.** `fit="viewport"` tells the table it owns the page
height, and it is honoured at every width. Set it only on a table that _is_ the page's primary
content — on a table embedded in a scrolling article it will cap itself against the viewport all
the same and give you a second scroller.

**Layout:**

- `container` is `display:flex; flex-direction:column` and height-capped: `100dvh` minus what is
  above the box, and never less than the rows need. That is
  `max(100dvh - avail-top, chrome-h + max(10rem, 40dvh))` over the two measured properties below.
- `scrollArea` is `flex: 1 1 auto; min-height: 0; overflow: auto` — the only scrolling child,
  in both axes.
- Toolbar, live-update banner and pagination are `shrink-0` flex siblings **outside** the scroll
  area, so they stay fixed while only the rows scroll.

> **Why `flex-auto`, not `flex-1`:** in an auto-height (max-height-capped) flex container,
> `flex: 1 1 0%` (`flex-1`) collapses the scroll child for short tables. `flex: 1 1 auto`
> (`flex-auto`) sizes from content, so a short table hugs its content (no forced viewport-tall
> box, no needless scrollbar) while a tall table caps and scrolls.

**What is above the box (`--blocks-table-avail-top`).** `measureContainedBox`
(`utils/sticky-measure.ts`) writes the box's place on the page with every scroller around it at its
start. In the page flow that is its place in the document, `top + scrollY`: a page heading above the
table counts, so a heading plus a capped table is exactly one viewport tall and the page does not
scroll. Inside a scroll pane it is the box's place in the pane's content plus what the pane itself
reserves; under a `position: sticky` / `fixed` ancestor the walk stops at that ancestor's pin line,
which is why a pinned bar cannot make the value grow with the page scroll and collapse the box. No
term of it moves when something scrolls, so nothing listens to a scroll: it re-measures on viewport
resize, on a resize of the body or of the container's parent, and when a scroll lock ends that was
there before the table.

**What the rows get in any case (`--blocks-table-chrome-h`).** The content above the table can take
the whole viewport, on a phone with a filter card in particular. The rows then keep 40% of the
viewport, and at least `10rem`. Toolbar, filter chips, banner and pagination do not shrink, so the
height around the rows is measured and added on top: a search field that wraps makes the box taller
and not the rows shorter. The page, or the pane the table is in, scrolls to the rest. Both halves of
the cap are lengths, so there is no size at which the box jumps, and a table with little in it stays
as tall as its content.

**Where nothing scrolls.** In a shell that clips (`overflow: hidden`, no scroll pane) a taller box
would put the last rows and the pagination out of reach. There the box keeps to its room, and only
the rows scroll, however few of them it shows. If less than `10rem` is left for them, they get
`10rem` and the whole box scrolls, toolbar and pagination included; `data-squeezed` marks the
container then. What counts is whether the end of the box can be reached, and not the style of an
ancestor: a card with rounded corners grows with the table, and a page under an open dialog scrolls
again, so neither is such a shell.

**Header pinning is intrinsic to the box, and so is the summary.** `resolveStickyMode(sticky,
contained=true)` forces `{ toolbar: false, header: true }` regardless of the `sticky` prop — a
contained box whose header scrolls away is never useful — and the total summary `<tfoot>` pins to
the box's bottom edge on the same terms. That is one rule with `virtualized`, not a second one:
the axis is whether the table owns a bounded scroller, which is the only thing with a bottom edge
to pin against (§6). A short list is no exception _here_: this box hugs its content below the
cap, so its bottom edge is the last row's anyway. In the `virtualized` box, whose height is
declared rather than measured, the two can come apart — §6. The thead/group `top: calc(sticky-top + toolbar-h + …)` formulas
resolve to **box-relative** offsets (`0` for the thead, `thead-h` for the group header) because
`--blocks-table-sticky-top` is forced to `0` and the toolbar is not measured (it is a static
sibling, not pinned). So no per-layer variant change is needed — only the CSS-var inputs differ.

**Interactions:**

- **Supersedes `sticky`** (ignored). **`stickyOffset` still counts**, as a floor under the
  measured reservation: an app-shell bar that is an _ancestor_ of the table is measured, a fixed
  bar that is only a sibling is not — declare its height and the cap leaves room for it (§6).
- **Mutually exclusive with `virtualized`**, which keeps its own bounded scroll via
  `virtualHeight` — a box of that height, pinning its column header and its summary the same way
  this one does (§6); `fit` has no effect when `virtualized`, and a DEV-build console warning
  says so (the refusal is otherwise invisible — `data-fit` reports the resolved `"content"`).
- **No app-shell rebuild required.** Sizing the container to the viewport minus what sits above
  it makes the page exactly viewport-height when the table is the main content, so it does not
  scroll; the measurement takes a page heading, a pinned app bar or a scroll pane's own chrome
  into account without being told. It does scroll where the rows would get too little (above).
- **`data-fit` layout hook.** The container reflects its resolved mode as `data-fit="viewport"`
  / `"content"` (the latter also when `virtualized`). Because the box reaches the bottom of the
  viewport, an ancestor with bottom padding (or a following sibling) is pushed past `100dvh` and
  yields a second, page-level scrollbar; a layout can drop that inset via the hook, at every
  width, exactly as the cap applies at every width:
  `main:has([data-fit='viewport']) { padding-block-end: 0 }`.

---

## 4. Public API (`<Table>`)

```ts
/** Page-relative pinning. See §2. @default false */
sticky?: boolean | 'toolbar' | 'header' | 'both';

/** Pixel offset for the topmost sticky layer (fixed app-shell top bar).
 *  Writes --blocks-table-sticky-top. With fit="viewport" it is a floor under
 *  the space the box reserves above itself instead (§3).
 *  @default 0 */
stickyOffset?: number;

/** Scroll model. 'content' grows with the page; 'viewport' is a contained,
 *  viewport-capped scroll box with pinned header. See §3. @default 'content' */
fit?: 'content' | 'viewport';

/** Custom toolbar snippet (replaces the default SmartFilterBar); inherits
 *  the toolbar wrapper's behavior in both models. */
toolbar?: Snippet;
```

```svelte
<!-- Page-relative: pin everything, below a 64px app bar -->
<Table {items} {columns} sticky stickyOffset={64} />

<!-- Page-relative: pin only the column + group header -->
<Table {items} {columns} sticky="header" />

<!-- Contained: full-height list page, header pinned, both axes scroll inside -->
<Table {items} {columns} fit="viewport" />
```

---

## 5. CSS custom properties & slot overrides

| Property                    | Written when                                                                                                | Set by                                                                                                                                                                                                                | Consumed by                                  |
| --------------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `--blocks-table-sticky-top` | **always**                                                                                                  | `Table.svelte`, as an inline style on every container: `stickyOffset` px, forced `0` when contained                                                                                                                   | L1 toolbar `top`; folds into L2 and L3       |
| `--blocks-table-toolbar-h`  | toolbar pinned **and** a toolbar renders                                                                    | `ResizeObserver` on the toolbar wrapper (border box, unrounded)                                                                                                                                                       | L2 thead `top` **and** L3 group-header `top` |
| `--blocks-table-thead-h`    | thead pinned (page-relative, contained, or in the virtualized box) **and** the built-in `TableHead` renders | `ResizeObserver` on `<thead>` (border box, unrounded)                                                                                                                                                                 | L3 group-header `top`                        |
| `--blocks-table-avail-top`  | `fit="viewport"` and not `virtualized`                                                                      | `measureContainedBox` on the container — the space above it: its place in the document (or in its scroll pane), stopping at a pinned ancestor's pin line. Larger than the viewport for a table below the first screen | container `max-height` cap                   |
| `--blocks-table-chrome-h`   | as above                                                                                                    | `measureContainedBox` — the height of the container without its rows: toolbar, banner, pagination, gaps, its own padding and border. Not inherited: read it on the container                                          | container `max-height` cap                   |

The measured heights of the pinned layers fall back to `0px` in the `calc()` chains when their
condition does not hold, which is the neutral value — a layer that is not pinned adds nothing to the
layer below it. Two entries repay a second look. A `header` snippet replaces the whole `<thead>`, so nothing
writes `--blocks-table-thead-h` and a pinned group header lands on top of the column header. And
`--blocks-table-sticky-top` has no reachable default at all: every container carries it as an
**inline** style, which also outranks a consumer stylesheet rule that is not `!important`.

### What an override does to a pinned slot

`resolveSlotClass` (`core/table-style-context.ts`) has two branches, and they treat these classes
in opposite ways.

- **`unstyled`** concatenates: the slot's look is dropped, and what is left is `slotClasses`, the
  call site's own utilities, and the config's structural classes — today exactly the desktop/card
  layout switch, which decides which markup is _visible_ rather than how it looks. Nothing is
  merged, so what you write is what renders.
- **Styled** (the default) routes `slotClasses` through the `class` option of the `tv()` slot
  function, where the conflict fold lets an override _replace_ the base class that shares its
  Tailwind bucket. That is what makes `slotClasses={{ table: 'w-auto' }}` beat the slot's own
  `w-full` — and on a pinned slot it subtracts:

| Override                                    | What is left                                                                                                                 |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `slotClasses.toolbar = 'static'`            | `sticky` is gone; `z-30` and `top-[var(--blocks-table-sticky-top,0px)]` stay behind with nothing to position                 |
| `slotClasses.thead = 'top-0'`               | the `top: calc(sticky-top + toolbar-h)` formula is gone — the thead pins at the very top, where the `z-30` toolbar covers it |
| `slotClasses.thead = 'z-[var(--z-sticky)]'` | `z-20` is gone — at `--z-sticky: 1100` the thead now stacks _above_ the toolbar                                              |

So an override on a pinned slot is a replacement, not an addition. Add to a pin by restating the
whole property (`top-[calc(var(--blocks-table-sticky-top,0px)+2rem)]`), not by putting a bare
utility beside it.

The variants themselves hold to **one utility per property per slot**: over every combination of
every axis the exported function accepts, no slot emits two `position`, `overflow`, `top`,
`bottom`, `max-h` or `z` classes. Written as a property of the whole config rather than of a list
of axis names, and tested that way — the enumeration reads the axes out of the config, so a new
one is covered the day it is added instead of the day someone remembers this sentence. That is a property of the configs, and only of them —
the fold above resolves a base class against an override, but two overrides reaching one slot
from different sources (a `slotClasses` entry and the call site's own utilities) share one source
inside the fold, and both survive. Contained mode therefore changes the **var inputs**, not the emitted classes.

### Re-applying the pins under `unstyled`

`unstyled` drops the slot's look, and pinning goes with it — pinning is a layout function, but it
is expressed in the same classes. (The desktop/card layout switch is the exception: it survives,
because a table that renders its grid and its card list at once is not a restyled table.) Five
things to know when rebuilding the pins:

- The classes go back on `slotClasses.container` (the contained height cap, and the
  `flex flex-col` it sits on), `toolbar`, `thead`, `groupHeader` and `scrollArea` — or style the
  `data-table-*` attributes instead.
- A height cap of your own needs a lower limit. `calc(100dvh - var(--blocks-table-avail-top, 0px))`
  alone is zero where the content above the table fills the viewport; write
  `max(calc(100dvh - var(--blocks-table-avail-top, 0px)), 24rem)`, or add
  `--blocks-table-chrome-h` to the least height you want for the rows.
- In a shell where nothing scrolls the measurement lowers a cap of your own to the room there is;
  without one it leaves the box alone. To have the box scroll as a whole when the rows have no room,
  give `[data-squeezed]` an `overflow-y: auto` and its `[data-table-layout]` children a `max-height`
  and `flex-shrink: 0`.
- Keep the `sticky` / `fit` props set. They are not styling: they are what attaches the two
  height measurements and the stuck observer. Without them `--blocks-table-toolbar-h` and
  `--blocks-table-thead-h` are never written, both `var()`s fall back to `0px`, and the group
  header pins on top of the column header.
- Two pins have no way back, both from internal slots with no `slotClasses` key: the `shrink-0`
  that keeps the live-update banner and the pagination wrapper from being squeezed inside a
  contained box, and the `sticky bottom-0` on the summary `<tfoot>`. `slotClasses.summaryRow`
  reaches the summary `<tr>`, not the row group around it, so the row's look can be rebuilt and
  its pin cannot.

---

## 6. Edge cases & caveats

| Case                                                                | Behavior                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wide table + `sticky="header"`                                      | Horizontal overflow falls back to the **page** (no in-table h-scroll). Switch to `fit="viewport"` to contain it.                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Wide table + `fit="viewport"`                                       | Horizontal scrollbar appears **inside** the table; the page never scrolls sideways.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Short table + `fit="viewport"`                                      | Container hugs content (`< max-height`); no forced viewport-tall box, no scrollbar.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Little or no room below the content above + `fit="viewport"`        | The rows keep 40% of the viewport and at least `10rem`, and the page or the pane scrolls (§3). In a shell where nothing scrolls they keep `10rem`, and the box scrolls as a whole.                                                                                                                                                                                                                                                                                                                                                                                    |
| Ancestor bottom-padding + `fit="viewport"`                          | Box reaches `100dvh`, so a padded wrapper/sibling adds a second page scrollbar. Drop the inset via the `data-fit="viewport"` hook (see §3).                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `view.groupBy` + sticky/contained                                   | Group headers pin (they are the "header" layer). In contained mode at `top: thead-h`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Summary row                                                         | The total summary is a `<tfoot>`, and it pins to the bottom edge of the table's own scroll box whenever the table has one (`virtualized` or `fit="viewport"`). Page-relative tables do not pin it: it rides in the flow behind the last row, where it always was. Group summaries belong to their group and never pin.                                                                                                                                                                                                                                                |
| Summary row + a list that does not fill the box                     | It sits under the last row instead of at the bottom edge. `position: sticky` cannot leave its containing block, and that is the `<table>` — a table shorter than the scrollport has no bottom edge down there to hold. Reachable only with `virtualized`, whose box is a declared `virtualHeight` (a filter that matches few rows, a short result): the `fit="viewport"` box hugs its content when it is short, so the two edges coincide.                                                                                                                            |
| `virtualized`                                                       | Manages its own bounded scroll: one `<table>` in a box of `virtualHeight`, the `<thead>` pinned to the top edge of that box and the summary `<tfoot>` to its bottom edge (to the last row's, while the list is too short to fill the box — the row above) — whatever `sticky` says, because a bounded box whose header scrolls away is never wanted. The pin is box-relative (`top: 0`, `tableHeaderVariants` → `sticky: 'box'`): `stickyOffset` and a page-pinned toolbar's height lie outside the box and do not move it. `fit` is ignored (a DEV warning says so). |
| `unstyled`                                                          | Strips the sticky/contained classes on every slot, `container` included — but not the props that drive the measurements. Rebuilding it: §5.                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Nested scroll ancestor                                              | Page-relative sticky binds to it — intended inside a `Drawer` body, surprising inside an accidental `overflow` wrapper. With `fit="viewport"` it is supported without a listener: the reserved space is the box's place in that ancestor's content plus what the ancestor itself reserves, and scrolling the ancestor changes neither.                                                                                                                                                                                                                                |
| Fixed top bar that is a **sibling** of the table                    | Not measured — only _ancestors_ are. Declare its height as `stickyOffset`: with `fit="viewport"` that figure is a floor under the reservation, so the cap leaves room for the bar.                                                                                                                                                                                                                                                                                                                                                                                    |
| Chrome added/removed above the table inside a **fixed-height** pane | Resizes no observed box, so the reading holds until the next resize: the box is then too tall by that much (reaching past the viewport bottom) or too short by it (empty space below). Chrome whose height you know goes into `stickyOffset` instead, which needs no observer.                                                                                                                                                                                                                                                                                        |
| SSR / first paint + `fit="viewport"`                                | `--blocks-table-avail-top` is written by an attachment, and attachments do not run on the server, so the cap resolves to `calc(100dvh - 0px)` until hydration: a table N px down the document is N px too tall for one frame. Where the offset is known ahead of time (a fixed app-shell header), declare `--blocks-table-avail-top` on the container in your own CSS — nothing declares it in the server output, so your value holds the first paint and the measured one takes over at hydration.                                                                   |

---

## 7. Breaking-change history

| Change            | From                                                                                                                                                                             | To                                                       | Migration                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frame slot        | `slotClasses.wrapper` (had hardcoded `overflow-hidden`, which blocked sticky)                                                                                                    | `slotClasses.scrollArea` (no `overflow` in the base)     | Rename `slotClasses.wrapper` → `slotClasses.scrollArea`. A DEV warning fires on the old key.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Total summary row | last `<tr>` of the `<tbody>` — in a page-relative table and in a `fit="viewport"` one. The `virtualized` branch moved to a `<tfoot>` in 8.10.0 already and is unchanged by this. | a `<tr>` in the table's `<tfoot>`, in every scroll model | Style the row through `slotClasses.summaryRow`, which reaches it in either position. Two things stop reaching it on their own: a descendant or child rule under `slotClasses.tbody` (`divide-y` compiles to `tbody > * + *`, so it no longer draws the summary's top edge — where the foot does not pin, the row's own `border-t-2` still does; where it pins, the rule is a shadow on the row and the border is folded away), and `tbody tr:last-child`, which now selects the last **data** row. Group summary rows are unchanged and stay in the `<tbody>`. |

---

## 8. Source map

| Concern                                                                               | File                                                                                                                                                                    |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Per-layer mode resolution, reactive context                                           | `packages/table/src/lib/core/sticky-context.svelte.ts`                                                                                                                  |
| Container / toolbar / scrollArea slots + `contained` variant                          | `packages/table/src/lib/variants/table.variants.ts`                                                                                                                     |
| Thead `sticky` variant                                                                | `packages/table/src/lib/variants/table.variants.ts` (`tableHeaderVariants`)                                                                                             |
| Summary `<tfoot>` `pinnedSummary` variant, and the row's `pinned` rule                | `packages/table/src/lib/variants/table.variants.ts`, `table-features.variants.ts` (`summaryRowVariants`)                                                                |
| Group-header `sticky` variant                                                         | `packages/table/src/lib/variants/table-features.variants.ts` (`groupHeaderVariants`)                                                                                    |
| Prop wiring, var setup, measurement attach                                            | `packages/table/src/lib/core/table/Table.svelte`                                                                                                                        |
| `measureToCssVar`, `measureContainedBox`, `observeStuck`                              | `packages/table/src/lib/utils/sticky-measure.ts`                                                                                                                        |
| `unstyled` / `slotClasses` merge (`resolveSlotClass`)                                 | `packages/table/src/lib/core/table-style-context.ts`                                                                                                                    |
| Tests: emitted classes                                                                | `packages/table/src/lib/variants/table.sticky.test.ts`                                                                                                                  |
| Tests: what the attachments write                                                     | `packages/table/src/lib/utils/sticky-measure.test.ts`                                                                                                                   |
| Tests: what a mounted `<Table>` attaches where                                        | `packages/table/src/lib/core/Table.sticky.svelte.test.ts`                                                                                                               |
| Tests: where the total summary renders, and when it pins                              | `packages/table/src/lib/core/Table.summaryfoot.svelte.test.ts`                                                                                                          |
| Tests: the contained box in a real browser                                            | `e2e/table-contained.spec.ts`                                                                                                                                           |
| Tests: the contained box at rest while its own scrollbar takes width                  | `e2e/table-contained-scrollbar.spec.ts`                                                                                                                                 |
| Tests: the virtualized box in a real browser (gutter, pinned head and foot, keyboard) | `e2e/table-virtualized.spec.ts`                                                                                                                                         |
| Live docs                                                                             | `apps/docs/src/routes/table/sticky-pinning/+page.svelte`, and the full-page `fit="viewport"` demo at `apps/docs/src/routes/table/sticky-pinning/contained/+page.svelte` |
