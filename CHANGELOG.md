# Changelog

All notable changes to this project will be documented in this file.
This changelog is automatically generated from [Conventional Commits](https://www.conventionalcommits.org).


## [8.60.0](https://github.com/urbicon/ui/compare/v8.59.0...v8.60.0) - 2026-12-30

### Breaking Changes
- Package with svelte-package 4, which splits dist into src and types ([#734](https://github.com/urbicon/ui/issues/734))
> **BREAKING:** a path into the `dist` of blocks, table, auth, docs, i18n or sveltekit-utils gains `src/` or `types/`.
- Move the workspace to TypeScript 7 ([#735](https://github.com/urbicon/ui/issues/735))
> **BREAKING:** a script on Bun can no longer import the extractor of the docs-gen package, which reads types through TypeScript 7 now.

### Bug Fixes
- **docs**: Correct what the site shows wrong, and keep every page inside a phone ([#732](https://github.com/urbicon/ui/issues/732))

### Documentation
- Make every component description the contract, not a second summary ([#733](https://github.com/urbicon/ui/issues/733))

## [8.59.0](https://github.com/urbicon/ui/compare/v8.58.0...v8.59.0) - 2026-12-30

### Breaking Changes
- **auth**: Tell the password manager whose password it is, and the browser which key to ask for ([#720](https://github.com/urbicon/ui/issues/720))
> **BREAKING:** `generateRegistrationOptions` and `generateAuthenticationOptions` take the passkeys, no longer their ids.
- **blocks**: Make buttons 44px high on touch, and keep a dialog off the window's edges ([#718](https://github.com/urbicon/ui/issues/718))
> **BREAKING:** buttons are 44px high on a coarse pointer, so a row or toolbar with a fixed height can need more room.
> **BREAKING:** a Dialog at the top keeps a distance to the edge, and padding in `slotClasses.dialog` takes effect.
- **blocks**: Give StreamingMarkdown heading anchors, a long-form size and rendered link content ([#725](https://github.com/urbicon/ui/issues/725))
> **BREAKING:** `children` in `renderers.link` of StreamingMarkdown is a snippet, not an array of nodes.
> **BREAKING:** a link to an `#anchor` in StreamingMarkdown opens in the same tab, whatever `linkTarget` says.
- **blocks**: Make fields 44px high on touch, like the buttons beside them ([#730](https://github.com/urbicon/ui/issues/730))
> **BREAKING:** fields are 44px high on a coarse pointer, so a row or toolbar with a fixed height can need more room.
- **blocks**: Give the hover lift a shadow step of its own, so a flat theme keeps its menus lifted ([#722](https://github.com/urbicon/ui/issues/722))
> **BREAKING:** a page that sets `--blocks-shadow-md` itself, on `:root` or for an area, sets `--blocks-shadow-hover` beside it to reach the buttons.
- **blocks**: Derive every colour ramp from its 500 stop, and print a theme from one hue ([#724](https://github.com/urbicon/ui/issues/724))
> **BREAKING:** a theme that sets `--color-<ramp>-500` moves the stops of that ramp it does not set.
> **BREAKING:** `urbicon validate <directory>` can fail on a stylesheet it did not read before.
> **BREAKING:** Firefox needs version 128.
- **blocks**: Add Sidenote and TableOfContents, and a text variant for Badge ([#726](https://github.com/urbicon/ui/issues/726))
> **BREAKING:** `@urbicon-ui/docs` no longer exports `TableOfContents`, `ScrollSpy` and their types; both are in `@urbicon-ui/blocks`.

### Features
- **i18n**: Say in development that a page in another language has no provider ([#719](https://github.com/urbicon/ui/issues/719))
- **design**: List the design habits of a project that no single file shows ([#723](https://github.com/urbicon/ui/issues/723))
- **blocks**: Add SpecTable ([#728](https://github.com/urbicon/ui/issues/728))
- **blocks**: Add StatTile ([#727](https://github.com/urbicon/ui/issues/727))
- **blocks**: Show a month, a quarter or a year in ResourceTimeline ([#729](https://github.com/urbicon/ui/issues/729))

## [8.58.0](https://github.com/urbicon/ui/compare/v8.57.0...v8.58.0) - 2026-12-29

### Breaking Changes
- **table**: Start a column title where the content below it starts ([#717](https://github.com/urbicon/ui/issues/717))
> **BREAKING:** the head of a data column has the horizontal padding of its cells.
> **BREAKING:** the status and copy columns of `TableColumns` are wider by default.
- **blocks**: Draw one frame around the command palette, and keep a reopened dialog open ([#715](https://github.com/urbicon/ui/issues/715))
> **BREAKING:** the `wrapper` slot and the `class` of CommandPalette style the panel of its Dialog, and `size` sets the palette's width.
> **BREAKING:** no space follows the trigger of an inline Popover.
- **blocks**: Take a remote form field in Input and Textarea, and translate the default texts ([#716](https://github.com/urbicon/ui/issues/716))
> **BREAKING:** the default texts of Spinner, Select, Combobox, SplitPane and FileUpload are translated. A bundle of your own needs six new keys.
> **BREAKING:** a Slider whose marks have labels is 24 px taller.
> **BREAKING:** Enter in a Combobox with `allowCustom` takes the typed text.

## [8.57.0](https://github.com/urbicon/ui/compare/v8.56.0...v8.57.0) - 2026-12-29

### Breaking Changes
- **blocks**: Tell a remote form what the user changes by events, as a native control does ([#707](https://github.com/urbicon/ui/issues/707))
> **BREAKING:** a form with `oninput` or `onchange` now hears blocks with a remote `field`, and a field object of your own needs a `value()`.
> **BREAKING:** `onCheckedChange`, `onComplete` and `onFilesChange` can run right after mount, for what was entered before hydration.
- Ask for the packages of the same minor ([#710](https://github.com/urbicon/ui/issues/710))
> **BREAKING:** raise `@urbicon-ui/blocks` together with `table`, `auth` and `docs`, in one install. npm refuses one of them alone with `ERESOLVE`.
- **blocks**: Hold what the user picks in a variable bound while undefined, and put names and handlers where they work ([#708](https://github.com/urbicon/ui/issues/708))
> **BREAKING:** the ids, roles and states that TabItem, TabPanel and SegmentItem set can no longer be overridden.
> **BREAKING:** `onValueChange` on Tab and SegmentGroup is silent for a click that leaves `value` as it is.
> **BREAKING:** an `onkeydown` on Badge or Avatar no longer switches off Enter and Space, and a selector on `[aria-label]` finds the inner element.
- **blocks**: Scroll a calendar by finger, and show what lies outside its hours ([#709](https://github.com/urbicon/ui/issues/709))
> **BREAKING:** a finger or a pen drags a calendar event only after a rest of 0.4 seconds.
> **BREAKING:** the week and day views show events outside the hours of the grid.

## [8.56.0](https://github.com/urbicon/ui/compare/v8.55.0...v8.56.0) - 2026-12-28

### Breaking Changes
- **auth**: Keep push, mail and "Remember me" to what they promise ([#691](https://github.com/urbicon/ui/issues/691))
> **BREAKING:** see "Breaking in 8.56.0" in AUTH.md.
- **blocks**: Post what number, choice and time fields show ([#690](https://github.com/urbicon/ui/issues/690))
> **BREAKING:** disabled fields no longer post a value, and NumberInput sets `value` to `null` for text that spells no number.
- **table**: Keep the keyboard's place, move the column it is on ([#692](https://github.com/urbicon/ui/issues/692))
> **BREAKING:** a row has a `data-row-key` and a group header a `data-group-key` instead of an `id`, and `onSelectionChange` does not fire at the start with nothing selected.
- **blocks**: Show a finished reply as it was written ([#693](https://github.com/urbicon/ui/issues/693))
> **BREAKING:** whoever streams into StreamingMarkdown has to set `streaming`. ChatMessage and ChatMessageList already do.
- **blocks**: Leave the app's own classes on the body and skip links alone ([#697](https://github.com/urbicon/ui/issues/697))
> **BREAKING:** styles for the `<body>` that did nothing until now take effect.
- Write dates in the reader's language and the grid's calendar ([#695](https://github.com/urbicon/ui/issues/695))
> **BREAKING:** dates change their calendar or language where the provider says another one than the browser, and `DateCell` reads `0` as a date.
- **blocks**: Write chart numbers in the reader's language ([#694](https://github.com/urbicon/ui/issues/694))
> **BREAKING:** numbers in charts follow the locale of the provider.
- **sveltekit-utils**: Keep every change to the URL while one is loading ([#696](https://github.com/urbicon/ui/issues/696))
> **BREAKING:** `useUrlArrayParam` with a non-empty `initial` returns it when its key is absent. A bookmark without the key opens with `initial` selected, and an empty selection writes `?tag=`. Pass `initial: []` for the old behaviour.
> **BREAKING:** `streamSse` throws an `SseRequestError` for a 2xx response whose content type is not `text/event-stream`.

### Bug Fixes
- **mcp-app**: Build views whose code holds an HTML comment and a script tag ([#698](https://github.com/urbicon/ui/issues/698))

## [8.55.0](https://github.com/urbicon/ui/compare/v8.54.0...v8.55.0) - 2026-12-27

### Breaking Changes
- **blocks**: Give each tab group its own ids, announce only messages ([#688](https://github.com/urbicon/ui/issues/688))
> **BREAKING:** `tab-<value>`, `tabpanel-<value>` and `accordion-<value>-*` are no longer the ids of tabs, panels and accordion items, and `aria-describedby` of a Dialog or Drawer names the body only while that is a message.
- **table**: Say what a cell's controls are and what they do ([#687](https://github.com/urbicon/ui/issues/687))
> **BREAKING:** a disabled `LinkCell` is a `<span role="link">` instead of an `<a>`, a clickable `CustomCell` is no longer called "Interactive cell" and the key `aria.interactiveCell` is gone, and `actionCellVariants` takes `intent` instead of `destructive`.
- **blocks**: Drag calendar events in every view, to another time too ([#689](https://github.com/urbicon/ui/issues/689))
> **BREAKING:** `onEventMove` can report another time, moves an event over several days by the days between the two, and is not called for a drop where the event already is. `data-drop-target` holds the date of the day.

## [8.54.0](https://github.com/urbicon/ui/compare/v8.53.0...v8.54.0) - 2026-12-25

### Breaking Changes
- **blocks,table**: Leave the secondary ramp to those who ask for it ([#686](https://github.com/urbicon/ui/issues/686))
> **BREAKING:** the table's CopyButton and the calendar's multi-day badge turn from the secondary colour to grey in every theme, and extraActions without an intent are neutral instead of secondary. See the 8.54.0 sections of the table and blocks migration guides.

## [8.53.0](https://github.com/urbicon/ui/compare/v8.52.0...v8.53.0) - 2026-12-25

### Breaking Changes
- **blocks**: Open the GuidePanel inside an open Dialog or Drawer ([#684](https://github.com/urbicon/ui/issues/684))
> **BREAKING:** while a Dialog or Drawer is open, the open GuidePanel is a child of its <dialog>, with the z-index of the library and the role region, and its events bubble through that dialog. Its header and footer are <div>s, and a click on the text of an article focuses the panel, so Escape closes it. MIGRATION.md has what to check.
- **table**: Keep room for the rows in fit="viewport" ([#685](https://github.com/urbicon/ui/issues/685))
> **BREAKING:** a table with fit="viewport" that starts below the first screen is no longer as tall as the viewport, and --blocks-table-avail-top no longer drops to 0px past the viewport height. See the 8.53.0 section of the table migration guide.

### Bug Fixes
- **blocks**: Name the CommandPalette dialog by default ([#683](https://github.com/urbicon/ui/issues/683))

## [8.52.0](https://github.com/urbicon/ui/compare/v8.51.0...v8.52.0) - 2026-12-24

### Breaking Changes
- **blocks**: Keep page landmarks out of Dialog and Drawer ([#680](https://github.com/urbicon/ui/issues/680))
> **BREAKING:** selectors and CSS that reach into a Dialog or a Drawer through main, header or footer find nothing there. MIGRATION.md has the replacements.
- **table**: Hold a text column at its width ([#681](https://github.com/urbicon/ui/issues/681))
> **BREAKING:** a column that used width as a minimum and relied on growing now cuts its text, and the title of a formatted cell no longer has the raw value. MIGRATION.md says what to set instead.

## [8.51.0](https://github.com/urbicon/ui/compare/v8.50.0...v8.51.0) - 2026-12-24

### Breaking Changes
- **design**: Make the urbicon CLI say when an answer does not fit ([#674](https://github.com/urbicon/ui/issues/674))
> **BREAKING:** `sync-manifest` without a source tree, a `record-decision --date` that is no calendar day, a `--manifest` that cannot be read or lies in no directory, a flag without a command, and empty arguments or flag values end with exit 2 instead of 0. See packages/blocks/docs/MIGRATION.md under 8.51.0.
- **design**: Report errors only for classes, and catch the spellings it missed ([#676](https://github.com/urbicon/ui/issues/676))
> **BREAKING:** `urbicon validate` and the edit hook can fail on code that passed before: interpolated classes such as `w-[{pct}%]`, `bg-red-{n}`, `bg-primary/{o}`, `hover:{cls}`, `p{side}-4`, `rounded-t-{r}` and `'gap-' + n`; `focus:!ring-2`, `[&:focus]:ring-2` and `dark:-mt-2`; `z-[-1]`, `z-99999` and `duration-[.2s]`; `on:…` or a named slot on a library component; and classes in elements and stylesheets that were not read before. A named file the linter has no reading of (`.mdx`, `.scss`, `.json`) ends with exit 2.

## [8.50.0](https://github.com/urbicon/ui/compare/v8.49.0...v8.50.0) - 2026-12-24

### Breaking Changes
- **blocks**: Keep focus on the field in Select, Combobox and CommandPalette ([#667](https://github.com/urbicon/ui/issues/667))
> **BREAKING:** custom Select triggers, the three menus of the table's filter bar included, are `role="combobox"` instead of `button`. `focus()` and `autofocus` no longer open a Combobox. Letters typed on a focused Select open it. A press in one of the lists sends no `mousedown` or `mouseup`. See packages/blocks/docs/MIGRATION.md under 8.50.0.
- **blocks**: Make layers work by keyboard, pointer and screen reader ([#668](https://github.com/urbicon/ui/issues/668))
> **BREAKING:** focus lands on the first control of a Dialog or Drawer, and Tab no longer wraps inside it. The toast region moves into an open Dialog or Drawer, and a toast that has been announced drops its alert role on the way. `aria-describedby` of a Tooltip is on the control, not on the wrapper. See packages/blocks/docs/MIGRATION.md under 8.50.0.
- **blocks**: Show every event, message and node when ids repeat ([#670](https://github.com/urbicon/ui/issues/670))
> **BREAKING:** the exported type `MultiDayBarSegment` has `event` in place of `eventId`. Where event ids repeat, find the event a Calendar callback passes by a key of your own in `meta`; packages/blocks/docs/MIGRATION.md has the code under 8.50.0.
- **docs-gen**: Document props from their resolved types ([#669](https://github.com/urbicon/ui/issues/669))
> **BREAKING:** eight props that no component read are out of the types. They are `Accordion.expanded`, `Stepper.optionalNote`, `Calendar.stacksOnNarrow`, `Calendar.navPlacement`, `Calendar.showToday`, `CompositionBar.fill`, `CompositionBar.dimmed` and `Button.buttonGroupConnected`. The replacements and a search command are in packages/blocks/docs/MIGRATION.md under 8.50.0.
- **blocks**: Make menus, pagination and steppers keep the keyboard focus ([#671](https://github.com/urbicon/ui/issues/671))
> **BREAKING:** `role="menu"` is no longer on the panel of a Menu, which is `[data-menu-panel]`, and an open Menu has the name of its trigger. The exported type `MenuContext` has `focusInto`, `focusOutOf`, `submenuRemoved` and `takesKey` in place of its four focus functions. The built-in pager of a table with a server source is no longer `inert` while a page loads. See MIGRATION.md of blocks and of table under 8.50.0.

### Documentation
- Correct the theming example and other wrong statements ([#666](https://github.com/urbicon/ui/issues/666))

## [8.49.0](https://github.com/urbicon/ui/compare/v8.48.0...v8.49.0) - 2026-12-23

### Breaking Changes
- **blocks**: Show calendar events on the right days and at the right times ([#659](https://github.com/urbicon/ui/issues/659))
> **BREAKING:** Series can fall on other dates: `weekly` with `interval` 2 or more and a Sunday in `byDay` or as `start`; `monthly` and `yearly` skip days that do not exist; `byMonthDay` shows none before `start`; 7 in `byDay` is Sunday in `daily` too. `onEventMove` passes `newEnd` equal to `newStart` without an `end`. `CalendarTimeEvent` requires `date`, and `CalendarContext` has `getEventsBetween` in place of `events`. See MIGRATION.md under 8.49.0.
- **table**: Render rows whose id is missing or repeated ([#660](https://github.com/urbicon/ui/issues/660))
> **BREAKING:** A row without an `id` is `'__index:3'` instead of `3` in every id the table hands out or takes, and a selection stored for such rows is not restored. Groups with whole-number names follow the sort and `groupOrder`. `LinkCell` draws `data:` addresses as invalid. See packages/table/docs/MIGRATION.md under 8.49.0.
- **table**: Sort, filter, total and date rows by their actual values ([#661](https://github.com/urbicon/ui/issues/661))
> **BREAKING:** Visible order, filter hits and totals change. Rows without a value match no filter. A `TableColumns.date()` column whose `customFormat` writes the day in UTC, or whose rows hold a day as midnight UTC, needs `timezone: 'UTC'`. A filter value with a time but no offset is read in the time zone of the column. Totals are no longer rounded to whole numbers. See packages/table/docs/MIGRATION.md under 8.49.0.
- **auth**: Confirm with the current password before turning on two-factor ([#663](https://github.com/urbicon/ui/issues/663))
> **BREAKING:** `enable` of `createTwoFactorHandlers` requires `currentPassword` beside `code`. Apps that mount the handlers and render `<TwoFactorManager>` change no code; a client of its own that sends only the code gets `400 validation_error`. See AUTH.md, "Breaking in 8.49.0".
- **sveltekit-utils**: Refuse cron intervals a timer cannot hold ([#665](https://github.com/urbicon/ui/issues/665))
> **BREAKING:** `createCronRunner` throws for an `intervalSeconds` that is not a number above 0 and at most 2147483, a numeric string included. An app that prerenders a page needs a valid interval at build time too. A script that runs nothing but the runner now ends at once.

### Bug Fixes
- **blocks**: Render deeply nested messages and parse them in linear time ([#662](https://github.com/urbicon/ui/issues/662))
- **blocks,auth**: Render lists in which an id or a value repeats ([#664](https://github.com/urbicon/ui/issues/664))

## [8.48.0](https://github.com/urbicon/ui/compare/v8.47.0...v8.48.0) - 2026-12-23

### Breaking Changes
- **blocks**: Post what date pickers and Combobox show
> **BREAKING:** a novalidate form can receive an empty date where it used to receive the previous one, the pickers ignore non-Gregorian calendars, and Combobox's bind:query no longer receives the label when code sets value (MIGRATION.md 8.48.0).
- **auth**: Confirm with the password or a passkey before adding a passkey
> **BREAKING:** clients of their own send { currentPassword } or { credential } to registration-options, which otherwise answers 403 passkey_confirmation_required. A complete locale bundle needs the new keys under auth.errors, auth.emails.passkeyAdded and passkeys. A ChallengeStore of their own receives longer keys (AUTH.md, Breaking in 8.48.0).

### Bug Fixes
- **auth**: End everything the old password started, and keep the app's CSP ([#656](https://github.com/urbicon/ui/issues/656))
- Install i18n with the packages that need it

## [8.47.0](https://github.com/urbicon/ui/compare/v8.46.0...v8.47.0) - 2026-12-21

### Breaking Changes
- **blocks**: Bind NumberInput, PinInput, TimeInput, Slider and RadioGroup to remote form fields
> **BREAKING:** a form reset, Kit's after a successful submit included, now keeps the value of CurrencyInput, NumberInput, Checkbox and Toggle instead of clearing it. Write `value` or `checked` from the form's onreset to clear them (MIGRATION.md 8.47.0).

## [8.46.0](https://github.com/urbicon/ui/compare/v8.45.0...v8.46.0) - 2026-12-21

### Breaking Changes
- **i18n**: Parse .ts sources without TypeScript and fail the audit on unparseable files
> **BREAKING:** scanSource and scanSources from @urbicon-ui/i18n/audit reject .tsx/.jsx, declaration files (.d.ts) and any extension other than .svelte and .ts/.js (with .mts, .cts, .mjs, .cjs); the urbicon CLI never scanned JSX or .d.ts.
- **blocks,table,i18n,auth**: Hold object state in $state.raw so Svelte 6 means the same
> **BREAKING:** an in-place edit of an object the library hands out no longer re-renders. That covers createPersistentState().value, toaster.toasts, GuideController.activeTour, view.filters, view.sort, state.summaryConfigs and the auth stores' user and notifications. Assign a new value or call the store's action instead of mutating. The migration notes in blocks, table and auth list each one.

### Bug Fixes
- **docs**: Read every declaration-tag binding, skip braces in strings and comments, and flag the snippet parameter
- **blocks**: Release the modal stack entry before onClosed and test every suite in async mode

### Documentation
- Note adapter-bun's own 413 and the check exemption, and drop history from comments

### Features
- **sv**: Name the add-on, answer the Tailwind question, test it in real projects
- **blocks**: Bind form components to SvelteKit remote form fields through a field prop

### Refactoring
- Move {@const} to declaration tags and fail check on Svelte warnings

## [8.45.0](https://github.com/urbicon/ui/compare/v8.44.0...v8.45.0) - 2026-12-14

### Breaking Changes
- **mcp-app**: Check the wire against ext-apps 2 and the MCP SDK 2
> **BREAKING:** the peers of `@urbicon-ui/mcp-app/testing` are `@modelcontextprotocol/ext-apps` 2.0.4 and `@modelcontextprotocol/core` ^2.4 instead of 1.7.5 and `@modelcontextprotocol/sdk`; docs/MIGRATION.md has the swap.

## [8.44.0](https://github.com/urbicon/ui/compare/v8.43.0...v8.44.0) - 2026-12-08

### Bug Fixes
- **blocks**: Keep an overlay in the stack when it opens as another one closes ([#635](https://github.com/urbicon/ui/issues/635))

### Features
- **blocks**: Add the ink theme for an accent that is a signal ([#637](https://github.com/urbicon/ui/issues/637))
- **design**: Add the Editorial paradigm and the long-read pattern ([#638](https://github.com/urbicon/ui/issues/638))

### Miscellaneous
- **deps**: Raise every dependency to latest, svelte 5.60, jsdom 31 ([#636](https://github.com/urbicon/ui/issues/636))

## [8.43.0](https://github.com/urbicon/ui/compare/v8.42.1...v8.43.0) - 2026-12-07

### Bug Fixes
- **blocks**: Open a markdown code fence on any info string ([#631](https://github.com/urbicon/ui/issues/631))
- **blocks**: Say in ConfirmDialog that the action failed ([#632](https://github.com/urbicon/ui/issues/632))
- **blocks**: Read both dot and comma in CurrencyInput ([#630](https://github.com/urbicon/ui/issues/630))

### Documentation
- **auth**: Document the post-quantum posture ([#629](https://github.com/urbicon/ui/issues/629))

### Features
- **mcp-app**: Export INTERNAL_ERROR from ./view ([#633](https://github.com/urbicon/ui/issues/633))
- **blocks**: Promote the six charts from beta to stable ([#634](https://github.com/urbicon/ui/issues/634))

## [8.42.1](https://github.com/urbicon/ui/compare/v8.42.0...v8.42.1) - 2026-11-26

### Documentation
- **mcp-app**: Arguments a schema rejects are a tool result, not -32602 ([#621](https://github.com/urbicon/ui/issues/621))

## [8.42.0](https://github.com/urbicon/ui/compare/v8.41.2...v8.42.0) - 2026-11-24

### Breaking Changes
- **mcp-app**: Speak MCP 2026-07-28 only ([#620](https://github.com/urbicon/ui/issues/620))
> **BREAKING:** dispatch(payload) is handle(request), and a client of 2025-11-25 or older gets 400 with -32022. parseErrorResponse, bodyTooLargeResponse, MCP_PROTOCOL_VERSIONS, protocolVersions, MAX_BATCH and RESOURCE_NOT_FOUND are gone; see the 8.42.0 entry of packages/mcp-app/docs/MIGRATION.md.

## [8.41.2](https://github.com/urbicon/ui/compare/v8.41.1...v8.41.2) - 2026-11-16

### Documentation
- **mcp-app**: Add a walkthrough from a tool to a card in Claude ([#614](https://github.com/urbicon/ui/issues/614))

## [8.41.1](https://github.com/urbicon/ui/compare/v8.41.0...v8.41.1) - 2026-11-16

### Documentation
- Map the three agent surfaces on /ai and serve the A2UI and mcp-app guides ([#613](https://github.com/urbicon/ui/issues/613))

## [8.41.0](https://github.com/urbicon/ui/compare/v8.40.0...v8.41.0) - 2026-11-16

### Breaking Changes
- **blocks**: Name each surface once in the A2UI error turn ([#610](https://github.com/urbicon/ui/issues/610))
> **BREAKING:** the error turn's JSON is an array of { surfaceId?, issues } groups instead of an array of issues. MIGRATION.md shows the shape.

### Bug Fixes
- **auth**: Send the post-login redirect through a document navigation ([#611](https://github.com/urbicon/ui/issues/611))
- **design**: Urbicon i18n stops on a source dir that scans nothing ([#612](https://github.com/urbicon/ui/issues/612))

### Documentation
- Correct stale counts, rosters and facts across the docs ([#609](https://github.com/urbicon/ui/issues/609))
- Cut AGENTS.md to what every session needs and move the rest to its canon ([#608](https://github.com/urbicon/ui/issues/608))

## [8.40.0](https://github.com/urbicon/ui/compare/v8.39.0...v8.40.0) - 2026-11-15

### Breaking Changes
- **blocks**: Move the A2UI engine to protocol 1.0 ([#603](https://github.com/urbicon/ui/issues/603))

### Bug Fixes
- **blocks**: Bound the A2UI engine against hostile input and conform its pointers to upstream ([#605](https://github.com/urbicon/ui/issues/605))

### Features
- **blocks**: Name and describe the A2UI control that takes focus ([#604](https://github.com/urbicon/ui/issues/604))

## [8.39.0](https://github.com/urbicon/ui/compare/v8.38.1...v8.39.0) - 2026-11-13

### Features
- **mcp-app**: Add createDispatcher, the JSON-RPC envelope of a stateless tool server ([#602](https://github.com/urbicon/ui/issues/602))

## [8.38.1](https://github.com/urbicon/ui/compare/v8.38.0...v8.38.1) - 2026-11-13

### Bug Fixes
- **mcp-app**: Read the host checks' colours settled, and drop a late answer after a timeout ([#601](https://github.com/urbicon/ui/issues/601))

## [8.38.0](https://github.com/urbicon/ui/compare/v8.37.0...v8.38.0) - 2026-11-12

### Breaking Changes
- **blocks**: Remove the A2UI transport for MCP Apps ([#595](https://github.com/urbicon/ui/issues/595))
> **BREAKING:** a2uiMcpAppTransportSection() and A2uiToolInputStabilizer are removed from @urbicon-ui/blocks and @urbicon-ui/blocks/a2ui. Write your own transport section for an MCP App tool description and keep the payload handed to A2UIView reference-stable.

### Bug Fixes
- **mcp-app**: Scan view scripts without comments, and let failNext take the app's sentence ([#600](https://github.com/urbicon/ui/issues/600))

### Features
- **mcp-app**: Add the view bridge, the ui:// view catalog and the SDK wire check ([#596](https://github.com/urbicon/ui/issues/596))
- **mcp-app**: Add the test host, the single-file view build and a self-test in CI ([#597](https://github.com/urbicon/ui/issues/597))

## [8.37.0](https://github.com/urbicon/ui/compare/v8.36.0...v8.37.0) - 2026-11-11

### Breaking Changes
- **blocks**: Add the MCP-App transport for A2UI and a Svelte-free /a2ui entry ([#594](https://github.com/urbicon/ui/issues/594))

## [8.36.0](https://github.com/urbicon/ui/compare/v8.35.0...v8.36.0) - 2026-11-03

### Breaking Changes
- **blocks**: Stop the composition bar clipping its tooltips and focus rings ([#591](https://github.com/urbicon/ui/issues/591))
> **BREAKING:** a CompositionBar segment is a segmentWrapper div holding the segment button and the tooltip. With unstyled, give segmentWrapper "group/segment relative flex" and segment "flex-1". The tooltip shows on the named group: a slotClasses.tooltip class with group-hover or group-focus-visible needs group-hover/segment or group-has-focus-visible/segment. See packages/blocks/docs/MIGRATION.md.

### Bug Fixes
- **table**: Let a nested control own its click and keys, act on the keyed row ([#590](https://github.com/urbicon/ui/issues/590))
- **blocks**: Key menu rows so a repeated id cannot throw ([#592](https://github.com/urbicon/ui/issues/592))

## [8.35.0](https://github.com/urbicon/ui/compare/v8.34.0...v8.35.0) - 2026-10-23

### Breaking Changes
- **table**: Stop rendering consumer strings as html ([#581](https://github.com/urbicon/ui/issues/581))
> **BREAKING:** CustomCell's content renders as text, so markup in it shows as written; move it into a cell or children snippet. EmptyState's icon takes 'search', 'database', 'inbox' or a Snippet; pass your own SVG as a snippet.
- **blocks**: Name year-view months and composition-bar items by the text they show ([#586](https://github.com/urbicon/ui/issues/586))

### Bug Fixes
- **blocks**: Keep an open popover shown when its dismiss mode changes ([#583](https://github.com/urbicon/ui/issues/583))
- **blocks,table,docs**: Stop inner buttons submitting forms, let grid controls own their keys ([#588](https://github.com/urbicon/ui/issues/588))

### Build
- Lint .svelte with biome's six svelte rules ([#582](https://github.com/urbicon/ui/issues/582))
- Format .svelte and markdown with bun fmt and gate it in ci ([#585](https://github.com/urbicon/ui/issues/585))

## [8.34.0](https://github.com/urbicon/ui/compare/v8.33.0...v8.34.0) - 2026-10-23

### Breaking Changes
- **i18n**: Audit a package against the base its factory names ([#574](https://github.com/urbicon/ui/issues/574))
> **BREAKING:** validatePackageTranslations is removed from @urbicon-ui/i18n. Replace a validatePackageTranslations(name, bundles) call with await auditPackage(yourI18n) from @urbicon-ui/i18n/audit on the createPackageI18n result, or with auditTranslations(name, bundles) for bundles outside a package; isValid is now ok, and the findings are TranslationFinding objects (the old message is .detail).
- **blocks**: Drop the computed field axes from the props types ([#573](https://github.com/urbicon/ui/issues/573))
> **BREAKING:** InputProps, and with it NumberInputProps and CurrencyInputProps, no longer accepts hasLeftIcon, hasRightIcon or iconPosition; SelectProps (and with it LocaleSwitcherProps), TextareaProps, PinInputProps, TimeInputProps and SliderProps no longer accept messageType, which InputProps already left out. None of these props was ever read; delete them. See packages/blocks/docs/MIGRATION.md.
- Let a page set the heading rank of the components it embeds ([#576](https://github.com/urbicon/ui/issues/576))
> **BREAKING:** three table headings render at a new rank by default. The filter popover's title is an h2 (was h3), the column sections of the filter form in the popover and in the tools sheet are h3 (were h4), and the card list's total summary of an ungrouped table is an h3 (was h4), at `headingLevel` like the group headers. Their appearance is unchanged. A selector on the tag or on getByRole('heading', { level }) has to follow, and the popover is now named "Add filter" by its heading.

### Bug Fixes
- **auth**: Put the security headers on the handle's own refusals ([#571](https://github.com/urbicon/ui/issues/571))
- **blocks,table**: Key consumer lists so a repeated id cannot throw ([#572](https://github.com/urbicon/ui/issues/572))
- **blocks**: Measure flip, shift and size against the scroll boxes that clip a panel ([#575](https://github.com/urbicon/ui/issues/575))
- **docs**: State the types count once and catch a repeated section id again ([#579](https://github.com/urbicon/ui/issues/579))
- **blocks**: Restore persisted number entries and pin which old versions are deleted ([#577](https://github.com/urbicon/ui/issues/577))

### Miscellaneous
- **deps**: Raise every dependency to latest, biome 2.6 ([#578](https://github.com/urbicon/ui/issues/578))

### Testing
- **blocks,table**: Show an opened popover to jsdom and unpin jsdom ([#580](https://github.com/urbicon/ui/issues/580))

## [8.33.0](https://github.com/urbicon/ui/compare/v8.32.0...v8.33.0) - 2026-10-21

### Breaking Changes
- **sveltekit-utils**: Let a url param's setter remove its own key ([#568](https://github.com/urbicon/ui/issues/568))
> **BREAKING:** UrlParamOptions.serialize returns the key's value (string | string[] | null) instead of URLSearchParams; null or [] removes the key.

### Bug Fixes
- **blocks**: Key sankey links by input position, not by their node ids ([#570](https://github.com/urbicon/ui/issues/570))
- **auth**: Answer a pathname that does not decode with a 400 first ([#567](https://github.com/urbicon/ui/issues/567))
- **blocks**: Disable an a2ui button while its checks fail ([#566](https://github.com/urbicon/ui/issues/566))

## [8.32.0](https://github.com/urbicon/ui/compare/v8.31.0...v8.32.0) - 2026-10-19

### Breaking Changes
- **docs-gen**: Resolve prop values through the type checker ([#553](https://github.com/urbicon/ui/issues/553))
> **BREAKING:** @urbicon-ui/docs deriveControls no longer reads types[]; DerivableComponentData drops its types field.
- **blocks**: Let a stored input value win and drop old persist versions ([#555](https://github.com/urbicon/ui/issues/555))
- **docs**: Derive the table of contents and markers from the sections ([#561](https://github.com/urbicon/ui/issues/561))
> **BREAKING:** DocsLayout drops navigation: the TOC lists every titled Section it renders, and a titleSnippet also renders inside its TOC link; Section and TypesReference marker are boolean only; TocNavigationItem.title is string | Snippet.
- **blocks**: Name sankey links by label, let locale place percent sign ([#562](https://github.com/urbicon/ui/issues/562))
> **BREAKING:** generated percent text and Sankey link names change (MIGRATION.md, 8.32.0)

### Bug Fixes
- Run CI's suites in the bump and refuse a clone git-cliff misreads ([#554](https://github.com/urbicon/ui/issues/554))
- **docs-gen**: Follow omit heritage and fix variants-file discovery ([#557](https://github.com/urbicon/ui/issues/557))

### CI/CD
- Move the examples-lint control to gates and weight the e2e shards ([#563](https://github.com/urbicon/ui/issues/563))

### Features
- **blocks**: Evaluate a2ui not/and/or and check required components ([#556](https://github.com/urbicon/ui/issues/556))
- **docs**: Render a page's api and types tables from one binding ([#558](https://github.com/urbicon/ui/issues/558))
- **auth**: Accept a predicate for publicRoutes ([#559](https://github.com/urbicon/ui/issues/559))

## [8.31.0](https://github.com/urbicon/ui/compare/v8.30.0...v8.31.0) - 2026-10-17

### Breaking Changes
- **sveltekit-utils**: Keep a patched search param in its original position ([#542](https://github.com/urbicon/ui/issues/542))
> **BREAKING:** withSearchParams keeps a patched key in place instead of moving it last

### Bug Fixes
- **design**: Take recipe hints' component slugs from the catalog ([#543](https://github.com/urbicon/ui/issues/543))
- **docs**: Render inline markdown in reference cells and keep tv() plumbing out of types ([#545](https://github.com/urbicon/ui/issues/545))
- **docs**: Let the playground stage follow its content while the demo is worked ([#548](https://github.com/urbicon/ui/issues/548))
- **auth**: Draw the page links in blocks' inline link voice ([#549](https://github.com/urbicon/ui/issues/549))
- **docs-app**: Style prose links as blocks Link inline, underlined at rest ([#550](https://github.com/urbicon/ui/issues/550))

### Features
- **i18n**: Add a base option to createPackageI18n for non-en packages ([#546](https://github.com/urbicon/ui/issues/546))

## [8.30.0](https://github.com/urbicon/ui/compare/v8.29.0...v8.30.0) - 2026-10-12

### Breaking Changes
- **blocks**: Popover inside a dialog or drawer claims its own escape; both share one modal policy
> **BREAKING:** Popover runs a consumer onkeydown on its panel after its own manual-mode Escape handling, so preventDefault there no longer keeps it open; use closeOnEscape={false}.
- **blocks**: Add onClosed to the overlay family, pin the onClose veto, stack a popover in a dialog
> **BREAKING:** a Popover open in a modal dialog joins overlayStack and can hold Escape there
- **blocks**: Remove disabledDates, isDateDisabled is the one way to disable single days
> **BREAKING:** Calendar, DatePicker, DateRangePicker and Planner drop disabledDates (use isDateDisabled); a closed Calendar day is aria-disabled, not a disabled button.
- **blocks**: Command palette resets on close, adds info rows and a footer hints snippet
> **BREAKING:** CommandPalette resets on close instead of open, and its list ids are per instance

### Bug Fixes
- **blocks**: Scroller centres rows whose itemBasis is not a length on their measured end items

### Features
- **blocks**: Provider defaults and presets set style props, not only classes

## [8.29.0](https://github.com/urbicon/ui/compare/v8.28.1...v8.29.0) - 2026-10-11

### Breaking Changes
- **blocks**: A label reaches FileUpload's file input, which is now its focusable control ([#529](https://github.com/urbicon/ui/issues/529))
> **BREAKING:** FileUpload puts id, aria-labelledby, aria-describedby, aria-invalid and aria-required on its <input type="file"> instead of the root; the dropzone is no longer a focusable role="button"; the root is position: relative (MIGRATION.md).
- **blocks**: Date pickers put aria-expanded on the calendar button, not the textbox ([#528](https://github.com/urbicon/ui/issues/528))
> **BREAKING:** popup state moves from the text field to the calendar button; an `Input` `iconButton` override no longer reaches the empty-field calendar button; the clear + calendar pair is larger from `md` up; `onValueChange`/`bind:value` change on paths where they used to stay silent (MIGRATION.md).
- **blocks**: Time inputs tell empty from half-typed and snap to a step raster ([#530](https://github.com/urbicon/ui/issues/530))
> **BREAKING:** TimeInput's value and onValueChange carry string | null | undefined (undefined = empty, null = half-typed); with withSeconds the clamp emits HH:MM:SS (MIGRATION.md).
- **blocks**: Date pickers report every close to onOpenChange, range picker keeps 6 rows ([#533](https://github.com/urbicon/ui/issues/533))
> **BREAKING:** onOpenChange(false) now fires on outside click and Escape inside the calendar; DateRangePicker fixedWeeks defaults to true (MIGRATION.md).
- **blocks**: Calendar grids keep to rows and cells, and its labels and outside days clear AA ([#534](https://github.com/urbicon/ui/issues/534))
> **BREAKING:** Calendar grid roles, the dayCell gridcell wrapper, bar names and keys, label colour picks and outside-day ink change (MIGRATION.md).

### Bug Fixes
- **blocks**: Streaming markdown names each task-list checkbox by its own item ([#531](https://github.com/urbicon/ui/issues/531))

## [8.28.1](https://github.com/urbicon/ui/compare/v8.28.0...v8.28.1) - 2026-10-10

### Bug Fixes
- **design**: Piped CLI output arrives in full instead of stopping at 64 KiB ([#527](https://github.com/urbicon/ui/issues/527))

## [8.28.0](https://github.com/urbicon/ui/compare/v8.27.0...v8.28.0) - 2026-10-10

### Breaking Changes
- **blocks**: Four components spread restProps first, so their own attributes win ([#516](https://github.com/urbicon/ui/issues/516))
> **BREAKING:** four components spread restProps first, own attributes win (MIGRATION.md, 8.28.0)
- **design-engine**: Raw-tailwind-color flags white, black and the missing palette families ([#520](https://github.com/urbicon/ui/issues/520))
> **BREAKING:** validate now errors on white, black, mauve, olive, mist, taupe and shadow colours
- **blocks**: Chart summaries translate, stacked areas and sparkline dots stay inside ([#521](https://github.com/urbicon/ui/issues/521))
> **BREAKING:** the charts' generated names change in every locale (MIGRATION.md, 8.28.0)
- **blocks**: Buttons show a pointer, Textarea and Progress honour their size props ([#522](https://github.com/urbicon/ui/issues/522))
> **BREAKING:** MenuSpecificProps drops placement and syncWidth; index MenuVariants (MIGRATION.md)
- **blocks**: A chart's aria-label and aria-labelledby name the chart, not its figure ([#524](https://github.com/urbicon/ui/issues/524))
> **BREAKING:** a chart's aria-label and aria-labelledby now name its image (MIGRATION.md, 8.28.0)
- Retire the MCP server, the urbicon CLI is the only consumer surface ([#525](https://github.com/urbicon/ui/issues/525))
> **BREAKING:** @urbicon-ui/mcp-server is retired; design-content drops getVerbsDir/getTemplatePath
- **blocks**: Disabled link cards leave the tab order, Select rows get ids of their own ([#526](https://github.com/urbicon/ui/issues/526))
> **BREAKING:** Card aria-disabled and disabled-link tabindex, Select option ids (MIGRATION.md)

### Bug Fixes
- **blocks**: A lone DonutChart slice closes its ring under padAngle ([#515](https://github.com/urbicon/ui/issues/515))
- **auth**: The server entries load in a plain bun or node process ([#514](https://github.com/urbicon/ui/issues/514))
- **blocks**: An icon's geometry is in the server HTML, not added after hydration ([#517](https://github.com/urbicon/ui/issues/517))

### Features
- **blocks**: The components without usable restProps take them ([#512](https://github.com/urbicon/ui/issues/512))

### Testing
- **blocks**: Cover BarChart, LineChart, DonutChart and ChartFrame ([#510](https://github.com/urbicon/ui/issues/510))
- **blocks**: Cover the charts' a11y output and AreaChart's and Sparkline's geometry ([#519](https://github.com/urbicon/ui/issues/519))

## [8.27.0](https://github.com/urbicon/ui/compare/v8.26.1...v8.27.0) - 2026-10-09

### Breaking Changes
- Move the platform to SvelteKit 3, sv 1 and Vitest 5 ([#505](https://github.com/urbicon/ui/issues/505))
> **BREAKING:** requires SvelteKit 3, Node 22.17, Svelte 5.57.1 (AUTH.md, Upgrade note SvelteKit 3)
> **BREAKING:** tests importing @urbicon-ui/auth/server need the sveltekit() plugin in Vitest

## [8.26.0](https://github.com/urbicon/ui/compare/v8.25.0...v8.26.0) - 2026-09-24

### Breaking Changes
- **blocks**: Icons that read as another icon are drawn anew, and five join the set ([#504](https://github.com/urbicon/ui/issues/504))
> **BREAKING:** 47 icons redrawn under their names, Slider status is an icon (MIGRATION 8.26.0)
> **BREAKING:** header menu, group toggle and grouping select resolve new icon names
> **BREAKING:** seven icons renamed, gitBranch and gitMerge swapped (MIGRATION.md, 8.26.0)

### Documentation
- Retire the internal working docs into the canon, and refuse pointers into unpublished folders ([#503](https://github.com/urbicon/ui/issues/503))

## [8.25.0](https://github.com/urbicon/ui/compare/v8.24.0...v8.25.0) - 2026-09-22

### Bug Fixes
- **design**: Urbicon i18n stops on a translations path that loads nothing
- **docs**: The code-example extractor warns when isolate and code are both set

### Features
- **blocks**: The PinInput exposes focus() for the retry after a rejected code
- **design**: Publish the unscoped urbicon bin and make init refuse without the package

## [8.24.0](https://github.com/urbicon/ui/compare/v8.23.0...v8.24.0) - 2026-09-15

### Breaking Changes
- **auth**: Locales beyond `en` are registered, not built in
> **BREAKING:** German auth UI and mails need registerAuthLocale('de', de) on server and client

### Bug Fixes
- **auth**: The guard 401 carries the cookie clear it staged

### Features
- **auth**: One rule says which authenticated writes are rate-limited, and the code follows it

## [8.23.0](https://github.com/urbicon/ui/compare/v8.22.1...v8.23.0) - 2026-09-15

### Breaking Changes
- **blocks**: The CommandPalette owns the option container, customItem draws its contents
> **BREAKING:** a `customItem` snippet that drew its own `role="option"` container now nests one inside the component's — render content only and use the fourth `select` argument; migration notes in packages/blocks/docs/MIGRATION.md under 8.23.0.
- **blocks**: The accent leaves the EmptyState disc and the neutral confirm button
> **BREAKING:** `<ConfirmDialog intent="neutral">` without `confirmIntent` renders a filled neutral confirm button (pass `confirmIntent="primary"` to keep the accent), and the EmptyState fill is neutral (`slotClasses.iconWrapper` or the provider `defaults` bring the accent back); migration notes in packages/blocks/docs/MIGRATION.md under 8.23.0.
- **blocks**: An icon without size draws at 1em, the font size of its context
> **BREAKING:** an icon without `size` and without a size class renders at `1em` — invisible or container-sized before inside a Button, a snippet or an `unstyled` component (Input clear 0×0 → 16×16, Select chevron 31×31 → 16×16); migration notes in packages/blocks/docs/MIGRATION.md under 8.23.0.
- **blocks**: The Alert announces by intent, polite unless danger or warning
> **BREAKING:** a consumer relying on the assertive announcement of a `success`, `info`, `primary` or `neutral` Alert passes `role="alert"` explicitly, and tests reaching such an Alert via `getByRole('alert')` query `'status'`; a conditionally mounted polite Alert may never be announced — keep a persistent `role="status"` wrapper or pass `role="alert"`. Migration notes in packages/blocks/docs/MIGRATION.md under 8.23.0.

### Bug Fixes
- **blocks**: A Select names its null option on the trigger

### Features
- **blocks**: Option hints on Select and Combobox, and a Combobox that takes what was typed
- **blocks**: A Link atom for the Navigation family — a word with an address
- **design**: A faceted-list pattern — search and facets over a list whose state is the URL

## [8.22.1](https://github.com/urbicon/ui/compare/v8.22.0...v8.22.1) - 2026-09-15

### Documentation
- One canon per topic, numbers with a reproducing command, pruning at wave close ([#482](https://github.com/urbicon/ui/issues/482))

## [8.22.0](https://github.com/urbicon/ui/compare/v8.21.0...v8.22.0) - 2026-09-14

### Breaking Changes
- **blocks**: Draw the required marker from CSS, not a text node ([#460](https://github.com/urbicon/ui/issues/460))
> **BREAKING:** required marker glyph is CSS; `unstyled` needs a content class (MIGRATION 8.22.0)

### Documentation
- Bring every package README to the code, and let the fence marker tolerate a blank line ([#476](https://github.com/urbicon/ui/issues/476))
- One canon per topic in the conventions cluster, and the code decides every contradiction ([#478](https://github.com/urbicon/ui/issues/478))

### Features
- **docs-gen**: Generate llms.txt from the component catalog, with llms:check as the gate ([#475](https://github.com/urbicon/ui/issues/475))

### Miscellaneous
- Diet AGENTS.md, drop .cursorrules, enforce the trailer ban in commitlint ([#461](https://github.com/urbicon/ui/issues/461))

## [8.21.0](https://github.com/urbicon/ui/compare/v8.20.0...v8.21.0) - 2026-09-09

### Breaking Changes
- **auth**: Email is optional at wiring, the mailing factories require it at mount
> **BREAKING:** `deps.email` reads as `EmailTransport | undefined` in the shipped `.d.ts`; code that takes it off the bundle in its own handler must narrow, or keep the reference it passed to `createAuthDeps`. Passing a transport is unchanged. See packages/auth/docs/AUTH.md → Breaking in 8.21.0.
- **sveltekit-utils**: Cron reports every failure and names the second runner
> **BREAKING:** `onError` is required in `CronRunnerConfig`. A `createCronRunner` call without it no longer type-checks and throws a `TypeError` at wiring time — pass a handler, e.g. `onError: (job, err) => console.error(job.path, err)`. A handler that throws or rejects no longer escapes as an unhandled rejection: the runner writes the handler error and the job error to `console.error` and keeps ticking. The handler type widened to `=> void | Promise<void>`, which is source-compatible.
- **auth**: One live region per outcome, nameable badge, named row actions, focus after a step
> **BREAKING:** consumer tests and selectors on `[aria-live="polite"]`, `getByRole('alert')` on a success (the empty error region now always exists, four times on `<AccountSettings>`), the exact row-action names and the badge's accessible name change; a hand-written `AuthLocale` needs three new keys. See packages/auth/docs/AUTH.md → Breaking in 8.21.0.
- **blocks**: One required marker on the override ladder, and `bare` as the fifth field variant
> **BREAKING:** the required marker is no longer a pseudo-element, so a `label[class*='after:content-']::after` rule or an `after:content-none` in a field's `label` slot reaches nothing; its colour moved from `text-danger-text` to `text-text-secondary`; a required Checkbox now draws a marker where it drew none; and `getByLabelText('Email')` no longer matches a required field's label. See packages/blocks/docs/MIGRATION.md § 8.21.0.

### Features
- **auth**: Logout option that refuses every earlier access token and ends every session
- **design**: Three composition patterns for list screens
- **blocks**: UseDisclosure, and a sidebar layout that ships its own toggle

## [8.20.0](https://github.com/urbicon/ui/compare/v8.19.0...v8.20.0) - 2026-09-08

### Breaking Changes
- **sveltekit-utils**: WithSearchParams — the pure URL core both param writers share
> **BREAKING:** `createUrlParam`'s setter — and therefore `useUrlParam` and `useUrlArrayParam` — now hands `goto` a pathname-qualified address (`/films?page=4`) where it previously handed a bare query string (`?page=4`). The two resolve identically unless the document carries a `<base href>`; a test that asserts `goto`'s literal argument must be updated.
- **blocks**: Badge role follows purpose, dialog title wraps, select placeholder left-aligned
> **BREAKING:** Badge's `role` prop no longer accepts `"badge"` — it is not an ARIA role and mapped to nothing; drop the prop or pass `"status"`. Badge markup
- **blocks**: Render the pagination link as the anchor itself, not a button inside it
> **BREAKING:** `defaults.Button` rules no longer reach `<PaginationItem href>` — they reached its inner Button before. There is no app-wide provider route to the link form: `Pagination` renders no linked items, and this component has no provider name of its own. The anchor takes `class` per instance, a `<BlocksProvider unstyled>`, and a stylesheet rule on its `blocks-intent-*` class.

### Bug Fixes
- **design-engine**: Find reports no match instead of a best-of

### Documentation
- **blocks**: Migration notes for 8.20.0 — badge roles and union, the pagination link form

### Features
- **table**: SortDescFirst — a column says which direction its first header click takes
- **docs-gen**: Compile the pattern fences, rewrite tab-navigation as link tabs

## [8.19.0](https://github.com/urbicon/ui/compare/v8.18.0...v8.19.0) - 2026-09-08

### Documentation
- Record the kino decisions — href only where structure is, accent only on the primary action

### Features
- **design-engine**: Export the intent role derivation; the tokens page renders from it
- **auth**: Rate-limit counters key on the secret and its limits, not on the config object

## [8.18.0](https://github.com/urbicon/ui/compare/v8.17.0...v8.18.0) - 2026-09-05

### Breaking Changes
- **blocks**: Button keeps its declared width and never clips; palette keys skip disabled rows
> **BREAKING:** `<Button class="w-N">` icon-only buttons keep their declared width instead of being widened to icon + padding; give them `px-0`. MIGRATION.md `## 8.18.0` carries the grep.

### Bug Fixes
- **i18n**: Stop reporting key chords like ⌘ K as hardcoded copy
- **design-engine**: Render the token tables from semantic.css

### Build
- Drop the dead shared-types peer, head MIGRATION by shipping release

### Features
- **design**: Bundle the override ladder and the missing package guides
- **auth**: Csrf.exempt for cookieless routes, warn on repeated createAuthDeps
- **design-engine**: Rank by summary, prop docs and variant values

## [8.17.0](https://github.com/urbicon/ui/compare/v8.16.0...v8.17.0) - 2026-09-02

### Breaking Changes
- **auth**: A passkey can be renamed
> **BREAKING:** `AuthLocale` is fully required, so a hand-written locale bundle stops compiling until it carries `auth.errors.passkeyNotFound` and `passkeys.{rename,renameLabel,renameSave,renameCancel,renamed}`. Consumers passing a `PartialAuthLocale` are unaffected. A caller that supplied an out-of-bounds passkey name at registration now gets a 400. Adapters need no change.

## [8.16.0](https://github.com/urbicon/ui/compare/v8.15.0...v8.16.0) - 2026-09-02

### Breaking Changes
- **auth**: The HTTP status is a property of the error code
> **BREAKING:** a failed passkey sign-in answers 401 where it answered 400 — both a rejected assertion and a credential the server no longer holds. `AuthErrorCode` and `AUTH_ERROR_CODES` gain `two_factor_setup_code_invalid` and `passkey_registration_verification_failed`; `AuthLocale` gains the two matching required keys, so a hand-written locale bundle stops compiling until it carries them. A client branching on `invalid_code` for the 2FA enrolment flow, or on `passkey_verification_failed` for enrolment, needs the new arm. `authError` is not exported from any published entry point, so its own signature change …

### Bug Fixes
- **auth**: No-store is a property of the response, not of the call site

## [8.15.0](https://github.com/urbicon/ui/compare/v8.14.0...v8.15.0) - 2026-09-02

### Breaking Changes
- **blocks**: Sparkline takes the charts' slot names
> **BREAKING:** `slotClasses` on `<Sparkline>` renames two keys — `line` is now `mark`, `point` is now `endPoint`. `root`, `svg` and `area` are unchanged. Written inline both old keys are a type error; a slot map held in a variable is not checked the same way, and the provider surfaces are not type-checked at all. A DEV warning names the stale key on every surface. MIGRATION.md carries the grep.
- **blocks**: Match an override rule against the variants a component names
> **BREAKING:** `resolveSlotClasses()` takes a required sixth parameter, the component's `tv()` config — pass `xVariants.config`. `StepperVariants.stepState` is now `state` and `stepDisabled` is now `disabled`. Conditional `overrides` match the variants a component names, so a rule keyed on an axis the component names but left undefined fires at that axis's `defaultVariants` value, while a rule keyed on an axis it never names now matches nothing. Nothing reports the
- **blocks**: Resolve a wrapper's overrides where the axes are
> **BREAKING:** `wrapperActiveProps` is removed from the package root. It existed only to build that stand-in condition object; a call to it is a compile error. `resolveSlotClasses` is unchanged — hand it the axes your wrapper can speak for. An `overrides` rule keyed on one of the eight axes above under a wrapper's name changes what it matches.
- **blocks**: Check provider slot names against the component
> **BREAKING:** a `<BlocksProvider>` `defaults` or `presets` entry naming a slot its component does not have no longer compiles.
- Correct the override-cascade statements the wave made false
> **BREAKING:** `SidebarLayout`'s `slotClasses.sidebar` is now `slotClasses.sidebarPanel`, so every forwarded key reads as the Sidebar slot it reaches.

### Bug Fixes
- **docs-gen**: Ask the checker which keys an Omit clause names

### Features
- **blocks**: Warn on an overrides condition key the component cannot carry

### Testing
- **blocks**: Route D reports a candidate that never arrived
- **blocks**: A KNOWN_GAPS entry pins what its gap is made of

## [8.14.0](https://github.com/urbicon/ui/compare/v8.13.0...v8.14.0) - 2026-08-31

### Breaking Changes
- **blocks**: The shadow scale leaves the colour namespace
> **BREAKING:** A theme overriding a shadow step must rename `--color-shadow-*` to `--blocks-shadow-scale-*`. Values are unchanged, and so is the name markup uses. Nothing reports the old name; worse, a stale override re-creates the original defect inside the consumer's own build, so grep for `--color-shadow-` before shipping.
- **blocks**: Fold Planner's view- and cell-conditional classes through tv()
> **BREAKING:** `<Planner unstyled>` now strips what it promised to strip. It loses `text-text-secondary`, the base colour of every ordinary day's number — the most frequent of the set, and not a state mark — plus the day-state marks (today, selected, weekend, outside, disabled), the column `gap-2` in the week view, and the 1px grid border in month and range. The `md` stacking stays. Measured over every element of all three views at two widths: no class is added anywhere, and a styled Planner is unchanged.
- **blocks**: Class becomes its own source, and an instance unstyled reaches every level
> **BREAKING:** a consumer who writes `class` and `slotClasses` with colliding classes on the same element now keeps only the `class` one; both used to land and the stylesheet decided. An `unstyled` on a composing wrapper now strips the components it renders, not just its own root. `<Skeleton unstyled>` no longer carries `gap-2`.

### Bug Fixes
- **blocks**: Read theme storage through a guard that writes nothing

### Features
- **blocks**: Give chart points and the area band their own slots

### Miscellaneous
- Update dependencies

## [8.13.0](https://github.com/urbicon/ui/compare/v8.12.0...v8.13.0) - 2026-08-31

### Breaking Changes
- **blocks**: Remove showTimeGrid, a documented prop that nothing reads ([#362](https://github.com/urbicon/ui/issues/362))
> **BREAKING:** `showTimeGrid` is gone from `CalendarProps`. It changed nothing that rendered, so no layout moves. A call site that writes it directly on the element stops compiling; one that spreads it in keeps building and emits it as a stray DOM attribute.
- **blocks**: Give each chart the slot type it paints ([#363](https://github.com/urbicon/ui/issues/363))
> **BREAKING:** `ChartSlotClasses` is gone. Each chart has its own type — `ChartFrameSlotClasses`, `BarChartSlotClasses`, `LineChartSlotClasses`, `AreaChartSlotClasses`, `DonutChartSlotClasses`, with matching `*Slot` unions — accepting only the slots that component paints. Nothing renders differently. A `slotClasses` entry that was already a silent no-op stops compiling: replace `ChartSlotClasses` with the type of the chart you are styling and delete the entries it rejects. `ChartSlot`, the resolver's parameter type, is unchanged.
- **blocks**: A menu section owns its items, so all three call forms announce alike ([#365](https://github.com/urbicon/ui/issues/365))
> **BREAKING:** `<MenuSection>` requires `children` and treats `label` as the heading. `<MenuSection label="X" />` and `<MenuSection>X</MenuSection>` no longer compile — nest the section's items inside it. Menu and MenuSubmenu render array sections through the same component, so their markup gains a `role="group"` wrapper around each section's items; a selector written against the panel's direct children needs to become a descendant selector. The heading's DOM id changes shape from `<rootId>-section-<array index>` to a per-instance id — resolve it through the group's `aria-labelledby` rather than computing it …

### Bug Fixes
- **blocks**: Ask the compiler about every class Tailwind can name, not only the ones we ship ([#364](https://github.com/urbicon/ui/issues/364))

## [8.12.0](https://github.com/urbicon/ui/compare/v8.11.0...v8.12.0) - 2026-08-30

### Breaking Changes
- **blocks**: Delete slots that reach no element, scope presets to their own component ([#355](https://github.com/urbicon/ui/issues/355))
> **BREAKING:** `CalendarSlots` and the exported `CalendarSlotName` no longer include `weekGrid`, `weekColumn` or `weekEventList`; `ChartSlot` / `ChartSlotClasses` no longer include `axisTick`. A `slotClasses` entry using one of these names stops compiling — it reached no element before, so nothing rendered differently, but the line has to go. A preset registered under `Input`, `Dialog` or `Select` no longer applies to NumberInput, CurrencyInput, ConfirmDialog or LocaleSwitcher — register it under the wrapper's own name instead, which was not previously possible.
- **blocks**: Repair four branch losses and admit four components to the override contract ([#356](https://github.com/urbicon/ui/issues/356))
> **BREAKING:** `PaginationItemProps` extends the generic element attributes rather than the button element's, so a handler typed against a button-only property no longer compiles. Such code was already wrong in the `href` branch, where the props land on the anchor.

### Bug Fixes
- **blocks**: Route every override through the fold, so the consumer's strongest rung wins ([#350](https://github.com/urbicon/ui/issues/350))
- **blocks**: Ask the compiler whether the conflict resolver still agrees with it ([#351](https://github.com/urbicon/ui/issues/351))

### Testing
- **blocks**: Mount every component under a provider and ask whether its three routes arrive ([#347](https://github.com/urbicon/ui/issues/347))

## [8.11.0](https://github.com/urbicon/ui/compare/v8.10.0...v8.11.0) - 2026-08-29

### Breaking Changes
- **table**: The summary row pins in any scroll box the table owns ([#333](https://github.com/urbicon/ui/issues/333))
> **BREAKING:** the total summary row moved out of the `<tbody>`. It renders as a `<tr>` in the table's `<tfoot>` now, in the page-relative and `fit="viewport"` models — the virtualized branch already moved in 8.10.0. Nothing about its appearance changed. Group summary rows are unaffected and stay in the `<tbody>` with their group.

## [8.10.0](https://github.com/urbicon/ui/compare/v8.9.0...v8.10.0) - 2026-08-28

### Breaking Changes
- **table**: One table in the virtualized scroll box, with a pinned thead and tfoot ([#332](https://github.com/urbicon/ui/issues/332))
> **BREAKING:** `virtualHeight` is now the height of the whole box — column header and summary row included — rather than of the rows alone; a table sized to show N rows shows about one row fewer. A custom `header` snippet on a virtualized table renders inside the scroll box and scrolls away unless it pins itself (`tableHeaderVariants({ sticky: 'box' })` has the classes). A pinned thead carries no collapsed border any more and measures 40px at `md`, not 40.5; `--blocks-table-thead-h` reports that value.

## [8.9.0](https://github.com/urbicon/ui/compare/v8.8.0...v8.9.0) - 2026-08-28

### Breaking Changes
- **auth**: No grace pass for a killed family, and one home for the lockout values ([#327](https://github.com/urbicon/ui/issues/327))
- **auth**: Read the notification stream off fetch, and name a deleted passkey ([#326](https://github.com/urbicon/ui/issues/326))
- **auth**: One place where an error becomes markup, and tests for every component ([#328](https://github.com/urbicon/ui/issues/328))

### Bug Fixes
- **auth**: The docs describe the secure-deployment signal, and a rejected assertion names its owner ([#331](https://github.com/urbicon/ui/issues/331))

### Features
- **auth**: Exact public routes, and a limiter that does not count successes ([#325](https://github.com/urbicon/ui/issues/325))
- **docs-gen**: Typecheck the opted-in doc fences against the published packages ([#324](https://github.com/urbicon/ui/issues/324))
- **design**: Init names every installed stylesheet, read from node_modules ([#329](https://github.com/urbicon/ui/issues/329))
- **table**: Read BlocksProvider defaults, overrides, presets and unstyled ([#330](https://github.com/urbicon/ui/issues/330))

## [8.8.0](https://github.com/urbicon/ui/compare/v8.7.0...v8.8.0) - 2026-08-26

### Breaking Changes
- **auth**: One in-memory store for all factories, and a guarded decay reset ([#323](https://github.com/urbicon/ui/issues/323))

### Bug Fixes
- **table**: Avail-top is the smallest reachable offset, and Svelte no longer wipes it ([#315](https://github.com/urbicon/ui/issues/315))
- **blocks**: One guard per ConfirmDialog button, and say why they differ ([#320](https://github.com/urbicon/ui/issues/320))
- **table**: StickyOffset is a floor under the contained reservation ([#317](https://github.com/urbicon/ui/issues/317))
- **table,docs**: The shipped stylesheets stop re-importing the blocks stylesheet ([#322](https://github.com/urbicon/ui/issues/322))

### Documentation
- **table**: The sticky guide describes the code it ships with ([#316](https://github.com/urbicon/ui/issues/316))

### Features
- **auth**: Ship a stylesheet so the auth components compile in a consumer build ([#319](https://github.com/urbicon/ui/issues/319))

### Testing
- **blocks**: The blocks suite runs against the query-aware matchMedia stub ([#318](https://github.com/urbicon/ui/issues/318))

## [8.7.0](https://github.com/urbicon/ui/compare/v8.6.2...v8.7.0) - 2026-08-25

### Breaking Changes
- **table**: Delete the density themes and ten tokens nothing reads ([#306](https://github.com/urbicon/ui/issues/306))
> **BREAKING:** `@urbicon-ui/table/style/themes/comfortable.css` and `compact.css` no longer exist and the `./style/themes/*` export is gone. Importing either was a no-op; use the `size` prop for density. If your own CSS referenced one of the seven geometry variables, it is now undeclared — see MIGRATION-V8.md.
- **auth**: Check the adapter promises the conformance suite let through ([#305](https://github.com/urbicon/ui/issues/305))
- **auth**: Require user verification by default and keep backup codes reachable ([#299](https://github.com/urbicon/ui/issues/299))
- **auth**: Report every misconfiguration at wiring time and default every rate-limit key ([#307](https://github.com/urbicon/ui/issues/307))
> **BREAKING:** six rate-limit keys gained a default that did not exist (`register`, `resetPassword`, `verifyEmail`, `refresh`, `passkeyAuth`, and `twoFactor`/`twoFactorDisable` without `config.twoFactor`); a previously unlimited endpoint now answers 429. Opt out per key with `rateLimit: { <key>: null }`. The resolved config always carries every key: `deps.config.rateLimit` is `null` after `rateLimit: null` and an opted-out key is `null` inside the object.
- **auth**: Bind the error contract to the union and give the password policy one home ([#310](https://github.com/urbicon/ui/issues/310))
> **BREAKING:** `RegisterPage`'s five password-policy props are replaced by `passwordPolicy` and `policyPath`; `AuthLocale` gains `connectionLimit`, `csrfFailed`, `passkeyVerificationFailed`, and the password-requirement labels move from `auth.register.*` to `auth.passwordRequirements.*`.

### Bug Fixes
- **table**: Fit="viewport" applies at every width, and its refusal is loud ([#302](https://github.com/urbicon/ui/issues/302))
- **table**: Sticky-measure writes one box, unrounded, and cannot collapse the table ([#304](https://github.com/urbicon/ui/issues/304))
- **table**: Unstyled no longer strips the query container the layout switch needs ([#311](https://github.com/urbicon/ui/issues/311))
- **auth**: Stop a throwing consumer hook from reporting a completed action as a 500 ([#300](https://github.com/urbicon/ui/issues/300))
- **blocks,table**: The shipped stylesheets scan the whole library, not a list of folders ([#314](https://github.com/urbicon/ui/issues/314))
- **auth**: Document publicRoutes as replacing, and clear the three self-serve adapter walls ([#301](https://github.com/urbicon/ui/issues/301))

### Features
- **auth**: Let failed-login counters decay and make three token lifetimes configurable ([#303](https://github.com/urbicon/ui/issues/303))

### Refactoring
- **table**: Remove six sticky declarations that cannot take effect ([#309](https://github.com/urbicon/ui/issues/309))
- **table**: One declaration of the structural columns, not eight literals ([#312](https://github.com/urbicon/ui/issues/312))

### Testing
- **table**: Fit="viewport" gets a live demo, a mounting suite and an e2e spec ([#313](https://github.com/urbicon/ui/issues/313))
- **auth**: First client-component tests, and mark the contract surface nobody drives ([#308](https://github.com/urbicon/ui/issues/308))

## [8.6.2](https://github.com/urbicon/ui/compare/v8.6.1...v8.6.2) - 2026-08-25

### Bug Fixes
- Close the three loose ends of the v8.6.1 features wave
- **table**: The virtualized list reaches its end at any root font size

## [8.6.1](https://github.com/urbicon/ui/compare/v8.6.0...v8.6.1) - 2026-08-24

### Bug Fixes
- **blocks**: Placement-neutral German label for the drawer close button
- **table**: Explicit searchDebounceMs is the whole search delay on server tables
- **table**: One horizontal cell inset — the td carries it, wrappers lose theirs
- **table**: One effective summary list — every surface reads it
- **table**: Tool surfaces and engines resolve over the declared column set
- **table**: One empty-state policy per tool axis

### Documentation
- Comments carry constraints, not history — policy plus a trim of the wave's comments

## [8.6.0](https://github.com/urbicon/ui/compare/v8.5.0...v8.6.0) - 2026-08-22

### Bug Fixes
- **table**: One summary vocabulary — a foreign aggregation type can no longer crash the mount
- **table**: Both table menus become menus — arrow keys, radio state, one vocabulary

### Documentation
- Pin down the derived-override lifetime — it only exists under client codegen

### Features
- **blocks**: A menu can show what is set — selectable items, per-item styling, submenu lifecycle

## [8.5.0](https://github.com/urbicon/ui/compare/v8.4.1...v8.5.0) - 2026-08-20

### Breaking Changes
- **table**: Model the processing mode — three-valued state.mode + page descriptor ([#245](https://github.com/urbicon/ui/issues/245))
> **BREAKING:** TableContext.state.mode reports 'server-manual' or 'server-managed' where it reported 'server'; compare against 'client' instead. pageInfo, ProcessingMode and PageDescriptor are additive.
- **table**: Drop the system origin — the read gate alone decides virtualized grouping ([#248](https://github.com/urbicon/ui/issues/248))
> **BREAKING:** ViewOrigin loses 'system' (now 'user' | 'external'); applyExternal accepts only 'external'. A ?group= parameter on a virtualized table is no longer cleaned from the URL — the table renders ungrouped and says so in DEV.

### Bug Fixes
- **table**: One row-identity rule, nested factory-cell accessors, dead utils ([#244](https://github.com/urbicon/ui/issues/244))
- **table**: Absolute aria row indices, one search debounce, a pager that stays put ([#246](https://github.com/urbicon/ui/issues/246))
- **table**: One write path for the selection — honest select-all and live-update totals ([#247](https://github.com/urbicon/ui/issues/247))
- **table**: A virtualized table is one grid the keyboard can actually use ([#249](https://github.com/urbicon/ui/issues/249))
- **table**: Grouped rows render through TableRow — one row renderer, shared mobile decisions ([#250](https://github.com/urbicon/ui/issues/250))

## [8.4.1](https://github.com/urbicon/ui/compare/v8.4.0...v8.4.1) - 2026-08-20

### Breaking Changes
- One aggregation model in the table, a wired blur token, and an editorial contradiction removed ([#239](https://github.com/urbicon/ui/issues/239))
> **BREAKING:** The headerMenu.addSummary / headerMenu.removeSummary translation keys are gone, replaced by headerMenu.summary. A consumer overriding those strings needs to move them.

### Bug Fixes
- **design-engine**: Flag Material-style on-* roots as token attempts ([#238](https://github.com/urbicon/ui/issues/238))
- **blocks**: Carry the CurrencyInput caret as a digit, not an offset ([#243](https://github.com/urbicon/ui/issues/243))

### Documentation
- Reposition the design loop on what the eval actually shows ([#237](https://github.com/urbicon/ui/issues/237))

## [8.4.0](https://github.com/urbicon/ui/compare/v8.3.1...v8.4.0) - 2026-08-18

### Breaking Changes
- Block-level Checkbox/Toggle roots, and one owner per calendar gridline ([#222](https://github.com/urbicon/ui/issues/222))
> **BREAKING:** In normal block flow a Checkbox/Toggle root now fills the line and following content stacks below it. Restore inline placement with class="inline-flex".
- The ready wave — twelve premise-checked fixes and the first stability promotions ([#223](https://github.com/urbicon/ui/issues/223))
> **BREAKING:** A Tab without `value` or `defaultValue` now renders its first enabled tab selected instead of rendering nothing selected. Pass `defaultValue` to choose a different one.

### Bug Fixes
- **blocks**: Derive the step index from DOM order, not init order
- **blocks**: Omit the internal messageType axis from InputProps
- **blocks**: Pass accordion-level slotClasses down to the items
- **auth**: Lift the auth card on its shadow instead of fencing it
- **table**: Normalise status chips to a shared minimum width
- **table**: Draw the keyboard focus ring inset on rows
- **docs-gen**: Extract recipe metadata safely and ship cooked code

### Documentation
- **docs-app**: Rebuild every recipe page on the canonical shell

## [8.3.1](https://github.com/urbicon/ui/compare/v8.3.0...v8.3.1) - 2026-08-14

### Bug Fixes
- **blocks**: Keep a button from shrinking through its own label

## [8.3.0](https://github.com/urbicon/ui/compare/v8.2.0...v8.3.0) - 2026-08-14

### Breaking Changes
- **table**: The card switch is a property of the columns, not of the component
> **BREAKING:** the `responsive` axis is gone from `tableContainerVariants`. It only ever carried the table's min-width, which is now derived from `cardsBelow`. No call site passed it; a direct `tv()` caller that did should drop it.
- **table**: A virtualized row stays a table row, and a button follows its handler
> **BREAKING:** `ActionButtons` renders a view/edit/delete button only when its handler is given. `showDelete` defaulted to `true` with a no-op `onDelete`, so `TableColumns.actions('Actions', { onEdit })` rendered a delete button that silently did nothing — the docs' own examples all carried a `showDelete: false` to undo it. The flags still win when set explicitly.
- **table**: A row is as tall as it renders, and an alignment moves something
> **BREAKING:** ROW_HEIGHTS reports 32/40/48 instead of 48/56/64 — the heights table rows have actually rendered at all along.

### Bug Fixes
- **blocks**: The day-header's stacking height belongs to the timeline
- **blocks**: The press cue is a mint, and a stacked group is not a capsule
- **blocks**: A popover is measured where layout put it, not where the enter left it
- **blocks**: The press step is relative to what the variant rests at
- **blocks**: A filled surface carries its state in the fill, not in a second copy of it
- **blocks**: Carry the same rule through Toggle and Badge, and give it one oracle
- **table**: A selection survives paging, and select-all only undoes itself
- **docs-gen**: A type is what it declares, and an empty body stands alone
- **table**: Measure a data row, and let the header reach the cell edge
- **table**: Pin what the tests claim to pin, and drop a NUL byte
- **table**: A header lines up with its column at every alignment
- **table**: An invisible header menu must not take the click

### Build
- **repo**: A linter must not normalise test fixtures

### Documentation
- **blocks,docs**: Stop naming a dependency this library does not have
- **blocks**: Use english examples in CalendarEventCategory jsdoc
- **blocks**: Drop internal planning refs from Chat type docs
- **blocks**: Name the real CopyPhase values in its type doc
- **blocks**: Drop dated changelog and pre-1.0 notes from date-component prop docs
- **blocks**: Correct prop docs the switcher/display review surfaced
- **blocks**: Tidy CommandPalette and CompositionBar prop docs
- **blocks**: Drop the em-dash asides and slogan from A2UIView doc
- **blocks**: De-slop ResourceTimeline and shared date-grid JSDoc
- **blocks**: Cross-link Calendar and Planner to ResourceTimeline
- **blocks**: Sweep "surface" from the JSDoc that renders in API tables
- **auth**: Strip internal review markers from public JSDoc
- **auth**: Remove the remaining internal review markers package-wide
- **auth**: Fix RegisterPage prop descriptions that docs-gen synthesized over
- **auth**: Lengthen apiPath descriptions so docs-gen stops synthesizing
- **auth**: Normalize manager and shared prop descriptions
- **auth**: Drop em-dashes and internals from notification prop JSDoc

### Features
- **docs-gen**: A type is documented by everything it offers, not by what it adds

### Refactoring
- **table**: One condition for the indicator dots and their bar

### Testing
- **docs-gen**: Keep the empty-interface fixture an interface

### Revert
- **table**: Take header alignment back out, it is not a variant value

## [8.2.0](https://github.com/urbicon/ui/compare/v8.1.0...v8.2.0) - 2026-08-12

### Breaking Changes
- **auth,table**: Invitation tokens, and a grouped server table that tells the truth ([#181](https://github.com/urbicon/ui/issues/181))
- AA-clean intent text roles and a single pinned-strip docs layout ([#184](https://github.com/urbicon/ui/issues/184))
> **BREAKING:** DocsLayout drops the `pageToolbar`, `mobileToc`, `mobileTocButton`, `mobileTocNav` and `mobileTocLink` slots. A consumer styling them via `slotClasses` should move to `stickyToc*`, which the single strip uses for the same control.
- **blocks**: One quiet register for tool calls and reasoning, and a hover fill that respects its frame ([#187](https://github.com/urbicon/ui/issues/187))
> **BREAKING:** ToolCallCard renders unframed by default. Pass `variant="card"` to keep the previous look.
- **blocks**: Agenda lists from the reference date, not the month's 1st
- **blocks**: One vocabulary and one toolbar for the date surfaces

### Bug Fixes
- **blocks**: Stop the horizontal scroll containers clipping the focus ring ([#171](https://github.com/urbicon/ui/issues/171))
- **blocks**: The three size:S P1s — A2UI prototype keys, Sidebar inert, daily byDay ([#173](https://github.com/urbicon/ui/issues/173))
- **blocks**: Measured mint defects — intensity token, infinite pulse settle, Avatar pulse leak ([#174](https://github.com/urbicon/ui/issues/174))
- **blocks**: Calendar week view scrolls horizontally with a pinned time column ([#189](https://github.com/urbicon/ui/issues/189))
- **blocks**: Calendar list views render the time and sort each day chronologically ([#188](https://github.com/urbicon/ui/issues/188))
- **blocks**: Close the review findings on the date-surface pass
- **blocks**: Narrow SegmentGroup slotClasses to the slots it applies

### Documentation
- **docs-app**: Restructure the Customization section ([#183](https://github.com/urbicon/ui/issues/183))
- **docs-app**: Rework primitive pages through the editorial 4-pass review

### Features
- **blocks**: ResourceTimeline — occupancy lanes on the date-grid layer ([#190](https://github.com/urbicon/ui/issues/190))
- **docs**: The Blocks tile shows real occupancy, not front-desk operations

### Miscellaneous
- Update dependencies

### Testing
- **e2e**: Measure the docs shell, and pin the pixel suite to an image ([#169](https://github.com/urbicon/ui/issues/169))
- **e2e**: Run the pixel suite in CI, on baselines that match the image ([#172](https://github.com/urbicon/ui/issues/172))

## [8.1.0](https://github.com/urbicon/ui/compare/v8.0.0...v8.1.0) - 2026-08-07

### Breaking Changes
- **table**: Settle the v8 vocabulary, and bring the docs with it ([#168](https://github.com/urbicon/ui/issues/168))
> **BREAKING:** TypesReference's `root`, `header`, `title` and `description` slots are gone — the section, its heading and its description belong to `<Section>` now. `card` is `expandedPanel`, `toolbarText` is gone, and `size` no longer scales the heading. New props: `id`, `marker`, `meta`.
> **BREAKING:** the `desktop-only` / `mobile-only` marker classes are gone. They named no CSS anywhere in the repo; the hook is `data-table-layout` ("desktop" | "mobile"). A mobile record no longer carries a frame of its own — style the list through `slotClasses.scrollArea`, a record through `slotClasses.mobileCard`.

## [8.0.0](https://github.com/urbicon/ui/compare/v7.0.1...v8.0.0) - 2026-08-06

### Breaking Changes
- **table**: Rebuild view state around the consumer-owned view object (v8) ([#158](https://github.com/urbicon/ui/issues/158))
> **BREAKING:** the v7 view-state props (itemsPerPage, initialPage, initialSort, initialFilters, initialGroupBy, initialSummaryConfigs, searchTerm, onSearchTermChange, query, onQueryChange, queryDebounceMs, mode, serverTotalItems, queryFn, loading, error, persistenceConfig) are replaced by view/viewDefaults/source; createTableQueryUrlSync and the per-axis view persistence factories are removed; TableContext is narrowed to the documented consumer surface; FilterPersistenceConfig is renamed to PersistenceKeyConfig.

### Documentation
- **table**: Carry the caller's rules in the selection and query JSDoc

### Features
- **docs**: Render backtick spans in generated descriptions as code

## [7.0.1](https://github.com/urbicon/ui/compare/v7.0.0...v7.0.1) - 2026-08-05

### Bug Fixes
- **table**: Stop storing a controlled groupByKey

### Documentation
- **docs-app,table**: Document the v7 view-state layer where it is looked for
- Answer the adversarial review of the v7 documentation pass

## [7.0.0](https://github.com/urbicon/ui/compare/v6.51.0...v7.0.0) - 2026-08-04

### Breaking Changes
- Derive prop-driven state instead of syncing it in $effect ([#153](https://github.com/urbicon/ui/issues/153))
- **docs**: Highlight and seed synchronously, so the server renders them too ([#155](https://github.com/urbicon/ui/issues/155))
> **BREAKING:** `highlighterService.highlightCode()` returns a string instead of a `Promise<string>`, `getHighlighter()` returns `HighlighterCore` instead of `Highlighter`, `CodePanelSlots` no longer carries `loadingContainer` / `loadingText`, and `@shikijs/langs` joins `shiki` as a required peer.
- **table**: Let the view state live in the URL, so the server can see it ([#154](https://github.com/urbicon/ui/issues/154))

### Bug Fixes
- **design-engine**: Let an urbicon-ignore reason contain a tag ([#120](https://github.com/urbicon/ui/issues/120))
- **design-engine**: Rank icon search by the data, not by registry order

### Documentation
- **auth**: Tell adapter authors about id columns before the suite does ([#117](https://github.com/urbicon/ui/issues/117))
- **docs-app**: Wire the Types section on the last 89 pages and retire the stage-3 roster ([#144](https://github.com/urbicon/ui/issues/144))

### Features
- **blocks**: Give BreadcrumbItem a leading icon ([#118](https://github.com/urbicon/ui/issues/118))
- **blocks**: Map A2UI Tabs onto the Tab primitive ([#129](https://github.com/urbicon/ui/issues/129))
- **blocks**: Align the Calendar and Planner prop surfaces ([#126](https://github.com/urbicon/ui/issues/126))
- **docs-gen**: Mark every extracted type as exported and give it a canonical owner ([#137](https://github.com/urbicon/ui/issues/137))
- **blocks**: Expand the icon set to 358, and write down what belongs in it
- **blocks**: Tie the documented icon count to the set that defines it

### Refactoring
- **table**: Drop the dead half of table.system.ts ([#119](https://github.com/urbicon/ui/issues/119))
- **blocks,table,docs**: Render icons from the set, not from inlined SVG

## [6.51.0](https://github.com/urbicon/ui/compare/v6.50.0...v6.51.0) - 2026-08-03

### Breaking Changes
- **docs**: Drop the TOC order field nothing ever read
- **docs**: Restore the tv fold the slot() helper had dropped, and guard it
> **BREAKING:** eine `slotClasses`-Angabe verdraengt jetzt den Default, mit dem sie im selben Tailwind-Bucket kollidiert, statt zusaetzlich zu ihm zu gelten. Wer sich auf die Verkettung verlassen hat (nur innerhalb dieses Branches moeglich), sieht eine Klasse weniger auf dem Element.

### Bug Fixes
- **docs**: Make lineNumbers work, name the TOC landmarks, stop leaking a listener
- **docs**: Localize the last hardcoded strings in the package
- **docs-gen,mcp-server**: Filter the internal catalog by package, not by name
- **design-engine,docs-app**: Clear the docs app's 265 validator errors
- **docs,docs-app**: Correct the note heading level, put real icons on the primitives pages
- **docs,docs-app**: Give InfoCard a heading level and repair 30 outline skips
- **docs,docs-app**: Give CodeExample a heading level, clear the last docs-side outline skips
- **docs,docs-app**: Name the regions and navigations the docs site never named
- **docs-app,auth**: Give the top-level pages the headings and names they lacked
- **docs-app,docs**: Hold the ten docs meta pages to the guide they document
- **blocks**: Let an inner Escape dismiss only what handled it
- **blocks**: Treat an empty-string radio value as a real selection
- **blocks**: Stop the calendar header from scrolling the page sideways
- **blocks**: Line the calendar's chevrons up on a narrow header
- **docs**: Make the internal ids instance-local and fill the two empty Default columns
- **docs**: Repair what the adversarial review found in my own fold commit
- **docs,docs-app**: Finish the @default sweep and stop the three-way id clash
- **docs**: Put the note card back on the container radius token

### Build
- Run the ESM-specifier pass in every package that emits with svelte-package

### Documentation
- Correct the measured claims that live in files rather than in the log

### Features
- **docs**: Put Section, InfoCard and CodeExample on the standard styling API
- **docs**: Expose the variants values, slot types and i18n at the package entry
- **docs-gen**: Fill the docs catalog and gate its metadata
- **docs**: Add NoteList/Note for the card every docs page hand-copies
- **table**: Move the narrow bar's tools into a sheet

### Miscellaneous
- **docs**: Drop the dead variants barrel, the dead slot and an unused devDep

### Refactoring
- **docs**: Make every ApiReference slot overridable
- **docs**: Finish the slotClasses contract across the remaining components

### Testing
- **docs**: Give the package its first DOM tests (closes #35)

## [6.50.0](https://github.com/urbicon/ui/compare/v6.49.0...v6.50.0) - 2026-08-02

### Bug Fixes
- **design**: Stop nudging projects that decided shape at the tier
- **blocks**: Move the Drawer panel onto the contain tier
- **blocks**: Default purpose="tag" badges to the neutral intent
- **docs-gen**: Point the llms-full install at the public npm registry
- Drop the unfounded @sveltejs/kit peer dependency
- **blocks**: Render the tooltip panel as a span so it is legal inline
- **blocks,docs**: Answer the adversarial review of the tooltip span fix
- **blocks,docs**: Close the three ways past the display guard
- **blocks,docs**: The guard promised a lint that does not cover this
- **table,i18n**: Let the table cells follow the app's locale, not the host's
- **table,i18n**: Format the default Date column through the app's locale too
- **blocks,docs**: Correct the emitted-CSS guard's false positive and two false claims
- **blocks**: Close the two escaping and canary holes the re-review found

### Build
- Keep the incremental type-check cache out of the tarballs

### Documentation
- Correct the publishing facts, record the token-only theme contract
- **blocks**: Give the package README a consumer install path
- Draw the SvelteKit boundary where it actually runs
- **table**: Correct two claims the round-3 review measured as wrong

### Features
- **design-engine**: Rank radius by role in the rubric, rename the ux axis
- **design-engine**: Ship the radius tiers and the category-vs-status rule
- **blocks**: Give Card a container tier for small content surfaces
- **blocks**: Guard every namespace by asking the compiler, not a model

### Performance
- **table**: Resolve the cell locale once per table, not once per cell

### Testing
- **blocks**: Read the config and ask the compiler, not a list
- **blocks**: Give the display probe a positive control
- **blocks**: Assert every GLOB root reaches the emitted-CSS guard
- **blocks**: Reuse the escaper that already knows the two hard cases

## [6.49.0](https://github.com/urbicon/ui/compare/v6.48.1...v6.49.0) - 2026-08-02

### Bug Fixes
- **auth**: Make the Prisma adapter answer misses instead of throwing
- **auth**: Say "revoke all" outright instead of keeping an empty family
- **auth**: Guard the Prisma client through a proxy, not a copy
- **auth**: Narrow the id guard to the error it claims to catch
- **auth**: Stop accepting P2023, and never let classification throw
- **design**: Deliver the context block to Claude Code

### Documentation
- **auth**: Say which id column types an adapter may use
- **design**: Group --help by purpose, knowledge first
- **design-engine**: Teach landmarks and the text-*-emphasis rung

### Features
- **auth**: Pin what an adapter does with an id it cannot represent
- **mcp-server**: Bind loopback by default, add --host
- **design**: Get-component takes a batch of slugs

### Miscellaneous
- Reformat the three files biome 2.5.6 wants differently

## [6.48.1](https://github.com/urbicon/ui/compare/v6.48.0...v6.48.1) - 2026-08-01

### Bug Fixes
- **deps**: Unblock the release lint gate after the Biome 2.5.6 upgrade
- **design**: Make the installed hook actually run, and name the real stylesheet
- **blocks,table**: Give the table toolbar and pagination arrows accessible names

### Styling
- **design**: Keep the tailwindSteps doc comment on tailwindSteps

## [6.48.0](https://github.com/urbicon/ui/compare/v6.47.2...v6.48.0) - 2026-08-01

### Bug Fixes
- **blocks**: Keep the Toggle track at its nominal width
- **blocks**: Stop the month name from setting the calendar's width

### Features
- **design**: Version-stamp the context block, content-based staleness
- **sv**: Add the @urbicon-ui/sv Svelte-CLI community add-on (beta)
- **auth**: Make the adapter conformance suite runnable for third-party adapters ([#71](https://github.com/urbicon/ui/issues/71))
- **table**: Collapse mobile cards, fold the filter tools into one menu

### Miscellaneous
- Upgrade dependencies

## [6.47.2](https://github.com/urbicon/ui/compare/v6.47.1...v6.47.2) - 2026-07-31

### Bug Fixes
- **design-engine,docs-gen**: Close masked regions the way a parser does

## [6.47.1](https://github.com/urbicon/ui/compare/v6.47.0...v6.47.1) - 2026-07-31

### Bug Fixes
- **docs-gen**: Escape YAML scalars fully, match script tags exactly
- **design-engine**: Scan masked regions linearly, fix two silent mis-masks
- **design-engine**: Keep the heading and frontmatter gap on one line

### Testing
- Escape regex metacharacters, tighten the URL assertion

## [6.47.0](https://github.com/urbicon/ui/compare/v6.46.0...v6.47.0) - 2026-07-31

### Bug Fixes
- **blocks**: Let the date components follow the app's locale
- **blocks**: Verify the provider locale before it reaches Intl
- **blocks**: Give the intent fills their own on-colour token
- **table**: Move the whole intent ladder, not just its base
- **blocks**: Give Popover a phrasing-content mode so citation chips stop breaking SSR
- **table**: Let a column's capabilities follow its configuration, not its name
- **table**: Keep the row count, and make the declared grouping key stay in the menu
- **blocks**: Give the selection controls their own radius, and read initials under the overlap
- **blocks**: Keep the checkbox on its tier, and gate the packages that carry the design loop

### Documentation
- Catch the surfaces the five fixes left behind

### Testing
- **blocks**: Prove the inline panel comes back, and read the paragraph rule from Svelte

## [6.46.0](https://github.com/urbicon/ui/compare/v6.45.0...v6.46.0) - 2026-07-31

### Bug Fixes
- **build**: Build packages in dependency order, and catch `any`-typed variants

### Miscellaneous
- Point every repo reference at GitHub
- Drop the unused chokidar devDependency from both docs packages

## [6.45.0](https://github.com/urbicon/ui/compare/v6.44.0...v6.45.0) - 2026-07-30

### Bug Fixes
- **design-engine**: Accept `z-index` as an alias for the shadows section
- **design**: Answer the question that was asked, not the whole manual
- **blocks**: Make Scroller dots reachable, and scale emphasis
- **blocks**: Warn when a centred Scroller is too narrow to work
- **mcp-server**: Stop leaking a server instance per HTTP session
- **sveltekit-utils**: Make URL-param reads prerender-safe
- **design**: Sweep the CLI for silent wrong answers, and make the ADR log mean what it says
- **docs-gen**: Resolve Pick<> in an extends clause, and stop @related from swallowing prose
- **docs**: Connect ApiReference, TypesReference and DocsLayout to the translations they ship
- **blocks**: Stop SegmentGroup oscillating between its two layouts
- **table**: Take the table's own intents off solid grounds
- **docs-gen**: Destructuring a split() result is not a checked index

### Documentation
- **blocks**: Fix the @example blocks that never compiled

### Features
- **design**: Teach layout markup in the primer
- **blocks**: Add Scroller — a row that scrolls only when it must
- Landing hero, the playground wave, and the gates that keep them honest
- **docs-gen**: Type-check every @example block, and widen the i18n audit to packages/docs
- **table**: Warn when a summary aggregates nothing numeric
- **table**: Make the filter bar read as one control surface

### Refactoring
- **design**: Make the primer step true in both paths, not contradicted in one
- **design**: Move the primer step out of the template and into `init`
- **design**: Rename the second score axis from slop to craft

## [6.44.0](https://github.com/urbicon/ui/compare/v6.43.2...v6.44.0) - 2026-07-26

### Bug Fixes
- **i18n**: Drop the setup warm-up, keep one timeout where the work happens
- **blocks,table**: Move the hover idiom off surface-subtle
- **design**: Reject unknown CLI flags instead of answering a question nobody asked
- **table**: Stop persisting a controlled searchTerm

### Documentation
- **docs-gen**: Rewrite both architecture diagrams against the sources

### Features
- **docs-gen,docs**: Carry `@see` through type declarations, not just props
- **design**: Add `urbicon primer` — the always-needed knowledge in one call

### Refactoring
- **blocks**: Extract the field message into an internal core
- **blocks**: Finish the field-message extraction across the Form family

### Testing
- **blocks**: Guard interaction steps against every reading surface
- **docs-gen**: Run the two suites that sat outside the include pattern

## [6.43.2](https://github.com/urbicon/ui/compare/v6.43.1...v6.43.2) - 2026-07-26

### Bug Fixes
- **blocks,docs**: Give interaction fills a real hover step and disabled text a legible tone
- **table**: Wire keyboard navigation through groups, split the mobile state snippets
- **design-engine,blocks,docs**: Finish rolling out the interaction-fill hover rung
- **blocks**: Put the ChatMessage bubble on the bridge radius tier
- **blocks**: Hang the ChatMessage footer off the bubble's own column
- **blocks,table**: Spread the light surface ladder at the ramp
- **blocks**: Let the message timestamp keep the bubble's edge on both sides

### Refactoring
- **blocks**: Stop stacking a framed card inside ToolCallCard
- **blocks**: Share one clipboard state machine across the copy affordances
- **blocks**: Render the chat icon controls through CoreIconButton

### Testing
- **i18n**: Stop the audit-scanner suites timing out on loaded hardware

## [6.43.1](https://github.com/urbicon/ui/compare/v6.43.0...v6.43.1) - 2026-07-24

### Documentation
- Trim AGENTS.md to gotchas, move procedures into skills

### Refactoring
- **design**: Slim the consumer context block to an entry point

## [6.43.0](https://github.com/urbicon/ui/compare/v6.42.0...v6.43.0) - 2026-07-24

### Bug Fixes
- **blocks**: Harden the data-schema against the W3 review findings
- **blocks**: Give the Slider and Progress track a visible fill

### Documentation
- **blocks**: Note the opt-in Urbicon A2UI catalog in the A2UIView description
- **blocks**: Ship the A2UI guide and an agent-generated-UI recipe

### Features
- **blocks**: Add the Urbicon-native A2UI catalog (opt-in second catalog)
- **blocks**: Wire the Urbicon A2UI prompt, data schema and demo/docs surfaces
- **blocks**: Let an A2UI surface outlive the reply that created it

### Miscellaneous
- Merge the AI-kit branch (A2UI multi-step surfaces, transport, guide)

### Refactoring
- **blocks**: Thread an A2UI catalog abstraction through the engine

## [6.42.0](https://github.com/urbicon/ui/compare/v6.41.0...v6.42.0) - 2026-07-24

### Bug Fixes
- **blocks,design-engine**: Drop `info` from the Tooltip palette
- **blocks**: Make `error` beat `intent` structurally, give Combobox an error frame
- **blocks,table**: Transition lists must name Tailwind 4's discrete transform properties
- **blocks,table**: Address the W5 adversarial-review findings

### Features
- **blocks**: Roll the interaction vocabulary out to Toggle and RadioGroup

## [6.41.0](https://github.com/urbicon/ui/compare/v6.40.4...v6.41.0) - 2026-07-24

### Bug Fixes
- **table**: Make date filters work for ISO strings and Date values
- **table,blocks**: Tell "stored empty" apart from "nothing stored"
- **table,blocks**: Address the W4 adversarial-review findings
- **docs-gen,mcp-server**: Split capital runs in toSlug, migrate the two affected slugs
- **docs-gen,docs,shared-types**: Keep prose @see out of the seeAlso link field
- **docs-gen**: Keep inline {@link …} out of the void in extracted prose

### Documentation
- **table**: Document row-click selection and the data-column slot contract

### Features
- **table**: Loading/error state props, row-click selection, onReady context

### Miscellaneous
- **docs-gen,shared-types,docs-app**: Prune the dead docsConfig + config surface

## [6.40.4](https://github.com/urbicon/ui/compare/v6.40.3...v6.40.4) - 2026-07-24

### Bug Fixes
- **auth**: Distinguish passkey delete-race from counter regression
- **blocks,docs,docs-gen**: Six small debt fixes (W7 polish sweep)
- **blocks,docs,auth**: Address W7 adversarial-review findings

## [6.40.3](https://github.com/urbicon/ui/compare/v6.40.2...v6.40.3) - 2026-07-24

### Bug Fixes
- **docs**: Mark bilingual chrome subtrees with their active locale
- **docs**: Scope TOC lang to kicker spans, not the whole aside

## [6.40.1](https://github.com/urbicon/ui/compare/v6.40.0...v6.40.1) - 2026-07-24

### Bug Fixes
- **blocks**: Guard informative-text contrast; quaternary is mark-only
- **docs**: Raise Shiki punctuation to WCAG AA + add contrast guard
- **docs-app**: Sync Rooms palette docs to new accent; harden W1 tests

## [6.40.0](https://github.com/urbicon/ui/compare/v6.39.0...v6.40.0) - 2026-07-24

### Bug Fixes
- **blocks**: Demand compact single-line envelopes in the a2ui prompt
- **blocks**: Make the A2UI streaming wait visible with a skeleton pulse
- Harden the wave against the adversarial review findings (7 PROVEN)

### Documentation
- **blocks**: Un-hardcode the A2UI subset count, document the new mapping

### Features
- **sveltekit-utils**: Add streamSse, a zero-dep SSE reader for POST streams
- **blocks**: Render A2UI DateTimeInput through DatePicker and TimeInput

## [6.39.0](https://github.com/urbicon/ui/compare/v6.38.0...v6.39.0) - 2026-07-24

### Bug Fixes
- **blocks**: Harden A2UIView against adversarial review findings

### Features
- **docs**: Render prev/next from the layout instead of per page
- **blocks**: Add A2UIView — trusted-catalog A2UI v0.9.1 renderer

### Miscellaneous
- **docs**: Delete the dead docs-theme.css token file
- **blocks**: Record A2UIView in the bundle-size baseline

## [6.38.0](https://github.com/urbicon/ui/compare/v6.37.2...v6.38.0) - 2026-07-23

### Features
- **blocks**: Add Kbd, CopyButton and AvatarGroup components

### Miscellaneous
- **blocks**: Record Kbd, CopyButton and AvatarGroup in the bundle-size baseline

## [6.37.2](https://github.com/urbicon/ui/compare/v6.37.1...v6.37.2) - 2026-07-23

### Bug Fixes
- **docs**: Render route-relative seeAlso as internal ApiReference links

### Miscellaneous
- **docs**: Drop dead docs-theme intent tokens and unused fonts

### Refactoring
- **blocks**: Dedupe field chrome into shared style fragments

## [6.37.1](https://github.com/urbicon/ui/compare/v6.37.0...v6.37.1) - 2026-07-23

### Bug Fixes
- **blocks**: Re-arm PinInput onComplete after an external value reset
- **blocks**: Announce the TimeInput meridiem state via spinbutton semantics
- **blocks**: Pin a light color-scheme on the QRCode card frame

### Miscellaneous
- **blocks**: Record the component trio in the bundle-size baseline

## [6.37.0](https://github.com/urbicon/ui/compare/v6.36.0...v6.37.0) - 2026-07-23

### Features
- **blocks**: Add PinInput, TimeInput and QRCode components

## [6.36.0](https://github.com/urbicon/ui/compare/v6.35.0...v6.36.0) - 2026-07-23

### Bug Fixes
- **table**: Seed initialGroupBy/initialSummaryConfigs in the store constructor
- **docs-gen**: Skip family barrels in discovery; measure family members in bundle-size
- **blocks**: Teach imports-lint to scan family subdirectories
- **blocks**: Review-hardening for the P3 agent surfaces and docs

### Features
- **blocks**: Bundle-size --entry — ad-hoc combined measurement for marginal cost
- **blocks**: Streaming-markdown parser core (AI-Kit P0 spike)
- **blocks**: Add SplitPane primitive (resizable two-pane layout)
- **blocks**: Streaming markdown renderer, CodeBlock, CitationChip (AI-Kit P1)
- **blocks**: Extract shared file-intake core, refactor FileUpload onto it
- **blocks**: Add chat conversation surfaces (AI-Kit P2)
- **blocks**: Add ToolCallCard and ReasoningDisclosure, wire them into ChatMessage
- **docs**: Document the AI family — ten component pages, specimen chapter, recipe, pattern

### Testing
- **e2e**: Gate split-pane through the a11y scan; record the AI-family size baseline
- **blocks**: Make the file-intake type-echo assertion runtime-tolerant

## [6.35.0](https://github.com/urbicon/ui/compare/v6.34.0...v6.35.0) - 2026-07-23

### Breaking Changes
- **blocks**: Extract a layer-0 core — public components stop importing each other

### Documentation
- **blocks**: Pin three mint-registry contract notes from the review
- Document the layer-0 core, close five debt entries, refresh the size baseline

### Features
- **i18n**: Make the blocks de catalog lazy, with an eager SSR escape hatch
- **blocks**: Strip tv() diagnostic strings from prod bundles via error codes
- **blocks**: Imports-lint — allowlisted cross-component import guard

### Refactoring
- **blocks**: Move the remaining trivial embeds onto the layer-0 cores

## [6.34.0](https://github.com/urbicon/ui/compare/v6.33.0...v6.34.0) - 2026-07-22

### Documentation
- **docs**: Add the missing package README, drop dead generator scripts

### Features
- **blocks**: Tree-shake the mint registry via the resolveIcon pattern
- **table**: Add initialSort, initialFilters and initialSelectedIds seeds

## [6.33.0](https://github.com/urbicon/ui/compare/v6.32.0...v6.33.0) - 2026-07-22

### Breaking Changes
- **table**: Rename the appearance prop to variant
> **BREAKING:** the Table prop appearance is now variant (flush | surface | framed unchanged).

### Bug Fixes
- **blocks**: Migrate ButtonGroup and Toolbar containers to the restProps-first contract
- **blocks**: Gate calendar day/agenda arrow-key navigation at the date bounds
- **docs**: Wake slotClasses.helpToggle and localize the playground reset/hints labels

## [6.32.0](https://github.com/urbicon/ui/compare/v6.31.0...v6.32.0) - 2026-07-22

### Features
- **blocks**: Add per-component bundle-size measurement + baseline gate
- **blocks**: Sourcemap byte attribution for bundle-size (--breakdown)

## [6.31.0](https://github.com/urbicon/ui/compare/v6.30.1...v6.31.0) - 2026-07-22

### Breaking Changes
- **blocks**: Unify the style-axis vocabulary — appearance becomes variant, separated becomes card
> **BREAKING:** SegmentGroup/Toggle/Slider `appearance` prop is now `variant`; Accordion `variant="separated"` is now `variant="card"`.

### Bug Fixes
- **blocks**: Migrate Button to the restProps-first contract via conditional ARIA merges
- **blocks**: Repair Calendar bind:value write-back and direction-gate view swipes

### Features
- **blocks**: Unify the listbox item rhythm across Select/Combobox/Menu/CommandPalette (XC-9)
- **design-engine**: Scope deterministic lint rules to code and add a visible exemption mechanism

## [6.30.0](https://github.com/urbicon/ui/compare/v6.29.2...v6.30.0) - 2026-07-21

### Bug Fixes
- **blocks**: Keep consumer-placed focus when an overlay opens
- **blocks**: Forward a consumer-passed native onchange on Checkbox
- **blocks**: Resolve ButtonGroup roving radios by value, not position
- **docs**: Round-trip typed values in the playground SegmentGroup branch

### Features
- **blocks**: Add Combobox seedOptions - label seed for pre-selected values

### Testing
- **blocks**: Discover contrast drift-guard variant sources by glob

## [6.29.2](https://github.com/urbicon/ui/compare/v6.29.1...v6.29.2) - 2026-07-21

### Documentation
- **auth**: Harden the CSRF guidance at the seams found by adversarial review

## [6.29.1](https://github.com/urbicon/ui/compare/v6.29.0...v6.29.1) - 2026-07-21

### Documentation
- **auth**: Restore trustedOrigins ['*'] as the kernel-CSRF off-switch

## [6.29.0](https://github.com/urbicon/ui/compare/v6.28.0...v6.29.0) - 2026-07-21

### Bug Fixes
- **docs-gen**: Satisfy noUncheckedIndexedAccess in guide-injection

### Documentation
- Move consumer guides into their packages (GUIDE, MIGRATION-v5, STICKY-PINNING)
- Declare the completed consumer-knowledge-surface migration

### Features
- **docs-gen**: Extract package guides into llms-full + design-content bundle
- **design**: Urbicon guide command over bundled package guides
- **docs-app**: Render the shipped AUTH.md at /auth/guide + absolute README links

## [6.28.0](https://github.com/urbicon/ui/compare/v6.27.1...v6.28.0) - 2026-07-20

### Features
- **docs-gen**: Distribute guide documents into the LLM output

## [6.27.1](https://github.com/urbicon/ui/compare/v6.27.0...v6.27.1) - 2026-07-20

### Documentation
- **auth**: Ship the canonical AUTH.md inside the package

## [6.27.0](https://github.com/urbicon/ui/compare/v6.26.3...v6.27.0) - 2026-07-20

### Bug Fixes
- **blocks**: Clickable Card kept the UA button font — font-inherit is not a Tailwind utility
- **docs-gen**: Fail loud when the global llms.txt aggregator write fails
- **docs-gen**: Thread typescript.configPath through updateConfig like the constructor
- **blocks**: Dedupe the Select orphan-value dev warn per value
- **blocks**: Warn when an explicit Pagination showFirstLast is inert
- **docs**: Playground Select controls keep the control's real value type
- **auth**: Fold in the third-pass federated-JWKS follow-ups
- **table**: Route selection checkboxes through onCheckedChange, not onchange

### Documentation
- **docs-gen**: Close the JSDoc coverage gap on the config surface

### Features
- **blocks**: Variants:lint now verifies theme-key existence for scale-suffixed classes
- **blocks**: Surface Combobox queryFn failures via onError
- **auth**: Purpose-bound signed tokens, verifier input caps, per-config logging, unlink

### Refactoring
- **docs-gen**: Drop the dead typeAnchor/typePreview emission
- **docs**: Drop the dead ApiProp.typeAnchor/typePreview fields
- Tokenise the remaining sub-xs type sites outside blocks

## [6.26.3](https://github.com/urbicon/ui/compare/v6.26.2...v6.26.3) - 2026-07-20

### Miscellaneous
- Vendor the LICENSE into every published package

## [6.26.1](https://github.com/urbicon/ui/compare/v6.26.0...v6.26.1) - 2026-07-20

### Documentation
- **auth**: Correct the kernel-CSRF off-switch to checkOrigin:false
- **auth**: Scope the kernel-CSRF availability note to Kit versions
- **auth**: Drop the pre-2.70 kernel-CSRF caveats

### Miscellaneous
- Ship LICENSE and drop tsbuildinfo in published tarballs

## [6.26.0](https://github.com/urbicon/ui/compare/v6.25.0...v6.26.0) - 2026-07-20

### Bug Fixes
- **docs**: Declare shiki as a peer dependency
- **mcp-server**: Trim the npm tarball to the served source
- **shared-types**: Point subpath exports at real emits
- **blocks**: Give filled warning surfaces their own on-colour
- **blocks**: Focus the overlay panel when nothing else is focusable
- **docs**: Pair the bare meta-marker kickers with utility fallbacks
- **table**: Use null as the summary menu's empty selection
- **auth**: Harden the federated identity surface (adversarial review)

### Features
- **auth**: Federated identity (SSO) between Urbicon apps

### Miscellaneous
- Exclude co-located tests from published tarballs

## [6.25.0](https://github.com/urbicon/ui/compare/v6.24.0...v6.25.0) - 2026-07-14

### Bug Fixes
- **blocks**: Tokenise the avatar palette, delete the dead ripple rule
- **docs-gen**: Emit the slots field in the generated API interface
- **docs**: Honour system dark mode; announce copy and modified count
- **blocks**: Stop a consumer handler from silently disabling Dialog/Drawer dismissal
- **docs**: Extract CodeExample code via the Svelte parser, not a regex
- **blocks**: Honour a consumer `id` on Input and Textarea, and make labels reach the control
- **blocks**: Drop aria-orientation from ButtonGroup's multi-selection arm
- **blocks**: Make text-on-primary mode-aware so dark-mode fills clear AA
- **blocks**: Make the Tooltip fade actually play in top-layer mode
- **docs-gen**: Declare slots on the emitted ComponentAPIInfo interface
- **blocks**: Swallow pointer events on the fading popover panel
- **blocks**: Inert the popover panel while closed
- **blocks**: Harden Guide cross-route touring against async false-stops
- **blocks**: Clamp range navigation span-preserving to minDate/maxDate
- **docs-gen**: Drop the duplicated slots member from the emitted interface
- **docs**: Correct the false and stale claims the theming pass introduced
- **docs**: Scope playground share links to the playground that minted them

### Documentation
- Reconcile the debt log and document the restProps contract
- **blocks**: Document the optimistic controlled contract for open-state primitives
- **blocks**: Fix Menu catalog JSDoc and close CommandPalette related-loop
- **customization**: Stop the docs contradicting the theming truth

### Features
- **docs**: Link API types to their definitions, revive dead rendering
- **blocks**: Add CSS-native enter/exit motion to Popover and Menu
- **blocks**: Contain ConfirmDialog onConfirm rejections via onError
- **blocks**: Dedicated --color-live token for the now indicator
- **docs-gen**: Wire the ts.Program for cross-file type resolution
- **docs**: Add share links to the playground configurator
- **docs**: Index docs content for full-text search

### Refactoring
- **docs-gen**: Fold docsConfig off the AST instead of eval-ing it
- **blocks**: Tokenise the sub-xs type floor as --text-2xs/--text-3xs

### Testing
- **blocks**: Audit every intent contrast pair, fix two sub-AA tokens
- **blocks**: Cover the in-place exit lag and unmount-during-lag paths
- **docs-gen**: Guard the emitted api.ts interface against data drift

## [6.24.0](https://github.com/urbicon/ui/compare/v6.23.0...v6.24.0) - 2026-07-14

### Bug Fixes
- **sveltekit-utils**: Route non-2xx cron responses to onError
- **table**: Route slotClasses through the tv() conflict fold
- **docs**: Name the code textbox and lift Shiki comment tokens to WCAG AA
- **blocks**: Let internal ARIA win over restProps in form primitives
- **blocks**: Open ConfirmDialogProps to native/data attribute pass-through
- **docs-gen**: Surface real tv() slot names + gate llms.txt index
- **design-engine**: Teach slop heuristics about Section headings + example code
- **blocks**: Announce interactive Badge as a button, guard purpose="dot"
- **blocks**: Unify Pagination edge policy to disabled-but-visible
- **blocks**: Harden Toast hover-pause, reduced-motion and promise-settle a11y

### Features
- **blocks**: Add Sparkline fluid prop for responsive rendering

## [6.23.0](https://github.com/urbicon/ui/compare/v6.22.0...v6.23.0) - 2026-07-13

### Bug Fixes
- **blocks**: Key calendar weekday header by column position
- **docs-gen**: Correct generated cross-reference links (route base + urbicon type anchors)
- **docs-gen**: Carry the group segment into per-scope llms.txt index links
- **blocks**: Harden Select/Combobox a11y and grouped keyboard-nav
- **blocks**: Merge consumer aria-describedby across the form family

### Documentation
- Retire the dead Lighter plan codename from source comments
- Add JSDoc coverage to sveltekit-utils and mcp-server APIs

### Features
- **blocks**: Pause Toast auto-dismiss on hover and focus
- **blocks**: Add roving tabindex to ButtonGroup single-select

### Testing
- **blocks**: Cover DatePicker/DateRangePicker typed-empty clear and iso serialization
- **docs-gen**: Make llm.txt link-existence check runtime-agnostic

## [6.22.0](https://github.com/urbicon/ui/compare/v6.21.3...v6.22.0) - 2026-07-13

### Bug Fixes
- **mcp-server**: Drop broken bin entry and declare the bun engine requirement
- **table**: Make live-update and column-visibility sets actually reactive
- **blocks**: Deliver consumer aria-describedby to the focusable element
- **docs**: Stop playground anchor drift and wire control hints for AT
- **blocks**: Calendar mini-month navigation, interactive-chart a11y, drag teardown

### Features
- **sveltekit-utils**: Add opt-in TableQuery URL sync for server-mode tables
- **blocks**: Give the checkbox a stroke draw-in and a real interaction layer

### Refactoring
- **docs-gen**: Remove the dead prop-category scaffolding

## [6.21.3](https://github.com/urbicon/ui/compare/v6.21.2...v6.21.3) - 2026-07-13

### Bug Fixes
- **blocks**: Align figma token export with the real token sources
- **blocks**: Make shadow tokens render as real box-shadows
- **blocks**: Block keyboard interaction on disabled badges
- **blocks**: Forward consumer oninput through Textarea
- **blocks**: Let manual-mode popover close from its trigger and restore focus

### Refactoring
- **blocks**: Drop dead Badge hover state, correct ButtonGroup size JSDoc

### Testing
- **blocks**: Interactive DOM coverage for the round-2 primitives

## [6.21.2](https://github.com/urbicon/ui/compare/v6.21.1...v6.21.2) - 2026-07-10

### Breaking Changes
- **blocks**: Move Tooltip to open/onOpenChange with controlled mode
> **BREAKING:** TooltipProps.onVisibleChange is now onOpenChange (same boolean payload); the tv() axis 'visible' is renamed 'open' (affects only overrides conditioned on that axis).
- **blocks**: Rename FormField hint to helper across the form seam
> **BREAKING:** FormFieldProps.hint is now helper; the FormField slotClasses key 'hint' is now 'helper'; Combobox slotClasses key 'hint' is now 'helper'; useFormField's input field hint and return field hintId are now helper/helperId.

### Bug Fixes
- **blocks**: Stop calling the built-in positioning engine "Floating UI" in public JSDoc
- **blocks**: Localize Breadcrumb's built-in accessibility labels
- **blocks**: Harden onOpenChange against ghost transitions (review findings)
- **table**: Honor column.align in default cells
- **table**: Align summary rows with the column grid, drop the boxed frame
- **blocks**: Correct Combobox async loading sequencing and abort on teardown
- **blocks**: Re-enable NumberInput stepper clicks and harden stepping
- **blocks**: Guard toaster.promise against throwing user formatters
- **blocks**: Reset Dialog drag styles on teardown and recenter on reopen
- **blocks**: Reconcile Guide seen-writes made during an async storage.load
- **design-engine**: Split emoji-as-icon regex to dodge Bun alternation bug

### Documentation
- Recast the design verbs and agent templates CLI-first
- Record the Option-B position — MCP out of the narrative, CLI is the surface

### Features
- **blocks**: Add onOpenChange to Menu, Select, and Combobox
- **blocks**: Give ConfirmDialog the standard styling contract
- **blocks**: Symmetrize the form family — Toggle error state, xs-xl sizes
- Extract the shared knowledge core into design-engine (reference + icon search)
- Complete the urbicon CLI knowledge surface
- **blocks**: Add renderItem snippet to Pagination
- **blocks**: Add opt-in accentEdge to Drawer
- **blocks**: Add draggable mode to Dialog
- **blocks**: Add group support to Combobox
- **blocks**: Add async server-side search to Combobox
- **blocks**: Add context-menu trigger to Menu
- **blocks**: Add action buttons and promise toasts (Sonner-style)
- **blocks**: Allow async GuideStorageAdapter.load()
- **blocks**: Add NumberInput component
- **blocks**: Add purpose axis to Badge (BDG-1)
- **blocks**: Add multi-select with tags to Combobox

### Testing
- **table**: Hoist concern imports to fix flaky timeout under parallel run

## [6.21.1](https://github.com/urbicon/ui/compare/v6.21.0...v6.21.1) - 2026-07-09

### Breaking Changes
- **blocks**: Tighten the tv() API surface — type-safe slots, fail-loud config, ClassValue parity
> **BREAKING:** four narrowings of the tv() call surface (no runtime consumer existed for any of them — verified repo-wide):

### Bug Fixes
- **blocks**: Redirect GuidePanel focus on article switch, reset search on close
- **blocks**: Enter modal state after the dialog ref binds (Dialog/Drawer)
- **blocks**: Skip disabled tabs during Tab keyboard navigation
- **blocks**: Skip disabled segments in SegmentGroup keyboard navigation
- **blocks**: Keep Accordion's last item open under collapsible=false
- **blocks**: Guard the deferred showModal against teardown before its tick
- **design**: Skip __fixtures__ dirs in the i18n source audit
- **blocks**: Per-instance body-scroll-lock ownership (Dialog/Drawer/Sidebar)
- **blocks**: Correct tv() bucket classification for arbitrary properties and v4 utility families
- **blocks**: Resolve same-bucket conflicts across variant axes and compounds (XC-10)
- **blocks**: Model shorthand dominance in the tv() conflict resolver
- **blocks**: Vertical CompositionBar segments collapsed to zero height
- **blocks**: Harden tv() validation and shadow classification per adversarial review
- **docs**: Restore Section header rhythm to the size axis
- **blocks**: Variants-lint leave-one-out attribution, fail-loud gates, CI wiring
- **blocks**: Export TVConfig/SlotNames so consumer packages can emit types
- **docs**: Apply review findings — aria-current, badge anchor parity
- **table**: Controlled selection no longer freezes user row selection
- **table**: Dedupe incoming ids in the setSelectedIds idempotence guard
- **blocks**: Stack in-place floating panels above later positioned siblings
- **blocks**: Own in-place panel z-index in the hook, rescale --z-dropdown

### Features
- **blocks**: Per-instance collapse motion for Accordion + Collapsible
- **blocks**: Overlay-motion tokens + per-instance props for Toast & Tooltip
- **blocks**: Variants-lint guard — and purge the dead tokens it found
- **docs**: Add editorial/library docs-theme toggle
- **docs**: Room-tinted playground stage, TOC aligned with content top
- **docs**: Rooms block marker + quiet underlines + localized TOC kickers
- **blocks**: Publish the sidebar-layout pinned-chrome height as a CSS var
- **docs**: Rebuild blocks overview as a specimen-book catalog

### Refactoring
- **blocks**: Extract shared roving-focus index helpers
- Replace non-null assertions with explicit narrowing
- **docs**: Rename theming hooks to the data-docs-* contract
- **docs**: One scrollspy for DocsLayout and TableOfContents
- **docs**: Dedupe hero header, sticky offsets via published variable

### Styling
- Refactor landing page & docs layout

### Testing
- **blocks**: Variant tests for ButtonGroup, Pagination, Sidebar
- **blocks**: Variant tests for EmptyState, FileUpload, SidebarLayout
- **blocks**: Variant tests for Calendar day-state matrix
- **blocks**: Variant tests for Guide + Planner (sweep complete)
- **blocks**: Jsdom component-test layer + Combobox interaction tests
- **blocks**: Jsdom interaction tests for Select/Menu/Dialog
- **blocks**: Interaction tests for Toggle and Checkbox
- **blocks**: Interaction tests for ConfirmDialog
- **blocks**: Interaction tests for Tab + composite fixture pattern
- **blocks**: Interaction tests for SegmentGroup + RadioGroup
- **blocks**: Interaction tests for Slider
- **blocks**: Interaction tests for Collapsible and Accordion
- **blocks**: Interaction tests for Stepper
- **blocks**: Interaction tests for GuideRef and GuideMention
- **blocks**: Close the GuideMention teardown false-pass found in review
- **blocks**: Interaction tests for LocaleSwitcher
- **blocks**: Interaction tests for CurrencyInput
- **blocks**: Interaction tests for DatePicker
- **blocks**: Close coverage gaps from the component-test review
- **blocks**: Interaction tests for DateRangePicker
- **blocks**: Close DateRangePicker review coverage gaps
- **docs**: Wire the docs package into the test gate

## [6.21.0](https://github.com/urbicon/ui/compare/v6.20.2...v6.21.0) - 2026-07-06

### Features
- **blocks**: Type ConfirmDialog transitionDuration/transitionEasing

### Miscellaneous
- **table**: Annotate intentional state_referenced_locally captures

## [6.20.2](https://github.com/urbicon/ui/compare/v6.20.1...v6.20.2) - 2026-07-06

### Bug Fixes
- **blocks**: Use spec-compliant prefers-contrast: more
- **blocks**: Resolve state_referenced_locally sweep

### Testing
- **auth**: Broaden timing-safe compare length/position coverage

## [6.20.1](https://github.com/urbicon/ui/compare/v6.20.0...v6.20.1) - 2026-07-06

### Documentation
- **design**: Reframe settings Tab-vs-Sidebar as a scale-based choice

## [6.20.0](https://github.com/urbicon/ui/compare/v6.19.4...v6.20.0) - 2026-07-06

### Bug Fixes
- **blocks**: Migrate Avatar slotClasses.base consumer + harden AVT-3
- **blocks**: Make Avatar ringColor colour the ring, drop dead hover state

### Features
- **blocks**: Add pulse indicator to Avatar status dot

## [6.19.4](https://github.com/urbicon/ui/compare/v6.19.3...v6.19.4) - 2026-07-06

### Bug Fixes
- **mcp-server**: Document the info intent + extended neutral ramps in get_css_reference

### Documentation
- **design**: Reconcile the radius anti-pattern across principles + suggest_implementation

## [6.19.3](https://github.com/urbicon/ui/compare/v6.19.2...v6.19.3) - 2026-07-06

### Bug Fixes
- **blocks**: Scope mint to the directional box on Checkbox and Toggle

### Miscellaneous
- **docs-gen**: Drop the always-empty getComponentsByCategory emit

### Refactoring
- **blocks**: Route CalendarGrid keyboard nav through the shared date-grid handler

## [6.19.2](https://github.com/urbicon/ui/compare/v6.19.1...v6.19.2) - 2026-07-06

### Breaking Changes
- **blocks**: Default CurrencyInput locale to the active i18n locale
> **BREAKING:** CurrencyInput's `locale` prop now defaults to `'auto'` (the active i18n locale, `en` without a provider) instead of `'de-DE'`. Consumers relying on the implicit German formatting must pass `locale="de-DE"` or mount an `<I18nProvider locale="de">`.

### Features
- **blocks**: Add variant axis to Combobox (outlined/filled/ghost/underline)

### Refactoring
- Drop dead @typescript-eslint eslint-disable directives

## [6.19.1](https://github.com/urbicon/ui/compare/v6.19.0...v6.19.1) - 2026-07-05

### Bug Fixes
- **blocks**: Auto-register default mints on first apply
- **blocks**: I18n the pagination info text
- **table**: Reveal all columns when column visibility is disabled
- **blocks**: Clamp Calendar year/month jumps to minDate/maxDate
- **blocks**: Harden Calendar/date-grid navigator bounds and month-change emission
- **docs-gen**: Repair docs:scaffold template prop names + align with stepper
- **blocks**: Clamp today/focus emit paths + repair Calendar keyboard focus-follow
- **blocks**: Disable Combobox clear button when the field is disabled
- **blocks**: Warn on inverted date-grid min/max bounds in dev
- **docs-gen**: Derive MCP catalog version from root package.json
- **table**: Sync persisted selection on live-delete + honour controlled mode
- **auth**: Harden passkey.updateCounter against concurrent deletion
- **auth**: Default-limit the forgot-password endpoint (secure-by-default)
- **auth**: Fail loud when refreshToken is configured without its repository
- **auth**: Assert refresh-repo invariant inside establishSession too
- **docs-gen**: Stop extracting prose that merely names @example as a code sample

### Documentation
- Correct package README references (scope, targets, resources, counts)
- De-publish completed internal plans; add docs index, repair links
- Fix stale DESIGN-MCP doc paths in code comments
- Table to dos
- **table**: Document select-all scope and the new opt-out/controlled props
- **auth**: Document the single-brace i18n placeholder convention
- **auth**: Document the Node ≥ 20 / Bun runtime requirement

### Features
- **table**: Opt out of column visibility
- **table**: Controlled searchTerm + onSearchTermChange
- **blocks**: Localize chart a11y tables and stepper optional label
- **table**: Opt-in row-selection persistence via persistSelection

### Miscellaneous
- Remove dead eslint-disable comments after Biome migration
- **i18n**: Remove dead translation keys from blocks and table

### Refactoring
- **blocks**: Drop CalendarDayView dead list-mode branch + day-view eventItem
- **blocks**: Delegate date-form helpers to date core, rename picker I/O helpers
- **blocks**: Drop dead sr-only content slot from Badge dot variant
- **i18n**: Rename inner translate options to callOptions
- **blocks**: Consolidate CompositionBar legend visibility onto showLegend

## [6.19.0](https://github.com/urbicon/ui/compare/v6.18.0...v6.19.0) - 2026-07-03

### Breaking Changes
- **auth**: Adapter polish — owner-first scoping, delete cascade, conformance gaps (R20)
- **auth**: Unify API surface, bundle route factories, add redirectTo (R21+R16)
- **auth**: Retire tooling/doc relics and hygiene leftovers (R24, P3)

### Bug Fixes
- **auth**: Close the package-6 review findings — redirect bypass, cascade gap, test pins

### Refactoring
- **auth**: Split the auth.ts and webauthn.ts god-files (R17)

## [6.18.0](https://github.com/urbicon/ui/compare/v6.17.0...v6.18.0) - 2026-07-02

### Bug Fixes
- **auth**: Close the package-5 review findings on merge, stores and pages

### Features
- **auth**: Make AuthLocale fully required with a DeepPartial consumer merge
- **auth**: Extract AuthPageShell/FormErrorAlert and close the unstyled leaks
- **auth**: Lift the client stores onto the shared fetch/error infrastructure

## [6.17.0](https://github.com/urbicon/ui/compare/v6.16.0...v6.17.0) - 2026-07-02

### Bug Fixes
- **auth**: Close the package-4 review findings on the error contract

### Features
- **auth**: Machine error codes on every handler — one error shape
- **auth**: Localized error mapping in every component, errorMessageFromCode public

### Refactoring
- **auth**: ParseBody preamble helper — one copy of the validation block

## [6.16.0](https://github.com/urbicon/ui/compare/v6.15.0...v6.16.0) - 2026-07-02

### Bug Fixes
- **auth**: Wrap webauthn credential-field decodes, pin the unpinned security gates

### Refactoring
- **auth**: One canonical encoding layer for the security-relevant codecs
- **auth**: One duration parser for every TTL-shaped config field
- **auth**: Share the session payload, rotation-outcome policy and no-store header
- **auth**: Shared client utils for http, webauthn codecs and slot classes

## [6.15.0](https://github.com/urbicon/ui/compare/v6.14.0...v6.15.0) - 2026-07-02

### Bug Fixes
- **auth**: Project invitation rows through a mapper, no-store the admin list
- **auth**: Isolate notification delivery per recipient, reject duplicate registry keys
- **auth**: Give PushPermissionPrompt an error path instead of silent dismissal
- **auth**: Make push enable outcomes honest end to end (client)
- **auth**: Log per-endpoint push failures — the hook stays optional, the logger is the floor
- **auth**: Reject the legacy recipients 'all' at wiring time, not first send
- **auth**: Close the insert race that bypassed the push-subscription key gate
- **auth**: Surface push-subscription write outcomes, write-strict preference flags

### Build
- **auth**: Exclude tests and stray artifacts from the npm package

### Features
- **auth**: Gate push-subscription owner reassign on key possession
- **auth**: Rate-limit notification endpoints, cap and gate their writes

### Refactoring
- **auth**: Rename notification recipients 'all' to 'online'

## [6.14.0](https://github.com/urbicon/ui/compare/v6.13.0...v6.14.0) - 2026-07-02

### Bug Fixes
- **auth**: Harden cbor/webauthn parsing against hostile input
- **auth**: Resolve callers via session cookie and validated locals
- **auth**: No-op prisma user writes on missing rows per contract

### Features
- **auth**: Rate-limit re-auth endpoints by default and add a logger seam

### Refactoring
- **auth**: Drop the never-implemented email notification channel

## [6.13.0](https://github.com/urbicon/ui/compare/v6.12.0...v6.13.0) - 2026-07-02

### Bug Fixes
- **auth**: Derive web push cek/nonce via plain rfc 8188 info strings
- **auth**: Upsert push subscriptions by endpoint

### Features
- **auth**: Ship passkey list/delete and notification crud handler factories

## [6.12.0](https://github.com/urbicon/ui/compare/v6.11.0...v6.12.0) - 2026-07-02

### Bug Fixes
- **auth**: Default-deny unauthenticated remote-function requests in route guard

## [6.11.0](https://github.com/urbicon/ui/compare/v6.10.1...v6.11.0) - 2026-07-02

### Features
- **blocks**: Add marker/trailing snippets + attention status

## [6.10.1](https://github.com/urbicon/ui/compare/v6.10.0...v6.10.1) - 2026-07-02

### Bug Fixes
- **blocks**: Rebuild JourneyTimeline horizontal rail as a station spine

## [6.10.0](https://github.com/urbicon/ui/compare/v6.9.0...v6.10.0) - 2026-07-02

### Bug Fixes
- **blocks**: Cancel in-flight focus pin + gate panel aria-controls

### Features
- **blocks**: Rework JourneyTimeline as a focus+context chronicle

## [6.9.0](https://github.com/urbicon/ui/compare/v6.8.1...v6.9.0) - 2026-07-01

### Bug Fixes
- **blocks**: Harden JourneyTimeline focus + scroll-spy against edge cases
- **blocks**: Correct JourneyTimeline vertical connector geometry

### Documentation
- **blocks**: Document JourneyTimeline primitive

### Features
- **blocks**: Add JourneyTimeline primitive

### Testing
- **blocks**: Cover JourneyTimeline variants + SSR render

## [6.8.1](https://github.com/urbicon/ui/compare/v6.8.0...v6.8.1) - 2026-07-01

### Bug Fixes
- **blocks**: Guard cross-route tours against re-entrant navigationSource
- **blocks**: Surface a synchronous off-route landing in cross-route tours

### Documentation
- **guide**: Document re-entrancy-safe synchronous navigationSource

## [6.8.0](https://github.com/urbicon/ui/compare/v6.7.2...v6.8.0) - 2026-06-30

### Bug Fixes
- **blocks**: Harden cross-route engine (silent-failure review)
- **blocks**: Keep cross-route diagnostic across redirect chains
- **blocks**: Clear expected route for targetless cross-route steps

### Features
- **blocks**: Declarative cross-route guide tours (engine)
- **blocks**: Forward navigate hook through GuideProvider

## [6.7.2](https://github.com/urbicon/ui/compare/v6.7.1...v6.7.2) - 2026-06-30

### Bug Fixes
- **auth**: Convert ES256 passkey signatures to raw before verify (Codeberg #38)
- **auth**: Stop corrupting VAPID signatures with a bogus DER conversion
- **auth**: Return 400 (not 500) for an unimportable stored passkey key

### Refactoring
- **auth**: Harden ES256 DER converter per review (scope, errors, tests)

## [6.7.1](https://github.com/urbicon/ui/compare/v6.7.0...v6.7.1) - 2026-06-30

### Documentation
- **table**: Gate the data-fit padding override to the md breakpoint

## [6.7.0](https://github.com/urbicon/ui/compare/v6.6.0...v6.7.0) - 2026-06-30

### Features
- **table**: Expose `data-fit` on the container for layout hooks

## [6.6.0](https://github.com/urbicon/ui/compare/v6.5.0...v6.6.0) - 2026-06-30

### Bug Fixes
- **table**: Stack mobile filter bar so search is not crushed (Codeberg #28)
- **table**: Enlarge mobile toolbar touch targets, drop dead card slot (Codeberg #32)
- **table**: Scope mobile touch-target sizing to the toolbar triggers (Codeberg #32)
- **table**: Avoid nested-interactive in selectable mobile cards (Codeberg #30)

### Documentation
- **table**: Correct stale priority docs + sharpen JSDoc/validation (Codeberg #33)

### Features
- **table**: Add a sort control to the mobile filter bar (Codeberg #29)
- **table**: Redesign mobile card with a title + compact grid (Codeberg #31)
- **table**: Support row selection in the mobile card (Codeberg #30)

### Refactoring
- **table**: Unify column priority as a mobile-card concept (Codeberg #33)

## [6.5.0](https://github.com/urbicon/ui/compare/v6.4.1...v6.5.0) - 2026-06-30

### Bug Fixes
- **blocks**: Address review findings for the GuidePanel index features

### Features
- **blocks**: Group the GuidePanel article index by section (Codeberg #25)
- **blocks**: Add opt-in article search to GuidePanel (Codeberg #26)
- **blocks**: Add GuideRef for declarative article→article links (Codeberg #27)

## [6.4.1](https://github.com/urbicon/ui/compare/v6.4.0...v6.4.1) - 2026-06-30

### Bug Fixes
- **blocks**: Render icon↔label gap in Button & Badge via [gap:inherit] (Codeberg #21)
- **blocks**: Keep Combobox listbox closed after selection/clear (Codeberg #19)
- **blocks**: Guard every import.meta.env.DEV with optional chaining (Codeberg #20)

## [6.4.0](https://github.com/urbicon/ui/compare/v6.3.15...v6.4.0) - 2026-06-26

### Features
- **auth**: Add autoVerifyInvited to pre-verify invitation-gated signups

## [6.3.15](https://github.com/urbicon/ui/compare/v6.3.14...v6.3.15) - 2026-06-26

### Bug Fixes
- **blocks**: Compensate the keyboard viewport offset for top-layer popovers (Codeberg #23)

## [6.3.14](https://github.com/urbicon/ui/compare/v6.3.13...v6.3.14) - 2026-06-26

### Bug Fixes
- **blocks**: Own anchored-panel positioning solely in Floating UI (Codeberg #23)

## [6.3.13](https://github.com/urbicon/ui/compare/v6.3.12...v6.3.13) - 2026-06-25

### Bug Fixes
- **blocks**: Compensate transformed containing block for in-dialog overlays

## [6.3.12](https://github.com/urbicon/ui/compare/v6.3.11...v6.3.12) - 2026-06-25

### Bug Fixes
- **blocks**: Render anchored overlays in-place inside modal dialogs

## [6.3.11](https://github.com/urbicon/ui/compare/v6.3.10...v6.3.11) - 2026-06-25

### Documentation
- Surface the i18n audit tools in CLI/README/agent context

## [6.3.10](https://github.com/urbicon/ui/compare/v6.3.9...v6.3.10) - 2026-06-25

### Bug Fixes
- **i18n**: Defer package registration to first use (Codeberg #22 registry TDZ)

## [6.3.9](https://github.com/urbicon/ui/compare/v6.3.8...v6.3.9) - 2026-06-25

### Bug Fixes
- **i18n**: Harden translation audit against bad input and throwing sinks
- **i18n**: Harden unused-key scanner against false positives (review)
- **design**: Make i18n bundle-load failures gate, load .js, skip non-locales

### Features
- **i18n**: Add translation audit + runtime onMissingKey hook
- **i18n**: Add unused-key source scanner on the /audit subpath
- **i18n**: Add hardcoded-string lint (Feature C) to the audit subpath
- **design**: Add `urbicon i18n` command over the i18n audit

### Miscellaneous
- **i18n**: Replace the regex i18n-analyzer with `urbicon i18n` (dogfood + CI)

## [6.3.8](https://github.com/urbicon/ui/compare/v6.3.7...v6.3.8) - 2026-06-24

### Features
- **blocks**: Add single-line overflow mode to Breadcrumb

### Refactoring
- **blocks**: Unify overlay positioning on a shared useFloatingPanel
- **docs**: Build the DocsLayout sticky header on the Breadcrumb primitive

## [6.3.7](https://github.com/urbicon/ui/compare/v6.3.6...v6.3.7) - 2026-06-24

### Bug Fixes
- **blocks**: Keep anchored overlays stable on iOS (visualViewport + viewport-fit height)
- **blocks**: Dismiss Combobox/Select via pointerdown for reliable touch close
- **docs**: Single morphing page title in sticky header, overflow-safe
- **blocks**: Stop overlay max-height from latching short after viewport shrink
- **blocks**: Don't collapse a Breadcrumb when the ellipsis would hide one item

### Documentation
- Reflect SegmentGroup overflow collapse + iOS input floor

### Features
- **blocks**: Collapse long Breadcrumb trails into an expandable ellipsis

## [6.3.6](https://github.com/urbicon/ui/compare/v6.3.5...v6.3.6) - 2026-06-24

### Bug Fixes
- **blocks**: Use manual dismiss for Popover with an external trigger
- **blocks**: Focus the Menu panel, not the first item, on pointer-open
- **blocks**: Drive Select keyboard nav from the focused trigger
- **blocks**: Add a Combobox chevron toggle to close the listbox
- **blocks**: Floor focusable inputs to 16px on touch to stop iOS zoom
- **docs**: Stack playground controls above their labels on mobile
- **blocks**: Detect SegmentGroup overflow via item geometry, not scrollWidth

### Documentation
- **blocks**: Fix stale Select handler reference in focus-policy comment

### Features
- **blocks**: Collapse SegmentGroup to a vertical stack on overflow

## [6.3.5](https://github.com/urbicon/ui/compare/v6.3.4...v6.3.5) - 2026-06-24

### Features
- **auth**: Give the Lettermint transport a configurable from-default and timeout

## [6.3.3](https://github.com/urbicon/ui/compare/v6.3.2...v6.3.3) - 2026-06-24

### Bug Fixes
- **i18n**: Emit fully-specified ESM specifiers from svelte-package builds
- **design**: Surface the Tailwind 4 wiring step in `init`
- **design-engine**: Keep soft-wrapped values in the manifest Product Intent
- **mcp-server**: Advertise real get_recipe scenarios
- **mcp-server**: Show the origin package in find_components search results
- **auth**: Target the Lettermint v2 send API in the email transport
- **auth**: Prefill RegisterPage email from the invite link

### Documentation
- **design**: Note the standalone `bunx` invocation

### Features
- **design**: Make find/get-component dependency-aware
- **design-engine**: Enforce deep-import, motion, and intent-typo rules
- **blocks**: Expose DateRangePicker as a standalone catalog entry
- **auth**: Add configurable sender (from) for outbound emails
- **auth**: Return machine error codes so pages localize handler errors
- **auth**: Localize default emails and add per-mail builder hooks

### Miscellaneous
- **blocks**: Exclude test fixtures from the published tarball

### Testing
- **docs-gen**: Lint recipe live-preview code against the design engine

## [6.3.2](https://github.com/urbicon/ui/compare/v6.3.1...v6.3.2) - 2026-06-23

### Bug Fixes
- **mcp-server**: Document border-hairline token + guard css-reference against drift

### Documentation
- **design**: Complete the override ladder in the AGENTS.md template

## [6.3.1](https://github.com/urbicon/ui/compare/v6.3.0...v6.3.1) - 2026-06-23

### Bug Fixes
- **blocks**: Make system theme follow color-scheme natively; unify dark mode on light-dark()
- Missed changes related to refined override-architecture
- **design-engine**: Whitelist skeleton-shimmer token

## [6.3.0](https://github.com/urbicon/ui/compare/v6.2.0...v6.3.0) - 2026-06-23

### Features
- **blocks**: Type-safe slotClasses + resolveSlotClasses library-wide

## [6.2.0](https://github.com/urbicon/ui/compare/v6.1.8...v6.2.0) - 2026-06-22

### Features
- **blocks**: Add prop-conditional overrides to BlocksProvider

## [6.1.6](https://github.com/urbicon/ui/compare/v6.1.5...v6.1.6) - 2026-06-22

### Bug Fixes
- **blocks**: Redraw 17 unrecognizable icons
- Clarify urbicon exit-code semantics (1 = failed, 2 = usage only)
- Point the design manifest at the urbicon CLI, not the removed MCP tools
- **design-engine**: Harden slop heuristics per review (ReDoS, FP, FN)
- **design-engine**: Harden manifest history + intent parsing per review
- **mcp-server**: Address Schritt-8 review — prompt args, fail-loud bundle, stale docs
- **design**: Harden init file-mutation + bundle-missing paths (review)

### Documentation
- Csrf-explanation
- Refresh stale module references after engine extraction
- Repoint residual manifest-module references to the urbicon CLI
- Address Schritt-5 review — refresh mcp-server README, clarify recipe gate
- Describe the two-axis linter (correctness + slop-floor) in the READMEs
- Document and dogfood the extended design manifest
- **design**: Document the design verbs in the CLI README
- **design**: Document hook + CI enforcement, ship copy-paste templates
- **mcp-server**: Note the AST-pass checks in the validate_design description

### Features
- Add urbicon CLI (@urbicon-ui/design) for design validation + manifest
- Whitelist project tokens per call via validate_design(extraTokens)
- Add @urbicon-ui/design-content package + bundle locator
- **docs-gen**: Emit the design-content bundle in docs:gen:all
- Split design-linter score into correctness + slop-floor axes
- Expand the slop-floor from 4 to 20 system-agnostic heuristics
- **design-engine**: Extend the manifest schema with intent, token overrides + history
- **design**: Wire urbicon validate + context to the extended manifest
- **design**: Add the design-verb skill — 10 recipes + router (single source)
- **docs-gen**: Bundle the design verbs into design-content
- **mcp-server**: Serve the full design-verb table as prompts
- **design**: Add urbicon verbs / verb <name> to print the design recipes
- **design**: Gate the slop axis with urbicon validate --slop-floor
- **design**: Add urbicon hook — the PostToolUse design gate
- **design-engine**: Add a zero-dep markup scanner for the AST pass
- **design-engine**: Catch component API hallucination (F-J)
- **design-engine**: Flag icon-only buttons with no accessible name (F-G)
- **design**: Add urbicon find and get-component (local Knowledge plane)
- **design**: Add urbicon init and the consumer AGENTS.md template

### Refactoring
- **mcp-server**: Extract design engine into @urbicon-ui/design-engine
- **mcp-server**: Drop the 3 filesystem tools (moved to the urbicon CLI)
- **mcp-server**: Read content from the @urbicon-ui/design-content bundle
- **design**: Address Schritt-9 review — tighter hook feedback, leaner CI doc
- **design-engine**: Harden the markup scanner per Schritt-10 review
- **design-engine**: Extract shared catalog search into engine/search

### Testing
- Lock backward-compat for an intact old-tail usages block

## [6.1.5](https://github.com/urbicon/ui/compare/v6.1.4...v6.1.5) - 2026-06-18

### Documentation
- Surface Planner in navigation + MCP, complete the recipe nav
- Add ChartFrame doc page (was catalog-only / 404) and link it

### Features
- **blocks**: Anchor Calendar week/day views on a real day, not the 1st

## [6.1.4](https://github.com/urbicon/ui/releases/tag/v6.1.4) - 2026-06-18

### Bug Fixes
- **blocks**: Break icon circular dependency, split icon.context module
- **blocks**: Repoint icon lint + scaffold tooling at the split modules
- **blocks**: Address Planner review findings
- **blocks**: Make Planner's today date number legible

### Features
- **blocks**: Add @urbicon-ui/blocks/date subpath with pure date geometry
- **blocks**: Add headless DateGridController + Scaffold (layer 1)
- **blocks**: Add Planner component (date-grid layer 2b)
- **mcp-server**: Wire Planner into discovery (pattern, recipe, suggest, matrix)

### Miscellaneous
- Initial commit

### Refactoring
- **blocks**: Re-base Calendar onto shared DateGridController
