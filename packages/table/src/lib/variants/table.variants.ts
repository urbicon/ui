/**
 * TABLE VARIANTS
 * Variant definitions for the table component (see the shipped variant contract,
 * packages/blocks/docs/VARIANT-CONTRACT.md § Table chrome, for what each value means).
 */

import { type TVConfig, tv, type VariantProps } from '@urbicon-ui/blocks';
import { TABLE_DIMENSIONS, TABLE_INDICATORS, TABLE_STATES } from './table.system';

/** The chrome of every `<th>`, so that only the padding of the two slots can differ. */
const HEADER_CELL_CHROME = [
  'font-semibold text-text-secondary uppercase ',
  'relative group',
  'transition-[color,background-color,border-color,box-shadow,opacity] duration-[var(--blocks-duration-fast)]'
];

/**
 * TABLE HEADER VARIANTS
 *
 * **No `align` axis, on purpose.** A header does not follow its column's
 * alignment: a right-aligned number column carries a left-aligned title.
 *
 * Whether it *should* is an open design question, not a settled one — a steady
 * left-aligned header row reads more calmly, while typographic practice for
 * numeric columns is the opposite, and the field is split (MUI exposes a
 * separate `headerAlign`; AG Grid leaves the header alone; Ant Design couples
 * them). If it is ever wanted here, an opt-in `headerAlign` on the column is
 * the shape to reach for, not a silent coupling to `align`.
 *
 * There was an axis, and it never moved a pixel — it wrote `justify-*` onto the
 * box holding the title text, which is exactly as wide as that text. It was
 * removed rather than left in place doing nothing (2026-08-14).
 *
 * What still stands between a header and its column is the chrome a cell does
 * not have: a menu button, a sort chevron, indicator dots, each of which shifts
 * the title. That makes alignment a layout change rather than a variant value.
 * A left-aligned column has no such gap: title and content share
 * `TABLE_DIMENSIONS.padding.cellX`.
 */
export const tableHeaderVariants = tv({
  slots: {
    // No bg in base — the header reads via font-weight
    // + bottom-hairline on the parent table; sticky mode below adds a bg
    // so the header opaquely overlays scrolling rows.
    // compatibility: old code used `header` instead of `row`
    header: ['border-b border-border-hairline'],
    row: [],
    // The `<th>` of a data column, with the inset of the cells below it.
    cell: HEADER_CELL_CHROME,
    // The `<th>` of a structural column, with the control step of its cells.
    controlCell: HEADER_CELL_CHROME,
    // compatibility: old code used `cellContent`
    cellContent: ['flex items-center justify-between gap-2'],
    // compatibility: old code used `titleContainer` and `titleContent`
    // Focusable when the column sorts or reorders (TableHead sets tabindex),
    // and until 2026-08-14 the only focus mark was the UA outline — which
    // Safari draws torn on these flex boxes. Same ring the mobile card's
    // headline button carries.
    titleContainer: [
      'flex items-center flex-1',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50 rounded-modify'
    ],
    titleContent: ['flex items-center space-x-2'],
    // No `flex-1` here: `titleContent` around it is content-width, so there is
    // never a spare pixel for this box to grow into. It was the reason the
    // align axis looked plausible while doing nothing.
    title: ['flex items-center gap-2'],
    sortIcon: ['text-text-tertiary', 'transition-transform duration-[var(--blocks-duration-fast)]'],
    indicators: ['flex items-center gap-1'],
    // compatibility: additional action indicators under header
    actionIndicators: [
      'absolute bottom-0 left-0 right-0 h-0.5 flex',
      'opacity-80 transition-opacity duration-[var(--blocks-duration-normal)] group-hover:opacity-100'
    ],
    actionIndicatorBar: [
      'flex-1 transition-[background-color,opacity] duration-[var(--blocks-duration-normal)]'
    ],
    menu: [
      'opacity-0 group-hover:opacity-100',
      'transition-opacity duration-[var(--blocks-duration-fast)]'
    ]
  },

  variants: {
    size: {
      sm: {
        cell: [
          TABLE_DIMENSIONS.padding.cellX.sm,
          TABLE_DIMENSIONS.padding.headerCellY.sm,
          TABLE_DIMENSIONS.height.header.sm
        ],
        controlCell: [
          TABLE_DIMENSIONS.padding.controlCellX.sm,
          TABLE_DIMENSIONS.padding.headerCellY.sm,
          TABLE_DIMENSIONS.height.header.sm
        ],
        title: 'text-xs'
      },
      md: {
        cell: [
          TABLE_DIMENSIONS.padding.cellX.md,
          TABLE_DIMENSIONS.padding.headerCellY.md,
          TABLE_DIMENSIONS.height.header.md
        ],
        controlCell: [
          TABLE_DIMENSIONS.padding.controlCellX.md,
          TABLE_DIMENSIONS.padding.headerCellY.md,
          TABLE_DIMENSIONS.height.header.md
        ],
        title: 'text-sm'
      },
      lg: {
        cell: [
          TABLE_DIMENSIONS.padding.cellX.lg,
          TABLE_DIMENSIONS.padding.headerCellY.lg,
          TABLE_DIMENSIONS.height.header.lg
        ],
        controlCell: [
          TABLE_DIMENSIONS.padding.controlCellX.lg,
          TABLE_DIMENSIONS.padding.headerCellY.lg,
          TABLE_DIMENSIONS.height.header.lg
        ],
        title: 'text-base'
      }
    },

    sorted: {
      none: {
        sortIcon: 'opacity-0'
      },
      asc: {
        cell: TABLE_STATES.cell.sorted,
        sortIcon: 'text-primary-text'
      },
      desc: {
        cell: TABLE_STATES.cell.sorted,
        sortIcon: 'text-primary-text'
      }
    },

    // Declared AFTER `sorted`: the sortable affordance (60% icon) wins the
    // opacity bucket over sorted-none's opacity-0 — sortable columns keep
    // their always-visible sort hint.
    sortable: {
      true: {
        cell: 'cursor-pointer hover:bg-surface-hover',
        sortIcon: 'opacity-60'
      },
      false: {
        sortIcon: 'hidden'
      }
    },

    // Sticky thead. `true` pins the entire `<thead>` against the page scroll
    // ancestor, offset by the toolbar height (if present); `'box'` pins it at
    // the top edge of the scroll box it renders in — the virtualized layout's
    // `virtualHeight` box — where the page-level offsets (`stickyOffset`, a
    // pinned toolbar's height) lie outside the box and must not move it.
    //
    // Both draw the header's underline as a shadow on the row and fold the
    // thead's collapsed border away. Under `border-collapse` the table paints
    // the borders at their static positions, so a collapsed border does not
    // travel with a sticky thead: measured in Chromium, Firefox and WebKit, the
    // pinned header's seam shows the passing row's border or nothing at all. A
    // box-shadow is painted by the element that carries it and travels — on the
    // `<tr>`; WebKit paints none on a row-group. Without the border the thead
    // is exactly its cells' height (40px at `md`, not 40.5), which is what
    // `--blocks-table-thead-h` then reports to the group header below it.
    //
    // No `data-*` selector belongs in this slot: `TableHead.svelte` renders the
    // `<thead>` with a fixed attribute set (class, one attachment) and no
    // rest spread, so nothing can put an attribute on it from outside. The
    // stuck-shadow feedback is the toolbar's alone (`tableContainerVariants`),
    // where the element is a `<div>` the component writes `data-stuck` on.
    sticky: {
      true: {
        header: [
          'sticky z-20 bg-surface-elevated border-b-0',
          'top-[calc(var(--blocks-table-sticky-top,0px)+var(--blocks-table-toolbar-h,0px))]'
        ],
        row: ['bg-surface-elevated', 'shadow-[0_1px_0_0_var(--color-border-hairline)]']
      },
      box: {
        header: ['sticky z-20 bg-surface-elevated top-0 border-b-0'],
        row: ['bg-surface-elevated', 'shadow-[0_1px_0_0_var(--color-border-hairline)]']
      },
      false: {}
    }
  },

  defaultVariants: {
    size: 'md',
    sortable: false,
    sorted: 'none',
    sticky: false
  }
});

/**
 * HEADER INDICATOR VARIANTS
 * Small dot indicators for filter/group/summary in header.
 */
export const headerIndicatorVariants = tv({
  base: [
    TABLE_INDICATORS.dot.base,
    'transition-transform duration-[var(--blocks-duration-fast)] ease-out'
  ],
  variants: {
    type: {
      filter: TABLE_INDICATORS.dot.intent.filter,
      group: TABLE_INDICATORS.dot.intent.group,
      summary: TABLE_INDICATORS.dot.intent.summary,
      primary: TABLE_INDICATORS.dot.intent.primary,
      success: TABLE_INDICATORS.dot.intent.success,
      warning: TABLE_INDICATORS.dot.intent.warning,
      danger: TABLE_INDICATORS.dot.intent.danger
    },
    size: {
      xs: TABLE_INDICATORS.dot.size.xs,
      sm: TABLE_INDICATORS.dot.size.sm,
      md: TABLE_INDICATORS.dot.size.md,
      lg: TABLE_INDICATORS.dot.size.lg
    },
    state: {
      default: 'opacity-80',
      hover: 'opacity-100 scale-110',
      active: 'opacity-100 scale-125'
    }
  },
  defaultVariants: {
    type: 'filter',
    size: 'sm',
    state: 'default'
  }
});

/**
 * The chrome every `<td>` of a body row carries, whatever it holds. Shared by
 * the two cell slots below so that only their padding can differ.
 */
const ROW_CELL_CHROME = [
  'text-text-primary',
  'transition-colors duration-[var(--blocks-duration-fast)]'
];

/**
 * TABLE ROW VARIANTS
 */
export const tableRowVariants = tv({
  slots: {
    // Row dividers use a hairline (~8% alpha) instead of border-subtle.
    // No explicit row bg — the surface tint is inherited from the
    // scrollArea, depending on the variant (see below).
    row: [
      'border-b border-border-hairline',
      'last:border-b-0',
      // `scale`: the interactive row adds `active:scale-[0.995]`, a discrete
      // property `transition-colors` cannot animate.
      'transition-[color,background-color,border-color,scale] duration-[var(--blocks-duration-fast)]',
      // Rows carry roving tabindex when interactive, and the UA outline was the
      // only focus mark — on a `<tr>` under border-collapse Safari renders it
      // as two detached blue strokes. An INSET ring, because a `<tr>` clips
      // nothing outside its box; box-shadow layers, so the active row's rail
      // (also an inset shadow) and this ring coexist.
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/50'
    ],
    // The `<td>` of a data column. It carries the cell's whole inset — see
    // `TABLE_DIMENSIONS.padding.cellX`: the wrappers inside it (default,
    // typed, none at all for a snippet) add no horizontal padding of their own.
    cell: ROW_CELL_CHROME,
    // The `<td>` of a structural column — group indent, selection checkbox,
    // expand chevron. Same chrome, the narrower control step instead of the
    // reading inset, because each of them centres a fixed-size control inside
    // a fixed-width column rather than setting text against an edge.
    controlCell: ROW_CELL_CHROME
  },

  variants: {
    size: {
      sm: {
        row: TABLE_DIMENSIONS.height.row.sm,
        cell: [TABLE_DIMENSIONS.padding.cellX.sm, TABLE_DIMENSIONS.padding.cellY.sm],
        controlCell: [TABLE_DIMENSIONS.padding.controlCellX.sm, TABLE_DIMENSIONS.padding.cellY.sm]
      },
      md: {
        row: TABLE_DIMENSIONS.height.row.md,
        cell: [TABLE_DIMENSIONS.padding.cellX.md, TABLE_DIMENSIONS.padding.cellY.md],
        controlCell: [TABLE_DIMENSIONS.padding.controlCellX.md, TABLE_DIMENSIONS.padding.cellY.md]
      },
      lg: {
        row: TABLE_DIMENSIONS.height.row.lg,
        cell: [TABLE_DIMENSIONS.padding.cellX.lg, TABLE_DIMENSIONS.padding.cellY.lg],
        controlCell: [TABLE_DIMENSIONS.padding.controlCellX.lg, TABLE_DIMENSIONS.padding.cellY.lg]
      }
    },

    striped: {
      // The striped alternating color is `surface-quiet` (the quietest
      // in-page tint), not `surface-subtle` (raised). Declared BEFORE
      // `state`: selection/expansion tints must win the bg bucket over the
      // zebra tint — an even selected row reads as selected, not striped.
      even: {
        row: 'bg-surface-quiet'
      },
      odd: {}
    },

    state: {
      default: {
        row: TABLE_STATES.row.hover
      },
      selected: {
        row: TABLE_STATES.row.selected
      },
      active: {
        row: TABLE_STATES.row.active
      },
      expanded: {
        row: TABLE_STATES.row.expanded
      },
      disabled: {
        row: TABLE_STATES.row.disabled
      }
    },

    interactive: {
      true: {
        row: 'cursor-pointer'
      },
      false: {}
    }
  },

  compoundVariants: [
    // Interactive + State combinations
    {
      interactive: true,
      state: 'default',
      class: {
        row: 'hover:shadow-[var(--blocks-shadow-sm)] active:scale-[0.995]'
      }
    }
  ],

  defaultVariants: {
    size: 'md',
    state: 'default',
    interactive: false
  }
});

/**
 * TABLE CELL VARIANTS
 */
export const tableCellVariants = tv({
  base: ['transition-colors duration-[var(--blocks-duration-fast)]'],

  variants: {
    align: {
      left: 'text-left',
      center: 'text-center',
      right: 'text-right'
    },

    truncate: {
      true: 'truncate max-w-xs',
      false: ''
    },

    nowrap: {
      true: 'whitespace-nowrap',
      false: ''
    }
  },

  defaultVariants: {
    align: 'left',
    truncate: false,
    nowrap: false
  }
});

// Type exports
export type TableHeaderVariantProps = VariantProps<typeof tableHeaderVariants>;
export type TableRowVariantProps = VariantProps<typeof tableRowVariants>;
export type TableCellVariantProps = VariantProps<typeof tableCellVariants>;
export type HeaderIndicatorVariantProps = VariantProps<typeof headerIndicatorVariants>;

/**
 * TABLE CONTAINER VARIANTS
 *
 * Slot model (post-Sticky refactor):
 * - `container`: outer flex-column wrapper, holds toolbar + scrollArea
 * - `toolbar`: optional sticky toolbar layer (L1)
 * - `scrollArea`: visible frame (border, radius, shadow, bg). NEVER sets `overflow`,
 *   so `position: sticky` children pin against the page scroll ancestor instead
 *   of being trapped by an `overflow` clip
 * - `table`, `body`: rendered inside scrollArea
 *
 * Sticky-related properties consumed downstream:
 *   --blocks-table-sticky-top (consumer, default 0)
 *   --blocks-table-toolbar-h  (set internally via ResizeObserver)
 *   --blocks-table-thead-h    (set internally via ResizeObserver)
 *   --blocks-table-avail-top  (set internally; the space above the container,
 *                              consumed by the `contained` cap)
 *   --blocks-table-chrome-h   (set internally; what the container needs around
 *                              its rows, consumed by the `contained` cap)
 */

/**
 * ── Where the table stops being a grid and becomes a list of records ─────────
 *
 * The widths the switch offers.
 *
 * The step is a property of the COLUMNS, not of the component: a four-column
 * index fits in 29rem, a twelve-column report does not fit in 60. One constant
 * cannot serve both, and until this axis existed there was only one — 48rem,
 * carried over unchanged from the viewport era (`md:hidden`), where it meant
 * "is this a phone". Read against a box it means something else entirely, and
 * the landing page's own 32rem inventory column was rendering cards while its
 * four columns had room to spare.
 *
 * Spelled out rather than derived from the map (`keyof typeof …`), because this
 * name is what a reader meets: it is the type of `TableProps.cardsBelow`, so
 * docs-gen prints it on the component page, in `llms-full.txt` and in the
 * component catalog. Derived, all three showed `keyof typeof CARDS_BELOW_STEPS` pointing
 * at a module-private const — a type resolving to nothing anyone can read, and
 * no way left to discover the seven values.
 */
export type CardsBelowStep = '24rem' | '28rem' | '32rem' | '36rem' | '42rem' | '48rem' | '56rem';

/**
 * The classes each step compiles to.
 *
 * Typed as a `Record` of {@link CardsBelowStep}, so the union above is the
 * source and this map cannot drift from it: a width added to the type without
 * classes fails to compile, and classes without a width in the type are an
 * excess-property error. `Table.svelte` validates incoming values against
 * `CARDS_BELOW_VALUES`, read off this map — so the accepted values, the
 * compiled classes and the type are one decision in three places that the
 * compiler keeps agreeing.
 *
 * Each step carries the two complementary halves of one switch, and they have
 * to stay each other's exact complement — the failure mode of two copies is
 * that BOTH layouts render or NEITHER does, and nothing about either file would
 * look wrong. Measured (Tailwind 4.3.3): `@max-[28rem]` is `(width < 28rem)`
 * and `@min-[28rem]` is `(width >= 28rem)`, so the halves meet exactly, with no
 * width belonging to both or to neither.
 *
 * The classes must stay literal: Tailwind finds class names by scanning source
 * text, so `@max-[${step}]:hidden` built from a constant would compile to no
 * CSS at all — a "single source of truth" that silently renders both layouts at
 * once.
 *
 * There used to be a third literal per step — a `min-w` on the table, one step
 * lower, meant to stop the grid being squeezed to mush. It could never fire:
 * the grid only renders at or above its own step, so the container is already
 * wider than a floor set below it. Removed rather than kept as decoration.
 */
const CARDS_BELOW_STEPS: Record<CardsBelowStep, { desktopOnly: string; mobileOnly: string }> = {
  '24rem': { desktopOnly: '@max-[24rem]:hidden', mobileOnly: '@min-[24rem]:hidden' },
  '28rem': { desktopOnly: '@max-[28rem]:hidden', mobileOnly: '@min-[28rem]:hidden' },
  '32rem': { desktopOnly: '@max-[32rem]:hidden', mobileOnly: '@min-[32rem]:hidden' },
  '36rem': { desktopOnly: '@max-[36rem]:hidden', mobileOnly: '@min-[36rem]:hidden' },
  '42rem': { desktopOnly: '@max-[42rem]:hidden', mobileOnly: '@min-[42rem]:hidden' },
  '48rem': { desktopOnly: '@max-[48rem]:hidden', mobileOnly: '@min-[48rem]:hidden' },
  '56rem': { desktopOnly: '@max-[56rem]:hidden', mobileOnly: '@min-[56rem]:hidden' }
};

/**
 * The same widths at runtime. `Table.svelte` reads this to reject a step it has
 * no classes for: `tv()` skips a variant value it does not recognise, which
 * would leave both halves of the switch empty and render the grid and the card
 * list at the same time. TypeScript cannot catch a value arriving from plain
 * JavaScript, a config object or a CMS field.
 */
export const CARDS_BELOW_VALUES = Object.keys(CARDS_BELOW_STEPS) as CardsBelowStep[];

/**
 * The box both halves of a step are measured against. Named because it is read
 * twice — the `container` slot emits it, `LAYOUT_SWITCH_CLASSES` protects it —
 * and a second copy could drift from the first exactly the way two copies of a
 * step's halves could.
 */
const QUERY_CONTAINER = '@container';

/**
 * The desktop/card switch in full: the query container plus every step's two
 * halves. It is one mechanism and only works as a set — without the container
 * neither `@max-…:hidden` nor `@min-…:hidden` matches anything, so neither
 * layout hides and the grid and the card list render at once.
 *
 * `unstyled` replaces the table's LOOK; these classes decide which markup is
 * VISIBLE, so `resolveSlotClass` carries them through it. Before that the two
 * halves survived `unstyled` (they reach the DOM as call-site classes) and the
 * container did not (it is a slot base) — this list is what puts all three on
 * one side of that line.
 *
 * Derived, not listed: a step added to `CARDS_BELOW_STEPS` joins on its own.
 */
export const LAYOUT_SWITCH_CLASSES: readonly string[] = [
  QUERY_CONTAINER,
  ...Object.values(CARDS_BELOW_STEPS).flatMap(({ desktopOnly, mobileOnly }) => [
    desktopOnly,
    mobileOnly
  ])
];

const rawTableContainerVariants = tv({
  slots: {
    // `@container` is what makes the desktop-table/mobile-record switch measure
    // the box the table actually got instead of the browser window. The two are
    // not the same question and used to be answered by `md:hidden` /
    // `max-md:hidden`, i.e. the viewport: a table in any column narrower than
    // 768px inside a wide window rendered its desktop layout and scrolled
    // sideways in place. The docs' own reading column (736px) hit exactly that.
    // A component that decides its layout from the viewport while living in a
    // capped container can always disagree with its box; reading the box is the
    // only version of this that cannot.
    //
    // Everything the table switches on now reads a box rather than the window —
    // the layout below, and the filter bar's stacked/row and capsule/sheet steps
    // (`@md` on the bar's own container). The ONE deliberate exception is
    // `contained` further down; its comment says why.
    //
    // The container belonged here all along: `style/index.css` declared
    // `container-type: inline-size` on a `.table-container` class that no
    // element ever carried, so the `@container` helper rules beside it queried
    // nothing. That dead block is gone with this.
    //
    // Only the container survives `unstyled` (`LAYOUT_SWITCH_CLASSES`): it is
    // the switch's measuring box, not a look. `flex flex-col gap-2 w-full` is a
    // look and goes — together with every class in this config that leans on
    // that flex context (`contained`'s `shrink-0` / `flex-auto` / `min-h-0`
    // below), so `unstyled` cannot leave a flex child without its flex parent.
    container: [QUERY_CONTAINER, 'flex flex-col gap-2 w-full'],

    // ── The layout switch ────────────────────────────────────────────────────
    //
    // Which step the switch happens at is the `cardsBelow` axis, whose steps
    // live in `CARDS_BELOW_STEPS` above — both halves of each side by side.
    // These two slots are empty here so that no step has a second home.
    //
    // Empty is also why the value is validated before it reaches `tv()`: an
    // unrecognised step leaves both of these at `[]`, and empty complements
    // hide nothing, so the grid and the card list render at once.
    // `table.variants.test.ts` pins the complement for every step.
    //
    // The two roots also carry `data-table-layout="desktop" | "mobile"` — that
    // is the hook to query them by. It used to be a `desktop-only` /
    // `mobile-only` CLASS, which named no CSS anywhere in the repo; moving these
    // strings into a tv() config is what surfaced that, because `variants:lint`
    // compiles what a config declares and reports whatever emits no rule. A
    // marker is an attribute, not a class that pretends to style something.
    desktopOnly: [],
    mobileOnly: [],

    // The toolbar inherits the scrollArea bg instead of setting its own
    // surface-elevated — otherwise a flush table would show a visibly
    // separated toolbar strip.
    toolbar: ['transition-shadow duration-[var(--blocks-duration-fast)]'],
    scrollArea: [],

    // The live-update banner and the pager wrapper — the flex siblings that
    // flank `scrollArea`. Empty outside `contained`, where they are the two
    // children that must keep their height while the scroll area takes the rest.
    containedChrome: [],
    table: ['w-full border-collapse'],
    body: [],
    // The `<tfoot>` that carries the total summary row. Bare here: a
    // page-relative table has no bottom edge of its own to pin against, so its
    // foot rides in the flow with the last row. The pin is `pinnedSummary`.
    foot: []
  },
  // Variant contract (see packages/blocks/docs/VARIANT-CONTRACT.md § Table chrome):
  //   flush   → no frame, sits inline in the reading flow (Docs, Inline)
  //   surface → bg-surface-quiet, gentle in-page tinted zone
  //   framed  → border + rounded-contain + shadow, standalone block
  variants: {
    variant: {
      flush: {
        scrollArea: []
      },
      surface: {
        scrollArea: ['bg-surface-quiet']
      },
      framed: {
        scrollArea: [
          'bg-surface-elevated border border-border-default',
          'rounded-contain shadow-[var(--blocks-shadow-sm)]'
        ]
      }
    },
    size: {
      sm: {
        container: 'gap-1',
        table: 'text-xs'
      },
      md: {
        container: 'gap-2',
        table: 'text-sm'
      },
      lg: {
        container: 'gap-3',
        table: 'text-base'
      }
    },
    // ── Where the table stops being a grid and becomes a list of records ─────
    //
    // The step is a property of the COLUMNS, not of the component: a four-column
    // index fits in 29rem, a twelve-column report does not fit in 60. One
    // constant cannot serve both, and until this axis existed there was only
    // one — 48rem, carried over unchanged from the viewport era (`md:hidden`),
    // where it meant "is this a phone". Read against a box it means something
    // else entirely, and the landing page's own 32rem inventory column was
    // rendering cards while its four columns had room to spare.
    //
    cardsBelow: CARDS_BELOW_STEPS,
    stickyToolbar: {
      true: {
        toolbar: [
          'sticky z-30 bg-surface-elevated',
          'top-[var(--blocks-table-sticky-top,0px)]',
          'data-[stuck=true]:shadow-[var(--blocks-shadow-md)]'
        ]
      },
      false: {}
    },
    // `fit="viewport"` — the table becomes its own scroll container so wide/long
    // lists scroll *within* the box (both axes) instead of pushing horizontal
    // overflow onto the page. The container is height-capped to the viewport,
    // minus what sits above it (--blocks-table-avail-top: its place in the
    // document or in its scroll pane, a pinned app bar's pin line — so a heading
    // plus the box is one viewport and the page stays still), and flexbox keeps
    // the toolbar + pagination (shrink-0) outside the scrolling `scrollArea`.
    // The scrollArea is `flex-auto` (NOT `flex-1`/basis-0, which would collapse
    // the box for short tables) + `min-h-0` so only the rows scroll.
    //
    // The second half of the `max()` is what the rows get in any case: 40% of
    // the window, and never less than 10rem, so that a row is left below a
    // pinned header and above a pinned summary. Everything the box shows besides
    // the rows is `shrink-0`, so a floor for the box alone would leave the rows
    // whatever a wrapped toolbar and the chips leave over; that is why the height
    // around them is measured (--blocks-table-chrome-h). CSS cannot say it in
    // every engine: Firefox has no `calc-size()`, and `min-height: min-content`
    // does nothing for it here. The two lengths meet instead of switching: the
    // box changes by a pixel when the window does. Unmeasured, in the server
    // output, the second half falls below the first.
    //
    // `data-squeezed` comes from the measurement as well, where nothing around the
    // box scrolls and its rows have less than 10rem. The box scrolls as a whole
    // then. A `max-height` and no shrinking instead of a `min-height`, which would
    // leave a gap below a single row. `[…>&]` and not `in-…`: a table in the
    // detail of a row has a box of its own.
    //
    // No width term of any kind, viewport or container: `fit="viewport"` is an
    // assertion by the consumer — "this table owns the page height" — not
    // something the library can measure, so it is honoured at every width. What
    // a width gate withheld below its breakpoint was the height cap and the
    // flex scroll layout, and a long card list needs those as much as a grid
    // does. The horizontal half of the prop reaches a narrow container only
    // where the consumer has lowered `cardsBelow` far enough for the grid to
    // still render there — at the default 48rem a container that narrow shows
    // cards, which do not scroll sideways. (#269)
    //
    // The cap is one measurement behind on a server-rendered page, and no code
    // here can close that: `--blocks-table-avail-top` is written by the
    // `measureContainedBox` attachment on the container, attachments do
    // not run during SSR (measured: the server tag carries the `max-h` class
    // and no such property, so the `calc` takes its `0px` fallback), and the
    // offset is a layout reading the server has no way to take. Until
    // hydration the box is therefore its own document-top offset too tall —
    // one page scrollbar that disappears when the measurement lands. Withholding
    // the cap until measured does not create the missing number; it only paints
    // a worse first frame, the table's full content height instead of at most
    // one viewport. A consumer who does know the offset (fixed header, fixed
    // shell) can declare `--blocks-table-avail-top` in their own CSS: nothing
    // declares it in the server output, so their rule holds the first paint,
    // and the attachment's inline write outranks it from hydration on.
    contained: {
      true: {
        container: [
          'max-h-[max(calc(100dvh-var(--blocks-table-avail-top,0px)),calc(var(--blocks-table-chrome-h,-100dvh)+max(10rem,40dvh)))]',
          'data-[squeezed]:overflow-y-auto'
        ],
        scrollArea: [
          'min-h-0 flex-auto overflow-auto',
          '[[data-squeezed]>&]:max-h-[10rem] [[data-squeezed]>&]:shrink-0'
        ],
        toolbar: ['shrink-0'],
        // Also the banner + pager wrappers in `Table.svelte`. They read the
        // class from here rather than writing it as a markup literal so the
        // three wrappers cannot drift apart.
        containedChrome: ['shrink-0']
      },
      false: {}
    },
    // The summary `<tfoot>` pinned to the bottom edge of the scroll box the
    // table owns — the virtualized box of `virtualHeight`, or the contained box
    // of `fit="viewport"`. An opaque ground, because the rows scroll under it
    // and would otherwise show through the row's tint.
    //
    // Its own axis rather than `contained`: which of the two boxes the table
    // has is not a difference the pin can see, and `contained` also carries the
    // container cap and the flex layout, neither of which the virtualized box
    // may have. Not folded into the base slot either — that would pin the foot
    // of a page-relative table against the page, below the rows it belongs to.
    pinnedSummary: {
      true: {
        foot: ['sticky bottom-0 z-20 bg-surface-elevated']
      },
      false: {}
    }
  },
  defaultVariants: {
    variant: 'flush',
    size: 'md',
    cardsBelow: '48rem',
    stickyToolbar: false,
    contained: false,
    pinnedSummary: false
  }
});

/**
 * `stickyToolbar` and `contained` are mutually exclusive, and the exported
 * function is where that has to be said.
 *
 * `contained` makes the scrollArea the scroll box while the container keeps no
 * `overflow` of its own, so a `position: sticky` toolbar inside it pins against
 * the PAGE rather than against the frame it belongs to — and a direct variant
 * caller writes no `--blocks-table-sticky-top`, so it pins at the document top.
 * `<Table>` cannot emit the pair (`resolveStickyMode(_, true)` forces
 * `toolbar: false`); only a hand-written call can, which is what this function
 * is exported for.
 *
 * Two things decide the shape below.
 *
 * The refusal cannot live on {@link TableContainerVariantProps}: `VariantProps`
 * is derived FROM the call signature, so rewriting the alias leaves the
 * forbidden call compiling unchanged. It has to be an annotation on the
 * constant.
 *
 * And it cannot be a union of two object types (`contained?: false` vs
 * `contained: true`), because the one caller in the repo passes two
 * `boolean`-typed values — `<Table>` holds the invariant at runtime, not in its
 * types — and a union rejects `boolean × boolean` in both members. A conditional
 * over the inferred argument rejects exactly the pair of literal `true`s and
 * nothing else; the sentence is a property name so the compiler prints the
 * reason instead of "not assignable".
 */
type RejectPinnedToolbarInBox<P> = P extends { stickyToolbar: true; contained: true }
  ? { 'a page-pinned toolbar cannot live in a contained scroll box': never }
  : unknown;

export type TableContainerVariantProps = VariantProps<typeof rawTableContainerVariants>;

type RawTableContainerSlots = ReturnType<typeof rawTableContainerVariants>;

/**
 * Slot functions take the variant props again, so the same pair is reachable
 * one level down (`styles.toolbar({ stickyToolbar: true, contained: true })`)
 * and is refused there on the same terms.
 */
type TableContainerSlots = {
  [K in keyof RawTableContainerSlots]: <
    P extends NonNullable<Parameters<RawTableContainerSlots[K]>[0]>
  >(
    props?: P & RejectPinnedToolbarInBox<P>
  ) => string;
};

export const tableContainerVariants: (<P extends TableContainerVariantProps>(
  props?: P & RejectPinnedToolbarInBox<P>
) => TableContainerSlots) & { readonly config: TVConfig } = rawTableContainerVariants;
