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
