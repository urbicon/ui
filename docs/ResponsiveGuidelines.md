# Urbicon UI – Responsive & Mobile Guidelines

Standards for responsive and mobile behavior across all Urbicon UI components.

---

## Principles

1. **Mobile-first** – Base styles target the smallest viewport; larger breakpoints enhance progressively.
2. **CSS over JS** – Prefer CSS breakpoints and container queries over JavaScript viewport detection.
3. **Touch-ready by default** – Interactive elements meet minimum touch target sizes without opt-in.
4. **Semantic tokens** – Responsive behavior uses the same token-based approach as colors, shadows, and z-index.

---

## Breakpoint System

### Standard Breakpoints (Tailwind 4 defaults)

| Token   | Width   | Prefix | Typical use                              |
| ------- | ------- | ------ | ---------------------------------------- |
| Mobile  | 0–639px | (base) | Single column, stacked layouts           |
| Tablet  | 640px   | `sm:`  | Side-by-side elements, expanded controls |
| Desktop | 768px   | `md:`  | Multi-column layouts, full toolbars      |
| Wide    | 1024px  | `lg:`  | Sidebars, expanded navigation            |
| Ultra   | 1280px  | `xl:`  | Maximum content width, dashboard grids   |

### Container Queries

Tokens defined in `foundation.css`:

```css
--blocks-container-sm: 480px;
--blocks-container-md: 640px;
--blocks-container-lg: 768px;
```

**When to use which:**

- **Viewport breakpoints** (`sm:`, `md:`): Page-level layout, sidebar visibility, navigation
- **Container queries**: Embedded components (SmartFilterBar, Toolbar, Card grids) in varying-width containers

---

## Touch Targets

### Minimum Sizes

| Level                            | Minimum | Application                      |
| -------------------------------- | ------- | -------------------------------- |
| **Required** (WCAG 2.5.8 AA)     | 24×24px | All interactive elements         |
| **Recommended** (WCAG 2.5.5 AAA) | 44×44px | Primary actions on touch devices |

### Touch-Specific Tokens (`interaction.css`)

```css
@media (pointer: coarse) {
  --blocks-touch-target-min: 2.75rem; /* 44px */
  --blocks-touch-spacing: 0.5rem; /* 8px */
}
```

### Per-Component Rules

| Component                                                                         | Strategy                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Checkbox, Toggle**                                                              | `control` wrapper has `min-h-11` (44px)                                                                                                                                                                                                                                                                                                                                                                                          |
| **Select / Combobox / Menu items**                                                | Per-size token: `sm` 2rem · `md` 2.5rem · `lg` 3rem, on every pointer — list density is optimised for desktop scanning. Use `lg` where a list has to meet 44px on touch.                                                                                                                                                                                                                                                         |
| **Focusable text inputs (Input, Combobox, Textarea, CommandPalette)**             | Font-size floored to **≥16px on coarse pointers** via `pointer-coarse:text-base` on the sub-16px `xs`/`sm` variants. Below 16px iOS Safari auto-zooms the field on focus and never restores the zoom (page stays scrolled sideways). Fine pointers keep the designed 12/14px. **Any new focusable text input must carry this floor** — never use `maximum-scale`/`user-scalable=no` on the viewport, which breaks accessibility. |
| **Breadcrumb links**                                                              | **No touch padding today** — `breadcrumb.variants.ts` sets neither a `min-h` nor vertical padding, so a crumb is only as tall as its line box. Treat a breadcrumb trail as a desktop affordance, and give it padding yourself where it has to be the primary touch target                                                                                                                                                        |
| **Button, CopyButton, SegmentItem, Input, Select, Combobox, TimeInput, PinInput** | At least `--blocks-touch-target-min` (44px) high on a coarse pointer, whatever the `size`, through the class `blocks-touch-height`; a `min-h-*` on the same element wins, for a field through `slotClasses`. The width is the label's: an icon-only Button narrower than 44px takes `pointer-coarse:min-w-[var(--blocks-touch-target-min)]`. CopyButton and the page numbers of Pagination do that themselves                    |

---

## Overlay Patterns

### Bottom Sheet (Dialog)

On mobile (base), modals and dialogs render as bottom sheets:

```
Base (mobile):  Full-width, items-end, rounded-t-contain, max-h-[85dvh]
sm+ (tablet):   Centered, max-w from size prop, rounded-contain
```

The radius is the container tier token, not a raw Tailwind size, so a brand that retunes `--radius-contain` moves the sheet with every other panel ([ARCHITECTURE.md § The tier system](ARCHITECTURE.md#the-tier-system)).

Size constraints (`sm:max-w-sm`, `sm:max-w-md`, etc.) apply from `sm:` upward.

### Anchored positioning (`floating.ts`)

- **Combobox / Select**: `computePosition` with `flip()`, `shift()`, `offset()`, `size()`. `size()` caps the listbox to the room left between the anchor and the (visual) viewport edge — or, for an in-place panel, the edge of the scroll box that clips it — via `--blocks-overlay-available-height`; the design cap `max-h-[min(15rem,…)]` stays the upper bound, so the panel never overflows above the keyboard.
- **Popover**: `overflow-y-auto` + `max-h-[calc(100dvh-4rem)]` for long content.
- **Menu**: positioned through Popover. **Tooltip**: its own `computePosition` call, `strategy: 'fixed'`.

### Virtual Keyboard

`detectOverflow()` reads `window.visualViewport` (not `window.innerHeight`) for correct overflow detection while the on-screen keyboard is open, and `autoUpdate()` tracks `visualViewport` `resize`/`scroll` so anchored overlays reposition as the keyboard opens/closes and the page settles — without it a `position: fixed` panel detaches from its anchor on iOS. The listbox height is additionally clamped to the shrunken viewport by the `size()` middleware (above). Dialog / Drawer use `dvh` units.

---

## Layout Patterns

| Pattern               | Use for                                                                                                           | Implementation                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Horizontal scroll** | Tab lists, Toolbar                                                                                                | `overflow-x-auto` with hidden scrollbar                                                          |
| **Wrap**              | Button groups, filter chips, Calendar header (from `sm` up)                                                       | `flex-wrap gap-2`                                                                                |
| **Re-place**          | Control rows whose groups must line up rather than break wherever the width runs out — Calendar header below `sm` | `max-sm:grid max-sm:grid-cols-[auto_1fr_auto]` + an explicit `col-start`/`row-start` per control |
| **Stack**             | Side-by-side → vertical                                                                                           | `flex-col sm:flex-row`                                                                           |
| **Truncate**          | Long text in constrained space                                                                                    | `truncate max-w-48` + Tooltip                                                                    |

---

## Content Prioritization

### Table Column Priority

A Table column's `priority` controls how it appears in the **mobile card** layout. The
desktop table always shows every column.

| Priority     | Mobile card                                                                         | Use for                                 |
| ------------ | ----------------------------------------------------------------------------------- | --------------------------------------- |
| 1 (or unset) | Primary — the first such column becomes the card title, others are prominent fields | Primary identifier (name, title)        |
| 2            | Secondary — a normal detail field                                                   | Key info (status, date)                 |
| 3            | Desktop-only — omitted from the card                                                | Info worth showing only on wide screens |

The split lives in `MobileCard` (it renders the unset/1/2 columns in source order and omits
priority 3); there is no desktop CSS column-hiding.

---

## New Component Checklist

Every new component must address before merge:

- [ ] **Touch targets**: Interactive sizes meet 24×24px minimum; 44×44px recommended
- [ ] **Overflow**: Handles content exceeding container (truncate, scroll, wrap, or collapse)
- [ ] **Stacking**: Horizontal layouts verify mobile stacking behavior
- [ ] **Viewport clipping**: Overlays use flip/shift or viewport-relative max-height
- [ ] **Focus management**: Focus stays in a modal surface on mobile; it returns after keyboard dismissal
- [ ] **Content reduction**: Consider what to hide or condense on narrow viewports
- [ ] **`min-w-0`**: Flex children with text have `min-w-0` for proper shrinking

---

## Performance

### Transitions

All variant files use specific CSS transition properties instead of `transition-all`:

```typescript
'transition-[color,background-color,border-color,box-shadow,opacity] duration-[var(--blocks-duration-fast)]';
```

Exceptions: Tab indicator and Toast progress bar use `transition-all` (animate position/size).

### Resize Handling

- Prefer CSS over JavaScript for responsive behavior
- Use `ResizeObserver` over `window.resize` for element-level sizing
- Clean up observers in `$effect` return functions
- Desktop/Mobile table visibility is CSS-based (no JS viewport checks)
