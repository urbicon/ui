# Component Decision Matrices

> Quick-look tables that answer "which component for this use-case?" — written for both human consumers and LLM agents working through the `urbicon` CLI.
>
> Each matrix lives next to the relevant component docs; this page is the canonical index.

---

## Overlay & Layout Surfaces

Four components occupy overlapping territory: **Sidebar** (primitive, semantic landmark), **Drawer** (primitive, modal sheet), **Popover** (primitive, anchored floating panel), and **SidebarLayout** (component, full app-shell). Picking the right one is mostly about persistence (transient vs. always-present), modality (an inert page behind it vs. inline), and the consumer's need to handle the page-shell themselves.

### Decision matrix

| Use-case                                                          | Recommended                                                                       | Why                                                                                                                                                                                                       |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App-shell with persistent left nav (responsive overlay on mobile) | **`SidebarLayout`**                                                               | App-shell concern. Wires Sidebar + main + mobile hamburger; consumer only supplies items.                                                                                                                 |
| App-shell with custom grid (header bar, multi-region content)     | **`Sidebar`**                                                                     | Use the primitive directly so you own the surrounding layout.                                                                                                                                             |
| Transient detail panel (click → slide-in → close after action)    | **`Drawer`** with `placement="right"`                                             | Modal semantics, inert page, backdrop — all the things a sidebar should not do for a transient panel.                                                                                                     |
| Mobile bottom sheet                                               | **`Drawer`** with `placement="bottom"`                                            | Drawer supports all four edges; Sidebar is left/right only.                                                                                                                                               |
| Filter panel (persistent on desktop, overlay on mobile)           | **`Sidebar`** with `mode="responsive"`                                            | Hybrid lifecycle is exactly Sidebar's purpose.                                                                                                                                                            |
| Collapsible side panel (toggleable on desktop too)                | **`Sidebar`** with `mode="collapsible"` or **`SidebarLayout`** with the same mode | Width-animation behaviour, no backdrop on desktop.                                                                                                                                                        |
| Anchored picker (date, action menu, autocomplete)                 | **`Popover`**                                                                     | Anchored positioning, not modal.                                                                                                                                                                          |
| Hover description for an inline target                            | **`Tooltip`**                                                                     | `aria-describedby` pattern, no click trigger. Renders as phrasing content (all spans), so it is legal inside a `<p>` — see [COMPONENT-FAMILIES.md §Phrasing content](COMPONENT-FAMILIES.md#conversation). |
| Stack of system notifications                                     | **`Toast`**                                                                       | Auto-dismiss, stacking, not modal.                                                                                                                                                                        |

### Sidebar vs. Drawer — semantic difference

- **Sidebar** is `<aside>`. It can be persistent on desktop, slide-in on mobile (`mode="responsive"`), and the desktop variant has no backdrop. Use it when the panel is part of the page shell.
- **Drawer** is `<dialog>`. It is always modal — the backdrop and the inert page behind it are non-optional. Use it when the panel is transient and should pull attention.

If you find yourself disabling Drawer's backdrop and Escape-key handling, you probably want a Sidebar. If you find yourself adding Escape/backdrop logic to a Sidebar, you probably want a Drawer.

### Code anchors

- App-shell recipe: [/recipes/dashboard](../apps/docs/src/routes/recipes/dashboard/+page.svelte) — `SidebarLayout` with responsive sidebar and mobile hamburger.
- Filter-panel recipe: [/recipes/filter-sidebar](../apps/docs/src/routes/recipes/filter-sidebar/+page.svelte) — `Sidebar` with `mode="responsive"`, persistent on desktop / overlay on mobile, live client-side filtering.
- Detail drawer recipe: [/recipes/trace-drawer](../apps/docs/src/routes/recipes/trace-drawer/+page.svelte) — `Drawer` with recursive payload, `size="lg"` for deep content.
- Custom-shell sidebar example: `apps/docs/src/routes/blocks/primitives/sidebar/Docs.svelte` — `Sidebar` primitive used standalone.

---

## Date Surfaces — Calendar vs. Planner vs. ResourceTimeline

Three components lay things out on dates, and the agent-facing knowledge used to steer day-content boards toward `Calendar` (a timed-event scheduler). They do not overlap: **Calendar** schedules timed `CalendarEvent`s (clock times, multi-day bars, recurrence, drag-resize, a time grid); **Planner** buckets your own `T[]` onto calendar days and hands each day to a `cell` snippet; **ResourceTimeline** puts one lane per resource against a day axis and draws each item as a bar over the days it occupies.

The axis count is the fastest way to tell them apart: Calendar and Planner lay out **dates**, ResourceTimeline lays out **resource × date**.

### Decision matrix

| Question                                              | → Calendar                                     | → Planner                                               | → ResourceTimeline                                           |
| ----------------------------------------------------- | ---------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------ |
| Does the content have a **clock time**?               | yes (a 14:00–15:00 appointment)                | no (a meal / shift / day note)                          | no (whole days / nights)                                     |
| Should items **span multiple days**?                  | yes (holiday, trip)                            | no (single-date bucketing)                              | yes — the span is the unit (`getRange`, inclusive)           |
| Is there a **second axis** beside the date?           | no                                             | no                                                      | yes — one lane per room / vehicle / person                   |
| Is the cell content **your** domain markup + actions? | no — event list / bars                         | yes — a `cell` snippet over your `T`                    | yes — `span` and `cell` snippets over your `T`               |
| Do you need **time-grid / recurrence / drag-resize**? | yes                                            | no                                                      | no                                                           |
| Datatype in the snippet                               | `CalendarEvent`                                | your `T`                                                | your `T`                                                     |
| Typical cases                                         | booking calendar, bin collection, appointments | weekly meal / menu plan, shift roster, content calendar | room occupancy, fleet utilisation, chair or staff scheduling |

### When it's still ambiguous

- If you are about to cram a meal/task/shift into `CalendarEvent.meta` and cast it back out per cell, you want **Planner** — it carries your real type end to end.
- If you are disabling Planner's single-date model to fake a multi-day bar, you want **Calendar** — spanning is its event-layout job.
- If you are drawing one row per room, vehicle or person and asking "who is where on which day", you want **ResourceTimeline** — the other two have one grid of dates and no lane axis to hang a resource on.
- If the reader wants the order of a few long periods and the gaps between them (contracts, projects over a year), that is still **ResourceTimeline**, with `view="month"`, `"quarter"` or `"year"`: no day columns, and dates to watch as `referenceLines`.
- ResourceTimeline's `getRange` is **inclusive** on both ends, the same convention as the `end` of an all-day `CalendarEvent`: a hotel stay's last night is `checkOut − 1`.
- All three share the headless `DateGridController` under the hood (navigation, bounds, ISO weeks, today) and the packer in `internal/date-grid/pack-spans` lays out both Calendar's month bars and ResourceTimeline's lane bars, so none of them is "lighter" — pick on the data model, not on weight.

### Moving between them

Two public types are shared, not per-component: **`DateRange`** (inclusive start/end) and **`DateCategory`** (`{ id, label, color }` — the colour bucket behind bars, dots and legends). One `DateCategory[]` therefore drives a Calendar's legend and a ResourceTimeline's legend unchanged.

The data vocabularies stay different because the models do — and the **accessors are what bridges them**, not a conversion step: a `CalendarEvent[]` you already hold becomes a timeline by pointing `getResourceId` at the lane id (`meta.roomId`) and `getRange` at `{ start, end ?? start }` (a timed event that ends at 00:00 passes `new Date(+end - 1)`, because the calendar shows it on the day before). Worked example: the "same rows on two surfaces" case on the [ResourceTimeline doc page](../apps/docs/src/routes/blocks/components/resource-timeline/examples/SameEventsTwoSurfaces.svelte). Write a converted copy only when the two views genuinely need different data, never to satisfy a type.

The reverse direction does cost a map: `Calendar.events` takes the fixed `CalendarEvent` shape, so feeding it from your own row type means building events. That asymmetry is the price of Calendar's clock times, recurrence and drag-resize.

### Code anchors

- Planner board recipe: [/recipes/meal-planner](../apps/docs/src/routes/recipes/meal-planner/+page.svelte) — weekly plan with bucketed cards and an add affordance.
- Planner doc page: `apps/docs/src/routes/blocks/components/planner/Docs.svelte` — week, month, slotClasses, server-safe weeks.
- ResourceTimeline doc page: `apps/docs/src/routes/blocks/components/resource-timeline/Docs.svelte` — occupancy with house groups, the free-cell add hook, custom bars.
- Pattern: `urbicon pattern planning-board` — composition rules for date-indexed boards.

---

## Form-input layer — Select vs. Combobox vs. Menu

Three components open an anchored floating panel from a trigger and look deceptively
interchangeable. They are not: **Select** and **Combobox** are Form-family _value holders_
(`bind:value` + `onValueChange`, label/helper/error/required chrome), while **Menu** is an
Action-family _verb dispatcher_ — items fire `onSelect`, and Menu holds no value afterwards (an
item's `checked` displays a consumer-owned setting as `menuitemradio`, it stores none). The family
split (border source, tiers, ARIA doctrine) is documented in
[COMPONENT-FAMILIES.md](COMPONENT-FAMILIES.md); this matrix answers the day-to-day "which one here?".

### Decision matrix

| Use-case                                                             | Recommended                           | Why                                                                                                               |
| -------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Pick one value from a short, known list (≲ 12 options)               | **`Select`**                          | Value semantics plus full form chrome (label, helper, error, required); no search input in the way.               |
| Pick a value from a long or unfamiliar list (country, user, tag)     | **`Combobox`**                        | The trigger _is_ the `<input>` — type-to-filter beats scrolling a long listbox.                                   |
| Pick a value the server has to find                                  | **`Combobox`** with `queryFn`         | Built-in debounced async search with stale-response handling; a Select has no query to send.                      |
| Pick multiple values, compact field                                  | **`Select multiple`**                 | Listbox stays open across picks; the trigger summarises (or build a count badge via `customTriggerContent`).      |
| Pick multiple values, picks should stay visible                      | **`Combobox multiple`**               | Selections render as removable tag chips inline with the search input.                                            |
| One-off actions on a record (Edit / Duplicate / Delete)              | **`Menu`**                            | Items are verbs firing `onSelect` — Menu stores no selection. Closes on activation.                               |
| Mark the active setting among a menu's entries (sort order, density) | **`Menu`** with per-item `checked`    | Renders `role="menuitemradio"` + `aria-checked`; the state stays consumer-owned display — still not a form value. |
| Right-click / long-press context actions                             | **`Menu`** with `contextTrigger`      | Same action semantics, panel parked at the pointer position.                                                      |
| Nested action groups (Export → CSV / JSON / PDF)                     | **`Menu`** with nested `items`        | Submenus are a Menu capability. Select/Combobox `groups` label sections but deliberately don't nest.              |
| Global "jump to anything / run any command"                          | **`CommandPalette`**                  | Modal, keyboard-first (Cmd+K), searches verbs _and_ destinations — a different scale than a field picker.         |
| 2–5 choices that should stay visible                                 | **`RadioGroup`** / **`SegmentGroup`** | Don't hide a handful of options behind a dropdown — showing them costs little and saves a click.                  |
| Free text where the value may be outside the list                    | **`Input`** (+ own suggestion UI)     | Select/Combobox are pick-from-list: `value` is always one of `options` — a Combobox never commits arbitrary text. |

### The two questions that settle most cases

1. **Does the control hold a value afterwards?** No — the click _does_ something → **Menu**.
   Yes → question 2.
2. **Does the user know the list, or do they need to search it?** Short/known → **`Select`**.
   Long, unfamiliar, or server-backed → **`Combobox`**.

Corollary (the family doc states it, the matrix repeats it): pick **multiple values** with
`Select multiple` / `Combobox multiple`, never with a Menu — `checked` renders `menuitemradio`,
the single-choice role, and Menu deliberately ships no `menuitemcheckbox`: multi-pick is value
commitment and belongs to the Form family. A Menu also closes on activation. Menu's per-item
`keepOpen` exists for genuine _verb_ lists that shouldn't dismiss ("toggle grid", "toggle
rulers"), not for value picking.

### What a screen reader hears (why the split is not cosmetic)

| Surface        | `Select`                                      | `Combobox`                                   | `Menu`                                                                                                       |
| -------------- | --------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Trigger        | `role="combobox"` + `aria-haspopup="listbox"` | the `<input>` itself, `role="combobox"`      | Button + `aria-haspopup="menu"`                                                                              |
| Panel          | `role="listbox"` (+ `role="group"` per group) | `role="listbox"` + `role="status"` beside it | `role="menu"` (+ `role="group"` per top-level array section; a submenu panel is its own `role="menu"` scope) |
| Items          | `role="option"` + `aria-selected`             | `role="option"` + `aria-selected`            | `role="menuitem"`; `checked` items `role="menuitemradio"` + `aria-checked`                                   |
| Keyboard focus | stays on the trigger, `aria-activedescendant` | stays on the input, `aria-activedescendant`  | roving focus across items                                                                                    |

A screen reader user told "menu" expects verbs; told "listbox" expects a value commit. Using the
wrong component isn't a styling nuance — it mis-announces the interaction contract.

### Code anchors

- Select in a form context: [/recipes/settings](../apps/docs/src/routes/recipes/settings/+page.svelte) — grouped settings page with Select fields.
- Menu as a one-off action list: [/blocks/primitives/menu](../apps/docs/src/routes/blocks/primitives/menu/examples/BasicSingle.svelte) — trigger plus verbs, nothing holding a value. (The `/recipes/dashboard` page renders no `<Menu>`; its widget headers carry a `MenuIcon` glyph only.)
- Async Combobox: [/blocks/primitives/combobox#async-search](../apps/docs/src/routes/blocks/primitives/combobox/Docs.svelte) — live demo against a deterministic mock backend (loading, empty, error, abort); the `queryFn` JSDoc in `packages/blocks/src/lib/primitives/Combobox/index.ts` remains the canonical contract.
- Doctrine: [COMPONENT-FAMILIES.md](COMPONENT-FAMILIES.md) §Action / §Form — border source, tier behaviour, ARIA per family.

---

## When the matrix is silent

If you cannot find your use-case here, the choice usually collapses to three questions:

1. **Is the panel part of the page layout, or is it a temporary attention-grabber?** Layout → Sidebar/SidebarLayout. Attention → Drawer.
2. **Is it anchored to a single element on the page (button, input, icon)?** Yes → Popover. No → one of the above.
3. **Anchored panel with list content?** Value → Select/Combobox, verbs → Menu (see the form-input matrix above); anything richer → plain Popover.

Tooltip and Toast almost never collide with the four above — Tooltip is descriptive-only, Toast is system-level.

---

## Related cross-cutting topics

- [§ Form-input layer](#form-input-layer--select-vs-combobox-vs-menu) above — Combobox / Select / Menu disambiguation.
- [ARCHITECTURE.md § Overlay motion](ARCHITECTURE.md#overlay-motion) — the shared animation tokens across Dialog / Drawer / Popover / Tooltip / Toast.
- [COMPONENT-FAMILIES.md](COMPONENT-FAMILIES.md) — the taxonomy these matrices disambiguate within.

---

## Floating / Overlay primitives (architecture cheatsheet)

How the floating components stack up under the hood, so contributors picking patterns or
adding new primitives know what to mirror:

| Primitive    | Top-layer strategy                       | Positioning                                                | Composes                     | Notes                                                                                                                                                                                                                                           |
| ------------ | ---------------------------------------- | ---------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tooltip**  | `popover="manual"`                       | `floating.ts`, `strategy: 'fixed'`                         | —                            | Hover/focus driven; no light dismiss; not click-toggle-able.                                                                                                                                                                                    |
| **Popover**  | `popover="auto"` or `"manual"` (derived) | `floating.ts`, `fixed` (`absolute` at `usePortal={false}`) | —                            | Auto only when the panel is in the top layer, the trigger is its own (`autoTrigger`) and `closeOnEscape && closeOnClickOutside` (the defaults); manual otherwise, so the consumer can veto either path and an external trigger toggles cleanly. |
| **Menu**     | (inherits from Popover)                  | (via Popover)                                              | wraps **Popover** internally | Owns keyboard nav + item registry; positioning + dismiss come from Popover.                                                                                                                                                                     |
| **Select**   | `popover="manual"`                       | `floating.ts`, `fixed` (`absolute` at `usePortal={false}`) | —                            | Form input with a listbox panel. Manual mode so existing keydown/outside-click handlers stay in control.                                                                                                                                        |
| **Combobox** | `popover="manual"`                       | `floating.ts`, `fixed`                                     | —                            | Like Select, but the trigger is the `<input>` itself and `aria-activedescendant` keeps DOM focus on the input.                                                                                                                                  |

`floating.ts` is `packages/blocks/src/lib/utils/floating.ts`, the library's own zero-dependency
`computePosition` with middleware and `autoUpdate` — why it is not CSS Anchor Positioning:
[DECISIONS.md § Positioning stays in JavaScript](DECISIONS.md#positioning-stays-in-javascript).

**Why `popover="manual"` for form inputs (Select/Combobox):** the native light-dismiss in `popover="auto"`
fights with our pointerdown-on-trigger toggle flow. Manual mode plus our own outside-click /
Escape listeners is the simplest path that keeps the form-input UX intact.

**Why `popover="auto"` is the Popover default:** the browser provides Escape, light-dismiss, focus
restoration, and single-stack semantics for free. It switches to `manual` when the consumer
disables one of those paths via `closeOnEscape` / `closeOnClickOutside`, when the trigger is
external (`autoTrigger={false}`), and when the panel stays out of the top layer inside a modal
dialog — the derivation is `popoverMode` in `Popover.svelte`.

### Unified non-modal dismiss API

All three (Popover / Select / Combobox) accept the same dismiss surface:

| Prop                  | Type         | Default | Effect                                                                                    |
| --------------------- | ------------ | ------- | ----------------------------------------------------------------------------------------- |
| `closeOnEscape`       | `boolean`    | `true`  | Close on Escape key.                                                                      |
| `closeOnClickOutside` | `boolean`    | `true`  | Close on pointerdown outside the panel.                                                   |
| `onEscape`            | `() => void` | —       | Fires after Escape closes. Notification only — does **not** govern whether close happens. |
| `onClickOutside`      | `() => void` | —       | Fires after an outside click closes. Same semantics as `onEscape`.                        |

**Modal primitives (Dialog/Drawer/ConfirmDialog/Sidebar)** keep the older `closeOnBackdropClick` + `closeOnEscape`
naming. The wording reflects the explicit `<backdrop>` element these components render — "click outside" is
the right abstraction only when no scrim exists.

### Reference patterns

- **Tooltip top-layer migration** (`packages/blocks/src/lib/primitives/Tooltip/Tooltip.svelte`) — the
  canonical example of switching a floating component from inline `position: absolute` to native popover
  top-layer rendering, including the UA-stylesheet pitfalls (overflow:auto clipping the arrow, restProps
  reordering for load-bearing attributes, `Number.isFinite` guards on `computePosition` output).
- **Popover dismiss-API** (`packages/blocks/src/lib/primitives/Popover/Popover.svelte`) — derived
  `popoverMode` (auto/manual), re-shown when a flip while open makes the browser hide it (and
  the popovers open inside it shown again after it, so they stay above it in the top layer),
  capture-phase pointerdown listener but bubble-phase Escape listener so inner widgets can
  preventDefault.

### Focus-restoration policy (non-modal)

| Path                     | Tooltip | Popover                                               | Select / Combobox                            |
| ------------------------ | ------- | ----------------------------------------------------- | -------------------------------------------- |
| Selection / commit       | —       | (consumer)                                            | → trigger / input                            |
| Escape                   | trigger | → trigger                                             | → trigger / input                            |
| Outside click            | trigger | → trigger                                             | **stay** (user explicitly clicked elsewhere) |
| Trigger click while open | —       | stay (no-op); → trigger if focus was inside the panel | → trigger / input                            |

The "stay on outside click" policy for Select/Combobox is intentional: form inputs are most commonly
dismissed by clicking another field, and stealing focus back to the trigger would override the user's
intent. Popover restores focus on outside click because the consumer typically dismisses to return
to the trigger context.
