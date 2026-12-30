# Migrating `@urbicon-ui/blocks`

Breaking changes to the component library, newest first: what moved, what it costs you, and —
where nothing reports the change — what to grep for before you ship.

Entries are headed by the release that shipped the change — an 8.x minor until the launch is
announced, see
[VERSIONING.md § The pre-launch window](https://github.com/urbicon/ui/blob/main/docs/VERSIONING.md#the-pre-launch-window).

Only this package. The table has its own guides, both in the `@urbicon-ui/table` tarball:
[MIGRATION.md](https://github.com/urbicon/ui/blob/main/packages/table/docs/MIGRATION.md) for its
breaking changes since 8.49.0, and
[MIGRATION-V8.md § The shape of the change](https://github.com/urbicon/ui/blob/main/packages/table/docs/MIGRATION-V8.md#the-shape-of-the-change)
for the v8 view-state rewrite.

## 8.60.0

### The files inside `dist` moved

Applies to every package here that ships Svelte or stylesheets: `blocks`, `table`, `auth`, `docs`,
`i18n` and `sveltekit-utils`. Code and CSS are in `dist/src`, declarations in `dist/types`, and the one
of a component is called `Button.d.svelte.ts`. Imports by package name, such as
`@urbicon-ui/blocks/style/index.css`, resolve as before.

What breaks is a path into `dist`, in a test, a script or a `tsconfig`:

| Before                                         | After                                                |
| ---------------------------------------------- | ---------------------------------------------------- |
| `@urbicon-ui/blocks/dist/style/semantic.css`   | `@urbicon-ui/blocks/dist/src/style/semantic.css`     |
| `@urbicon-ui/blocks/dist/index.d.ts`           | `@urbicon-ui/blocks/dist/types/index.d.ts`           |
| `@urbicon-ui/blocks/dist/…/Button.svelte.d.ts` | `@urbicon-ui/blocks/dist/types/…/Button.d.svelte.ts` |

`git grep -n "@urbicon-ui/[a-z-]*/dist/"` finds them. `@source '…/@urbicon-ui/blocks/dist'` still
reaches everything, and is not needed next to an import of `style/index.css`.

With TypeScript 7 and `moduleResolution: "nodenext"` the components had no types until now and took any
prop. They are checked there now, so an upgrade can report errors that were in your code before.

### `@urbicon-ui/docs-gen` works in this repository only

It had no command to install elsewhere, but a script on Bun could import its extractor. That fails now:
it reads types through the API of TypeScript 7, which does not start on Bun, and on Node the published
files do not load. Stay on 8.59.0 if you have such a script. 8.60.0 is the last
version on npm.

## 8.59.0

### A colour ramp follows its 500 stop

The other stops of `primary`, `secondary`, `neutral`, `success`, `warning`, `danger` and `info` take
the hue of the 500 and a share of its chroma. One line re-tints a ramp, and the library and its themes
look as before.

- A theme that sets the 500 and only some other stops gets new colours on the ones it left out. They
  had kept the hue of the library: a red accent turned blue on a pressed button and on
  `variant="soft"`. What you wrote to work around that can go.
- A theme that sets every stop looks as before. In `@theme` or `:root` you can cut it down to the 500
  stops where its other values follow the library's profile. A theme on a class below them, such as
  `.campaign`, keeps every stop: there nothing follows by itself.
- A theme that moves other stops and leaves the 500 keeps the old hue on the rest.
  `urbicon validate` reports it as the error `ramp-without-seed`, for values in `oklch()` or hex.
- `getComputedStyle(…).getPropertyValue('--color-primary-600')` returns an `oklab(from …)`
  expression. Read the `color` of an element that uses the token to get a plain one.
- Firefox needs version 128, the first with `oklab(from …)`; in an older one most colours are
  transparent. Tailwind CSS 4 asks for the same version. Chrome 123 and Safari 17.5 stay.

`urbicon validate <directory>` reads the stylesheets in it too, and `urbicon hook` runs on an edit to
one. Before, a stylesheet was linted only when named.

### StreamingMarkdown hands a link renderer its rendered content

`children` in `renderers.link` was an array of nodes that nothing exported could render, so a link of
your own lost the emphasis and the code inside it. It is a snippet now, and `text` is the same as plain
words.

```svelte
{#snippet link({ href, children })}
  <a {href}>{@render children()}</a>
{/snippet}
```

A function that flattened the nodes can go. TypeScript reports a snippet whose parameter still says
`InlineNode[]`.

```sh
rg -n 'InlineNode|\brenderers\b' --glob '*.{svelte,ts}' src
```

### Markdown links look like Link, and code lines are 20 px high

- A link in StreamingMarkdown has the look of `<Link>`: its underline sits lower and is quieter, and
  under the pointer the underline darkens instead of the text. `slotClasses.link` still changes it.
- A link to `#anchor` opens in the same tab, whatever `linkTarget` says.
- With `linkTarget="_self"` a link to another page of a SvelteKit app no longer reloads it.
- A line in CodeBlock took its height from the font size around the block, 24 px in most places. It is
  20 px everywhere now.

### TableOfContents and ScrollSpy move from `@urbicon-ui/docs` to blocks

`@urbicon-ui/docs` exports neither of them any more, nor `tableOfContentsVariants`, `TocNavigationItem`
and the `TableOfContents*` types. `DocsLayout` renders its side column as before.

`ScrollSpy` only changes its import. `TableOfContents` takes a flat list with ranks instead of a nested
one:

```svelte
<!-- before -->
<TableOfContents
  navigation={[{ id: 'api', title: 'API', children: [{ id: 'props', title: 'Props' }] }]}
/>

<!-- after -->
<TableOfContents
  headings={[
    { id: 'api', level: 2, text: 'API' },
    { id: 'props', level: 3, text: 'Props' }
  ]}
  subheadings="current"
/>
```

`activeSection` is `activeId`, and `trackScroll` is gone: without `activeId` the list follows the
scroll position. The component is a `<nav>` without a title, a width or a position of its own, and it
no longer hides on a small screen; `class="sticky top-8 w-52 max-lg:hidden"` gives it all three. The
links of `related` and the code switch (`showCodeToggle`) are parts of `DocsLayout` now.

`ScrollSpy` marks nothing while the first heading is still below the upper third, where it had kept
the last section it knew.

```sh
rg -n 'TableOfContents|ScrollSpy|TocNavigationItem' --glob '*.{svelte,ts}' src
```

### Buttons and segments are at least 44 px high on a touch screen

Button, CopyButton and SegmentItem, and what is built from them (ButtonGroup, Pagination), were 16 to
40 px high there below `size="lg"`. On a coarse pointer they are at least `--blocks-touch-target-min`
high now, so a row with a small button in it grows. An icon-only CopyButton and a page number are as
wide as well. With a mouse nothing changes, nor on a laptop that has a touch screen beside it.

- A `min-h-*` of your own wins over the floor, `min-h-0` included. For a whole area set the token on
  its element: `style="--blocks-touch-target-min: 0px"`.
- `min-h-[var(--blocks-touch-target-min)]` on a Button does nothing more, so remove it.
- `buttonVariants()` on a link brings the floor too.
- An icon-only Button keeps its width. One narrower than 44 px, such as `w-8 px-0`, is higher than wide
  now: give it `pointer-coarse:min-w-[var(--blocks-touch-target-min)]`.

```sh
rg -nU '<(Button|ButtonGroup|CopyButton|Pagination|SegmentItem)\b(?:=>|[^>])*?(min-h-|\bh-|\bw-|size-|touch-target)' --glob '*.svelte' src
rg -nU 'buttonVariants\([^}]*(min-h-|\bh-|\bw-|size-)' --glob '*.{svelte,ts}' src
```

### Fields are at least 44 px high on a touch screen

Input, Select, Combobox, TimeInput and PinInput, and what is built from them (NumberInput,
CurrencyInput, DatePicker, DateRangePicker, LocaleSwitcher, the filter bar of the table), were 28 to 40 px high there below
`size="lg"`, and the `sm` cells of PinInput 36. On a coarse pointer they are at least
`--blocks-touch-target-min` high now, like the Button beside them. With a mouse nothing changes.

- An `h-*` below 44 px in `slotClasses` no longer holds on touch. Add `min-h-0` beside it, or set the
  token on an element around the field: `style="--blocks-touch-target-min: 0px"`. The slot is `base`
  on Input, `trigger` on Select, `input` or `control` on Combobox, `field` on TimeInput and `cell` on
  PinInput. A `class` goes to the root and does not change the frame. DatePicker and DateRangePicker
  have no slot for it, so only the token helps there.
- `variant="bare"` still takes its height from its text. Textarea and the options of an open list are
  as before.
- PinInput cells keep their width, so a square one of 36 px is 36 × 44.

```sh
rg -nU 'slotClasses[^}]*\b(base|trigger|input|control|field|cell):[^}]*[^-\w](h|size)-' --glob '*.{svelte,ts}' src
```

### A Dialog keeps its distance to the edges of the window

The padding of the `<dialog>` element never applied, neither the one of `placement` nor one in
`slotClasses.dialog`.

- `placement="top"` sits 48 px below the top edge on a phone and 64 px from 640 px up, where it touched
  the edge. On a phone it is also 16 px from either side. A long one ends inside the window. Remove a
  margin of your own that made up for it.
- CommandPalette stays where it was, except for those 16 px on a phone.
- `size="fullscreen"` fills the window from 640 px up too. It left 24 to 32 px free above and below.
- `size="xl"` and `size="full"` keep 24 px to either side on a tablet.
- Padding of your own in `slotClasses.dialog`, on a Dialog or a Drawer, starts to apply. So does a
  margin or a border.
- The same goes for an unlayered `dialog { … }` rule in the CSS of the app, for native dialogs of its
  own: Dialog and Drawer take its padding, margin and border now. Give the rule a class.

```sh
rg -nU '<Dialog\b(?:=>|[^>])*?(placement=|\{placement\}|size="(xl|full))' --glob '*.svelte' src
rg -nU 'slotClasses[^}]*\bdialog:' --glob '*.{svelte,ts}' src
rg -n '(^|[\s,>])dialog\b[^;{}]*\{' --glob '*.{css,svelte}' src
```

### A button under the pointer has a shadow step of its own

Button, Badge, the Slider's thumb and the close buttons of Dialog and Drawer rise to
`--blocks-shadow-hover`, no longer to `--blocks-shadow-md`, on which menus and popovers rest. It looks
the same: `--blocks-shadow-scale-hover` is `--blocks-shadow-scale-md` unless you set it. If you set
`--blocks-shadow-md` itself, on `:root` or for an area, set `--blocks-shadow-hover` beside it.

A flat theme no longer needs `shadow-none` on its buttons. Set four steps in `@theme`, and menus and
dialogs keep their shadow:

```css
@theme {
  --blocks-shadow-scale-xs: 0 0 #0000;
  --blocks-shadow-scale-sm: 0 0 #0000;
  --blocks-shadow-scale-base: 0 0 #0000;
  --blocks-shadow-scale-hover: 0 0 #0000;
}
```

```sh
rg -n 'shadow-none' --glob '*.{svelte,ts}' src
rg -n -- '--blocks-shadow-md\s*:' --glob '*.{css,svelte}' src
```

## 8.58.0

### CommandPalette draws one frame

The palette sat in a box of its own, with border and shadow, 24 px inside the Dialog's. The inner box
is gone: `wrapper` and `class` now style the Dialog's panel, and the results reach its border.

- Remove classes that hid one of the two frames, such as `wrapper: '-m-6 border-0 shadow-none'`. They
  take the border and the shadow off the only one there is.
- `size` is the palette's width now: 384, 448 or 672 px. It was 448 px at every size, so `sm` is
  narrower and `lg` wider than before.
- A width of your own needs the `sm:` prefix to replace it, as in `class="sm:max-w-xl"`, and a height
  both of the Dialog's: `max-h-60 sm:max-h-60 lg:max-h-60`.
- A margin of your own replaces the distance to the top of the page, which is `mt-[15vh]` on the same
  element. Under `unstyled` it is gone too, and `class="mt-[15vh]"` puts it back.
- Padding for Dialog's `content` slot in the `defaults` of a `BlocksProvider` no longer reaches the
  palette, unless it has a prefix such as `sm:`.

```sh
rg -nU '<CommandPalette\b(?:=>|[^>])*?(\bclass\b|slotClasses|unstyled|\bsize\b|\{\.\.\.)' --glob '*.svelte' src
rg -n '(CommandPalette|Dialog):' --glob '*.{svelte,ts}' src
```

### Popover puts no space after its trigger

There was a word space between the trigger and whatever came next. Popovers in an `{#each}` that stand
side by side in running text or a plain `<div>` touch now, unless their parent sets a `gap`. So do
`CitationChip`s that you render yourself, in an `{#each}` or through `renderers.citation`.

### Default texts follow the locale

Spinner's `label`, the placeholders of Select and Combobox, Combobox's `loadingText` and
`noResultsText`, SplitPane's `handleLabel` and FileUpload's `title` were English in every locale. A
text you pass still wins.

A bundle of your own shows English until it has the new keys, and a type that asks for every key
stops compiling: `select.placeholder`, `combobox.placeholder`, `combobox.loading`,
`combobox.noResults`, `splitPane.handle` and `fileUpload.title`.

### Slider keeps a line free for the labels of its marks

They lay over the helper, the error or whatever came next. A slider whose `marks` have a `label` is
24 px taller now, so remove a padding or margin of your own that made room for them. A label stays on
one line: one of several words at the right end broke at every space before, and now reaches past the
track by half its width.

### Combobox: Enter takes what was typed under `allowCustom`

It did nothing until the arrow keys had highlighted the row. A `keydown` handler that picked the text
for the user can go.

The row is no longer offered for a text that is the value of a tag, where it took the tag away, or of
a disabled option, which it picked.

## 8.57.0

### A block with a remote `field` tells the form what the user does

NumberInput, CurrencyInput, PinInput, TimeInput, DatePicker, DateRangePicker, Select, Combobox, Slider
and FileUpload used to hand each change to the field's `set()`, which no listener on the form could
hear. Now their posted input fires `input`, `change` and `focusout` when the user changes or leaves
them, as a native control does.

- A form with `oninput` or `onchange` hears these blocks. Validation there starts to work for them. A
  form that saves on every `input` now also saves when one of them changes, and can drop the
  `onValueChange` that did it.
- Typing in one of them fires two `input` events: the first from the visible text field, which has no
  `name`, and the second once the posted input has the new value. A form that saves on each of them
  sends the value before the keystroke, too. `onchange` runs less often and may run more than once, as
  it hears the visible fields as well. Its last run carries the final value.
- `touched()` becomes true when the user leaves the block, not with the first keystroke, and `validate()`
  shows no issue before that. Call it in `onchange`, and the issue appears as the user leaves. In
  `oninput` it appears with the next input anywhere in the form, as with a native control. To show it
  while the user types, call `validate({ all: true })`.
- A value your code writes still goes to `set()` and fires no event.

```sh
rg -nU '<form\b(?:=>|[^>])*?\bon(input|change)=' --glob '*.svelte' src
```

If you build a field object yourself instead of taking it from `form.fields`, give it a `value()` that
returns the current value. `allIssues()` is optional.

### Values entered before the page has loaded are kept

DatePicker, DateRangePicker, TimeInput, PinInput, RadioGroup and FileUpload lost what the user had
entered while the page's JavaScript was still loading. They take it over now and report it through
their callbacks (`onValueChange`, `onComplete`, `onFilesChange`), as Checkbox and Toggle now do through
`onCheckedChange`. A callback can therefore run right after the component mounts.

After a reload or on the way back the browser may put a Checkbox or a Toggle back as it was. They keep
that and call nothing, neither for it nor for a click before the JavaScript has run. `bind:checked` holds
the state in both cases.

### A variable bound while it is `undefined` is filled

`let tab = $state()` with `<Tab bind:value={tab}>` stayed `undefined` whatever the user chose. It now
holds the choice. The same goes for `bind:value` on Accordion, Planner and ResourceTimeline, `bind:open`
on Collapsible, ToolCallCard and ReasoningDisclosure, and `bind:focusId` on JourneyTimeline. Nothing is
written before the user does something, except by a ToolCallCard that opens itself when its call fails.
Look for code that reads such a variable and has only ever seen `undefined`:

```sh
rg -nU '<(Tab|Accordion|Planner|ResourceTimeline|Collapsible|ToolCallCard|ReasoningDisclosure|JourneyTimeline)\b(?:"[^"]*"|=>| [<>]=? |[^>"])*?\bbind:' --glob '*.svelte' src
```

- **What you bind has to be reactive.** `bind:value={data.tab}` with a plain `data` from `load` used to
  switch tabs while `data.tab` was missing, as the component kept the choice to itself. Now the click
  goes to `data.tab`, and nothing shows it. Svelte warns of it in development
  (`binding_property_non_reactive`). Copy the value into a `$state` of your own.
- **JourneyTimeline shows its default node** when the one the user opened is removed, also while
  `focusId` is bound. It used to show none.

### `onclick` on TabItem and SegmentItem no longer replaces the selection

Your `onclick` used to take the place of the component's own, so a click selected nothing. Now the
component selects first and your handler runs after it. If it selected by hand, drop that part.

What the component sets on TabItem, TabPanel and SegmentItem can no longer be overridden: `id`, `role`,
`type`, `data-state`, `aria-selected`, `aria-checked`, `tabindex` on a tab or a segment, `hidden` and
`aria-labelledby` on a panel, and `aria-controls` on a tab that has a TabPanel. Each could contradict
the selection or break the link between tab and panel.

```sh
rg -nU '<(TabItem|TabPanel|SegmentItem)\b(?:"[^"]*"|=>| [<>]=? |[^>"])*?[\s{](onclick|id|role|type|tabindex|hidden|data-state|aria-(selected|checked|labelledby|controls))[=}>\s]' --glob '*.svelte' src
```

### Clicking the active tab or segment calls nothing

`onValueChange` on Tab and SegmentGroup fired for a click on what was selected already. It now fires
only when the click changes `value`. To react to every click, use `onclick` on the TabItem or
SegmentItem. Two cases need a look:

- **You pass a fallback**, as in `value={tabs.includes(chosen) ? chosen : tabs[0]}`. A click on the
  fallback used to set `chosen`, and does not reach it now.
- **You refuse a change by not taking it over**, as in `onValueChange={(v) => { if (confirm('Leave?')) tab
= v; }}` with `value={tab}`. The component shows the new tab nevertheless, and a second click on it no
  longer asks. Refuse with `bind:value={() => tab, (v) => { if (confirm('Leave?')) tab = v; }}`, which
  keeps the old one.

### More native handlers run

These used to be dropped or to replace the component's own. They now run after it:

- `onchange` on Toggle and RadioItem, `onkeydown` on RadioGroup: were never called.
- `onkeydown`, `onmouseenter` and `onmouseleave` on Badge and Avatar: `onkeydown` switched off Enter and
  Space, the other two `onHover`. If your `onkeydown` activates the badge itself, drop that part, or it
  happens twice.
- `ondragover`, `ondragleave` and `ondrop` on PromptInput: were never called.

```sh
rg -nU '<(Toggle|RadioItem|RadioGroup|Badge|Avatar|PromptInput)\b(?:"[^"]*"|=>| [<>]=? |[^>"])*?\bon(change|keydown|mouse(enter|leave)|drag(over|leave)|drop)[=}]' --glob '*.svelte' src
```

### `aria-label` sits on the element it names

`aria-label`, `aria-labelledby` and `aria-describedby` landed on a `<div>` without a role, where no
screen reader reads them. They are now on the thumb of Slider, the text field of DatePicker,
DateRangePicker, Combobox and PromptInput, the group of PinInput, the diagram of Sankey and
CompositionBar, and the list of JourneyTimeline. (Some had one or two of the three right.) On Sankey, CompositionBar and JourneyTimeline your name replaces
the built-in one, which on the first two lists the data. A range Slider reads "Price minimum" and
"Price maximum"; a visible `label` still wins.

A test or a style that finds the component by `[aria-label="…"]` now gets that inner element.

### Calendar: a finger picks up an event by resting on it

With `draggable`, a finger that moved on an event dragged it, so a full week could not be scrolled. Now
it scrolls or swipes, and drags only after it has rested on the event for 0.4 seconds. A pen has to rest
as well, on a drawing tablet too, where it does not scroll. A mouse drags at once, as before. If you left
`draggable` out on phones and tablets because of this, as advised under 8.55.0, you can set it there.

### Calendar: events outside the hours of the grid are shown

An event before `timeGridStartHour` or after `timeGridEndHour` (7 to 20 by default) was missing in the
week and day views. It now stands above the grid, among the all-day events, with its time. If you set
the hours to hide such events, filter `events` instead.

In the week that band is at most 8 rem high and scrolls, all-day events included.
`--blocks-calendar-all-day-max-height` on the calendar sets another height, `none` the old behaviour.

A time range up to midnight reads "20:00–00:00 Uhr" in German, no longer "20:00 – 0:00". A test that
compares the text needs the new one.

### Calendar: a swipe in the hour grid turns the page

A finger could not turn the page in the week, nor from the hours of the day. Now it can, unless the days
scroll sideways. `swipeable={false}` switches it off.

## 8.56.0

### Your styles on `<body>` win

The library's ground and text colour for the `<body>` stood outside every CSS layer and beat most of
what an app wrote there. They are in `@layer base` now, so rules and classes that did nothing until now
take effect: `<body class="bg-white">`, or a `<style>body { background: #fff }</style>` in `app.html`.
Such a ground stays white in dark mode, under light text. Look through `app.html` and your CSS:

```sh
rg -nU -g '*.{html,css,svelte}' '<body[^>]*class=|(^|[\s,{}>(])body\)?\s*[,{]' src
```

Remove what you do not want, or write it with a token: `bg-surface-base`.

### `QRCode frame="card"` with a ground of your own: a fixed colour

The card has fixed colours now, so that it stays light in dark mode in every build. If you give it a
ground through `class` or `slotClasses`, take a fixed colour as well, such as `bg-white`. A role such as
`bg-surface-elevated` can turn dark under the dark modules, and no scanner reads that.

```sh
rg -nU '<QRCode[^>]*frame="card"' --glob '*.svelte' .
```

### A disabled field posts nothing

`disabled` on NumberInput, CurrencyInput, DatePicker, DateRangePicker, TimeInput, PinInput, Select,
Combobox and Slider now keeps the value out of the form, as it does on a native control and as Input,
Checkbox, Toggle and RadioGroup always did. These nine posted the greyed-out value.

A handler that reads one of them from a form with a disabled part gets `null` from
`formData.get()`, or `undefined` from a remote form. To show a value that may not be edited and still
post it, use `readonly` where the field has it, or add an `<input type="hidden">` of your own.

```sh
rg -nU '<(NumberInput|CurrencyInput|DatePicker|DateRangePicker|TimeInput|PinInput|Select|Combobox|Slider)\b(?:=>|[^>])*?\bdisabled' src
```

### NumberInput: text that is no number is an error

`1.234,50` used to end up as 1.234 and `12a5` as 12: the field kept the last number it could read on
the way. It now reads grouped numbers (`1.234,50`, `1,234.50`, `1 234,50`) and the minus sign that
`Intl` writes in some locales. Text that spells no number at all makes the field invalid:

- `value` is `null` and `onValueChange(null)` fires while the text is unreadable, so also for the `-`
  a negative number starts with. It used to stay at the number before. A handler that puts a number
  in place of `null` runs that early now; the text stays as it is typed.
- The field keeps the text when it is left, with the message "Invalid number" under it, where it went
  back to a number before. The browser holds the submit back, and a `novalidate` form posts `""`.
- Setting `value` to `null` leaves such a text in place, because `value` is `null` already. Reset the
  form to clear it, or put the field in a `{#key}` where it shows another record.
- One separator is still the decimal one: `1.234` is 1.234 in every locale.

A number that was typed is also clamped and rounded on Enter, which submits a form without leaving
the field. One that was not typed no longer is, by Enter or by leaving the field: a `value` outside
`min` and `max` stays, and is posted, until someone edits it.

### TimeInput: Enter applies `min` and `max`

Enter submits the form without leaving the field, so a typed time outside the bounds went out as it
was. It is clamped first now, as on blur.

### Slider: without a value it starts inside its bounds

A Slider without `value` stood at 50 whatever `min` and `max` were, and a `range` at 0 and 0. It
starts in the middle of its bounds now, which is still 50 for the default ones, and a range spans
both. `bind:value` on a variable that is `undefined` works, and stays `undefined` until the thumb moves.
Decimal steps no longer drift: three steps of 0.1 are 0.3.

### Combobox: `required` asks for a pick

Text typed without picking an option posted an empty value and passed `required`. The field is
invalid now until an option is picked. Without `required` nothing changes.

### Dates: one calendar and the provider's language

- **`Calendar`, `Planner` and `ResourceTimeline` name Gregorian dates in every locale**, as `DatePicker`
  does. The grid counts Gregorian days, but under `fa` its title and the names of its days were Persian, and under
  `th` the title read 2569. The same goes for the functions of `@urbicon-ui/blocks/date`;
  `formatDate(date, locale, { calendar: 'buddhist' })` still gives another calendar.
- **`Calendar` and `DatePicker` open on the nearest day the bounds allow** when today is outside `minDate`
  and `maxDate` and neither the value nor a `default*` prop names a day. They opened on this month, even
  where none of its days can be picked.
- **`ChatMessage` writes `createdAt` in the locale of the `I18nProvider`**, not in that of the browser.
  Without a provider that is English: `02:05 PM`.

### Two new translation keys

`numberInput.invalidNumber` ("Invalid number") and `combobox.pickOption` are messages a reader sees.
The `en` and `de` bundles have them. A bundle of your own shows the English text until it does, and a
type that asks for every key stops compiling.

### StreamingMarkdown: set `streaming` while the text grows

While a reply arrives, a marker that is still open is closed and half a link is shown as its text, so
nothing flickers. That also happened to a finished text: `The range is [0, 1).` stayed without its
bracket. The finished text is shown as it stands now, and `streaming` says which of the two it is.

- **If you stream into `StreamingMarkdown` without `streaming`,** set it until the last chunk. Without it
  the reader sees `**` until the closing one arrives. `ChatMessage` and `ChatMessageList` take it from
  the `status` of the message.
- **A reply that was cut off inside a marker shows that marker**, where it used to look bold to its end.
- **If you use `createIncrementalParser` yourself,** call `parser.end()` when the stream is over, or
  `parser.end(chunk)` with the last chunk. `append()` returns the document with the markers closed, as before.

Finished and growing texts also read differently here:

- A backslash stays unless it is in front of punctuation: `C:\Users`, `\d+` and `\frac{a}{b}` keep it.
- `* * *` and `- - -` are a rule. They were text, and behind a list item an empty list in it.
- A link inside the text of a link is text, with `autolink` and with `【1】`.

```bash
rg -n "<StreamingMarkdown|createIncrementalParser" .
```

### Charts: numbers follow the provider

`BarChart`, `LineChart`, `AreaChart` and `DonutChart` wrote numbers in the language of the browser, and
on the server in that of the machine. They use the locale of the `I18nProvider` now, like `Progress`.
`locale` still wins, and `formatValue` over both. **Without a provider they write English**: put an
`I18nProvider` around the app, or set `locale`. A `locale` that is no language tag (`de_DE` for `de-DE`)
throws now, where the numbers used to come out unformatted. `CompositionBar` and `Sankey` wrote a plain
`1234.5678`; without `formatValue` they format in the same way now.

- **A Sankey tooltip shows other percentages when a flow takes more than one step.** They are the share
  in what enters the diagram. A flow of three nodes read `50.0%` at each, and reads `100.0%` now.
- **Category labels that would overlap are left out**, evenly. The data table has them all, but only
  screen readers get to it: where every label counts, use shorter ones or a wider chart.
- **The plot starts further right when the value labels are long.** For the old position set
  `margin={{ left: 40 }}`, or shorten the labels with `formatValue`.
- **A small value shows its digits**: `0.0004` read `0`. Below `0.000000001` it still does, because that
  is what a sum misses zero by.

A test that compares such a text needs the new one.

## 8.55.0

### Calendar: `draggable` works in every view, and moves the time as well

Only the days of the month view took a drop. In the week, day and agenda views a drag ended without
`onEventMove`. A drop counts there now, and on the days of the mini calendar. What to check:

- **In the hour grid `onEventMove` can report another time**, in steps of 15 minutes: an event dropped
  higher or lower than it was moves on the clock too. If only the day may change, take the day from
  `newStart` and the times from your event.
- **Of an event over several days, the day you pick up lands on the day you drop it on.** Its first day
  used to land there, whichever you had picked up.
- **On a phone, a finger that starts to scroll on an event moves it.** Between the events the page
  scrolls as before, and a week that is full has little between them. Since 8.57.0 the finger has to rest
  on the event first. Before that, to leave dragging out on phones and tablets, ask for the main pointer: `const mouse = new MediaQuery('(pointer: fine)')` from
  `svelte/reactivity`, and `draggable={mouse.current}`. On a laptop with a touchscreen a finger still drags.
- **A drop where the event already is no longer calls `onEventMove`.** It used to, with the same times.
- **A drop only counts in the calendar the event is in**, not on a second one on the page.
- **What is draggable has grown**: the all-day events above the week, and the rows of the event list
  and the agenda without `onEventClick`.
- **A drag or a resize is no click.** `onEventClick` used to run when the pointer was let go on the
  event itself. A guard against that can go.
- **A `disabled` calendar takes neither a move nor a resize.** It used to take both.

`data-drop-target` holds the date of the day now (`data-drop-target="2026-03-09"`) and was empty
before. `[data-drop-target]` in a CSS rule still matches.

```bash
rg -n "onEventMove|onEventResize|data-drop-target" .
```

### Tab and Accordion: every group has its own ids

`TabItem` was `tab-<value>`, `TabPanel` `tabpanel-<value>` and an `AccordionItem`
`accordion-<value>-trigger` and `-content`, so two groups with the same values had the same ids: the
panels of the second were named after the tabs of the first. The ids are generated now, and a link, a test
or a CSS rule that names an old one finds nothing. Search for `tabpanel-`, `tab-` and `accordion-`.

- **Tab:** give the group an `id`. `<Tab id="account">` has the tab `account-tab-overview` and the panel
  `account-panel-overview`. A value with a space is one id now, percent-encoded as in a URL.
- **Accordion:** a link can go to an `id` of your own on the item, `<AccordionItem id="shipping">`. A test
  goes by the role and name of the trigger, and from there by its `aria-controls`.

### Dialog and Drawer: only a message is read out on opening

`aria-describedby` named the whole body, so a screen reader read a form or a table as one run of text
before the reader got to the first field. The body is the description only while it is a message: text
with links and buttons, without a field, a table or a navigation, that fits without scrolling.

If a sentence has to be heard, name it: `aria-describedby="hint"` on the dialog and `id="hint"` on the
sentence. A form needs that, and so does a message that is long enough to scroll at a high zoom. In a
message, an id from inside the body is no longer read twice. `ConfirmDialog` still announces its
`description`, also with a field in its `children`.

## 8.54.0

### Calendar: the "Day 2 of 3" badge is `neutral`

An event over several days carries that badge in the agenda, in the event list of a selected day and in
the all-day part of the day view. It was `secondary` and is `neutral` now, so `themes/ink.css` shows your
signal only where you ask for it. The badge turns grey in every theme. To keep the colour, draw the row
with the `eventItem` snippet. The day view does not use it, so the badge stays grey there.

## 8.53.0

### GuidePanel: an open panel moves into an open Dialog or Drawer

A `GuideMarker` in a dialog used to open the panel behind the backdrop, where it was blurred and could
be neither read nor closed. While a Dialog or Drawer is open, the open panel now sits in the topmost
one, and at its own place again when that has closed. The article and the form can be used at the same
time. A workaround for forms in dialogs (help in place, a second panel inside the dialog) can go. What
to check:

- **The open panel is not always where you rendered it.** While a dialog is open it is a child of that
  `<dialog>`. A CSS rule or a test that reaches it through its parent has to go by the panel itself.
  What you set with `class`, `slotClasses` or a preset moves along. A CSS variable, a font or a theme
  class set on an ancestor of the panel does not: set it on `:root`, or on the panel. A closed panel
  stays at its place.
- **Its z-index is the library's while it is in there**: in front of the dialog's surface when the panel
  was opened or focused last, behind it otherwise. A `z-…` in `class` applies on the page only. With
  `unstyled` the panel has no z-index of its own; style `[data-in-dialog="front"]` and
  `[data-in-dialog="back"]`.
- **Its role in there is `region`**, under the same name. On the page it is still `complementary`.
- **Events of the panel bubble through the dialog it is in.** `onclick`, `onkeydown` and `oninput` on the
  Dialog, or on a `<form>` around it, see them too. An Escape closes the panel while that is in front,
  and the next one the dialog. With `closeOnEscape={false}` on the panel it closes the dialog.
- **In Safari an `<iframe>` in the article loads again** on each move. Chrome and Firefox keep it,
  except when the dialog around the panel is destroyed while open.

A `<dialog>` you open yourself with `showModal()` does not take the panel in. A marker in one warns in
DEV.

### GuidePanel: header and footer are `<div>`s, and a click on the text focuses the panel

- **The header was a `<header>`, the footer a `<footer>`.** In a dialog they would count as the banner
  and the footer of the page. Slots and classes are the same. Selectors and CSS that name the elements
  (`aside header`) find nothing; style the `header` and `footer` slots.
- **The panel has `tabindex="-1"`.** It is not a Tab stop, but a click on the text of an article now puts
  focus in the panel, so Escape closes it, on the page too. Before, that Escape did nothing.

```sh
rg -n "<GuidePanel|ByRole\(['\"]complementary|aside[^'\"\`]*(header|footer)" .
```

## 8.52.0

### Dialog and Drawer: the header, body and footer are `<div>`s

This applies to everything built on the two: `ConfirmDialog`, the table's tools sheet, the confirmation
in `AccountSettings`.

The body was a `<main>`, the header a `<header>`, the footer a `<footer>`. Those elements stand for
parts of a page. An open dialog put a second `<main>` into the document, and to a screen reader its title
bar and its row of buttons were the banner and the footer of the page: in Chromium always, in WebKit for
a dialog rendered outside the page's `<main>`. All three are now plain `<div>`s with the same slots and
classes. Nothing looks different, unless your CSS names the elements. What to check:

- **Selectors into the surface.** `dialog main`, `dialog header button`, `dialog footer button` and
  `getByRole('main')` no longer find anything there. Go by the role and name of the control,
  `getByRole('dialog', { name: 'Edit' }).getByRole('button', { name: 'Save' })`, or put a `data-testid`
  on what you render inside. A `getByRole('main')` or `locator('main')` that was ambiguous while a
  dialog was open finds only the main region of the page now.
- **CSS that names `main`, `header` or `footer`** no longer reaches the surface, neither a global rule nor
  a class such as `[&>main]:p-0` on the panel. Style the `body`, `header` and `footer` slots.
- **A `<header>` or `<footer>` you put into the body yourself** belonged to the `<main>` around it.
  Directly in the body it now counts as the banner or the footer of the page, in Chromium always. Put it
  into a `<section>` or an `<article>`, or make it a `<div>`.
- **The body is a `group`.** While it overflows it is a Tab stop, as before, and has the `title` or your
  `aria-labelledby` as its name. That stop used to be the main region, or, in a Dialog without a title,
  had no role. A test that expects a single `group` in a dialog finds one more; give it a `name`.
- **Firefox takes the body as the description of the surface**, all of it, ahead of an
  `aria-describedby` of your own. Chromium did so before and cuts a long one short. Firefox takes none
  from a `<main>`.

```sh
rg -n "(querySelector|locator|closest|matches|waitForSelector)[^(]*\(['\"\`](.*[ >])?(main|header|footer)\b|ByRole\(['\"](main|banner|contentinfo)" .
rg -n "^\s*([^/*]*[ >(])?(main|header|footer)\)?\s*([.: >][^;]*)?[,{]|\[&[^\]]*[>_](main|header|footer)\b" --glob '*.css' --glob '*.svelte' .
```

## 8.51.0

### The `urbicon` CLI: wrong input is exit 2, and `--tag` filters a query

These calls used to end with exit 0 and an answer to another question. They now print what is
wrong on stderr, exit 2 and write nothing:

- `sync-manifest` when the source tree does not exist or is a file, the default `./src` included.
  It used to replace the pattern index with an empty one. A project without `src` passes `--src`.
- `record-decision --date` with a day that is not in the calendar (`2026-02-30`).
- `context --manifest <path>` when that file cannot be read. Without the flag, a project that has no
  manifest still gets exit 0.
- `--manifest <path>` in the commands that write it (`init`, `sync-manifest`, `record-decision`) when
  the path is a directory or lies in one that does not exist, and in `init` also when it is no `.md`
  file. A missing directory used to be exit 1, and `init` left the setup half done.
- An empty argument or an empty flag value, in every command: `find ""`, `--src ""`,
  `--rationale ""`.
- A flag without a command (`urbicon --bogus`), and anything `help` and `version` do not read.

Three answers changed:

- `find <query> --tag <tag>` lists only components that carry the tag. The tag used to raise their
  score and leave the others in the list.
- `pattern <name> --json` and `guide <slug> --json` print JSON, the text under `content`. The flag was
  ignored and Markdown came out.
- `find` puts the component first that other libraries call by that name (`modal` → Dialog,
  `switch` → Toggle), and its JSON entries can carry `synonyms`.

Search CI jobs, hooks and scripts for `urbicon` and check the ones that pass a variable or rely on
exit 0. The commands that print library knowledge, and `init`, also write one line to stderr when the
installed library is another version than the CLI; stdout and the exit code do not change.

### `urbicon validate` finds more broken classes and Svelte 4 handlers

A run that was green, and the edit hook, can now fail on code the rules used to miss. New errors:

| What                                        | For example                                                                                  | Write instead                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Interpolation inside brackets               | `w-[{pct}%]`, `bg-(--c-{n})`, `data-[state={s}]:p-4`                                         | `class="w-(--w)" style:--w="{pct}%"`                                  |
| … in a colour, an opacity or a fraction     | `bg-red-{n}`, `bg-primary-{n}`, `bg-primary/{o}`, `w-1/{n}`                                  | the whole class per case: `{on ? 'bg-primary' : 'bg-primary-subtle'}` |
| … next to a variant                         | `hover:{cls}`, `{bp}:p-4`                                                                    | `hover:p-4` written out                                               |
| … of the side                               | `p{side}-4`                                                                                  | `{top ? 'pt-4' : 'pb-4'}`                                             |
| … on a utility with a side or a second word | `border-t-{w}`, `rounded-t-{r}`, `inset-x-{n}`, `col-start-{n}`, `drop-shadow-{s}`, `ps-{n}` | the whole class per case                                              |
| Concatenation                               | `'gap-' + n`                                                                                 | the whole class per case                                              |
| `focus:` before anything but a letter       | `focus:!ring-2`, `focus:-m-1`, `focus:2xl:ring-2`, `focus:{cls}`                             | `focus-visible:`                                                      |
| `focus:` as a selector or in a named group  | `[&:focus]:ring-2`, `group-focus/row:ring-2`                                                 | `[&:focus-visible]:`, `group-focus-visible/row:`                      |
| `dark:` before a sign or a digit            | `dark:-mt-2`, `dark:2xl:p-4`, `dark:{cls}`                                                   | nothing: the tokens switch by themselves                              |
| z-index and duration values                 | `z-[-1]`, `z-99999`, `duration-[.2s]`                                                        | `z-[var(--z-modal)]`, `duration-[var(--blocks-duration-fast)]`        |
| Svelte 4 on a library component             | `<Button on:click={save}>`, `<Card><p slot="header">`                                        | `onclick={save}`, `{#snippet header()}…{/snippet}`                    |

An element is also read in full now when an attribute holds a quote or a bracket inside a regex or a
comment, or the same quotes again (`class="p-4 {open ? "z-50" : ""}"`), so an old violation can turn
up there.

Warnings are new for Svelte 4 syntax everywhere else and for an interpolated utility that is a word
too (`from-{side}`, `shadow-{level}`). They fail a run only with `--strict`.

Other findings are gone: an id, a path, a `data-*` attribute, a comparison or an option value that is
spelled like a class is no longer an error. Remove the pragmas you wrote for those; `validate` marks a
pragma that suppresses nothing with "matched nothing (stale?)".

`validate` on a named file it has no reading of (`.mdx`, `.scss`, `.json`) ends with exit 2. It used
to read every file as Svelte, so a stylesheet passed whatever it held. Leave such files out of the
call. A named `.css` file has its `@apply` checked now, which can find an error too.

A pragma, `<!-- urbicon-ignore dynamic-class-interpolation — reason -->`, is right where the finding
is true and wanted, such as a page that shows the broken class, or where your own stylesheet defines
the interpolated names. It is wrong for a class that should have an effect: Tailwind still generates
nothing.

## 8.50.0

### Dialog and Drawer: focus starts on the first control, and Tab is the browser's

This applies to everything built on the two, `ConfirmDialog` and `CommandPalette` included.

**On open, focus goes to the first control in the panel** in every browser, or to the one with
`autofocus`. In Chromium and Safari it used to stop at the panel itself, so typing into a dialog with
one field went nowhere. With a `title`, the first control is the close button. A control that acts on
focus now does so as the dialog opens: one with a Tooltip shows it. If that is not what you want, put
`autofocus` on another control. When the first control is below the visible part of a long text, as it
can be with `hideCloseButton`, focus goes to the scrolling text instead, and the dialog opens at the
top. `autofocus` still goes to its control and scrolls there.

**Tab no longer wraps inside the dialog.** From the last control it goes to the browser's own controls
and from there back into the dialog, as in a plain `<dialog>`. It never reaches the page behind, which
is inert. The wrap skipped whatever its list did not know: `<summary>`, `<iframe>`, media controls,
scrolling text. A test that presses Tab on the last control and expects the first one fails now.

**A body whose text overflows is a Tab stop** (`tabindex="0"`), so the arrow keys, Page Down and End
scroll it. It has a `focus-visible` ring, in the `body` slot or, for a Dialog without title and footer,
in the `content` slot. With `unstyled` the browser draws its own. A body that fits is no
stop.

**Focus returns past an opener that is gone.** A dialog opened from a Popover, or by one that closed in
the same step, used to leave focus on `<body>`. It now goes to the trigger of that Popover, or to the
opener of the first dialog. If you put focus back yourself in `onClosed`, that still wins, and you may
not need it any more. You do where nothing is behind the opener: after a dialog that deletes the row its
button was in, focus is on `<body>` as before.

**An Escape that an input method uses, to close its list of candidates, no longer closes the Dialog or
Drawer**, nor a Popover or the mobile Sidebar.

```sh
rg -n "autofocus|onClosed|hideCloseButton" --glob '*.svelte' .
rg -n "press\(['\"](Shift\+)?Tab|keyboard\(['\"]\{(Shift>\}\{)?Tab" .
```

### Toaster: toasts move into an open Dialog or Drawer

While one is open the page is inert, so a toast raised from it could not be clicked and no screen
reader read it out. The `<Toaster>` now moves its region into the topmost open Dialog or Drawer and
back when that closes. Position, timers, the pause on hover and focus carry over. Four things to
check:

- **The region is no longer always where you rendered it.** It sits in a `<div>` with
  `display: contents`, and while a dialog is open it is a child of that `<dialog>`. A CSS rule or a test
  that reaches it through its parent has to go by the region itself. What you style with `class`,
  `slotClasses` or a preset is not affected, a CSS variable set on an ancestor of the Toaster is: set
  it on `:root`.
- **A toast that has been announced loses `role="alert"` when it moves**, or it would be announced
  again. A test that looks for the alert after a dialog has opened or closed should look for the text.
- **Events of a toast bubble through the dialog it is in.** `onclick` and `onkeydown` on the Dialog
  see them too.
- **On a phone, a toast at the bottom covers the buttons in the dialog's footer** until it goes. The
  default `placement` is `bottom-right`; `top-left` and `top-center` keep them free. `top-right` does
  too, but covers the close button of a Drawer on the right.

A `<dialog>` you open yourself with `showModal()` does not take the toasts in.

```sh
rg -n "<Toaster|data-toast-id|getByRole\(['\"]alert" .
```

### Tooltip: the description is on the control, and Escape closes it from anywhere

**`aria-describedby` is now on the first control inside the Tooltip**, where a screen reader looks for
it, and on the wrapper only when there is no control. It is there all the time, not just while the
tooltip shows, and is added to an `aria-describedby` you have set. A `label` that only repeats the
control's `aria-label` or text is shown but not added. A Tooltip still gives no name: an icon-only
button without an `aria-label` stays unnamed.

**Escape closes a shown tooltip wherever focus is.** The key arrives at your own handlers with
`defaultPrevented` set, and a Dialog, Drawer or Popover around the tooltip closes on the second press. An
open listbox or Menu closes with the first.

A tooltip also stays open while the pointer is on its panel, and covers what lies under it for that
long. Clicks go through the panel, as before. If one covers a control people reach for next, give it
another `placement`.

```sh
rg -nU "<Tooltip[^>]*>" --glob '*.svelte' .
```

### Popover: an outside click leaves focus where it landed

A click into a field closes the Popover and keeps the field focused. Focus used to jump back to the
trigger and scroll the page there. It still goes back to the trigger after Escape. After a click on
something that takes no focus it does too, now without scrolling, unless `closeOnEscape` or `autoTrigger`
is `false`: then it stays on the page, as before.

`onEscape` and `onClickOutside` each report their own dismiss now. An Escape that had closed a layer
inside the Popover used to turn the next outside click into an `onEscape`. If you worked around that by
doing the same in both, you can stop.

```sh
rg -n "onEscape|onClickOutside" --glob '*.svelte' .
```

### Sidebar: Escape closes an open Popover inside it first

On a phone, one press used to close the Sidebar and leave the Popover open over the page. It takes two
now, one for each.

### Select: a `customTrigger` opens the list by itself

The list used to open from a `customTrigger` by key only, so a mouse or a finger needed a click
handler of yours. The first visible control in the snippet is now the trigger: a click, a tap and the
keys of the default trigger open and close the list.

- **Draw the trigger ahead of any other control.** With chips in front of an "Add" button, the "×" of
  the first chip becomes the trigger, and "Add" opens nothing. Controls after the trigger keep their
  own click.
- **An `onclick` that toggles a bound `open` still works** and can go. The Select sees that `open`
  changed during the click and leaves it at that. A handler that changes `open` later, after an
  `await` or in a timer, now closes what the click has just opened, and the click undoes a toggle on
  `pointerdown` or `mousedown`: remove both kinds.
- **The control is a `role="combobox"`**, with `aria-expanded`, `aria-controls`,
  `aria-activedescendant` and the field's error and helper text. Your own `id` and `aria-describedby`
  stay, and so does an `aria-label`, which names the control unless the Select has a `label`. Tests
  that look for it with `getByRole('button', …)` no longer find it: use `'combobox'`.
- `aria-pressed` is taken off the control, since a combobox has no such state. `<Button active>` sets
  it; its look does not change.
- Without a control in the snippet, the element around it becomes one: it takes the focus and opens
  the list.

The three menus of the table's filter bar (sorting, grouping, column visibility) are such triggers, so
tests that click those need the new role too.

```sh
rg -n "customTrigger\b" .
rg -n "ByRole\(\s*[\"']button[\"']" .
```

### Select: letters move to an option, and open the list

A letter typed on a focused Select now goes to the first option that starts with it, as in a native
`<select>`, and opens a closed list if there is such an option. It selects nothing. While you go on
typing, a space belongs to the text; after a second without a letter it selects again. The Select
keeps these keys to itself, so a single-letter shortcut of the page no longer runs while a Select has
the focus, if it checks `event.defaultPrevented`; one that does not check now runs as well as the
Select.

### Combobox: Tab leaves the field, and `focus()` does not open it

- **Tab closes the list and goes to the next field.** It used to stop on every option on the way. The
  highlighted option is not selected, and with `multiple` the search text is dropped, as it is after a
  click elsewhere.
- **Focus from code no longer opens the list**: `focus()`, `autofocus`, and the focus a closing dialog
  gives back. A click and Tab still do. Where the list should open with the field, set `open` too. With
  `queryFn`, the first request goes out when the list opens, so it moves with it.
- **In tests, open the list with a click**, not with `input.focus()`.
- **The loading and the no-results text are in the document twice**: in the list, hidden from
  assistive technology, and in a `role="status"` region that is always there. Tests that find the text
  with `getByText` now match two elements: use `getByRole('status')`, and check its text rather than
  whether it exists.

```sh
rg -n "<Combobox" .
rg -n "autofocus|\.focus\(\)" .
rg -n "ByText\([^)]*(No results|Loading)" .
```

### Select, Combobox, CommandPalette: presses in the list, and a pointer at rest

- **A press in the list sends no `mousedown` and no `mouseup`**, not even to a listener on the
  `document`, unless it is on a text field of yours. Nor does a press on a Select trigger that has the
  focus. An `onmousedown` in your `customItem` or `customOption` no longer runs: use `onpointerdown` or
  `onclick`.
- **`draggable="true"` in an option no longer starts a drag.** Chromium used to start one.
- **The highlight follows the pointer only when it moves**, no longer when the list opens or scrolls
  under it. A test that dispatches `mouseenter` on a row needs `mousemove`; `user.hover()` works as
  before. The row of a Select has no `hover:` background any more, so one you gave its own through
  `slotClasses.option` needs a `hover:` of yours.

```sh
rg -n "onmousedown|draggable=" .
rg -n "mouseEnter\(|['\"]mouse(enter|down|up)['\"]" .
```

### CommandPalette: `customItem` counts the rows as shown

The arrow keys follow the order on screen, where a category collects its items from wherever they
stand in `items`. The `index` your `customItem` snippet receives counts the same way. It differs from
before only when the items of one category do not stand next to each other in `items`.

```sh
rg -nU "#snippet customItem\([^)]*,[^)]*,\s*\w+" .
```

### Menu: the arrow keys reach the header and the footer

**Buttons, links and fields in `customHeader` and `customFooter` are part of the arrow order**, before the
first item and after the last. No key reached them before. ArrowDown on the last item goes to the footer
now and not back to the first item; Home and End go to the first and last control of the whole panel. A
menu still opens on its first item, Tab still closes it, and a press on such a control does not close it.

- **A text field in the header can be typed in**: Home, End, the arrows left and right and the keys of an
  input method are its own. With `autofocus` the menu opens on it. Handlers that kept the menu away from
  those keys can go.
- **ArrowRight, Enter and Space on a row with a submenu open it and move into it.** The focus used to stay
  on the row, and a second ArrowRight closed the submenu. ArrowLeft and Escape inside close the submenu
  and go back to its row, so Escape takes two presses to close the menu from there.
- **`role="menu"` is on the element around the items**, the `items` slot, and no longer on the panel.
  Header and footer are outside it: `within(getByRole('menu'))` does not find them, and a CSS rule or a
  `closest('[role="menu"]')` for the whole panel needs `[data-menu-panel]`.
- **The menu has the name of its trigger, and no `role="dialog"` is around it.** Find an open menu with
  `getByRole('menu', { name })`. An `aria-label` on the Menu names the menu and the default trigger; it
  used to sit on the `<div>` around both and name neither. A context menu needs one.
- The exported type `MenuContext` has `focusInto`, `focusOutOf`, `submenuRemoved` and `takesKey` in place
  of `focusNextItem`, `focusPrevItem`, `focusFirstItem` and `focusLastItem`.

```sh
rg -n "customHeader|customFooter|contextTrigger" --glob '*.svelte' .
rg -n "ByRole\(['\"](menu|dialog)|role=\\?['\"]?menu\\?['\"]?\]|['\"]Arrow(Right|Left)['\"]" .
```

### Popover: the panel reads as its trigger

A Popover without an `aria-label` or `aria-labelledby` was an unnamed dialog. It has the name of its
trigger now, and `getByLabelText` with that name finds the panel as well. An external `triggerElement`
without an `id` is given one, and keeps it. With a `role` of your own nothing changes. The
calendar of `DatePicker` and `DateRangePicker` is called "Open calendar", as the button that opens it.

```sh
rg -nU "<Popover[^>]*>" --glob '*.svelte' .
```

### Pagination and Stepper: the button that was pressed keeps the focus

- **Pagination:** going to the first or last page, or to any page with `loading`, used to disable or remove
  the button under the focus, and the next Tab started at the top of the page. That button is now
  `aria-disabled` instead of `disabled` for as long as it has the focus, and does nothing. "First" and
  "Last" stay after a press, disabled, until the page changes again.
- **Stepper:** the step you press stays a focusable `role="button"` with `aria-disabled` until the focus
  moves on.
- A test that presses such a button and then expects `toBeDisabled()` or its absence has to move the focus
  first, or check `aria-disabled`. With `unstyled`, or a `class` that styles `disabled:`, add the same
  under `aria-disabled:`.
- A `renderItem` that draws its own `<button {disabled}>` loses the focus as before. `PaginationItem` in its
  place does not.

```sh
rg -n "<Pagination|<Stepper|renderItem" --glob '*.svelte' .
rg -n "toBeDisabled\(" .
```

### Combobox and Select: `autofocus` works

It used to land on the element around the field and do nothing. Now it focuses the input or the trigger as
the field mounts, and in a Dialog or Drawer as that opens. The list stays closed. An `autofocus` that has
been there without effect takes the focus from the first control, or from another field on the page that
has one.

```sh
rg -nU "<(Combobox|Select)\b(=>|[^>])*?\sautofocus" --glob '*.svelte' .
```

### Tab, SegmentGroup, SplitPane: arrows follow the document, and only the primary button drags

- **Tab and SegmentGroup:** after an item is inserted between two others or the items are reordered, the
  arrow keys, Home and End go by the order on screen. They used to go by the order in which the items
  were mounted.
- **SplitPane:** a press of the right or middle button on the divider no longer drags it. A test that
  dispatches a bare `Event('pointerdown')` needs `button: 0`.

### Eight props that did nothing are out of the types

The types of five components accepted props the component never read. A value there changed nothing but
an attribute in the markup, and now the type checker reports it. Remove the prop:

- `Accordion`: `expanded`. Which items are open is `value`, or `defaultValue`.
- `Stepper`: `optionalNote`. A step draws its note when it has `optional`.
- `Calendar`: `stacksOnNarrow`, `navPlacement` and `showToday`. The Today button is a prop of
  `CalendarHeader`, which you render yourself in the `header` snippet.
- `CompositionBar`: `fill` and `dimmed`. The colour comes from the `intent` or the `color` of an item.
- `Button`: `buttonGroupConnected`. The `ButtonGroup` around it sets that, with `connected`.

`svelte-check` reports every tag that has one of them, one prop per tag and run. It does not see a prop
that arrives in a spread object. The search below works without a type check; it misses a tag with a bare
`>` in an expression before the prop.

```sh
rg -nU "<(Accordion|Stepper|Calendar|CompositionBar|Button)\b(=>|[^>])*?\s\{?(expanded|optionalNote|stacksOnNarrow|navPlacement|showToday|fill|dimmed|buttonGroupConnected)\b" .
```

### Calendar, ChatMessageList, JourneyTimeline: entries that share an `id` are all shown

All three used to throw `each_key_duplicate` when two events, messages or nodes had one `id`, as merged
feeds can. Now every entry is shown and stands for itself: click, drag, resize, keys and focus reach the
one that was used. Of the lists that 8.49.0 left needing unique ones, only the options of `Combobox`
still do. With repeated ids there is this to know:

- **Calendar: find the event a callback passes by a key of your own**, not by `id`, which finds the
  others too. Put the key in `meta`. An occurrence of a recurring event is a copy whose `id` ends in its
  date, so `e === event` does not find the series, but the copy keeps the `meta`:

  ```ts
  let nextKey = 0;
  const withKey = (e: CalendarEvent) => ({ ...e, meta: { ...e.meta, key: nextKey++ } });

  const events = merged.map(withKey); // an event you add later goes through it too
  // in onEventClick, onEventMove and onEventResize
  events.find((e) => e.meta?.key === event.meta?.key);
  ```

- **ChatMessageList** passes the message itself to `onRetry` and `onRegenerate`: `m === message`.
- **JourneyTimeline names a node by `id` only.** `onFocusChange` does not say which one of several was
  opened, and `focusId` stands for the one last opened by hand, else for the first.
- **All three warn in development** and name the ids.

With unique ids, Calendar and ChatMessageList behave as before. JourneyTimeline changes in three points:

- Opening a node whose `id` contains a quote or a backslash keeps its header in place, and a quote no
  longer raises an error.
- A timeline inside the detail of another one keeps its arrow keys.
- The arrow keys start from the header that has the focus. They used to start from the one last used,
  which is another one after a `focus()` from your code.

The exported type `MultiDayBarSegment` has the `event` itself in place of its `eventId`.

```sh
rg -n "MultiDayBarSegment|onEventMove|onEventResize" .
```

## 8.49.0

### Calendar: a recurring event falls on the same days in every view

Which occurrences you saw used to depend on the view: a weekend series lost its Sunday in the week
view, and a monthly event starting on the 31st moved to the 3rd and stayed there. Every occurrence
is now computed from the start of the series. Four readings of a rule change with it, and nothing
reports the first three:

- **Weeks run from Monday to Sunday** (the RFC 5545 default), whatever `weekStartsOn` is. This shows
  in a `weekly` rule with an `interval` of 2 or more, in two cases. With a Sunday in `byDay`, every
  second week with `byDay: [6, 0]` is now every other weekend, where the Sunday used to come six days
  before the Saturday. With a `start` on a Sunday, the whole series moves: `byDay: [1]` with
  `interval: 2` from Sunday 1 March 2026 takes place on 9 and 23 March, and used to on 2, 16 and 30
  March.
- **A day that a month does not have is skipped.** A `monthly` event on the 31st takes place in seven
  months, a `yearly` one on 29 February in leap years. Both used to move to the start of the next
  month. For the last day of every month, list the dates as events of their own.
- **No occurrence is earlier than `start`.** A `monthly` rule with `byMonthDay` used to show the days
  of the first month that lie before `start` as well, and counted them. `byMonthDay: [1, 15]` with
  `count: 4` from 20 January now runs from 1 February to 15 March, and used to run from 1 January to
  15 February.
- **`7` in `byDay` is Sunday** in a `daily` rule too, where it used to name no day. In a `weekly` rule
  it already came out as the Sunday; one that starts on a Sunday now has that day as well. Write `0`:
  `7` warns in development. Any other number outside 0 to 6 names no day and warns; in a `weekly`
  rule, `-1` used to come out as the Saturday and `8` as the Monday.

Rules often live in a database or come from an API. Look there for the same four things.

```sh
rg -nU "frequency[\"']?\s*:\s*[\"'](weekly|monthly|yearly)" .
rg -nU "byMonthDay[\"']?\s*:\s*\[" .
rg -nU "byDay[\"']?\s*:\s*\[[^\]]*\b7\b" .
```

### Calendar: a timed event that ends at 00:00 ends with the day before

An event with `allDay: false` from 20:00 to 00:00 used to appear on the next day as well, as "Day 2 of
2" and as a bar in the month. It now takes one day, and its row reads "20:00 – 0:00". If you wrote
`end` as 00:00 of the last day and meant to include that day, make the event all-day or end it at
00:00 of the day after. An all-day event still includes the day its `end` falls on.

An `end` that is not after `start` now counts as no `end`. Such an event was missing from the hour
grid, and from every view when the `end` was on an earlier day; it is now shown on its start day. An
`end` before `start` warns in development; for an all-day event, only one on an earlier day does.

The first pattern finds timed events, the second an `end` written out as midnight. Stored events need
the same look.

```sh
rg -nU "allDay[\"']?\s*:\s*false" .
rg -nU "\bend[\"']?\s*:\s*(new Date\(\s*)?([\"'][^\"']*[T ]00:00|\d+,\s*\d+,\s*\d+\s*(,\s*0\s*)*\))" .
```

### Calendar: moving and resizing keep the clock

- An event keeps its clock times when it recurs or is dropped on another day: a 22:00–06:00 shift
  ends at 06:00 in the night of a clock change, where it used to end at 05:00 or 07:00. `newEnd` in
  `onEventMove` is then an hour more or less away from `newStart` than before.
- `onEventMove` for a timed event without `end`, dragged from the hour grid, passes `newEnd` equal to
  `newStart`, as the list views already did. It used to be one hour later. A handler that stores
  `newEnd` no longer gives such an event a length.
- `onEventResize` on the second day of an overnight event passes the time on that day. It used to
  shorten the event to 15 minutes on its first day.

```sh
rg -n "onEventMove|onEventResize" .
```

### Calendar: `CalendarTimeEvent` needs `date`, `CalendarContext` has no `events`

Pass `date`, the day of the column you draw the block in, when you render `CalendarTimeEvent`
yourself. The exported `CalendarContext` type offers `getEventsBetween(start, end)` in place of
`events`. Both are reported by the type checker.

### `@urbicon-ui/blocks/date`: days without a midnight, and an end at midnight

Where the clock moves at midnight (Chile, Egypt, Lebanon), one day a year starts at 01:00.
`eachDayOfRange`, `getMonthGrid` and `getWeekDates` carried that hour on to every day after it, and
`eachDayOfRange` lost its last day. Each day now starts at its own first moment. The same fix reaches
the columns of `ResourceTimeline`.

`formatTimeRange(start, end)` now prints an `end` at the midnight that closes the day of `start`
("8:00 PM – 12:00 AM"). It used to leave it out, like any other `end` on another day.

### Lists render data in which an id or a value repeats

`Select`, `Slider`, `Calendar`, `ResourceTimeline` and `Sankey` used to throw `each_key_duplicate`
when two options, marks, categories, resources, items or nodes shared their `value` or `id`. Now every
one of them renders. Where something refers to a repeated one, this is what it means:

- `Select`: options with one `value` are one choice. They are selected together, and the trigger shows
  the label of the first.
- `ResourceTimeline`: each lane of a repeated resource `id` shows all items of that id, and
  `onItemClick` gets the resource of the lane the user is on. A group listed twice counts once.
- `Sankey`: links attach to the first node with the `id`, and the other one stands without any.

All three warn in development and name the values. `Select` does so only when the labels differ, which
can also reach a list that rendered before: two groups offering one `value` under two labels.

`LineChart` threw the same error for values that differ only by rounding noise, such as `0.3` and
`0.1 + 0.2`. It now draws them as a flat line.

These still need unique ones: the `events` of `Calendar`, the `messages` of `ChatMessageList`, the
`items` of `JourneyTimeline`, and the options of `Combobox`, across all `groups` and in what `queryFn`
returns.

Your code needs no change.

### StreamingMarkdown: markup nests up to 32 levels

Lists, quotes, links and emphasis now nest up to 32 levels, counted together. Whatever nests deeper
is shown as its source text with its markers, so nothing is left out; only the indentation of that
text does not show. A Markdown message renders whatever its depth, on the server too, and the time one parse takes grows linearly with its length.
`parseMarkdown` and `createIncrementalParser` stop at the same level; their node kinds are the ones
you know. The limit is fixed.

Your code needs no change, and there is nothing to grep for: only the text of messages reads
differently. Four more readings change with it:

- A heading may contain U+2028 or U+2029. Such a line used to be a paragraph with its `#` in it.
- A link target in angle brackets with a second `<` in it is text: `[a](</b<c>)`. Parentheses in a
  target nest up to 32 deep.
- Emphasis goes on behind two spans that close at once: in `**a ***b*** c**`, the `c` is bold.
- `A2uiStreamSplitter` reads the first and the last line of a code fence by the same rules as
  StreamingMarkdown. A first line that holds U+2028, U+2029 or a lone carriage return opens a code
  block, and an `a2ui` fence quoted inside it stays text. Any whitespace may stand around the `a2ui`
  tag and behind the closing marker, a no-break space for example. Such lines used to be text.

## 8.48.0

### DatePicker and DateRangePicker: text that is no date no longer submits the old one

Typed text the picker refuses, because it cannot be read or lies outside the allowed dates, used to
leave the form submitting the date from before while the field showed the new text. Now the text
field is invalid (`setCustomValidity`, with the message shown under it), so the browser holds the
submit back. The hidden input posts `""`, both of them for a range, which is what a form with
`novalidate` and a `new FormData(form)` get, and a remote form `field` is set to `""` as well. That
is how a native date input treats text it cannot read. `value` keeps the last date taken, and
`onValueChange` does not fire. It fires once, without another edit, when `minDate`, `maxDate` or
`isDateDisabled` changes to allow the typed date: the picker takes it then. A picker in a collapsed
section holds the submit back as well, and the browser shows no message for a field it cannot focus.
Check the handler behind a `novalidate` form: a required date can now arrive empty where it used to
arrive stale.

```sh
rg -ni 'novalidate' src
```

### DatePicker and DateRangePicker: Gregorian years in every locale

The pickers now write the Gregorian calendar whatever the locale's own is, in the field and in the
calendar below it: `th` shows 2026 where it showed 2569, `fa` and `ar-SA` show Gregorian months. The
picker never could read the other calendars back, so leaving the field under these locales moved the
date by centuries or reported an error. A `calendar` in `displayFormat` or a `-u-ca-` in `locale` has
no effect any more.

Leaving the field without typing no longer changes `value` or fires `onValueChange`, and typing or
picking the day `value` already falls on keeps its time of day. Enter in the field commits typed text
with the calendar open too, where it only closed the calendar before, and a year of three digits or
before 1000 no longer counts as a date.

### Combobox: `query` no longer follows a `value` set from code

The field now shows the label of the selected value whoever set it, and shows nothing once the value
is cleared. Before, it copied the label into `query` once and then went stale. What changes for a
consumer of `query`:

- `bind:query` no longer receives the label when code sets `value`, including the value the Combobox
  mounts with. It still receives what the user types, the label of a picked option and `''` on a
  clear, and it takes the field's text when the user focuses the field.
- A `query` written while a value is selected no longer covers that value's label. Without a value it
  shows as before.
- Emptying the field, or typing over a value of `0`, `false` or `''`, now sets `value` to `null` and
  fires `onValueChange(null)`.

To read the selected label, look it up in your options by `value`.

```sh
rg -nU '<Combobox\b(?:=>| >=? |[^>])*?(bind:query|\bquery=|\{query\}|\{\.\.\.)' src
```

## 8.47.0

### CurrencyInput, NumberInput, Checkbox and Toggle keep their value through a form reset

A form reset used to empty CurrencyInput and NumberInput and to uncheck Checkbox and Toggle. They
now keep their value, as Select, Combobox and the date pickers already did in 8.46.0. PinInput,
TimeInput, Slider and RadioGroup follow the same rule. This covers the reset SvelteKit runs after a
successful remote form submit, so an edit form keeps showing what it saved. It also covers a reset
button, which no longer clears these blocks, and nothing reports the change. To clear one on
reset, write its `value` (`checked` for Checkbox and Toggle) from the form's `onreset`:

```svelte
<form onreset={() => ((amount = null), (subscribe = false))}>
  <CurrencyInput label="Amount" bind:value={amount} />
  <Checkbox label="Subscribe" bind:checked={subscribe} />
  <button type="reset">Clear</button>
</form>
```

Grep for `type="reset"`, `.reset()` and `onreset` in forms that hold these blocks, and for forms
that spread a remote form (`<form {...createOrder}>`): SvelteKit resets those after every
successful submit, so a create form no longer clears these blocks for the next entry. FileUpload
still empties with a reset.

## 8.46.0

### Objects the library hands out change by assignment, not in place

The library no longer holds objects and arrays in a deep `$state`, because Svelte 6 makes `$state`
shallow and these packages ship uncompiled. Editing one it hands out in place no longer
re-renders anything, and nothing reports it. Before, the state proxy picked such an edit up.
Assign a new value instead of mutating:

```ts
prefs.value.push(item); // re-rendered before (but was never saved); now does neither
prefs.value = [...prefs.value, item];
```

This affects `createPersistentState(…).value`, `toaster.toasts` and `GuideController.activeTour`.
A toast is added through `toaster.add()`. TypeScript does not catch an in-place edit, so grep
for `createPersistentState`, `toaster.toasts` and `activeTour`, and check every write through
them. The stored value is now the object you assigned, not a proxy of it, so
`prefs.value === assigned` holds. Where nothing is stored, and after `reset()`, `prefs.value` is a
copy of `defaultValue` made through `serialize`/`deserialize`, so the default has to round-trip the
way a stored value always had to: with the default `JSON.stringify`/`JSON.parse`, a `Date` default
comes back as a string and a `Set` as `{}`.

## 8.41.0

### A2UI: `a2uiErrorMessage` names each surface once

The error turn groups the issues by surface instead of repeating `surfaceId` on every issue:

```text
[ui-error] [{"surfaceId":"booking","issues":[{"severity":"error","code":"MISSING_ROOT","message":"…"}]}]
```

Issues that name no surface share one group without `surfaceId`: those about the payload or an
envelope as a whole, such as a wrong `version` or a missing `surfaceId`, and those that carry a
`functionCallId`. A payload with a long `surfaceId` and many bad components used to come back to the
agent as a message many times its own size. The prompt is unchanged: it describes the issues
as JSON, not their shape. What breaks is code that reads the turn back as an array of issues, such
as a test that pins it or a log parser: grep for `a2uiErrorMessage` and `[ui-error]`.

## 8.40.0

### A2UI: the engine speaks protocol 1.0, and only 1.0

`A2UIView`, the validator and the prompt moved from A2UI v0.9.1 to
[1.0](https://a2ui.org/specification/v1.0-a2ui/). The wire format changed, so a payload, a stored
transcript or a hand-written prompt from before is rejected rather than half-read. What an agent
writes comes from `a2uiSystemPrompt()` and `a2uiFencedTransportSection()`: regenerate the prompt and
a model writes 1.0.

**On the wire**

| v0.9.1                                              | 1.0                                                                                                               | What reports a leftover                                                                                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `"version": "v0.9.1"`                               | `"version": "1.0"`                                                                                                | `INVALID_VERSION`; the envelope applies nothing                                                                                                                                                  |
| `{ "path": "/x" }`                                  | `{ "@path": "/x" }`                                                                                               | `TYPE_MISMATCH` on the prop, naming the 1.0 form — the object is a literal now; in an action's `context`, where a literal is legal, a `TYPE_MISMATCH` warning, and the object is sent as written |
| `{ "call": "not", "args": … }`                      | `{ "@call": "not", "args": … }`                                                                                   | the same                                                                                                                                                                                         |
| `"returnType"` on a call                            | gone                                                                                                              | `UNKNOWN_PROP`; a gate holds its failsafe                                                                                                                                                        |
| `"accessibility"`, `"checks"` on a component        | `"@accessibility"`, `"@checks"`                                                                                   | `UNKNOWN_PROP`, naming the 1.0 key; a bare `checks` on a gated control holds the gate at its failsafe                                                                                            |
| `updateDataModel` without `value` deletes           | `"value": null` deletes; `value` is required                                                                      | `MISSING_FIELD`; nothing is deleted                                                                                                                                                              |
| `createSurface.theme` (ignored with a warning)      | gone                                                                                                              | `UNKNOWN_PROP` error                                                                                                                                                                             |
| any `catalogId`, an unknown one falls back to Basic | a configured id, or the component's own `"@catalogId"`; nothing falls back                                        | `UNKNOWN_CATALOG` error, and the components render as fault chips                                                                                                                                |
| component ids of any shape                          | identifiers: letters, digits and `_`, no hyphen, no leading digit                                                 | `INVALID_ID` error; the component still renders                                                                                                                                                  |
| `TextField.validationRegexp`, `Text` `h1`–`h5`      | gone from the Basic catalog; a heading is Markdown in a body `Text` (`"## Title"`), `TextField.value` is required | `UNKNOWN_PROP` / `UNKNOWN_ENUM`, `MISSING_FIELD`                                                                                                                                                 |

The `template` form of `children` (`{ "componentId", "path" }`) and the `path` of `updateDataModel`
keep their unprefixed `path`.

**Behaviour that changed without a new spelling**

- **A boolean is read as A2UI 1.0 coerces one**, wherever the engine reads one: a logic operand, a
  `@checks` condition, a bound `disabled`, a bound `CheckBox`/`Checkbox`/`Toggle` value. `"true"`
  (any case), a number other than 0 and `{ "valid": true }` count as true. Before, a logic operand
  took only the boolean `true`, and a bound `disabled` took JavaScript truthiness: a model value of
  `"yes"` or `"false"` disabled the button and no longer does; `1` in a `not(…)` gate now counts.
- **A `@checks` rule takes a binding or a call as its `condition`**, not a literal, and its
  `message` is optional.
- **A surface may mix catalogs**, and the Basic catalog is no fallback. A view without
  `catalogs={[urbiconA2uiCatalog]}` rendered a surface created with the Urbicon id through Basic;
  it now reports `UNKNOWN_CATALOG`.
- **`a2uiSurfaceRequirementsSection()` pins the catalogId of every surface it lists**, not only
  where Basic cannot hold the entries.

**API**

- **Renamed:** `A2UI_SUPPORTED_VERSIONS` (a list) is `A2UI_PROTOCOL_VERSION` (`'1.0'`).
  `A2UI_CATALOG_ID` is now `'urbicon-ui/a2ui-basic-subset/v1'`; `URBICON_A2UI_CATALOG_ID` is
  unchanged.
- **Removed:** `A2UI_ISSUE_CODES.SURFACE_PROP_IGNORED`. From `A2uiCatalogSpec`: `ignoredProps`. From
  `A2uiPropKind`: `'accessibility'` — `@accessibility` belongs to the protocol, so a custom catalog
  no longer declares it per component; delete the entry from your registry's props.
- **Changed shape:** `A2uiSurfaceState.catalog` and the new `A2uiComponentInstance.catalog` are
  `A2uiCatalogSpec | undefined`; a component's accessibility is
  `instance.props.get('@accessibility')`.
- **New:** `A2uiActionEvent.userMessage`; `A2uiValidationIssue.functionCallId`; the issue codes
  `INVALID_ID`, `INVALID_RESERVED_KEY`, `INVALID_FUNCTION_CALL`, `INDEX_OUTSIDE_TEMPLATE`;
  `A2UI_UPSTREAM_BASIC_CATALOG_ID`.
- **Changed meaning:** `MAX_DEPTH` also reports a data-model write that would nest the model deeper
  than 64 levels; that write is not applied.

A2UI 1.0's function-call messages (`callRendererFunction`, `agentFunctionResponse`) are recognised
and refused; [A2UI.md § What of A2UI 1.0 the engine speaks](A2UI.md#what-of-a2ui-10-the-engine-speaks)
has the whole table.

These find what a codebase still writes the old way — payload fixtures, a prompt of your own, a
custom catalog:

```sh
rg -n 'v0\.9' src
rg -n 'A2UI_SUPPORTED_VERSIONS|SURFACE_PROP_IGNORED|ignoredProps' src
```

### A2UI: writes, bindings and context literals are held to the data model's limits

Every write into a surface's data model takes one path: `updateDataModel`, an inline
`createSurface.dataModel` and what the user types into a bound field. What a payload could do
before and is now refused:

- **A write path RFC 6901 does not define is a `POINTER_ERROR`**, and nothing is written: one that
  is neither `""` nor starts with `/` (it was read as relative to the root), and one with a `~` not
  followed by `0` or `1` (it was kept as written). A binding with such a `~` is a `POINTER_ERROR` as
  well and resolves to nothing, where it read the key as written: the key `price~USD` is
  addressed as `/price~0USD`, not `/price~USD`. A tool handler that rejects a payload on its errors
  now rejects one that holds such a binding.
- **A list template's `path` is refused as a binding is**: one with such a `~`, a `__proto__`
  segment or more than 64 segments is an error at `…/children/path`, and the list renders no items.
  It rendered the items of the key as written, or nothing without an issue.
- **So is a list item added above index 10000**, by index or by `-`: `/items/50000000` made a list
  of fifty million, from a message or a bound field alike. Up to index 10000 an index past the end
  is written as before, the gap left as holes, so a field bound to `/guests/1/name` takes the user's
  typing before any guest exists; an item a longer list already holds is written at any index.
- **And a surface's writes pad at most 10000 list slots in all.** Every slot a write leaves as a
  hole counts, filled later or not, from a message or a user's edit, from `createSurface` on; a
  write that would pass the total is a `POINTER_ERROR`. One short `updateDataModel` per list of `/<key>/10000` added another 10000 holes
  each, and an action with `sendDataModel` serialised every one as `null`. The total is the new
  `A2uiSurfaceState.paddedSlots`.
- **So is a write through a string, number or boolean**, at any level, the root included:
  `/user/name/first` onto `{ "user": { "name": "Alice" } }` replaced `"Alice"` with an object, from a
  message or one keystroke in a bound field, and `/a` onto a model replaced with `1` made it
  `{ "a": … }`. A `null` or missing value is still replaced by the container the path needs.
- **Empty pointer segments collapse**, in every path and binding, as upstream's conformance suite
  defines: `/foo/` addresses `/foo` and `//a///b//` addresses `/a/b`, where RFC 6901 reads an empty
  segment as the key `""`, which no pointer addresses any more. A surface schema and
  `surfaceRequirements` compare pointers the same way.
- **A user's edit is held to the 64 levels a message is.** A bound field whose pointer would nest
  the model deeper writes nothing; before, one keystroke could nest it as deep as the pointer was
  long.
- **An input is disabled for any reason a user's edit at the pointer of its binding would be
  refused**: the pointer is refused on its own; it runs through a string, number or boolean, the
  root included; it has a segment into a list that is no index; it adds a list item above index
  10000; it would pass the padding total; it has no segments; or what the input writes would nest
  the model past 64 levels, as the list a `ChoicePicker` or `Select` writes does at a pointer of 64
  segments. Every reason but the first is an issue on the component — `MAX_DEPTH` for the depth,
  `POINTER_ERROR` for the rest — from `onValidationError` and `validateA2uiPayload` alike,
  recomputed from the data model, so the `updateDataModel` that makes room clears it. Before, a
  field bound to `/user/name/first` over `"Alice"` showed the user's typing, stored none of it and
  reported nothing. The dispatchers write through a `value` whose spec declares the new
  `A2uiPropSpec.twoWay`, and read the lock from the new `A2uiRenderContext.refusesWrite(node)`. A
  custom catalog's input is checked and reported only where its `value` declares `twoWay`; its
  dispatcher locks it by reading `context.refusesWrite(node)`, and writes through `context.write`
  whatever it declares.
- **A user's edit never replaces the whole data model.** A field bound to a pointer of no segments —
  `""` or `"/"` outside a list template, `"//"`, an absolute `"/"` inside one — is disabled and a
  `POINTER_ERROR` until the agent binds it to another. A field bound to `""` was unbound before: it
  kept the user's typing as text of its own, which no action sent. Inside a template `""` is still
  the item and takes the edit, and a message's `updateDataModel` or inline `createSurface.dataModel`
  still replaces the root.
- **A template item's scope is spelled from the pointer the template's `path` addresses**, its empty
  segments collapsed: `//l` scopes its items `/l/0`, `/l/1`, where they were `//l/0`, `//l/1`. It
  shows in `A2uiRenderNode.scopePrefix`, which a custom dispatcher reads, and in the issue messages
  that name a scope.
- **A binding of more than 64 segments is a `MAX_DEPTH` error** and resolves to nothing; on a gate it
  holds the failsafe. In a list template the item's scope counts: `collectGraphIssues` reports a
  relative binding the scope takes past the limit, and a nested template's relative `path`, which
  lists no items.
- **An action context literal nested deeper than 64 levels is a `MAX_DEPTH` error** and drops the
  action, so a Basic `Button` renders a fault chip.
- **`CYCLE` is reported once per edge**, and a cycle's back-reference spends the node budget as a
  rendered node does, in `collectGraphIssues` and in the render tree alike: a fan-out of
  self-references ends at `MAX_NODES` instead of reporting each one. The back-reference that spends
  the last of the budget is still reported as a `CYCLE`.
- **`updateDataModel` reports a fault of its path at `…/updateDataModel/path`**; a path of more than
  64 segments was reported at `…/value`, and every other fault of a path — `01` or `foo` on a list,
  a `__proto__` segment — carried the pointer itself as its `path` (`"/items/01"`).
- **An issue message quotes at most the first 64 characters of a string from the payload**, cut
  with `…`: an id, a key, a pointer, a template item's scope. Before, a message repeated it whole,
  once per issue. The view compares the issue list field by field before it calls
  `onValidationError`; it serialised the list, which repeats a long `surfaceId` once per issue, and
  threw once that string passed the engine's length limit.
- **`onAction` receives a copy** of the event's `context` and `dataModel`, taken at the click: typing
  afterwards changed an event already dispatched, and editing the event changed the surface.

### A2UI: `@accessibility.label` names what takes focus, and is never shown

- **The label is no longer drawn.** A Basic `ChoicePicker` or date `DateTimeInput`, or an Urbicon
  `RadioGroup` or `DatePicker`, showed it as its visible label where it had none of its own, and a
  `ChoicePicker` showed it in place of its own `label`. Where a label should be seen, the component
  needs its `label`.
- **It outranks the visible label everywhere**: on a `Slider`, a `Toggle`, a `Select`, a
  `RadioGroup` and a date or time field too, as it did on a `TextField` or a `Button`. A time field
  is named on the group around its segments, which before sat inside a second group the label
  named. It names an `Image`, `Avatar`, `Badge` and `Alert`, and makes a labelled Urbicon `Card` or
  `Accordion` a group.
- **A component inside a hidden one meets no surface requirement**, as one that is hidden itself
  does not: the required box in a `hidden` `Column` is `MISSING_REQUIRED_COMPONENT` now.

### A passed `aria-labelledby` names a `RadioGroup`, `Select`, `DatePicker` and `TimeInput`

- **`RadioGroup`** and **`TimeInput`** are named by a passed `aria-labelledby` over their own
  `label`, which stays visible; before, a `RadioGroup`'s label won, and a `TimeInput` read both.
- **`Select`** and **`DatePicker`** pass `aria-labelledby` (and `DatePicker` `aria-describedby`) to
  the control that takes focus, not their role-less wrapper, and the reference outranks their
  `label`. **`Tab`** passes `aria-describedby` to its tablist.

The line finds the calls that pass one of these written out; one that passes them through a spread
(`{...rest}`) is invisible to any `rg`:

```sh
rg -nU '<(RadioGroup|Select|DatePicker|TimeInput|Tab)\b(?:=>|[^>])*?aria-(labelledby|describedby)' src
```

## 8.38.0

### The A2UI transport for MCP Apps is removed

The MCP-App transport added in 8.37.0 is removed; the transport-neutral rest of that release stays.

- **Removed:** `a2uiMcpAppTransportSection()` and `A2uiToolInputStabilizer`, from the package root
  and from `@urbicon-ui/blocks/a2ui`; a call to either is a compile error.
- **What to do instead:** `a2uiSystemPrompt()` no longer has a transport section to pair with in an
  MCP App. Write your own for the tool description: one complete surface per call, since no later
  call can patch an earlier view. For streamed tool arguments, hand `A2UIView` a payload that keeps
  the envelopes it already applied as the same objects, or it rebuilds and drops what the user typed.
  The last envelope of a healed partial can be cut short (half a label, half a URL), so hold it back
  until the next one begins or the final arguments arrive. The 8.37.0 stabilizer is a template:
  [`a2ui-mcp-app.ts` at v8.37.0](https://github.com/urbicon/ui/blob/v8.37.0/packages/blocks/src/lib/components/Chat/A2UIView/a2ui-mcp-app.ts).
- **Unchanged:** `a2uiSystemPrompt()`, `a2uiFencedTransportSection()`, `a2uiActionMessage()`,
  `a2uiErrorMessage()`, `validateA2uiPayload()`, the `@urbicon-ui/blocks/a2ui` entry and holding the
  payload in `$state.raw`.

## 8.37.0

### `a2uiSystemPrompt()` leaves what happens to a surface after its turn to the transport section

Some of the prompt's rules hold only where a later chat turn can patch a surface it already sent.
In an MCP App every tool call is a new view, and there the same rules are wrong. They have moved
from `a2uiSystemPrompt()` into `a2uiFencedTransportSection()`. (8.37.0 also added
`a2uiMcpAppTransportSection()`; [8.38.0](#8380) removed it.)

- **What moved:** the one-envelope-per-line wire rule, the paragraph on a surface that updates in
  place, and the rules to never `createSurface` twice for one id, to `deleteSurface` a surface that
  has served its purpose, and to patch a hint next to a required field an action left empty.
- **`a2uiSystemPrompt()` followed by `a2uiFencedTransportSection()` says what it said before**,
  sentence for sentence; some sentences now sit in the other half. Two changed, because they
  pointed at rules that moved: the heading over the action rules, which began "Surfaces live on",
  is now `## You only hear from a surface when the user acts`, and the sentence below it no longer
  opens with "But".
- **A prompt built from `a2uiSystemPrompt()` alone, or with a transport section of your own, has
  lost those rules.** Append `a2uiFencedTransportSection()`, or state them in your own section.
- A test that finds one of those sentences in the output of `a2uiSystemPrompt()` finds it in the
  output of `a2uiFencedTransportSection()` now.

The line lists the files that call `a2uiSystemPrompt()` and call no transport section:

```sh
rg -l 'a2uiSystemPrompt\(' src | xargs rg --files-without-match 'TransportSection\('
```

## 8.36.0

### A `CompositionBar` segment sits in a wrapper, and the bar no longer clips

The bar rounded its ends by clipping its content (`overflow: hidden`), and the same clip cut off
every segment's tooltip and the outer half of its focus ring: the tooltip never showed. The bar now
clips nothing. Its first and last element take its radius through `inherit`, and the tooltip has
moved out of the segment button into a new `segmentWrapper` slot around each segment.

- **A segment is a `segmentWrapper` div holding the `segment` button and, after it, the
  tooltip.** The wrapper carries the inline width (`flex` when vertical) and is
  `group/segment relative`; the button fills it with `flex-1` and inherits its radius. The button
  keeps its accessible name, its `data-composition-segment` and its keys.
- **With `unstyled`, style the wrapper too.** Give `segmentWrapper` at least
  `group/segment relative flex` and `segment` `flex-1`, or the fill shrinks to its content and the
  tooltip loses its anchor.
- **A `slotClasses.tooltip` class with `group-hover:` or `group-focus-visible:` needs
  `group-hover/segment:` or `group-has-focus-visible/segment:`.** The tooltip shows on the
  wrapper's named group. An unnamed `group-*:` class matches every ancestor with the class
  `group`: it no longer follows the segment, and it opens on a hover card around the bar.
- **The tooltip is visible now**, and so is a `tooltip` snippet, on hover and on keyboard focus. Its
  text is no longer part of the button, so it no longer counts against the segment's name.
- **A vertical bar opens the tooltip on the inline-start side**, on the right in a right-to-left
  page.
- **What a segment paints outside its box is no longer cut at the bar's edge**: a shadow, a ring or
  a `scale-*` from `slotClasses.segment`.
- **The rest's dashed edge faces the segments**: `border-s` in a row and `border-b` in a vertical
  bar, where it was `border-l` in both, and none when the rest is alone. In a vertical bar the
  rest, and a segment that shows its value, now take their share as long as their text fits in it;
  their text used to add to it. A part shorter than its text line still grows to that line.
- **A segment raised to `minSegmentPercent` takes that space from every other part in proportion,
  the rest included.** The rest used to shrink to its text as soon as one segment was raised, and
  no part now ends up narrower than a raised segment unless it started below the minimum. When the minimums
  alone would fill the bar, the bar shows the data's own shares instead of equal ones.

A test or selector that finds the tooltip inside the segment button finds it as the button's next
sibling now. The first two lines find the classes and `unstyled` you set, on the component or
through `BlocksProvider`; the third, the tests and selectors.

```sh
rg -n -A12 '<CompositionBar' src | rg -e 'unstyled' -e 'slotClasses'
rg -nU -e 'CompositionBar\s*:' -e '<BlocksProvider[^>]*unstyled' src
rg -n 'data-composition-segment' src e2e tests
```

## 8.35.0

### A year-view month and a `CompositionBar` item are named by the text they show

A control's accessible name has to contain the text it shows (WCAG 2.5.3, Label in Name), so a
speech-input user can say what they see. axe 4.14 checks it, and two generated names failed.

- **`CompositionBar` names an item `Gas: 60, 60.0%`, not `Gas: 60 (60.0%)`.** Its segment and its
  legend row share the name. The row shows `Gas 60 · 60.0%`, now with the space before the dot
  that the tooltip always had, and axe drops a parenthetical before it compares. A `legendItem`
  snippet keeps that name, so the text it shows has to fit in it.
- **A `Calendar` year-view month is a `<button>` holding only the month name**, inside a
  `<div role="gridcell">` that also holds the month's day numbers, now hidden from assistive
  technology. The button keeps the name (`Jan 2026`) and the arrow keys; its `::after` covers the
  tile, so a click anywhere on it still opens the month. Focus and the keys now land on the
  button, not the gridcell: a test that clicks, focuses, presses keys on, or asserts focus on the
  gridcell addresses `getByRole('button', { name: 'Jan 2026' })` instead.
- **The `yearMonth` slot styles a tile that never takes focus.** Its focus ring moves from
  `focus-visible:` to `has-focus-visible:`, and `cursor-pointer` and `focus-visible:outline-none`
  move to `yearMonthTitle`, which now styles the button. A `slotClasses.yearMonth` override with
  `focus-visible:` classes needs `has-focus-visible:`. Keep `yearMonthTitle` unpositioned and
  untransformed: its `::after` is the tile's hit area, and a `relative`, `transform`, `filter` or
  `contain` there shrinks it to the month name.

A test or snapshot that matches a `CompositionBar` item name or legend row text needs the new one.

```sh
rg -n -e 'yearMonth' -e 'data-month' -e 'gridcell' src e2e tests
rg -n -g '*.{test,spec}.*' '\([0-9.,]+[^)]*%\)' src e2e tests
```

## 8.34.0

### The field props types drop the axes the fields compute

`InputProps`, and with it `NumberInputProps` and `CurrencyInputProps`, no longer accepts
`hasLeftIcon`, `hasRightIcon` or `iconPosition`. `SelectProps` (and with it `LocaleSwitcherProps`),
`TextareaProps`, `PinInputProps`, `TimeInputProps` and `SliderProps` no longer accept
`messageType`, which `InputProps` already left out. Each component computes these axes itself, from
its icon snippets and clear button, per icon container, or from `error`, and never read a prop of
that name: it was passed on to the element as an unknown attribute.

- **A call site that passes one of them no longer type-checks.** Delete the prop: it changed
  nothing on screen. For the message colour, set `error`.
- **Only the types change.** A component renders as before, and an `overrides` rule keyed on
  `hasRightIcon` or `messageType` matches as before: its keys are the axes of the component's
  tv() config, not its props.

```sh
rg -n -e 'hasLeftIcon' -e 'hasRightIcon' -e 'iconPosition' -e 'messageType' src
```

## 8.33.0

### An A2UI `Button` with `checks` is disabled while a check fails

On a surface rendered through the Urbicon catalog, a `Button` now evaluates the `checks` the agent
gives it, as A2UI's protocol describes: the button is disabled while any rule's `condition` is not
exactly `true`, as well as while its `disabled` says so. Until now `checks` was dropped with an
`IGNORED_PROP` warning, and the button stayed enabled.

- **A button that was always clickable can now start disabled.** A rule bound to a path nobody has
  written, `{ "condition": { "path": "/agreed" }, "message": "Accept the policy" }` before the box
  is ticked, fails until the user sets it to `true`.
- **A rule the engine cannot evaluate keeps the button disabled**, with an error on
  `onValidationError` where there was a warning: a condition calling `required`, `email` or any
  function other than `not`, `and` and `or` — upstream's own button example among them — and a
  rule other than `{ condition, message }`. Relay the error to the agent, as for a broken
  `disabled`.
- **Every other component, and every component of the Basic catalog, ignores `checks` as before.**

```sh
rg -n -e '"checks"' -e 'IGNORED_PROP' src
```

## 8.32.0

### A persisted `Input` restores what is stored, over `value` too

With `persistKey`, the stored text now wins over the `value` the field mounts with whenever there
is an entry, an empty one included: a field the user cleared comes back empty after a reload. While
nothing is stored, that `value` is the starting text and is written to storage. Before, a non-empty
`value` beat any stored text, an empty one too, and overwrote it.

- **A field you prefill from data shows what is stored after a reload.**
  `<Input persistKey="note" value={record.note} />` stores `record.note` on its first mount, and
  every later mount restores that entry, with the user's edits, over the `record.note` it mounts
  with. If your data must win, drop `persistKey`, or remove the entry when the data changes: it is
  `urbicon_<persistKey>_v<persistVersion>`, with `:<persistNamespace>` after the key when you pass
  one.
- **Only the `value` at mount yields.** A `value` that changes while the field is mounted, such as
  a record that loads after the first render, replaces the field's text and overwrites the entry,
  as before. Loaded that way, the field shows the stored text until the record arrives, then the
  record's.
- **Entries an untouched field wrote up to 8.31 now count as cleared.** Until now a field that
  mounted empty wrote `""` without anyone typing, and such an entry now beats the `value` the field
  mounts with. Raise `persistVersion` (from the default `1` to `2`) to drop them: the next mount
  under each key deletes its older versions, every v1 entry under that key, the text users really
  typed as well as the stale `""`. An untouched field no longer writes anything.
- **Changing a `persist*` prop at runtime switches the field to the new entry.** A stored text
  there replaces the field's. An empty entry stays empty until the next edit: the text on screen,
  another user's after a `persistNamespace` switch, is not carried into it. A write still waiting
  out `persistDebounceMs` lands under the old key at the switch. A `persistKey` that first arrives
  after mount is no switch: the field starts persisting as at mount, its current text included.
- **`NumberInput` moves its number with the restored text.** It sets `value`, the hidden `name`
  input and `aria-valuenow`, and calls `onValueChange` as the field mounts; before, a field that
  mounted empty showed the stored text while the number stayed `null`. A `<form>` reset now moves
  the number too.

### `createPersistentState` deletes the entries of older versions

On init, `createPersistentState({ key, version })` removes the entries the same key holds under a
lower version, `urbicon_<key>_v1` up to `urbicon_<key>_v<version - 1>`, from the storage it is
configured with. Nothing is read across: a raised `version` starts from `defaultValue`, and the old
value is gone instead of left behind. Higher versions and other keys stay; `version: 1`, the
default, deletes nothing. `Input`'s `persistVersion` goes through the same path.

If you carry values from one version to the next yourself, read the old entry before the state for
the new version is created.

```sh
rg -n -e 'persistKey' -e 'persistVersion' -e 'createPersistentState\(' src
```

### `CompositionBar`, `Sankey` and `Progress` let the locale write the percent sign

Without `formatPercent`, `CompositionBar` and the `Sankey` tooltip wrote a share as the locale's
number, a plain space and `%`, in every locale. Without `formatValue`, `Progress` wrote `%` right
after the rounded number, in every locale. All three now let the active locale write the sign and
any space before it. The digits are the same as before.

- **`CompositionBar` and the `Sankey` tooltip:** `57.7 %` → `57.7%` in English, `57,7 %` →
  `57,7%` in Italian and Dutch. German, French and Spanish keep the space, now a no-break space
  (U+00A0): `57,7 %` reads the same, but no longer equals a string typed with a plain space.
- **`Progress`:** `65%` → `65 %` with a no-break space in German, French and Spanish. English,
  Italian and Dutch keep `65%`.

The `CompositionBar` string is part of its generated names: each segment's, `Gas: 60 (60.0 %)` →
`Gas: 60 (60.0%)`, the bar's, `Composition: 100 (2 shares) — Gas 60.0 %, Power 40.0 %` →
`Composition: 100 (2 shares) — Gas 60.0%, Power 40.0%`, and those of the legend, the rest segment
and the screen-reader table. The `Progress` string is its value text.

A test or snapshot that matches the generated text needs the new string; in German, French and
Spanish, match the space as `\u00a0` (or `\s`). A `formatPercent` or `formatValue` you pass is
unaffected, and passing one keeps the old output in the provider's locale — the `Progress` one
below for the default `min` of 0, with `0%` for an empty range as before:

```svelte
<script lang="ts">
  import { useI18n } from '@urbicon-ui/i18n';

  const i18n = useI18n();
  const share = $derived(
    new Intl.NumberFormat(i18n.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  );
</script>

<CompositionBar {items} formatPercent={(p) => `${share.format(p)} %`} />
<Progress
  {value}
  showValue
  formatValue={(v, max) => `${max > 0 ? Math.round((v / max) * 100) : 0}%`}
/>
```

```sh
rg -n '[0-9] %' src e2e tests
rg -n -g '*.{test,spec}.*' '[0-9]%' src e2e tests
```

### A `Sankey` link is named by its nodes' labels

A link's generated name used the `id`s of its nodes; it now uses their `label`s, as the nodes and
the chart's summary already did. With `{ id: 'gas', label: 'Gas' }` and
`{ id: 'heat', label: 'Heating' }`, `gas → heat: 100` → `Gas → Heating: 100`. A link drawn by your
`linkContent` snippet is unaffected.

A test that finds a link by its name needs the labels.

```sh
rg -n -g '*.{test,spec}.*' '\S → \S+: ' src e2e tests
```

## 8.30.0

### `CommandPalette` resets its query when it has closed, not when it opens

The query and the highlighted row used to reset on every open, and a selection cleared the query
before `onSelect` ran. Both now reset once, when the palette has finished closing: the exit
animation has ended and focus is back, just before `onClosed` fires. The palette no longer empties
while it animates out.

- **A query you set once the palette has closed stays.** Closed means `onClosed` has fired: from
  then on, setting `query` and `open = true`, in either order, opens on that text; the
  `open = true; await tick(); query = …` sequence that worked around the old reset is no longer
  needed. A non-empty `query` you pass at mount shows on the first open instead of being cleared.
- **A query written while the palette closes is reset.** One you set between `open = false` and
  `onClosed` — in `onSelect`, in `onOpenChange(false)`, or from an async task during the exit
  animation — is overwritten by the reset. Set it in `onClosed` instead.
- **`onSelect` reads the query as typed.** It used to be `''` by then.
- **Reopening from `onSelect` keeps the query.** A drill-down that sets `items = sub; open = true`
  there interrupts the close, so the parent's query filters the sub-page, often to its empty state;
  the sub-page used to open with an empty query. Set `query = ''` there as well.
- **A close that does not finish resets nothing.** Writing `open = true` back in `onOpenChange`,
  reopening before the exit animation ends, or destroying the palette while open keeps the query
  and the highlight where they were.
- **A palette unmounted on close never resets.** Wrapped as
  `{#if show}<CommandPalette bind:open={show} bind:query … />{/if}`, it is destroyed before its
  close finishes, so the state behind `bind:query` keeps the old text and the next mount opens on
  it. Clear it as the palette closes: `onOpenChange={(next) => { if (!next) query = ''; }}`.
- **`bind:query` sees one write per close**, the `''` at its end, and none when the query is
  already empty. A value you write inside `onClosed` stays.

With no command in the list, because nothing matches or every row is a new `kind: 'info'` row,
the results container is no longer a `role="listbox"`, and the search input reports
`aria-expanded="false"`: axe reports a listbox without options as `aria-required-children`. A test
that finds the empty state through `getByRole('listbox')` needs another query.

The results list and its rows no longer carry the fixed ids `command-palette-list` and
`command-palette-item-<index>`, which a second palette on the page duplicated. They derive from an
`id` you pass the palette, which stays on the dialog (`<id>-list`, `<id>-item-<index>`), and are
generated otherwise. A test that found the list by its id finds it through the search input's
`aria-controls`.

The footer's key hints render through `Kbd`: the keycaps take Kbd's look at its `sm` size, so the
footer is 4px shorter and the keycap glyphs are darker. The `kbd` slot no longer carries the
keycap classes; a `slotClasses.kbd` entry now lands on each `Kbd` after Kbd's own classes, and a
`Kbd` entry in `<BlocksProvider>` reaches these keycaps too. The new `footer` snippet replaces
the hints.

```sh
rg -nU '<CommandPalette\b(?:=>|[^>])*?(bind:query|\bquery=|onSelect|slotClasses|\{\.\.\.)' src
rg -n "getByRole\(['\"]listbox['\"]|role: ?['\"]listbox['\"]" src e2e tests
rg -n "command-palette-(list|item)" src e2e tests
```

### `Popover` runs your `onkeydown` after its own Escape handling

In manual mode the Popover now handles an Escape on its panel or its trigger right there: it
closes, calls `onEscape` and reports `false` to `onOpenChange`. An `onkeydown` you pass reaches the
panel after that, so a `preventDefault()` in it no longer keeps the Popover open. To keep Escape
from closing it, pass `closeOnEscape={false}`.

Manual mode applies when `closeOnEscape` or `closeOnClickOutside` is `false`, with
`autoTrigger={false}` or `usePortal={false}`, and inside an open modal dialog — a `Dialog`, a
`Drawer` or your own `<dialog>` opened with `showModal()`. That last case is why the Popover
handles Escape where it happens now: an Escape on a Popover in a Dialog or Drawer used to close
the surface and leave the Popover open; it now closes the Popover alone. With none of these, the
browser handles Escape itself, and in Chromium and WebKit a cancelled keydown still keeps the
Popover open: that is the browser's close watcher, not something the library guarantees.

```sh
rg -nU '<Popover\b(?:=>|[^>])*?(\bonkeydown=|\{onkeydown\}|\{\.\.\.)' src
```

### `disabledDates` is removed; `isDateDisabled` disables single days

`Calendar`, `DatePicker`, `DateRangePicker` and `Planner` no longer take `disabledDates`.
`isDateDisabled`, which all four and `ResourceTimeline` already took, is the one way to disable a
single day. A list of dates becomes a `Set` of `toIso` keys from `@urbicon-ui/blocks/date`, built
once:

```svelte
<script lang="ts">
  import { toIso } from '@urbicon-ui/blocks/date';

  const blocked = new Set(holidays.map(toIso));
</script>

<Calendar isDateDisabled={(d) => blocked.has(toIso(d))} />
```

The removed prop compared local calendar days, and so does `toIso`. A plain `includes` does not:
the component calls the predicate with a `Date` of its own for each day — read only its calendar
day — so `holidays.includes(d)` disables no day at all, and comparing `getTime()` misses every
entry with a time of day. If you passed both props, join them in one predicate:
`(d) => blocked.has(toIso(d)) || isWeekend(d)`.

Written as an attribute, `disabledDates` is now a type error. Passed through a spread, it
type-checks and disables nothing. In development the component warns in the browser console as it
mounts, naming the replacement; a production build says nothing, so grep for it:

```sh
rg -n 'disabledDates' src
```

### A closed `Calendar` day is `aria-disabled`, not a disabled button

A day that `isDateDisabled`, `minDate` or `maxDate` closes in the month grid of `Calendar`,
`DatePicker` or `DateRangePicker` used to be a `<button disabled>`. A browser does not focus a
disabled button, so the arrow keys stopped in front of the day, and a month step onto one dropped
the focus to the page. The day now carries `aria-disabled="true"` and nothing else: it takes focus,
the arrow keys land on it, and selecting it still does nothing. A closed day with events opens its
event popover on focus, as any other day does. A `Calendar` with `disabled` keeps its days out of
focus, as before.

A selector, a `disabled:` class in `slotClasses.day` or a check of the button's `disabled`
property or attribute no longer matches a closed day; use `[aria-disabled="true"]`. Playwright
reads `aria-disabled` as well, so its `toBeDisabled()` still passes and its `click()` still waits
for an enabled day; a matcher that reads only the attribute now fails:

```sh
rg -n -e ':disabled' -e '\[disabled\]' -e 'toBeDisabled' -e '\bdisabled:[a-z]' \
  -e '\.disabled\b' -e "Attribute\(['\"]disabled['\"]"
```

### A `Popover` open in a modal dialog joins the overlay stack

An open `Popover` whose trigger sits in a modal dialog — a `Dialog`, a `Drawer` or your own
`<dialog>` opened with `showModal()` — registers in `overlayStack` above that dialog, and so does
every component that opens one, `Menu`, `DatePicker`, `DateRangePicker` and Calendar's popovers
among them. Escape closes it first wherever focus sits in the dialog; with focus on another control
of the dialog, Escape used to close the dialog and leave the Popover open.

- **A `closeOnEscape={false}` Popover holds Escape.** Neither it nor the dialog closes until the
  Popover is closed some other way. On 8.29, Escape closed the dialog under it:

  ```svelte
  <Drawer bind:open>
    <button bind:this={helpButton} onclick={() => (showHelp = true)}>Help</button>
    <Popover
      open={showHelp}
      triggerElement={helpButton}
      autoTrigger={false}
      closeOnEscape={false}
      closeOnClickOutside={false}
    >
      …
    </Popover>
  </Drawer>
  ```

  Escape now does nothing here while `showHelp` is `true`. If Escape should take the user out,
  leave `closeOnEscape` on: the first Escape closes the Popover, the next one the dialog. One
  exception: a stack entry above both that leaves Escape unclaimed, such as a `GuideController`
  tour without its UI, lets the dialog close under the Popover.

- **A layer above the dialog takes Escape first.** A mobile `Sidebar` or a guided tour opened
  over a dialog now gets the Escape even while focus sits inside the dialog, as it already did
  with focus outside.

- **The stack counts it.** While it is open, `overlayStack.depth` is one higher, `topId` is the
  Popover's, `closeTop()` closes the Popover instead of the dialog, and `closeAll()` closes it
  before the dialog. A check like `overlayStack.depth > 1` that meant "two modals are stacked" is
  now also true for one `Dialog` with an open `Menu`. A `GuideController` counts it the same way:
  `overlayDepth` includes it, and a tour started while a dialog is open is `paused`, its bubble
  hidden, while a Popover in that dialog is open.

Writing `open = true` back inside a `Dialog`'s or `Drawer`'s `onClose` now keeps the surface
exactly as it was, without moving it to the top of the stack or recentring a dragged `Dialog`; after
a close the browser has already performed (`<form method="dialog">`, `dialog.close()`) the
write-back is undone instead, and DEV warns.

```sh
rg -n 'overlayStack\.(depth|topId|isTop|closeTop|closeAll)|\.(paused|overlayDepth)\b|closeOnEscape=\{false\}' src
```

## 8.29.0

### `Calendar` keeps its grids to rows and cells, and its labels to AA

Three Calendar views put interactive elements under `role="grid"` outside any row or cell, and
axe reports that as `aria-required-children`. Each view now has the structure its keyboard
model matches, and the text it drew below AA moves to inks that clear it.

- **A `dayCell` snippet renders inside a gridcell Calendar owns.** The snippet used to be the
  week row's grid item and its own cell; now Calendar wraps it in a `<div role="gridcell">`
  carrying `aria-selected`, `aria-disabled` and `aria-current="date"`. Drop a `role` your
  snippet set itself, or the cell nests a second gridcell. The wrapper is the grid item now, so
  grid placement on your snippet's root (`col-start-*`, `self-*`) no longer reaches the row, and
  a root that filled the row's height by stretching needs `h-full`. The wrapper takes no clicks
  and no focus; a control of yours that should take the arrow keys carries `data-date`
  (`YYYY-MM-DD`) and `tabindex={isFocused ? 0 : -1}`. The arrows move on from whichever such
  control has focus, and Enter and Space on it select its date through Calendar instead of
  reaching its own click handler. A control without `data-date` keeps its own keys.
- **The week view is a labelled group, not a grid.** Its only arrow keys move between the day
  headings, and its hour grid has no cells, so `role="grid"` promised navigation it does not
  have. The layout is `role="group"` with the same label ("Week view") and is no longer a tab
  stop of its own; the first day heading still is.
- **The year view's months are gridcells, three to a row.** Each month is still a `<button>`,
  now with `role="gridcell"` inside a `role="row"`, so it is found by role as a gridcell, not
  as a button. The arrow keys are unchanged.
- **Multi-day bars in the month view are gridcells in rows of their own.** Each stacking line of
  bars above a week is a `role="row"`, and each bar a `role="gridcell"` named by its title and
  its dates in the calendar's locale (`Offsite, Jun 9 – 11, 2026`): Chromium places a cell by
  its position in the row and ignores the `aria-colindex` and `aria-colspan` it also carries, so
  the dates have to be in the name. A bar you can click is still a `<button>`, found by role as
  a gridcell under that name, and Enter or Space on it fires `onEventClick`. The
  `multiDayBarContainer` slot styles each line's row instead of one box per week, so a row gap
  between lines no longer applies; space them with the bars' own margin.
- **The mini calendar's days sit in one row per week**, and its grid is named by its month. Its
  outside-month days are `text-tertiary` instead of 30 % opacity, which left them below AA.
- **A category label picks the ink with the higher WCAG contrast.** The old rule compared
  brightness at a fixed threshold and chose white for mid tones where black reads better:
  `#8b5cf6`, `#3b82f6` and `#ef4444` labels turn black. A bar without a category, on the
  library's primary fill, takes `--color-text-on-primary`, which is dark on the dark-mode
  primary. A translucent colour is judged painted over white and over black, and gets the ink
  whose worse ratio of the two is higher. A colour the helper cannot read still gets white: a
  `var()` or `color-mix()` — including one that wraps a colour it could read — a named colour or
  `hsl()`. This reaches ResourceTimeline's category bars as well.
  The `ghost` variant no longer draws its multi-day bars at 90 % opacity,
  which took their labels below AA.
- **Outside-month days and week numbers are `text-tertiary`**, darker than the `text-quaternary`
  they used: outside-month days stay clickable, so they are held to AA like any other text. The
  `ghost` variant's weekday names move from `text-quaternary` to `text-tertiary` as well.

A test or selector that found a year-view month or a clickable bar as a `button`, or the week
view as a `grid`, needs the new role, and a bar query by name needs its dates. The grep lists the
role queries too, so expect hits that are not calendars:

```sh
rg -n "dayCell|multiDayBarContainer|role=\"grid\"|getByRole\(['\"](button|grid)['\"]|role: ?['\"](button|grid)['\"]" src e2e tests
```

### TimeInput tells an empty field from a half-typed one

`null` meant two things: nobody touched the field, or the user is halfway through a time. The
value now has three states, read off the segments: `undefined` while every segment is empty,
`null` while some are filled and some are blank (or, with a `step`, while a mid-entry digit leaves
the time off the raster), and the canonical `HH:MM` / `HH:MM:SS` string once the time is
complete. The AM/PM segment always holds a value and does not count.

- **`onValueChange` receives `string | null | undefined`.** A handler typed `(v: string | null)`
  stops compiling; widen the parameter. Backspacing every segment now ends in `undefined`, so a
  check for "empty" written as `=== null` misses it: test `=== undefined` for empty, `=== null`
  for half-typed, `typeof v === 'string'` for a time.
- **Start from `undefined`.** Leave `value` out, or bind state created with `$state()`. Binding
  an `undefined` state threw `props_invalid_value` before; it works now. A `null` you pass still
  renders an empty field and writes nothing back, but it reads as half-typed until the user edits.
- **No time resets a half-typed field only from outside it.** `undefined`, `null` and `""` set
  while focus is elsewhere clear a half-typed field, which used to keep its digits; a field
  showing a complete time clears wherever focus is, as before. Set while focus is inside a
  half-typed field, they are ignored as the echo of the field's own report and nothing is
  written back, so a reset fired from there (an Escape handler on the field, a clear button that
  keeps focus with a `mousedown` `preventDefault`) leaves the digits: move focus out first, or
  remount the field with `{#key}`. A reset has to change the value: a half-typed bound field
  already holds `null`, so reset with `undefined`; a `string`-typed consumer that can only write
  `""` needs the `{#key}` remount.
- **With `withSeconds`, the clamp emits seconds.** A value clamped to `min="09:00"` arrives as
  `09:00:00`; it used to arrive as the bound's own `09:00`.

The hidden `name` input submits `""` for both empty and half-typed, as before. The grep lists
every TimeInput with a handler, a binding or a spread; check the handler's parameter type, the
state's initial value and any reset written from inside the field:

```sh
rg -nU '<TimeInput\b(?:"[^"]*"|=>|[^>])*?(\bonValueChange=|\{onValueChange\}|\bbind:value\b|\{\.\.\.)' src
```

### `DatePicker` and `DateRangePicker` report the open calendar on the calendar button

The text field carried `aria-expanded`, and while open `aria-controls`. ARIA does not allow
`aria-expanded` on a textbox, and axe reports it as `aria-allowed-attr`. Both attributes now sit on
the "Open calendar" button beside the field, the shape of the APG date-picker dialog. The field
keeps `aria-haspopup="dialog"`. A test or selector that read either attribute off the textbox
finds it on that button now.

That button is now always the picker's own. While the field was empty it used to be `Input`'s
right-icon button, and the picker drew its own only once a value brought the clear button in.
So `iconButton` in the picker's `slotClasses` (and under its name on `<BlocksProvider>`) styles it
in both states, and an `iconButton` entry under `Input` no longer reaches it. Both picker buttons
take `Input`'s icon-button padding per `size`, so beside a value they are larger than before from
`md` up: `p-1`, and `p-1.5` at `xl`, where they had `p-0.5`.

```sh
rg -n 'aria-expanded|toBeExpanded|expanded:|iconButton' src e2e tests
```

### `DatePicker` and `DateRangePicker` commit a typed date when focus leaves the picker

A typed date was committed when the text field lost focus to something outside the picker. Focus
that went from the field to the picker's own clear or calendar button and then left never committed
it: the field kept showing the typed date while the form submitted the old one. The draft now
commits when focus leaves the field, its buttons and the open calendar altogether, and when the
calendar button opens the calendar. So `onValueChange` fires, and `bind:value` changes, on paths
where both used to stay silent.

Two paths go the other way. Focus moving from the field into the open calendar used to commit the
draft; it now holds it until focus leaves the picker or the calendar picks a date. And in
`DatePicker`, picking the date the picker already holds no longer fires `onValueChange` again;
`DateRangePicker` reports every completed range, equal or not.

`DateRangePicker` also runs an `onkeydown` you pass, after its own handler, as `DatePicker` does
since 8.28.0. Before, it was dropped without a word, so a handler that never ran starts running.

```sh
rg -nU '<DateRangePicker\b(?:=>|[^>])*?(\bonkeydown=|\{onkeydown\}|\{\.\.\.)' src
```

### `DatePicker` and `DateRangePicker` report every close to `onOpenChange`

A click outside the picker and Escape inside the open calendar closed the calendar without calling
`onOpenChange`. Only the closes the picker makes itself reported `false`: Escape or Enter in the
field, the calendar button, the clear button, a picked date or a completed range. The two missing
paths now report it too, once each, so a handler that tracks the open state no longer stays at
`true` after them.

```sh
rg -nU '<Date(Range)?Picker\b(?:=>|[^>])*?(\bonOpenChange=|\{onOpenChange\}|\{\.\.\.)' src
```

### `DateRangePicker` keeps six week rows by default

`fixedWeeks` now defaults to `true`, as it does on `DatePicker`. The calendar always shows six week
rows, so the popover keeps its height while you page through the months. It used to size to each
month, and when it opened above the field, the day cells moved under the pointer with every change
of height. Pass `fixedWeeks={false}` for the old behaviour.

```sh
rg -n '<DateRangePicker\b' src
```

### `FileUpload` puts `id` and the field's ARIA on its file input

`FileUpload` spread every attribute you passed onto its root `<div role="region">`, while its
`<input type="file">` was `aria-hidden` and its dropzone a `<div role="button">`. A `<label for>`
reaches neither `<div>`, so the FormField example — `<FileUpload {id} aria-describedby={describedBy}
aria-invalid={invalid || undefined}>` — rendered a label that named nothing and opened nothing, and
the description and invalid state landed on the region.

The file input is now the control: visually hidden, focusable, named by your label.

- `id`, `aria-labelledby`, `aria-describedby`, `aria-invalid` and `aria-required` land on the
  `<input type="file">`. Everything else stays on the root: `class`, `style`, `data-*`, and
  `aria-label`, which still names the region. An `aria-labelledby` named the region before; now it
  names the input, and the region falls back to "File upload", so two uploads named that way share
  one landmark name. Give each region its name with `aria-label`.
- The dropzone is no longer a `role="button"` and takes no focus. Tab stops on the input, and
  Enter, Space or a click on its label opens the file dialog. Safari reaches it as it reaches any
  native button: with Option+Tab, or with "Press Tab to highlight each item" turned on.
- The dropzone's focus ring is `peer-focus-visible:`, relayed from the input. A `slotClasses`
  entry or an `unstyled` stylesheet that styled the dropzone on `focus-visible:` no longer
  matches, and a `mint` with `trigger: 'focus'` no longer fires.
- With `maxFiles` reached the dropzone still goes away. The input stays as the label's target, but
  leaves the tab order, reads as unavailable and opens no dialog.
- The root is `relative`, under `unstyled` too, so focusing the input scrolls the scroller the
  upload sits in, not the page or a Dialog's panel. Styled, the dropzone and the file rows were
  `relative` already, so nothing inside moves. Under `unstyled`, an `absolute` element in your
  `children` or `fileItem` content with no positioned element of yours around it now places itself
  against the FileUpload root instead of an ancestor further out; wrap it in the positioned element
  you meant.

Neither TypeScript nor axe's WCAG rules report the change. axe's best-practice
`label-title-only` does report every FileUpload without a label, since only the input's `title`
names it for axe; label it through FormField or `aria-labelledby`. A selector or test that read
`id` or one of those attributes off the root finds it on the input; one that found the dropzone as
a `button` finds the input by its label, or the dropzone by `[data-blocks-dropzone-state]`:

```sh
rg -nU '<FileUpload\b(?:=>|[^>])*?(\b(id|aria-(labelledby|describedby|invalid|required))=|\{id\}|\{\.\.\.)' src e2e tests
```

## 8.28.0

### A chart's `aria-label` and `aria-labelledby` name the chart

`ChartFrame`, `BarChart`, `LineChart`, `AreaChart`, `DonutChart` and `Sparkline` take every HTML
attribute, so `aria-label` and `aria-labelledby` type-check on them. They landed on the wrapping
`<figure>` while `role="img"` sits on the `<svg>`: the figure was named and the image stayed
unnamed, or on the four data charts kept its generated summary. Sparkline dropped `aria-label` and
stayed `aria-hidden` either way. Both now name the image:

- `aria-label` works like `ariaLabel`, which wins when both are set. On `BarChart`, `LineChart`,
  `AreaChart` and `DonutChart` it captions the data table too.
- `aria-labelledby` lands on the `<svg>`, or on Sparkline's `role="img"` root, so the image can
  be named by a visible caption. A Sparkline with either attribute is no longer `aria-hidden`.
- `aria-labelledby` outranks `aria-label` and `ariaLabel`, as ARIA has it: with both set, the
  caption names the image, and on the four data charts `ariaLabel` then only captions the table.

A selector or test that read either attribute off the `<figure>` finds it on the `<svg>` now; on
Sparkline both sit on its root `<span>`. The grep also lists every chart that receives a spread,
which can carry either attribute:

```sh
rg -nU '<(ChartFrame|BarChart|LineChart|AreaChart|DonutChart|Sparkline)\b(?:=>|[^>])*?(\baria-label(ledby)?=|\{\.\.\.)' src e2e tests
```

### The charts' generated names follow the locale

Without `ariaLabel`, `BarChart`, `LineChart`, `AreaChart` and `DonutChart` name their svg and
caption their data table with a summary. It was English in every locale; it now comes from the
blocks `chart` keys, like the table headers. The English wording changes with it: each count
follows a label instead of standing before a noun, so no count needs a plural form, and a
single-series chart states its series count too.

- `Bar chart: 4 categories, 2 series` → `Bar chart, categories: 4, series: 2`
- `Line chart: 7 points` → `Line chart, points: 7, series: 1`
- `Area chart: 7 points, 2 series, stacked` → `Stacked area chart, points: 7, series: 2`
- `Donut chart: 3 segments, total 120` → `Donut chart, segments: 3, total: 120`

A test that finds a chart by its generated name needs the new text; a chart given `ariaLabel` is
unaffected.

The `chart` group of the `en` bundle gains `barSummary`, `lineSummary`, `areaSummary`,
`stackedAreaSummary` and `donutSummary`. `registerBlocksLocale` takes any translations object, so
a bundle you register still compiles and shows the English summary until it carries the five keys.
A type you derived from `@urbicon-ui/blocks/i18n/en` that requires every key stops compiling until
your bundle has them.

```sh
rg -n "(Bar|Line|Area|Donut) chart: " src e2e tests
```

### Four components let their own attributes win over yours

`SegmentGroup`, `FileUpload`, `LocaleSwitcher` and `DatePicker` spread the props they do not model
after their own attributes, so an attribute you passed replaced one they compute. They now spread
it first, and the component's value wins where it has one:

- **`SegmentGroup`** ignores a `role`, `aria-orientation` or `data-collapsed` you pass, and its
  `aria-disabled` is `"true"` while `disabled` even against your `"false"`. An `onkeydown` of yours
  no longer replaces the arrow-key navigation: both run, the group's first. A kebab-case
  `aria-label` still names the group when `ariaLabel` is unset; with both, `ariaLabel` now wins.
- **`FileUpload`** ignores a `role` you pass: the root stays a `region`. Your `aria-label` still
  names it.
- **`LocaleSwitcher`** shows the loading text instead of your `placeholder` while a locale loads.
- **`DatePicker`** now runs an `onkeydown` you pass, after its own handler. Before, it was dropped
  without a word, so a handler that never ran starts running.

Nothing reports the change. The hits to read:

```sh
rg -nU '<(SegmentGroup|FileUpload|LocaleSwitcher|DatePicker)\b(?:=>|[^>])*?(\b(role|onkeydown|placeholder|aria-orientation|aria-disabled|data-collapsed|aria-label)=|\{(role|onkeydown|placeholder)\}|\{\.\.\.)' src
```

### `MenuSpecificProps` no longer declares `placement` and `syncWidth`

`<Menu>` always took both props from its variant axes (`MenuVariants`); the copies on the helper
type `MenuSpecificProps` were shadowed and carried a contract that reached no consumer. They are
gone. TypeScript reports a `MenuSpecificProps['placement']` or `['syncWidth']`; index
`MenuVariants` instead. `<Menu>` itself accepts the same props as before.

### `Textarea` counts `minRows` and `maxRows` in real rows

An `autoResize` Textarea measured rows on a fixed 20/24/28 px table and left padding and border
out, so `maxRows={8}` showed between 5.4 and 11.1 rows depending on size and pointer. A row is now
the field's computed line height, with padding and border on top: `maxRows` rows show at every
size (the size's min-height is still the floor), and every capped field changes height. If you
raised `maxRows` to make up for the old cap, lower it again:

```sh
rg -n 'maxRows' src
```

### `Card` sets `aria-disabled` only on a disabled button or link

Every enabled Card rendered `aria-disabled="false"`, and a disabled `<div>` card
`aria-disabled="true"`, on an element ARIA does not support it on. It now ships only on a disabled
card that renders a `<button>` or an `<a>`, as `"true"`; a `<div>` card carries none, disabled or
not, whatever `role` you pass.

A disabled `<div>` card still dims its content and blocks the mouse on it, inner controls
included, but it disables nothing for the keyboard or a screen reader. That is what a screen-reader
user notices: the card's `aria-disabled="true"` reached its inner controls in the accessibility
tree (measured in Chromium), so a link or button inside read as disabled. Inner controls no longer
inherit it and read as enabled. Give them their own `disabled`, or pass `aria-disabled` yourself
where the `role` you give the card supports it.

A selector or test that matched `aria-disabled="false"` on an enabled card, or found a disabled
`<div>` card or a control inside it by `aria-disabled`, finds nothing:

```sh
rg -n 'aria-disabled' src e2e tests
```

### A disabled `<Card href>` leaves the tab order and does not navigate

`disabled` stopped only the pointer on a link card: Tab still reached it, and Enter or a screen
reader's activation followed the link. It now takes `tabindex="-1"` and cancels the click, as a
disabled `Link` does, and keeps its `href`, so the address stays readable. A `tabindex` you pass
no longer puts it back in the tab order. A test that tabbed to a disabled link card, or expected
it to navigate, fails. Nothing reports the change; the hits to read are every Card with
`disabled`, which also lists the `<div>` cards whose inner controls need their own:

```sh
rg -nU '<Card\b(?:=>|[^>])*?\bdisabled\b' src e2e tests
```

### `Select` gives every option row an id of its own

A disabled option's id was `<id>-option--1`, the same for every disabled option; an enabled
option's number counted the enabled options only; and one option object listed in two groups (a
"Recent" and an "All" list) gave both rows the first row's id. Now the number is the row's position
in the rendered list, across groups, disabled rows included. A Select without disabled options or
repeated objects keeps its ids. In one with them, a row after a disabled one moves to a higher
number; a repeated row takes its own position instead of the first row's; and
`aria-activedescendant` follows both. A test that addressed an option by its id needs the new
number, or reach the option by its role and name instead:

```sh
rg -n -- '-option-' src e2e tests
```

## 8.26.0

### Seven icons are renamed

A variant is named after its base, base first (`checkCircle`, `bellOff`), and a name says what
differs rather than carrying a number. Seven names broke that rule. The old names are gone:
TypeScript reports every import, `IconName` string and `IconProvider` key that still uses one, and
untyped code gets no icon.

- `circleDot` → `dotCircle` (`CircleDotIcon` → `DotCircleIcon`)
- `circleHelp` → `helpCircle` (`CircleHelpIcon` → `HelpCircleIcon`)
- `circlePercent` → `percentCircle` (`CirclePercentIcon` → `PercentCircleIcon`)
- `circleUser` → `userCircle` (`CircleUserIcon` → `UserCircleIcon`)
- `filterX` → `funnelX` (`FilterXIcon` → `FunnelXIcon`), the variant of `funnel`
- `table2` → `tableGrid` (`Table2Icon` → `TableGridIcon`)
- `pellet` → `granules` (`PelletIcon` → `GranulesIcon`): the drawing is any heap of small pieces,
  and "pellets" is one of its keywords

```sh
rg -n "\b(CircleDot|CircleHelp|CirclePercent|CircleUser|FilterX|Table2|Pellet)Icon\b|['\"](circleDot|circleHelp|circlePercent|circleUser|filterX|table2|pellet)['\"]" src
```

### Icons that read as a different icon are drawn anew

Several icons read as another icon at 16px, four pairs were one drawing under two names, and a
dozen drawings had an obvious misreading. They are redrawn; apart from the seven renames above,
every name stays, so the change is on screen.

**A different picture.** Check that each use still means what the new drawing shows:

- `phone` was a smartphone, the same drawing as `smartphone`. It is now a telephone handset; for a
  device, use `smartphone`.
- `pieChart` was a ring with two radii, which is how `clock` is drawn. It is now a pie with one
  segment pulled out.
- `tree` was a circle on a stick, which is `pin`. It is now a lobed crown on a trunk.
- `sortAsc` and `sortDesc` were an arrow at a line, the motif of `export` and `import`. They are
  now an arrow beside three bars that grow or shrink.
- `gitBranch` and `gitMerge` were one drawing with a node moved. Both now read bottom-up, the
  newest commit on top as in `git log --graph`: `gitBranch` splits one line upward into two, and
  `gitMerge` joins two lines upward into one. `gitMerge` is the drawing `gitBranch` had before, so
  an icon that showed a branch now shows a merge unless you switch it to `gitBranch`.
- `userCog` carried a hub with four spokes, which read as `userPlus`. It now carries a small gear.
- `navigation` was an upright arrowhead, which read as the letter A next to `type` and `bold`. It
  is now a compass: a ring around an arrowhead pointing up and to the right. `send` keeps the
  paper plane.
- `expand` was `maximize` mirrored. It now has four arrows, one to each corner; `maximize` keeps
  the two diagonal arrows.
- `table2`, now `tableGrid`, had two columns like `table`. It is now a 3×3 grid.
- `gallery` was `image` with a second peak. It is now two stacked frames.
- `house` was `home` with a door. It now also has a chimney; `home` is unchanged.

**The same meaning, a clearer drawing:** `glasses`, `hardHat`, `oilCan`, `palette`, `hammer`,
`handCoins`, `sofa`, `fence`, `quote`, `heatPump`, `granules` (formerly `pellet`), and `meter`
and `waterMeter`, which share a new housing on a pipe (`meter` shows a counter, `waterMeter` keeps
its waves).

**Moved or resized:** `thumbsUp` and `thumbsDown` are centred vertically, so a pair of them lines
up. `arrowLeftRight`, `arrowUpDown`, `cornerDownLeft` and `cornerDownRight` have the larger
arrowhead of `cornerUpLeft`. `flame` follows the outline of `droplet`. `edit`, `layers`, `scale`,
`cloudLightning`, `sunSnow`, `walletCards`, `unlink`, `bellRing`, `wrench` and `messageCircle`
now keep 1px clear of the edge of the box.

**Search keywords.** `find_icons` and `urbicon icons` no longer return `expand` for "fullscreen"
or "maximize" (use `maximize`), or `phone` for "mobile" or "device" (use `smartphone`). They now
return `heatPump` for "air conditioner" and "outdoor unit", and `granules` for "pellets".

**New icons:** `chevronsDownUp`, `listTree`, `rotateCcw`, `rotateCw` and `diamond`.

**Nothing reports the change.** Search for both spellings of every icon in the first list:

```sh
rg -n "\b(Phone|PieChart|Tree|SortAsc|SortDesc|GitBranch|GitMerge|UserCog|Navigation|Expand|Gallery|House)Icon\b|['\"](phone|pieChart|tree|sortAsc|sortDesc|gitBranch|gitMerge|userCog|navigation|expand|gallery|house)['\"]" src
```

### `Slider` draws its range status with icons

The line under a `Slider` with `validRange` or `recommendedRange` marked its zone with the text
glyphs ✓, ! and ✕. It now draws the `checkCircle`, `alertCircle` and `danger` icons at `1em`, and
an `IconProvider` override of those three names reaches them. A font size on the
`rangeStatusIcon` slot still sizes the marker, because the icon follows it; a font weight no
longer has anything to act on.

## 8.23.0

### `Alert` derives its announced role from `intent`

`Alert` rendered `role="alert"` at every intent, so a screen reader was interrupted by a saved
confirmation exactly as it was by a failure. The role now follows `intent`: `danger` and `warning`
keep `role="alert"` (assertive); `primary`, `info`, `success` and `neutral` render `role="status"`
(polite). An explicit `role` still wins, `role={undefined}` still takes the attribute off entirely
for an Alert that sits inside a live region of yours, and nothing changes on screen.

**A conditionally mounted success banner may stop being announced.** The two roles announce on
different terms: `role="alert"` is announced when it enters the page, while `role="status"` is a
polite region that has to exist _before_ its content changes. An Alert that is itself the thing
you mount when the request returns was announced as an `alert` and may now be announced by
nothing. Two ways out — a persistent region you fill, or the explicit role:

```svelte
<!-- before: mounted on success, announced because it was an alert -->
{#if saved}
  <Alert intent="success">Settings saved.</Alert>
{/if}
```

```svelte
<!-- after, option A: the region is always there, the message arrives into it -->
<div role="status">
  {#if saved}
    <Alert intent="success" role={undefined}>Settings saved.</Alert>
  {/if}
</div>
```

```svelte
<!-- after, option B: say that this one interrupts -->
{#if saved}
  <Alert intent="success" role="alert">Settings saved.</Alert>
{/if}
```

Option A is the shape auth's `FormErrorAlert` uses for every outcome in that package.

**Nothing reports the change**, and the grep runs the other way round: list **every** `<Alert` in
your app — a bare `<Alert>` defaults to `intent="primary"` and an `intent={expr}` says nothing at
the call site — then subtract the `danger` and `warning` ones. What is left changed role. Do the
same for `getByRole('alert')` and `[role="alert"]` in your tests and page objects.

### `Spinner` no longer hides every `role="status"` element in print

`Spinner` carried an unscoped global print rule —
`@media print { :global([role='status']) { display: none } }` — so importing Spinner **anywhere**
hid every `role="status"` element in the document from print, in every app. It is now scoped to
the spinner's own root.

Two consequences, both print-only; nothing changes on screen:

- **A `Badge purpose="status"` and a polite Alert print again.** They were being hidden by a rule
  that had nothing to do with them.
- **`Skeleton` keeps hiding itself**, through its own scoped rule rather than Spinner's. A
  skeleton stands in for content that has not arrived, so on paper it would print as grey
  placeholder bars.

If your app relied on the old rule to keep some other `role="status"` element off the page, that
element now prints; give it your own `@media print` rule.

### An icon without `size` is `1em` instead of nothing

`<LogOutIcon />` used to emit an `<svg>` with no `width` and no `height`. An svg with a `viewBox`
and no dimensions has no intrinsic size, so what it drew was whatever its layout context happened
to give it: nothing at all as a flex or grid item, the container's whole width as a block child. An
icon dropped into a `<Button>` was invisible until someone passed a `size`. It now defaults to
`1em` — the font size of its context, so the same icon takes the Button's type step.

**Icons the library renders itself are unaffected** — the chevrons, checkmarks and clear buttons
inside Select, Combobox, Menu, Accordion, Toast and the table cells. Each of those sits in a slot
that sizes it, either with a class on the icon (`w-4 h-4`) or with a `[&_svg]:w-4 [&_svg]:h-4` on
its wrapper, and author CSS outranks a presentation attribute.

**An icon you pass in is where the change lands.**
Button children, an `icon` or `cta` snippet, Card content: those slots place their content but do
not size it — Button's is `[&>svg]:shrink-0` and nothing more. An icon handed to one of them had no
size from anywhere, so it drew at nothing in some layouts and at the container's width in others.
It is now `1em`:

```svelte
<!-- was invisible in some layouts, container-sized in others; now the button's type step -->
<Button intent="primary"><PlusIcon /> Add apartment</Button>
```

Wherever it was invisible that is a fix. Where you had compensated for it, drop the compensation;
where you want a different size, pass one.

**`unstyled` changes too.** `unstyled` drops the slot classes above, so under it the library's own
icons had no size either and now draw at `1em`. On screen that is an icon appearing where there was
none, or shrinking from a container-sized one:

```svelte
<!-- the chevron was unsized here; it is 1em now -->
<Select unstyled {options} />
```

Take the size back with the slot you were already styling, or with a rule on the wrapper:

```svelte
<Select unstyled {options} slotClasses={{ chevron: 'size-4' }} />
```

What to grep for: every `…Icon` tag in your own components that passes no `size` prop **and** carries
no size class — attributes or not, so a bare `<PlusIcon />` and a `<LogOutIcon class="text-danger" />`
both count. The ones inside a `<Button>`, an `icon`/`cta` snippet or a `<Card>` are the ones that
move; so is any `unstyled` blocks component whose `slotClasses` you left partial.

A passed `size` still wins over the default, and a CSS size still wins over both — but **per axis**.
The default is two attributes, one for each, so a class that sets only one (`w-6`, `h-5`) leaves the
other at `1em` and the icon stops being square. Grep for a `w-*` or an `h-*` on an icon without its
partner and give it `size-*`, or both axes.

### A `neutral` ConfirmDialog gets a `filled neutral` confirm button

`ConfirmDialog` used to promote a `neutral` `intent` to `primary` on its confirm button, and
`ConfirmIntent` excluded `neutral` so you could not ask for the neutral one back. The button now
follows `intent` unchanged, and `ConfirmIntent` is `DialogIntent` — the accent belongs to the
primary action, not to every confirmation.

Only one combination changes on screen: `<ConfirmDialog intent="neutral">` with no `confirmIntent`.
Its confirm button was accent-filled and is now neutral-filled. To keep the accent:

```svelte
<ConfirmDialog intent="neutral" confirmIntent="primary" title="Move to archive?" />
```

Every other `intent` renders exactly as before. Grep for `<ConfirmDialog` and check which of those
carry `intent="neutral"`; a product that re-painted the whole `danger` intent at the provider to
reach one dialog can drop that override and write `confirmIntent` instead.

### The EmptyState icon fill is neutral

`emptyState.variants.ts` drew the icon container in `bg-primary-subtle text-primary-text`, which put
the accent on a surface that asks for nothing. It is now `bg-surface-subtle text-text-tertiary`; the
radius tier, the sizes and every other slot are unchanged. An empty state is not the call to action
— the CTA below it is.

The container is quieter than a coloured circle, and in one place it is not a shape at all: on the
page ground the fill reads as a faint wash, and inside an elevated container (a `Card`, a `Popover`)
it vanishes, because `surface-subtle` and `surface-elevated` are the same declaration in
`semantic.css`. If you relied on the circle being visible there, give it a fill of its own.

For a fill that always reads, or for the accent back, per instance:

```svelte
<EmptyState
  icon={InboxIcon}
  title="No items yet"
  slotClasses={{ iconWrapper: 'bg-primary-subtle text-primary-text' }}
/>
```

or once for the whole app through `defaults.EmptyState.slotClasses.iconWrapper` on
`<BlocksProvider>`. A consumer that had already overridden the container to a neutral tone can delete
that override — grep for `iconWrapper` to find them.

### `CommandPalette`'s `customItem` draws the row's contents, not the row

The snippet used to replace the whole option row. Everything the palette's keyboard and pointer
behaviour hangs off lived on the `<div role="option">` the default branch drew — the
`command-palette-item-<index>` id the input's `aria-activedescendant` names, the
`data-command-palette-selected` attribute the scroll-into-view query finds, `aria-selected`,
`aria-disabled`, the click and the hover-highlight — so a custom row had to reproduce all of it.
Two things it could not reproduce: the snippet got no callback to select with, and the row it drew
carried no `onmouseenter`, so hovering could not move the highlight.

That container now belongs to the component in both branches, and the snippet renders inside it:

```svelte
<!-- before: the snippet drew the row -->
{#snippet customItem(item, highlighted, index)}
  <div
    id="command-palette-item-{index}"
    role="option"
    aria-selected={highlighted}
    class={highlighted ? 'bg-primary-subtle' : ''}
    onclick={() => run(item)}
  >
    {item.label}
  </div>
{/snippet}

<!-- after: the snippet draws the contents; `select` is the fourth argument -->
{#snippet customItem(item, highlighted, index, select)}
  <span class="flex min-w-0 flex-1 items-center gap-2">{item.label}</span>
{/snippet}
```

Grep for `customItem` on a `<CommandPalette` and strip the container out of each snippet — left in,
it nests a second `role="option"` inside the palette's own and doubles the row's chrome. Strip any
focusable element with it: inside the row it is nested-interactive HTML, a tab stop in the Dialog's
focus trap that the input's keyboard handling never reaches, and a second selection once its click
bubbles into the row's own. `select()` is for a snippet that dispatches from its own
non-interactive logic. Styling the row is `slotClasses.item` plus the state slots
(`itemHighlighted` / `itemDisabled` / `itemDefault`), which now reach a custom row as well;
`itemIcon`, `itemText`, `itemLabel`, `itemExcerpt` and `itemShortcut` style the default contents
and go unused under `customItem`.

## 8.22.0

### The required marker's glyph is CSS again

8.21.0 put the asterisk into the `requiredMark` span as a text node. The span stays — it is the
slot, and everything on the override ladder still reaches it — but the glyph is now its `::after`
(`after:content-['*']`). Nothing changes on screen. Two things change off screen:

- **The label's text content is the label again.** `getByLabelText('Email')` resolves a required
  field, and copied label text carries no `*`. The regex the 8.21.0 note asked for
  (`/^Email$|^Email\*$/`) keeps working and is no longer needed.
- **Under `unstyled` the marker disappears**, because no stylesheet supplies the content. The span
  still renders; give it a content class:

```svelte
<Input unstyled required label="Email" slotClasses={{ requiredMark: "after:content-['*']" }} />
```

`slotClasses={{ requiredMark: 'hidden' }}`, the provider `defaults` and the `overrides` rule on
`required: true` work as before.

## 8.21.0

### The required marker is a `<span>` on its own slot, in the resting tone

Every field with a label used to draw the asterisk in one of three ways: a pseudo-element on the
`label` slot (Input, PinInput, TimeInput), a verbatim hand copy of the same string (Textarea,
Select, RadioGroup), or a `<span aria-hidden>` (Combobox, FormField). Checkbox drew nothing. All
nine now render the same span on a `requiredMark` slot:

```html
<span aria-hidden="true" class="text-text-secondary ml-1">*</span>
```

Two visible consequences. **The colour moved from `text-danger-text` to `text-text-secondary`** —
nothing has failed yet, and the failure tone before a failure reads as an error. And **the
pseudo-element is gone**, so anything that reached it stops working:

```css
/* before: reached the asterisk on every field */
label[class*='after:content-']::after {
  color: var(--color-text-quaternary);
}
```

```svelte
<!-- after: the marker is a slot, so it takes the override ladder -->
<BlocksProvider defaults={{ Input: { slotClasses: { requiredMark: 'text-text-quaternary' } } }}>
```

Hiding it entirely — the "mark nothing on an all-required form" convention — is the same shape with
`hidden`, per component or, if only the required case should change, as a conditional rule:

```svelte
<BlocksProvider
  defaults={{
    Input: { slotClasses: { requiredMark: 'hidden' } },
    Select: { overrides: [{ required: true, class: { requiredMark: 'hidden' } }] }
  }}
>
```

`after:content-none` written into a field's `label` slot no longer suppresses anything, because
there is no pseudo-element left to suppress. **Nothing reports either change** — grep your app CSS
for `after:content-` and your `slotClasses` for a `label` entry carrying `after:`.

**Checkbox now draws the marker too**, beside its label text (never beside the box), so a
`required` Checkbox that previously showed nothing shows an asterisk.
`slotClasses={{ requiredMark: 'hidden' }}` is the way back.

**One test query sees the glyph.** `getByLabelText('Email')` matches the label element's _text
content_, which now ends in `*` on a required field. The accessible name is unchanged — the span is
`aria-hidden`, so `getByRole('textbox', { name: 'Email' })` is unaffected — but the text query is
not, and it fails with "Unable to find a label with the text of". Match the marker or drop the
anchor:

```ts
screen.getByLabelText(/^Email$|^Email\*$/);
// or, unambiguously, by role and accessible name
screen.getByRole('textbox', { name: 'Email' });
```

### `bare` joins the field variants

Input, Textarea, Select and Combobox take a fifth `variant` value: no frame, no fill, no padding, no
fixed height, no radius — the field reads as the text it sits in, and `size` keeps only its type
step. Nothing existing changes. But if you carried a preset that reset a field down to its text —

```svelte
<!-- before: twelve reset classes, and a focus ring you had to remember to rebuild -->
<Input
  slotClasses={{
    base: 'h-auto rounded-none border-0 bg-transparent px-0 py-0 shadow-none hover:border-0 hover:bg-transparent focus-visible:border-0 focus-visible:bg-transparent'
  }}
/>
```

```svelte
<!-- after -->
<Input variant="bare" />
```

— `bare` keeps the focus indicator such a preset tends to lose: an outline in
`--blocks-focus-ring-color`, which a product sets once instead of writing ring classes per preset.
See
[VARIANT-CONTRACT.md § 9](https://github.com/urbicon/ui/blob/main/packages/blocks/docs/VARIANT-CONTRACT.md#9--form-fields)
for the whole field vocabulary.

## 8.20.0

### `Badge` announces a role only where it has one

A static `Badge` derived `role="status"` whatever it was for, so a category tag or a counter
was a polite live region. The default now follows `purpose`: `status` and `dot` keep
`role="status"`; `tag`, `counter` and `chip` render a plain `<span>` with no role. A badge
with an `onclick` is still a `button`, an explicit `role` still wins, and a badge without
`purpose` — including one driven by the deprecated `counter` boolean — keeps `status`.

```svelte
<!-- before: role="status" -->
<Badge purpose="tag">Noir</Badge>
```

```svelte
<!-- after: no role — a label, not a live region -->
<Badge purpose="tag">Noir</Badge>
<!-- a count that must be announced on change says so -->
<Badge purpose="counter" role="status">{unread}</Badge>
```

**Nothing reports the change** — grep your tests and page objects for `getByRole('status')`
where the target is a tag, counter or chip badge, and reach it by text or test id instead.
`aria-disabled` also left the static badge: it ships only on a disabled badge that has a
handler.

### `Badge`'s `role` no longer accepts `"badge"`

`"badge"` is not an ARIA role and mapped to nothing. `role?: 'status' | 'alert' | 'button'`
now — a call site passing `role="badge"` fails to type-check; drop the prop or pass
`"status"`.

### `<PaginationItem href>` is the anchor itself

The link form used to wrap a `<Button>` inside its `<a>` — interactive content in an anchor.
It now renders the `<a>` with `buttonVariants()` and its label in the `content` span, nothing
interactive inside. What that costs: a `<BlocksProvider defaults={{ Button: … }}>` rule
reached the link form through that inner Button and reaches it no longer. There is no app-wide
provider route to the link form — `Pagination` renders no linked items, and `PaginationItem`
has no provider name of its own.

```svelte
<!-- before: defaults.Button.slotClasses.base reached this anchor's button -->
<PaginationItem href="/page/2" page={2} />
```

```svelte
<!-- after: the anchor takes class per instance … -->
<PaginationItem href="/page/2" page={2} class="font-mono" />

<!-- … or a stylesheet rule on the intent hook it carries -->
<style>
  :global(a.blocks-intent-primary[aria-current='page']) {
    text-decoration: underline;
  }
</style>
```

`<BlocksProvider unstyled>` still strips both forms. **Nothing reports the change** — grep for
`PaginationItem` call sites with `href` under a provider that themes `Button`.

## 8.18.0

### `Button` keeps the width its `class` declares

`Button` no longer carries `min-w-min` (it existed to undo an `overflow-hidden` on the same
element, and both are gone — a button never clips its label now). Under `min-w-min` an icon-only
button with a fixed width class was silently widened to its content: `<Button size="sm"
class="w-8">` with a 16px icon rendered 42px (icon + `px-3` + border). It now renders the 32px it
declares, and its icon keeps its 16px too (the content slot pins `[&>svg]:shrink-0`) — so a box
narrower than icon + padding shows the icon sitting off-centre. That is the padding, and the fix
is to drop it.

```svelte
<!-- before: rendered 42px wide, icon centred -->
<Button size="sm" class="w-8" aria-label="Search"><SearchIcon class="h-4 w-4" /></Button>
```

```svelte
<!-- after: 32px, as declared -->
<Button size="sm" class="w-8 px-0" aria-label="Search"><SearchIcon class="h-4 w-4" /></Button>
```

Or pick the size whose padding fits the icon. **Nothing reports the change** — grep for
`<Button[^>]*class="[^"]*\bw-\d` and give every icon-only hit `px-0`. Label buttons are
unaffected: an unclipped flex item's automatic minimum is still its label.

## 8.15.0

### `SidebarLayout`'s `sidebar` slot key is now `sidebarPanel`

`<SidebarLayout slotClasses>` forwards each `sidebar`-prefixed key to the `<Sidebar>` it
embeds. Four of them already named the Sidebar slot they reach — `sidebarBackdrop` to
`backdrop`, `sidebarHeader` to `header`, and so on. The fifth, `sidebar`, reached `panel`
under a name that matched nothing.

```svelte
<!-- before -->
<SidebarLayout slotClasses={{ sidebar: 'bg-neutral-900' }} />
```

```svelte
<!-- after -->
<SidebarLayout slotClasses={{ sidebarPanel: 'bg-neutral-900' }} />
```

**A compile error, not a silent no-op**: `sidebar` has left the union, so every call site and
every `<BlocksProvider>` entry naming it fails to build. Grep for `sidebar:` _inside a
`slotClasses` object_ — the snippet props `sidebar`, `sidebarHeader` and `sidebarFooter` are a
different namespace and are unchanged.

The rename is what makes the forwarding derivable: the union is now
`` `sidebar${Capitalize<SidebarSlots>}` `` and the runtime map walks the same slot config, so
the two halves cannot disagree. Under the old hand-written pairing, three edits compiled while
reaching no element — a mistyped source key, a swapped pair, and a deleted line.

### `<BlocksProvider>` slot names are checked against the component

`defaults` and `presets` took any string as a slot name under any component name. A key the
component cannot paint reached no element, changed no markup, and read exactly like a rule
that was simply not matched. Both records — and the `class` record inside an `overrides`
rule — now take the slot names of the component their key names.

```svelte
<!-- before: compiled, painted nothing -->
<BlocksProvider defaults={{ LineChart: { slotClasses: { arc: 'fill-brand' } } }}>
```

```svelte
<!-- after: `arc` is a donut's wedge; a line chart paints `mark` and `point` -->
<BlocksProvider defaults={{ LineChart: { slotClasses: { mark: 'stroke-brand' } } }}>
```

**A key that never resolved is now a compile error**, which is the change: the same
narrowing a component's own `slotClasses` prop already had, on the surface a project
configures once. Expect it to fire on config written before this release, at the keys that
were doing nothing.

The names come from each component's `slotClasses` prop, so the provider admits exactly what
the call site admits — no more and no less. That includes the slots a component reads past
the `tv()` config the cascade resolves under its name — `NumberInput`'s `stepper` and
`stepperButton`, which `Input`'s config never declares; `SidebarLayout`'s five `sidebar*` keys
and `Guide`'s `next`, `prev` and `skip`, which their own configs do not; `base` on `Popover` and
`Separator`, whose configs carry no slot map at all — and it excludes what a component
deliberately leaves out: `SegmentGroup` has no `item`, because `SegmentItem` owns that one.

**A wrapper of your own keeps compiling.** A name this package does not export takes any slot
key, because its slots live in your markup where nothing here can see them — so
`defaults={{ MoneyField: … }}` beside `resolveSlotClasses(config, 'MoneyField', …)` is
unaffected, as are the components of `@urbicon-ui/auth`. The cost is that a **mistyped
component name** is indistinguishable from one of those: `defaults={{ Butoon: … }}` is still
accepted and still reaches nobody.

Two names are worse than that, because the compiler _confirms_ them. `CalendarHeader` and
`FormField` declare a `slotClasses` prop but never resolve it through the provider —
`CalendarHeader` takes its classes off the Calendar context, `FormField` reads its own prop
directly — so an entry under either narrows to the right slot names, completes in your editor,
and reaches no element. Neither accepted provider configuration before this release either;
style them at the call site.

**Where it is blind.** These records are weak types — every property optional — so the base
rule is that only an object with _no_ key in common is rejected. What catches a wrong key
_beside_ a right one is excess-property checking, and that applies to a **fresh object
literal**. How your config reaches the attribute therefore decides how much of it is checked:

| how the config reaches the provider                                    | wrong key alone | wrong key beside a right one |
| ---------------------------------------------------------------------- | --------------- | ---------------------------- |
| written inline in the attribute                                        | error           | error                        |
| inline but spread in — `{ mark: 'ok', ...rest }`                       | error           | **accepted**                 |
| a plain `const`, no type annotation                                    | error           | **accepted**                 |
| a `const` with `satisfies Record<string, ComponentDefaults>`           | error           | **accepted**                 |
| a `const` with `as const`                                              | error           | **accepted**                 |
| returned from a function                                               | error           | **accepted**                 |
| a `const` annotated `Record<string, ComponentDefaults>` or `PresetMap` | **accepted**    | **accepted**                 |

Measured on `<BlocksProvider defaults={{ LineChart: … }}>`, every cell. The
wrong-key-_beside_-a-right-one column needs excess-property checking, which only reaches a
**fresh object literal** written into the attribute; without it the weak-type rule is all that is
left, and that rejects only an object sharing _no_ key with the target. Rows three to six are one
way of losing it — they put the record in a variable first, `satisfies` and `as const` included,
which check the value and still leave a variable behind. Row two loses it for a second reason:
excess-property checking does not apply to properties brought in by a spread, so a fresh literal
in the attribute is not enough on its own.

**The last row is the one that costs you the most.** `Record<string, ComponentDefaults>` was
this prop's own type until this release, and `PresetMap` is still exported — so annotating a
theme module with either is the natural thing to reach for, and it turns the check off
completely, including the wrong-key-alone case every other row still catches. There is no
diagnostic; the annotation widens the key type back to `string` before the provider ever sees
it.

**Write `satisfies` where you would have written the annotation.** It does not buy back the
last column — it checks against `ComponentDefaults<string>`, where any slot name is legal, and
hands on a variable — but it keeps the literal keys, so the provider still narrows per
component and the wrong-key-alone case is reported again:

```ts
// no check at all
export const theme: Record<string, ComponentDefaults> = { LineChart: { … } };
// the alone column back
export const theme = { LineChart: { … } } satisfies Record<string, ComponentDefaults>;
```

For the full check, write the object into the attribute.

### A wrapper's `overrides` match the state its inner component is in — `wrapperActiveProps` is gone

`NumberInput`, `CurrencyInput`, `LocaleSwitcher` and `ConfirmDialog` are wrappers: each hands
the styling contract to one component (`Input`, `Select`, `Dialog`) and resolves the cascade
under its own name, so a preset written for the number field does not dress every text field.

That resolution used to happen **in the wrapper**, which runs before the component it wraps.
It could only rebuild that component's variants out of what its caller had written, filling
the rest in from the inner `tv()` config's defaults — and three kinds of axis are not
reconstructable that way. Two of them made a rule paint a state the component was never in,
which looks like a success. **Eight axes change their answer**, measured:

| kind                      | axis                                                           | before                                                                | now                                                                                |
| ------------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| derived — computed inside | `tier`, in a `commit` tier context                             | `{ tier: 'modify' }` fired; `{ tier: 'commit' }` did not              | the rendered tier answers                                                          |
| derived — computed inside | `messageType`, on `<NumberInput error="…">`                    | `{ messageType: 'helper' }` fired; `{ messageType: 'error' }` did not | `error` answers                                                                    |
| derived — computed inside | `hasRightIcon`, on every `<NumberInput>` and `<CurrencyInput>` | `{ hasRightIcon: false }` fired on **every** one of them              | the rendered field answers — `true` wherever a stepper or a suffix symbol is drawn |
| derived — computed inside | `hasLeftIcon`, e.g. `<CurrencyInput symbolPosition="prefix">`  | `{ hasLeftIcon: false }` fired even with a left symbol                | `true` wherever a left icon or symbol is drawn                                     |
| coerced                   | `error` (a `string` prop, a boolean axis)                      | `{ error: 'too large' }` fired; `{ error: true }` never did           | `{ error: true }` fires, the string does not                                       |
| owned                     | `open` on Select                                               | `{ open: false }` fired even while open                               | the listbox state answers                                                          |
| per slot call             | `iconPosition` on Input                                        | fired under the wrapper's name, never under `Input`                   | fires under neither                                                                |
| per slot call             | `selected` on Select                                           | fired under `LocaleSwitcher`, never under `Select`                    | fires under neither                                                                |

The two `has*Icon` rows are the ones most likely to be holding a style up today, because a
wrapper could never write those axis names — its props are `leftIcon` / `rightIcon` — so the
stand-in always answered `false` and a rule keyed on `false` reached **every** instance. It
now reaches none of the ones that draw an icon.

The name now travels **down**: the wrapper passes its name, `preset` and instance
`slotClasses` to the component it wraps, and that component resolves the cascade against the
variants it is actually rendering with. The rung order is unchanged —
`Input.defaults → Input.overrides → Input.preset → Input.preset.overrides` and then the
wrapper's own four rungs and its instance `slotClasses` last — so `defaults: { Input: … }`
still reaches the field inside a `<NumberInput>`, and a preset registered for `NumberInput`
still reaches no plain `<Input>`.

**What it costs you.** Nothing at a call site. A rule you wrote under a wrapper's name against
one of the axes above changes its answer — always to the answer the plain inner component
already gave, so the fix is to write the rule the way you would write it under `Input`,
`Select` or `Dialog`.

`wrapperActiveProps` is **removed** from the package root; a call to it is a compile error.
It only ever existed to build that stand-in condition object. If you wrote your own wrapper
with it, `resolveSlotClasses` is unchanged and still exported — hand it the condition object
you want matched instead of the helper's reconstruction:

<!-- typecheck -->

```ts
import {
  getBlocksConfig,
  getTierContext,
  resolveSlotClasses,
  inputVariants
} from '@urbicon-ui/blocks';

const config = getBlocksConfig();
const tierCtx = getTierContext();
const variant = 'outlined';
const size = 'md';
const disabled = false;
const error: string | undefined = undefined;
const leftIcon: unknown = undefined;
const tier: 'commit' | 'modify' | undefined = undefined;
const preset: string | undefined = undefined;
const slotClassesProp: Record<string, string> | undefined = undefined;

const slotClasses = resolveSlotClasses(
  config,
  'MoneyField',
  preset,
  // Was `wrapperActiveProps(inputVariants.config, { variant, size, disabled })`.
  // Name the axes you can speak for; the resolver answers the rest from the config.
  {
    variant,
    size,
    disabled,
    // The two coerced/derived axes are yours to compute — `error` is a `string`
    // prop and a boolean axis, `messageType` follows from it. `DatePicker` in
    // this package writes exactly this pair.
    error: !!error,
    messageType: error ? 'error' : 'helper',
    // `hasLeftIcon` is `!!leftIcon` inside Input — nothing else feeds it.
    hasLeftIcon: !!leftIcon,
    // And the tier context is public.
    tier: tier ?? tierCtx?.tier ?? 'modify'
  },
  slotClassesProp,
  inputVariants.config
);
```

**What you can still reach, and the two things you cannot.** The mechanism the library's own
wrappers now use is internal, but most of what it buys them is not: an axis the inner component
_derives from a value you hold_ you can derive too, as above. `hasLeftIcon` belongs in that
group — it is `!!leftIcon` and nothing else feeds it, so a wrapper holding that prop writes the
axis exactly.

Two stay out of reach. `open` on `Select` is the inner component's own runtime state and nothing
above it can read it. `hasRightIcon` is the boundary case, and not for the reason it looks like:
with `clearable` set and a value present, Input renders a clear button, and that **creates** a
right icon where the wrapper passed none — measured, `<Input clearable value="x">` with no
`rightIcon` is `hasRightIcon: true`, so a wrapper writing `!!rightIcon` answers `false` for a
field that is `true`. Swapping a passed `rightIcon` _for_ the clear button is not a divergence:
the axis reads `true` either way. For those two, register the rule under the inner component's
own name (`Input`, `Select`) and keep your wrapper's name for the unconditional `slotClasses`
and presets.

### Conditional `overrides` match the variants a component names

A `overrides` rule used to be matched against the raw object a component happened to hand the
resolver. It is now matched against that component's **effective** variants: every axis the
component names, at its value, or at its `tv()` config's `defaultVariants` value where it
named the axis but left it `undefined`.

**Rules that used to do nothing now fire**, and that is the point of the change. Counting
(component, prop) pairs over `disabled`, `readonly` and `error` — the three a project-wide
rule reaches for — the `false` side matched on **12 pairs before and 47 after**, across 27
components, with none lost. It was unmatchable on the other 35 because a component carried
`disabled: disabled || undefined` and the matcher saw no `disabled` at all. The same holds
for any axis a call site left at its default: `{ size: 'md' }` now matches a component
nobody passed a `size` to.

**Nothing reports this.** Not the compiler — `ConditionalOverride`'s index signature accepts
any key — and not the runtime, which skips a non-matching rule without a word. The only
signal is visual. Before you ship, walk the `overrides:` arrays in your `defaults` and
`presets` and ask of each rule: _is this condition true of more components than I meant?_ The
two that changed most:

- a rule keyed on a value that is also the config default (`{ variant: 'outlined' }` where
  `outlined` is the default) now matches every instance, not only the ones that spelled it out;
- a rule keyed on `false` for a boolean axis now matches, where it previously never did.

Rules keyed on an axis the component does **not** name still match nothing — that is
deliberate, and it is what keeps a rule on `SegmentItem`'s `disabled` from painting the
sibling that is not disabled.

### `stepState` → `state`, `stepDisabled` → `disabled`

The two Stepper axes are renamed to the props they describe. **Two failure modes, neither of
them silent:**

- `stepperVariants({ stepState: … })` and the `StepperVariants` type are compile errors — both
  are exported, so TypeScript names the line.
- An `overrides` rule written as `{ stepState: 'active' }` still compiles: the index signature
  accepts any key. It stops matching, and a development build reports it:

```
[BlocksProvider] The `overrides` rule under defaults for component "Stepper" conditions on
"stepState", which is neither one of the variant props this rule is matched against nor an
axis of the `tv()` config behind them. Keys that can match here: orientation, size, variant,
tier, disabled, clickable. That config also declares optionalNote, state, separatorComplete,
handed to a slot function per element rather than carried per component; …
```

**Read the two lists as the different things they are.** `stepperVariants` declares `state`,
but `Stepper` hands it to a slot function per step rather than carrying it for itself — so
`{ state: 'active' }` under the `Stepper` key matches nothing either, and that rule belongs
under `StepperStep`. Only the keys after _"Keys that can match here"_ are worth rewriting to.

The report needs the component to render under the provider, so a rule under a component that
no page you opened mounts stays quiet. Grep for `stepState` and `stepDisabled` across your own
source, including the string keys inside `defaults` / `presets`.

### `resolveSlotClasses()` takes the component's `tv()` config

Only affects you if you wrote your own wrapper around a blocks component; the components
themselves are updated. The call gains a required sixth argument, so an old five-argument call
is a compile error rather than a silent behaviour change:

```svelte
<script lang="ts">
  import { getBlocksConfig, resolveSlotClasses } from '@urbicon-ui/blocks';
  import { inputVariants } from '@urbicon-ui/blocks';

  const config = getBlocksConfig();
  const slotClasses = $derived(
    resolveSlotClasses(
      config,
      'MoneyField',
      preset,
      { variant, size, disabled },
      slotClassesProp,
      inputVariants.config // ← new: the config the axes above belong to
    )
  );
</script>
```

Pass the config the condition object's axes come from — for a wrapper that is the **inner**
component's config. Nothing checks that pairing, so a mismatched config silently matches rules
against the wrong axes.

### Sparkline took the charts' slot names

Two `slotClasses` keys on `<Sparkline>` are spelled differently. `root`, `svg` and `area` are
unchanged.

| before  | after      | reaches                                                  |
| ------- | ---------- | -------------------------------------------------------- |
| `line`  | `mark`     | the stroked trend path                                   |
| `point` | `endPoint` | the one dot at the last value, drawn with `showEndPoint` |

```svelte
<!-- before -->
<Sparkline
  data={values}
  area
  showEndPoint
  slotClasses={{ line: 'opacity-70', point: 'stroke-surface-base stroke-[2px]' }}
/>
```

```svelte
<!-- after -->
<Sparkline
  data={values}
  area
  showEndPoint
  slotClasses={{ mark: 'opacity-70', endPoint: 'stroke-surface-base stroke-[2px]' }}
/>
```

`mark` is what `<LineChart>` and `<AreaChart>` already call their stroked series path, so a
sparkline and a line chart now take the same key for the same thing. One place it does not
carry over unchanged: on `<AreaChart>` `mark` is folded onto the filled band as well as the
top edge, so an entry there reaches two paths per series — use `areaOutline` for the edge
alone and `area` for the band. A sparkline's `mark` reaches the trend path only; its band is
`area`.

The end marker did **not** become `point`. On a chart `point` is one circle per series _and_
datum under `showPoints` — three series over twelve values is 36 circles — while on a
sparkline it is a single circle at the last value. Reusing the word would have made a class
written for one read as portable to the other while landing on a different number of
elements, and nothing reports that: the key resolves either way.

**Five places can carry a slot key, and written inline every one of them is reported.** Each
old key fails against the same slot names: `'line' does not exist in type
'Partial<Record<SparklineSlots, string>>'`. Measured, all five:

| where the key sits                                             | written inline | reached through a variable  |
| -------------------------------------------------------------- | -------------- | --------------------------- |
| the `slotClasses` prop                                         | error          | only if no key is in common |
| `defaults={{ Sparkline: { slotClasses } }}`                    | error          | only if no key is in common |
| `defaults={{ Sparkline: { overrides } }}` (its `class` record) | error          | only if no key is in common |
| `presets={{ Sparkline: { … : { slotClasses } } }}`             | error          | only if no key is in common |
| `presets={{ Sparkline: { … : { overrides } } }}`               | error          | only if no key is in common |

The second column is one rule, not five: a target whose properties are all optional rejects
only an object with _no_ key in common, and the excess-property check that catches a wrong key
_beside_ a right one applies to a fresh object literal. So `{ root, line, point }` written into
the attribute is an error, and the same object held in a `const` is not. One form is quieter
still — a `const` annotated `Record<string, ComponentDefaults>` or `PresetMap` reports nothing
at all; see the table under
[`<BlocksProvider>` slot names are checked against the component](#blocksprovider-slot-names-are-checked-against-the-component).

**One grep finds all five: `Sparkline`.** Not `Sparkline:` — a formatter set to
`quoteProps: "consistent"` quotes every key in an object as soon as one of them needs it, so
your provider config may well read `'Sparkline':`, and a computed `[SPARKLINE]:` key misses
too. And not `slotClasses`, which never appears in an `overrides` rule: those write `class:`.

The four provider rows are also why grepping your markup alone is not enough for the cases the
second column lets through. That config sits under the string key `'Sparkline'`, nowhere near a
`<Sparkline>` tag.

A development build reports all five for you. The component checks the _resolved_ slot map,
downstream of every source, and warns when a sparkline mounts with a stale key in reach:

```
[Sparkline] slotClasses.line no longer resolves: `line` is now `mark`, `point` is now
`endPoint`. Check the instance prop and any <BlocksProvider> defaults, presets or overrides
under the 'Sparkline' key.
```

The check runs at mount. Changing a provider config under an already-mounted sparkline
restyles it without warning again, so re-mount — or reload — after editing one. Production
builds drop the check entirely.

Reading the _resolved_ map is what buys the four provider rows, and it is also the check's one
blind spot: a stale key inside an `overrides` rule is only in the resolved map when that rule
**matches**. A rule whose condition is never true carries its stale key silently — measured,
by keying one on an axis `Sparkline` does not name. That costs nothing here, because the rule
does nothing either; but it means the warning answers "a stale key is reaching this
sparkline", not "your config has no stale keys". The grep above is what answers the second.

## 8.14.0

### `class` is its own source in the class fold

An instance `class` and a `slotClasses` entry that reach the same element used to land in the
attribute together, and the stylesheet's emit order decided which one painted. `class` is now
the strongest source of the cascade (`defaults.slotClasses → … → instance.slotClasses → class`)
in its own right: where the two collide in the same Tailwind bucket, only the `class` one
survives.

```svelte
<EmptyState class="py-4" slotClasses={{ base: 'py-8' }} />
<!-- 8.13: class="… sm:py-20 py-8 py-4" — the stylesheet decides -->
<!-- 8.14: class="… sm:py-20 py-4"      — py-8 is stripped -->
```

**Nothing reports this.** Both props type-check exactly as before, and the resolver drops a
stripped class without a word; the only signal is visual, on an element that carried both. Grep
for `class=` beside `slotClasses=` on the same element, `class={` included. A `slotClasses`
entry that reaches the element through a `<BlocksProvider>` `defaults` or `presets` block is
folded into the same resolved record before `class` meets it, so an instance `class` strips it
the same way — that pair does not show up in the markup grep. Where the two collide, the value
you see now is the `class` one; if it was the other you wanted, move it into `class` or drop the
`class` half.

Within one prop nothing changed: `class="rounded-md rounded-t-none"` is still one source, so an
author-paired set survives, and so does a `slotClasses` string with two classes in one bucket.

**Restart the dev server after upgrading.** A server that was already running keeps serving
what it already transformed — the pre-bundle in `node_modules/.vite` on the client, its module
cache on the server — so the old fold stays in effect until you restart it.

### An instance `unstyled` reaches the components it renders

`<DatePicker unstyled>` stripped its own root and left the `<Input>` it renders with every
default class, where `<BlocksProvider unstyled>` stripped both. Every component that declares
`unstyled` and renders another public component now forwards the flag, so the instance flag and
the provider flag remove the same thing. `<Skeleton unstyled>` also lost its `gap-2`: the gap
moved into the `wrapper` slot so that a documented instance prop no longer loses to a provider
default, and `unstyled` now removes it like every other default.

**Nothing reports this either** — the flag type-checks as before, and the embedded control
simply renders bare. Grep for `unstyled` on `DatePicker`, `DateRangePicker`, `ConfirmDialog`,
`Pagination`, `PaginationItem`, `Menu`, `CommandPalette`, `FileUpload`, `AvatarGroup`, `Guide`,
`Calendar`, `Planner` and `ResourceTimeline` (the flag now reaches their header parts), the Chat
family (`ChatMessage`, `ChatMessageList`, `CitationChip`, `ReasoningDisclosure`, `ToolCallCard`,
`A2UIView`) and on `Skeleton`. If the
embedded control was meant to keep its look, write the classes you want back through
`slotClasses`, or hand the control in as `children` where the component takes them — the flag
never reaches those.

### The shadow scale left the colour namespace

The five box-shadow steps are declared as `--blocks-shadow-scale-xs` …
`--blocks-shadow-scale-lg`. They were `--color-shadow-xs` … `--color-shadow-lg`.

**Nothing changes unless your own theme overrides a step.** Every value is identical, the
layering is unchanged — `interaction.css` still republishes each step as
`--blocks-shadow-<step>` on `:root` — and so is the name your markup uses:
`shadow-[var(--blocks-shadow-md)]` and `--blocks-shadow-tint` are untouched.

If you do override one, move it:

```css
/* before */
@theme {
  --color-shadow-md: 0 10px 15px -3px oklch(0.22 0.03 55 / 0.18);
}
```

```css
/* after */
@theme {
  --blocks-shadow-scale-md: 0 10px 15px -3px oklch(0.22 0.03 55 / 0.18);
}
```

Nothing reports the old spelling — not CSS, not TypeScript — and leaving it behind costs more
than the override it stops feeding. `--color-*` is the namespace Tailwind mints a colour
utility from for every key in it, so a `--color-shadow-md` still sitting in your theme
re-creates, inside your build, the exact defect this release removes: Tailwind emits
`.text-shadow-md { color: var(--color-shadow-md) }` after `.text-primary`, a multi-layer
shadow list is invalid at computed-value time as a `color`, and on an inherited property
invalid means `inherit` rather than "ignored" — so `text-primary text-shadow-md` renders the
parent element's colour. **Grep for `--color-shadow-` before you ship.**

Why the steps did not move into `--shadow-*`, Tailwind's own box-shadow namespace: this scale
sits one rung off it — `base`/`md`/`lg` carry the geometry Tailwind ships as `md`/`lg`/`xl` —
so a step there would silently retune `shadow-md` and `shadow-lg` for every consumer.
`--blocks-*` is the library's own prefix and mints no utility at all.
