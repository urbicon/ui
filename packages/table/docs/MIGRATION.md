# Migrating `@urbicon-ui/table`

Breaking changes to the table, newest first: what moved, what it costs you, and what to grep for
before you ship.

Entries are headed by the release that shipped the change — an 8.x minor until the launch is
announced, see
[VERSIONING.md § The pre-launch window](https://github.com/urbicon/ui/blob/main/docs/VERSIONING.md#the-pre-launch-window).

This file starts at 8.49.0. The view-state rewrite of v8 and the changes up to 8.46.0 are in
[MIGRATION-V8.md](https://github.com/urbicon/ui/blob/main/packages/table/docs/MIGRATION-V8.md),
which ships in the same tarball. The components the table is built from break separately, see
[the blocks guide](https://github.com/urbicon/ui/blob/main/packages/blocks/docs/MIGRATION.md).

## 8.60.0

### The files inside `dist` moved

Code and CSS are in `dist/src`, declarations in `dist/types`. Imports by package name resolve as
before; a path into `dist` does not. What to search for, and what changes with TypeScript 7 under
`moduleResolution: "nodenext"`, is in
[the blocks guide](https://github.com/urbicon/ui/blob/main/packages/blocks/docs/MIGRATION.md#the-files-inside-dist-moved).

## 8.59.0

### Rows with action buttons are taller on a touch screen

The buttons in a row, from `TableColumns.actions()` or `TableColumns.copy()`, are 44 px high on a coarse
pointer, as every Button of `blocks` is now, so the row grows by 12 to 20 px. With a mouse the buttons
keep their size. To keep the old height for one table, set `style="--blocks-touch-target-min: 0px"` on
an element around it.

A row that shows none of its `TableColumns.actions()` is as high as the others now, with a mouse too.
It was lower at `md` and `lg`, and a `virtualized` table, which takes the height of one row for all,
jumped while scrolling. A cell of your own that shows a Button or a field in some rows only still
does that on a touch screen: put the class `blocks-touch-height` on the element around it, or give the
Button `min-h-0`.

## 8.58.0

### A column title starts where its content starts

The title sat 4 px left of the content at `sm`, 8 px at `md` and 12 px at `lg`. It has the padding of
the cells now, so a column no wider than its title grows by 8, 16 or 24 px, and a table that just
fitted can scroll sideways. Drop a `slotClasses.headerCell` of your own that closed the gap. To go back
to the old padding, pass it there: `px-0.5`, `px-1` or `px-2`.

A `virtualized` table never grows a column. If yours has a `width` that just held the title and its
menu button, add those 8, 16 or 24 px, or the next head covers part of the button.

`TableColumns.status()` is `8.5rem` wide by default and `TableColumns.copy()` `8rem`, both were
`100px`. Pass a `width` for another one.

The heads of the group, selection and expand columns are as they were. If you render the `header`
snippet with `tableHeaderVariants()`, take the new slot `controlCell` for them and `cell` for the
titles.

## 8.57.0

### The table asks for a `blocks` of the same minor

The peer range is `~` and the version of the table, `~8.57.0` in this release, no longer `^8.0.0`: the
same minor, and no older patch. A new table on an older `@urbicon-ui/blocks` could fail
in the build on an export that `blocks` did not have yet, and nothing said why. Raise both in one install.
npm refuses the table alone with `ERESOLVE`, and pnpm 11 warns. Bun 1.5 says nothing, so check it
yourself there.

## 8.56.0

### A row has a `data-row-key`, no `id`

The `id` of a row was the DOM `id` of its `<tr>`, so a row with `id: 'main'` was a second `#main` beside
the `<main id="main">` of the page, and two tables could hold the same `id`. The value is in
`data-row-key` now, and the name of a group in the `data-group-key` of its header, which was
`id="grouped-item-…"`.

```sh
rg -n "getElementById|querySelector(All)?(<[^>]*>)?\(.#|href=\{?.#|#grouped-item-|tr\[id" --glob '*.{svelte,ts,js,css}' .
```

It finds the usual ways to look something up by `id` or link to it; those that name a row are affected.
Look for `location.hash` and the locators of your tests as well. The `data-testid` of the rows is as it
was.

- **You look a row up by its `id`:** ask the table for it, `table.querySelector('tr[data-row-key="42"]')`.
- **You link to a row with `#42`:** put the `id` on an element in a cell of your own.

### `onSelectionChange` stays quiet at the start

It fired once when the table appeared, with nothing selected. It waits for a selection now. One that
is there from the start (`selectedIds`, `initialSelectedIds` or a stored one) is still reported.

```sh
rg -n "onSelectionChange" --glob '*.{svelte,ts,js}' .
```

- **You relied on that first call** to set a state of yours: start it with an empty list.

### A `StatusBadge` with `onClick` is a button

Without `interactive: true` beside it, `onClick` answered the pointer only: the badge had no role, no
tab stop and no Enter. It has them now, as `DateCell` and `NumberCell` do, and its hover style.

```sh
rg -n "component: ?StatusBadge|<StatusBadge|\.status[<(]" --glob '*.{svelte,ts,js}' .
```

- **You pass `interactive: false` with an `onClick`:** the click goes to the row now and no longer calls it.

### A boolean is written in the language of the table

A column without a `formatter` wrote "Yes" and "No" in every language. A German table writes "Ja" and
"Nein". A group of booleans is headed by the same words instead of `true` and `false`, and the group
"Unassigned" by "Nicht zugeordnet". `groupOrder` still takes `'true'`, `'false'` and `'Unassigned'`.

```sh
rg -n "groupBy|groupOrder" --glob '*.{svelte,ts,js}' .
rg -n "\b(Yes|No|Unassigned)\b" --glob '*.{test,spec}.*' .
```

- **A test looks for the English words in a German table:** use the German ones.

### `DateCell`: `datetime` shows the time, `0` is a date

`format="datetime"` wrote the date alone. It adds the time now, like `showTime`, except for a day
without one. The number `0` is the first moment of 1970 here, as it is for sorting and filtering; it
drew the fallback before. If your data uses `0` for "never", make it `null`.

The cell still writes the calendar of its locale: under `th` it shows 2569 where the `DatePicker` and
the `Calendar` of blocks show 2026.

## 8.55.0

### Row actions show their intent under the pointer

The delete button of `ActionButtons` turns red under the pointer, and a button in `extraActions` with an
`intent` takes the colour of that intent. At rest they look as before. Until now `intent` changed nothing
but the focus ring.

```sh
rg -n "extraActions|onDelete|actionCellVariants" --glob '*.{svelte,ts,js}' .
```

- **An extra action should stay grey:** leave out its `intent`.
- **You call `actionCellVariants` yourself:** `destructive: true` is `intent: 'danger'` now.

### A disabled `LinkCell` is not an `<a>`

It is a `<span role="link" aria-disabled="true">`. Before, it kept its `href`: `disabled` stopped the
pointer, but Tab still reached the link and Enter followed it. `onClick` was called then, too.

```sh
rg -n "LinkCell|\.link[<(]" --glob '*.{svelte,ts,js}' .
```

- **A test looks for the `<a>` of a disabled link**, or for its `href`: ask for
  `getByRole('link', { name })` and `aria-disabled`.
- **Its label is cut by `maxLength`:** the cut text is its name now, and the whole label is in the
  `title` of the cell. An active link is still named by the whole label.

### A clickable `CustomCell` is named by its content

It was called "Interactive cell" in every row, and a screen reader never said what the cell shows.

```sh
rg -n "Interactive cell|Interaktive Zelle|interactiveCell" --glob '*.{svelte,ts,js}' .
rg -n "component: ?CustomCell|<CustomCell|\.custom[<(]" --glob '*.{svelte,ts,js}' .
```

- **A test finds the cell by the old name:** use the text of the cell.
- **The cell shows only an icon:** pass a `title`, which is the name then.
- **You translate the table yourself:** the key `aria.interactiveCell` is gone.

## 8.54.0

### The copy button and the row actions are `neutral`

`CopyButton` (`TableColumns.copy`), the view button of `ActionButtons` and those of its `extraActions`
that name no `intent` were `secondary`. They are `neutral` now, so `themes/ink.css` shows your signal
only where you ask for it. The copy button changes its colour in every theme. The action icons look as
before; what changes is their focus ring.

```sh
rg -n "\.copy[<(]|component: ?CopyButton|extraActions|intent: ?\[?['\"]secondary" --glob '*.{svelte,ts,js}' .
```

- **The copy button should keep the colour:** draw the column with a `cell` of your own that holds the
  `CopyButton` of `@urbicon-ui/blocks` with `intent="secondary"`.
- **An extra action should keep the ring:** give it `intent: 'secondary'`.
- **You have an override in `BlocksProvider` for `variant: 'ghost', intent: 'secondary'`** that takes the
  colour out of these buttons: it no longer reaches them. Delete it, unless other ghost buttons of yours
  rely on it.

## 8.53.0

### `fit="viewport"` keeps room for the rows

The box ends at the bottom of the viewport, as before. If the content above it takes so much that the
rows would get less than 40% of the viewport, or less than `10rem`, they keep that much now and the
page scrolls. Before, they shrank with the rest, down to nothing on a phone with a filter card above
the list, while the pagination still read "1–6 of 6".

```sh
rg -n 'fit="viewport"|--blocks-table-avail-top|data-fit' --glob '*.{svelte,ts,js,css}' .
```

- **You gave the box a least height yourself**, with a rule like
  `[data-fit='viewport'] { max-height: max(24rem, calc(100dvh - var(--blocks-table-avail-top, 0px))) }`:
  delete it. It still works, but it counts a wrapped toolbar as part of its `24rem`.
- **The page must not scroll beside the table:** put less above it. A shell that cannot scroll at all
  looks as before until the rows have less than `10rem`. Then they keep that much, and the whole box
  scrolls, toolbar and pagination included.
- **The table starts below the first screen:** the box was as tall as the viewport there and has the
  height above now. For the old height, set
  `slotClasses={{ container: 'max-h-dvh' }}`.
- **A rule of yours reads `--blocks-table-avail-top`:** the value is the plain distance to the top of
  the page now, and no longer `0px` once it passes the height of the viewport. Give the rule a lower
  limit.

## 8.52.0

### A column's `width` holds its text

Text longer than the `width` of its column ends in an ellipsis now. Before, the column grew to the
longest text on one line and pushed the ones after it out of view, except in a `virtualized` table. If
the table has room to spare, a column still gets wider than its `width`, and the text uses the room.

You are affected where a column with a `width` holds text longer than it. Your columns with a `width`:

```sh
rg -l0 '@urbicon-ui/table' --glob '*.{svelte,ts,js}' . | xargs -0 rg -n '\bwidth: '
```

- **The text should be whole:** leave `width` out, or set a larger one.
- **It should wrap:** draw it in a `cell` of your own.
- **It is a number or an amount:** set `dataType: 'number'`, and the column grows for it. The column's
  filter then compares numbers instead of text, numbers that arrive as strings sort by value, and the
  menus offer totals unless you set `summable: false`.
- **`width: '1px'` was there to fit the column to its content:** write `'1%'`.

This is about text the table writes, and about `LinkCell`, `UserAvatar` and a `CustomCell` with
`content` as the column's `component` (`TableColumns` sets them for you). The column grows as before
for the header, the summary, the other built-in cells and whatever your own `cell` or `component`
draws, a `LinkCell` inside it included. A percentage, `auto` and `max-content` hold no text, as before.

`LinkCell` and the vertical `UserAvatar` also stay inside the cards on a phone and the columns of a
`virtualized` table now. They were drawn over the edge there.

### Hovering a cell shows the text in it

The `title` of a cell is its text as the `formatter` wrote it, no longer the raw value. If your
`formatter` rounds ("1.2 M"), the exact number is gone from the hover; put it in the text or draw the
cell yourself. A cell drawn by your own `cell` or `component` keeps the value as its `title`, but a
`Date` or a boolean in it reads as the table writes it, and an object has none.

`LinkCell` shows its label and the address on hover, and its accessible name is the whole label also
where `maxLength` cuts it. `CustomCell` shows its `content` unless you give it a `title`. A test that
finds a cell or a link by its title may need the new text, or `exact: true`.

## 8.50.0

### The pager keeps the focus while a page loads

With a server source, the built-in pager was `inert` while a page loaded, and the button you had pressed
lost the focus every time. Its buttons are `disabled` during that time now, and the one with the focus is
`aria-disabled`. Presses do nothing until the page is there, as before. A test that waits for `inert` to
go has to wait for the button. A `pagination` snippet of your own is still `inert` while a page loads.

```sh
rg -n "\binert\b" --glob '*.{test,spec}.*' .
```

## 8.49.0

### A row without an `id` is `'__index:3'`, not `3`

The table identifies such a row by its position in the list. That position was a number, so the
fourth row without an `id` and the row with `id: 3` were the same row to the table, and a list
holding both did not render. It is a string now. Rows that have an `id` of their own, a string or a
number, are not affected.

For rows without one, the new form is what you receive and what you have to pass:

- the ids of `onSelectionChange` and `state.selectedIds`, and `__index` on the rows a callback hands
  you;
- `selectedIds`, `initialSelectedIds`, `activeRowId`, `selectItem()`, `pushUpdate()`, `pushDelete()`
  and every other place that takes a row id;
- the row's DOM `id` and its test ids (`table-row-__index:3`).

A selection stored under `prefs.persistSelection` holds the old numbers and selects nothing after
the upgrade. TypeScript reports none of this, because an id may be either type. Giving the rows an
`id` ends the dependence on the position, and this one keeps the old numbers working. Where the row
type has no `id` at all, write `id: i`:

```ts
const rows = data.map((row, i) => ({ ...row, id: row.id ?? i }));
```

```sh
rg -n '__index|[sS]electedIds|onSelectionChange|activeRowId|persistSelection|expandedItemId' src
rg -n '(select|toggle)Item\(|is(Selected|RecentlyUpdated|PendingDelete)\(' src
rg -n 'push(Update|Delete)\(|getElementById' src
rg -n '\b(table-row|expanded-row|expand-button|selection-checkbox|mobile-card(-[a-z]+)?|grouped-item|cell)-(\d|\$\{)' src
```

### Rows may share an `id`

A list in which two rows carry the same `id` did not render. It does now. The rows stay one row to
everything that goes by `id`: they are selected, expanded, updated and deleted together, and a
warning in development names the ids. Only the first of them has the `id` as its DOM `id`; the others
get one in the `__index:` form, and so does a row with `id: '1'` below a row with `id: 1`.

### Live updates: one outcome per row

The buffer now holds one thing per row, whatever the feed sends:

- `pushInsert()` for a row the table holds replaces that row where it stands. The server total counts
  only rows that are new.
- `pushDelete()` drops an update that was waiting for the row, so `liveUpdateCounts` and the banner
  count one change where they counted two.
- A delete followed by an insert of the same id counts as one insert. The row goes to the end and is
  not selected, as before.
- A `pushUpdate()` followed by a `pushInsert()` of the same row leaves the inserted row as it came.
  The update is still merged in when the table does not hold the row yet.

```sh
rg -n 'liveUpdateCounts|push(Insert|Update|Delete)\(' src
```

### Groups follow the sort, also when their names are numbers

Groups stand in the order their rows arrive, behind the ones `groupOrder` names. Names that are whole
numbers (years, priorities) ignored both and always stood in ascending order in front of the others.
If you want them ascending, sort by that column:

```svelte
<Table
  {items}
  {columns}
  viewDefaults={{ groupBy: 'year', sort: { column: 'year', direction: 'asc' } }}
/>
```

```sh
rg -n '[gG]roupBy|groupOrder' src
```

### A sorted column has a different order

The table sorts in the browser as follows. Nothing changes where the server sorts.

- Rows without a value stand at the end, ascending and descending: `undefined`, `null`, `NaN`, an
  invalid `Date`, blank text, an empty array. The "Unassigned" group of a table grouped and sorted by
  the same column goes with them.
- Text follows the alphabet of the `<I18nProvider>` locale. It went by character code, so `Zoe` came
  before `anna`, and `Ärzte` after both. Digits count as numbers: `Room 9`, `Room 10`.
- A column that mixes types puts numbers first, then dates, booleans and text.
- `dataType` decides how text is read. `'number'` sorts `'-10'` before `'-5'`, and `'date'` sorts ISO
  timestamps by their moment, whatever their offset.

So declare `dataType: 'number'` for numbers that arrive as text. In a text column every run of digits
is a number of its own, and `'1.5'` now stands before `'1.25'`. The second search lists your columns.

```sh
rg -nU '\bsort\s*[:=]\s*\{|setSort\(|handleSort\(' src
rg -nU "\baccessor:|\.text(<[^>]*>)?\(\s*['\"]" src
```

### Filters skip rows without a value, and a date column filters by the day it shows

- `greaterThan` and `lessThan` read an empty value as 0, so "less than 10" also listed the rows that
  had no number. A row without a value now matches no filter, whichever operator it carries.
- On a `TableColumns.date()` column, a day in a filter is the day its cells show: in the `timezone` of
  its options, and without one where the reader is. It was the day in UTC, so for a reader in New York
  the filter could miss a row that showed the very day.
- A time without an offset (`'2021-03-15T09:00'`) matches the day written in it. It was read as the
  reader's local time and then compared to the day in UTC.
- A day that does not exist (`2021-02-30`) matches nothing.
- `Infinity` is a number: "greater than 10" matches it.
- Timestamps with microseconds or a short offset (`2021-03-15 09:00:00.123456+00`) are dates now.
  They matched no date filter.

Two uses of `TableColumns.date()` need `timezone: 'UTC'`: a `customFormat` that writes the day in UTC,
and rows that hold a day as midnight UTC, which west of Greenwich is the evening of the day before.

```ts
TableColumns.date('bookedAt', 'Booked', { timezone: 'UTC' });
```

Every other date column still counts days in UTC. If yours shows the reader's day (a `Date` without a
cell of its own, `component: DateCell`, a formatter that uses the local time), the new field
`timezone` makes the filter count the same one:

```ts
const column = { accessor: 'bookedAt', title: 'Booked', dataType: 'date', timezone: 'local' };
```

A filter value with a time but no offset, which only your own code can set, is read in the same time
zone, so in UTC on such a column. It was the reader's local time. Set `timezone: 'local'`, or pass
the offset.

The server does not know where the reader is. For `'local'`, and for `TableColumns.date()` without a
`timezone`, it counts days in UTC, and the browser counts in the reader's time zone from right after
hydration. A table that starts with a day filter can then swap a few rows at the edges of the day;
with a named time zone it does not.

```sh
rg -n '(greater|less)Than' src
rg -nU "dataType:\s*['\"]date['\"]|\.date(<[^>]*>)?\(\s*['\"]" src
rg -n 'customFormat|datetime-local' src
rg -nU "timeZone:\s*['\"]UTC['\"]|getUTC(Date|Day|Month|FullYear)\(" src
rg -nU 'toISOString\(\)\s*\.(slice|split|substring|substr)\(' src
rg -nU "new Date\(\s*['\"]\d{4}-\d{2}-\d{2}['\"]|T00:00(:00(\.0+)?)?Z" src
```

### The summary row shows the total, not a rounded one

- Sum, minimum and maximum were rounded to whole numbers: 4.70 and 3.60 made 8. They now keep the
  decimals the values have, and an average has up to two, or as many as the values. Values that come
  from a division (`5 / 12`) have no last decimal; what is computed from them has up to two.
- The total of a `TableColumns.number()` column has the format of its cells, so a currency column
  shows `€8.30`. It gets there through `formatter`, which these columns now have.
- A count is a plain number. It no longer goes through `column.formatter`, which turned five rows into
  `€5`. It leaves out `NaN`, invalid dates and blank text.
- `column.formatter` receives the locale as its third argument.

A `formatter` on the summary itself still decides, for a count too. Remove those you wrote only to get
the decimals back. A column with `component: NumberCell` needs a `formatter` of its own for its total.

```sh
rg -nU 'formatter\b' src
rg -nU '\bsummaries:|[sS]ummaryConfigs?\b' src
rg -nU 'component:\s*NumberCell\b' src
```

### `DateCell`: a day stays that day

- `'2021-03-15'` is drawn as March 15 everywhere; west of Greenwich it was March 14. It has no time, so
  `showTime` and `timezone` do nothing for it, the tooltip names none, and `datetime` is the day itself.
- `customFormat` and `onClick` receive such a day as local midnight; they received midnight UTC. East
  of Greenwich, `getUTCDate()`, `timeZone: 'UTC'` and `toISOString().slice(0, 10)` return the day
  before. Use `getDate()`, no `timeZone`, and `toIso()` from `@urbicon-ui/blocks/date`.
- A time without an offset (`'2021-03-15T09:00'`) is 09:00 in the `timezone` of the cell. It was 09:00
  where the reader is, converted to `timezone`.
- `format="relative"` counts hours up to a day and calendar days from there, the same in both
  directions. Two hours ahead is "in 2 hours", where it said "tomorrow", and the day before yesterday
  is "2 days ago", also when that is only 30 hours. A day without a time is "today", "tomorrow" or "in
  3 days".
- An invalid `Date` draws `fallback`; it took the table down. So does a day that does not exist, which
  was drawn as a day of the next month.

```sh
rg -nU "\bDateCell\b|\.date(<[^>]*>)?\(\s*['\"]" src
rg -nU "customFormat|getUTC(Date|Day|Month|FullYear)\(|timeZone:\s*['\"]UTC['\"]" src
rg -nU 'toISOString\(\)\s*\.(slice|split|substring|substr)\(' src
```

### `LinkCell` links only to addresses that lead somewhere

An address that is itself a script or a document (`javascript:`, `vbscript:`, `data:`) is drawn as an
invalid link, whether it comes from `urlKey`, from `href` or from `TableColumns.link()`. So is one the
URL parser rejects, such as `https://`. Every other scheme works as before, your own (`slack:`)
included. For a download made in the browser, link to a `blob:` address from `URL.createObjectURL()`
or draw the cell yourself with a `cell` snippet.

```sh
rg -n 'LinkCell|\.link\(' src
```

### `bindViewToStorage` works without storage

Where the browser blocks `localStorage`, the binding threw while the page was rendering. The view now
works and is not persisted, as the `prefs` channel already did. A `try` around the call can go.
