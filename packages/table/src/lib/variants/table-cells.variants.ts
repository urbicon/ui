/**
 * TABLE CELL VARIANTS
 * Specialized cell variants for different data types.
 */

import { tv, type VariantProps } from '@urbicon-ui/blocks';
import { TABLE_DIMENSIONS, TABLE_INDICATORS } from './table.system';

/**
 * Every container in this file is a wrapper INSIDE a `<td>`, and none of them
 * displaces its content horizontally — the cell's inset belongs to the cell,
 * once, at `TABLE_DIMENSIONS.padding.cellX` (#256). That is what lets a typed
 * cell line up with a default one and with a `column.cell` snippet, three paths
 * that used to sit 8px, 12px and 4px in.
 *
 * What the move did change, and what it did not: a container is `h-full w-full`
 * of the cell's *content* box, and that box is now narrower by twice the inset
 * (16px at `md`). For a transparent wrapper this is invisible — the content
 * simply starts at the cell's edge instead of inside it. For one that PAINTS —
 * the interactive/clickable compounds below, with a hover ground, a focus ring
 * and a lift — the ground would stop short of the cell it belongs to, so those
 * pair `TABLE_DIMENSIONS.bleed.cellX` with `padding.cellX` of the same size:
 * out to the cell's edge, content back in by the same step, net zero. "No
 * horizontal padding" is therefore not the invariant; **net zero horizontal
 * offset** is, and that is what the cell inset test measures.
 *
 * The vertical step (`padding.cellY`) stays: it shrinks a box whose content is
 * centred inside a row of fixed height, so it moves nothing.
 */
const CELL_BASE = [
  'h-full w-full flex items-center',
  'transition-colors duration-[var(--blocks-duration-fast)]',
  'text-text-primary'
];

/**
 * TEXT CELL VARIANTS
 */
export const textCellVariants = tv({
  slots: {
    container: CELL_BASE,
    text: ['block overflow-hidden']
  },

  variants: {
    size: {
      sm: {
        container: [TABLE_DIMENSIONS.padding.cellY.sm, 'text-xs'],
        text: 'text-xs'
      },
      md: {
        container: [TABLE_DIMENSIONS.padding.cellY.md, 'text-sm'],
        text: 'text-sm'
      },
      lg: {
        container: [TABLE_DIMENSIONS.padding.cellY.lg, 'text-base'],
        text: 'text-base'
      }
    },

    align: {
      left: {
        container: 'justify-start text-left'
      },
      center: {
        container: 'justify-center text-center'
      },
      right: {
        container: 'justify-end text-right'
      }
    },

    weight: {
      normal: {
        text: 'font-normal'
      },
      medium: {
        text: 'font-medium'
      },
      semibold: {
        text: 'font-semibold'
      },
      bold: {
        text: 'font-bold'
      }
    },

    truncate: {
      true: {
        text: 'truncate'
      },
      false: {
        text: 'whitespace-normal break-words'
      }
    },

    highlight: {
      true: {
        text: 'bg-warning-subtle px-1 rounded-modify'
      },
      false: {}
    }
  },

  defaultVariants: {
    size: 'md',
    align: 'left',
    weight: 'normal',
    truncate: true,
    highlight: false
  }
});

/**
 * NUMBER CELL VARIANTS
 * Numeric cells with formatting.
 */
export const numberCellVariants = tv({
  slots: {
    container: [...CELL_BASE, 'font-mono tabular-nums'],
    number: ['whitespace-nowrap'],
    prefix: ['text-text-secondary mr-1'],
    suffix: ['text-text-secondary ml-1'],
    trend: ['ml-2 flex items-center']
  },

  variants: {
    size: {
      sm: {
        container: [TABLE_DIMENSIONS.padding.cellY.sm, 'text-xs'],
        number: 'text-xs'
      },
      md: {
        container: [TABLE_DIMENSIONS.padding.cellY.md, 'text-sm'],
        number: 'text-sm'
      },
      lg: {
        container: [TABLE_DIMENSIONS.padding.cellY.lg, 'text-base'],
        number: 'text-base'
      }
    },

    align: {
      left: {
        container: 'justify-start'
      },
      center: {
        container: 'justify-center'
      },
      right: {
        container: 'justify-end'
      }
    },

    variant: {
      default: {
        number: 'text-text-primary'
      },
      positive: {
        number: 'text-success-text'
      },
      negative: {
        number: 'text-danger-text'
      },
      neutral: {
        number: 'text-text-secondary'
      },
      currency: {
        number: 'font-semibold'
      }
    }
  },

  defaultVariants: {
    size: 'md',
    align: 'right',
    variant: 'default'
  }
});

/**
 * DATE CELL VARIANTS
 */
export const dateCellVariants = tv({
  slots: {
    container: [...CELL_BASE, 'gap-2'],
    date: ['whitespace-nowrap'],
    time: ['text-text-secondary text-xs'],
    relative: ['text-text-tertiary italic']
  },

  variants: {
    size: {
      sm: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        date: 'text-xs'
      },
      md: {
        container: TABLE_DIMENSIONS.padding.cellY.md,
        date: 'text-sm'
      },
      lg: {
        container: TABLE_DIMENSIONS.padding.cellY.lg,
        date: 'text-base'
      }
    },

    format: {
      short: {},
      medium: {},
      long: {},
      relative: {},
      datetime: {}
    },

    interactive: {
      true: {
        container: 'cursor-pointer hover:text-primary-text',
        date: 'underline decoration-dotted decoration-1 underline-offset-2'
      },
      false: {}
    }
  },

  defaultVariants: {
    size: 'md',
    format: 'medium',
    interactive: false
  }
});

/**
 * STATUS CELL VARIANTS
 */
export const statusCellVariants = tv({
  slots: {
    container: CELL_BASE,
    badge: [
      'inline-flex items-center gap-1.5',
      'font-medium rounded-commit',
      'transition-colors duration-[var(--blocks-duration-fast)]'
    ],
    dot: TABLE_INDICATORS.dot.base,
    text: []
  },

  variants: {
    size: {
      sm: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        badge: 'px-2 py-0.5 text-xs',
        dot: TABLE_INDICATORS.dot.size.sm
      },
      md: {
        container: TABLE_DIMENSIONS.padding.cellY.md,
        badge: 'px-2.5 py-1 text-sm',
        dot: TABLE_INDICATORS.dot.size.md
      },
      lg: {
        container: TABLE_DIMENSIONS.padding.cellY.lg,
        badge: 'px-3 py-1.5 text-base',
        dot: TABLE_INDICATORS.dot.size.lg
      }
    },

    status: {
      active: {
        badge: 'bg-success-subtle text-success-emphasis',
        dot: 'bg-success'
      },
      inactive: {
        badge: 'bg-surface-subtle text-text-secondary',
        dot: 'bg-text-tertiary'
      },
      pending: {
        badge: 'bg-warning-subtle text-warning-emphasis',
        dot: 'bg-warning animate-pulse'
      },
      error: {
        badge: 'bg-danger-subtle text-danger-emphasis',
        dot: 'bg-danger'
      },
      custom: {}
    }
  },

  defaultVariants: {
    size: 'md',
    status: 'active'
  }
});

/**
 * USER CELL VARIANTS
 */
export const userCellVariants = tv({
  slots: {
    container: [...CELL_BASE, 'gap-3'],
    avatar: ['flex-shrink-0 rounded-full overflow-hidden'],
    content: ['min-w-0 flex-1 flex flex-col'],
    name: ['font-medium text-text-primary truncate'],
    email: ['text-text-secondary truncate'],
    badge: ['ml-2']
  },

  variants: {
    size: {
      sm: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        avatar: 'w-8 h-8',
        name: 'text-xs',
        email: 'text-xs'
      },
      md: {
        container: TABLE_DIMENSIONS.padding.cellY.md,
        avatar: 'w-10 h-10',
        name: 'text-sm',
        email: 'text-xs'
      },
      lg: {
        container: TABLE_DIMENSIONS.padding.cellY.lg,
        avatar: 'w-12 h-12',
        name: 'text-base',
        email: 'text-sm'
      }
    },

    layout: {
      horizontal: {
        container: 'flex-row'
      },
      vertical: {
        container: 'flex-col text-center',
        // Centred, a box is as wide as its text: without a cap the lines would
        // run past both edges of the cell and never truncate.
        content: 'items-center max-w-full',
        name: 'max-w-full',
        email: 'max-w-full'
      },
      compact: {
        container: 'flex-row gap-2',
        avatar: 'w-6 h-6'
      }
    },

    clickable: {
      true: {
        container: 'cursor-pointer hover:bg-surface-hover rounded-contain',
        name: 'hover:text-primary-text'
      },
      false: {}
    }
  },

  // A clickable user cell paints a hover ground, so it takes back the cell's
  // inset as a bleed/padding pair — see the note at the top of this file. Per
  // size because the inset is; net zero either way, so a size that does not
  // match its `<td>` only paints a smaller ground, it never moves the name.
  compoundVariants: [
    {
      clickable: true,
      size: 'sm',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.sm }
    },
    {
      clickable: true,
      size: 'md',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.md }
    },
    {
      clickable: true,
      size: 'lg',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.lg }
    }
  ],

  defaultVariants: {
    size: 'md',
    layout: 'horizontal',
    clickable: false
  }
});

// No legacy alias – use userCellVariants directly

/**
 * ACTION CELL VARIANTS
 */
export const actionCellVariants = tv({
  slots: {
    // The `min-h-*` steps below are the height of a button, under a finger too, so a row
    // that shows none is as high as one that does: the virtualizer takes the height of one
    // row for all. `box-content`, because the padding of the step comes on top.
    container: [...CELL_BASE, 'box-content justify-end gap-1'],
    button: [
      // `px-0`: an icon-only square. The `w-*` step below IS the button's width
      // — a flex item's automatic minimum is the smaller of its specified width
      // and its content, so the horizontal padding the blocks `Button` size axis
      // brings (`px-2`) would only push the icon's own box past the step and
      // into the padding, never widen the button. `justify-center` centres the
      // icon; the column budget in `TableColumns.actions` counts the step.
      'inline-flex items-center justify-center px-0',
      'rounded-modify transition-[color,background-color,border-color,box-shadow,opacity] duration-[var(--blocks-duration-fast)]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1'
    ],
    icon: ['flex-shrink-0']
  },

  variants: {
    size: {
      sm: {
        container: [
          TABLE_DIMENSIONS.padding.cellY.sm,
          'min-h-[max(1.75rem,var(--blocks-touch-target-min))]'
        ],
        button: 'w-7 h-7',
        icon: 'w-3.5 h-3.5'
      },
      md: {
        container: [
          TABLE_DIMENSIONS.padding.cellY.md,
          'min-h-[max(2rem,var(--blocks-touch-target-min))]'
        ],
        button: 'w-8 h-8',
        icon: 'w-4 h-4'
      },
      lg: {
        container: [
          TABLE_DIMENSIONS.padding.cellY.lg,
          'min-h-[max(2.25rem,var(--blocks-touch-target-min))]'
        ],
        button: 'w-9 h-9',
        icon: 'w-5 h-5'
      }
    },

    variant: {
      ghost: {
        button: ['text-text-secondary', 'hover:bg-surface-hover hover:text-text-primary']
      },
      subtle: {
        button: ['bg-surface-subtle text-text-primary', 'hover:bg-surface-hover']
      },
      solid: {
        button: [
          'bg-surface-elevated text-text-primary',
          'border border-border-subtle',
          'hover:bg-surface-hover hover:border-border-default'
        ]
      }
    },

    // Declared after `variant`, whose hover it replaces. At rest every action
    // has the colour of the row, whatever its intent.
    intent: {
      neutral: {},
      primary: { button: 'hover:bg-primary-subtle hover:text-primary-emphasis' },
      secondary: { button: 'hover:bg-secondary-subtle hover:text-secondary-emphasis' },
      success: { button: 'hover:bg-success-subtle hover:text-success-emphasis' },
      warning: { button: 'hover:bg-warning-subtle hover:text-warning-emphasis' },
      danger: { button: 'hover:bg-danger-subtle hover:text-danger-emphasis' }
    }
  },

  defaultVariants: {
    size: 'md',
    variant: 'ghost',
    intent: 'neutral'
  }
});

// No legacy alias – use actionCellVariants directly

/**
 * LINK CELL VARIANTS
 */
export const linkCellVariants = tv({
  slots: {
    container: CELL_BASE,
    link: [
      // `min-w-0`: a flex item is not narrower than its content by default, so
      // the link would run past the cell and the text inside it never truncate.
      'inline-flex min-w-0 items-center gap-1.5',
      // Rest and hover must differ, and `-hover` no longer can: `-text`
      // resolves to the SAME stops as `-hover` (700/400 — semantic.css), so
      // `hover:text-primary-hover` became a no-op in both modes. `-emphasis`
      // is the next tier and the pairing StreamingMarkdown and TypesReference
      // links already use.
      'text-primary-text hover:text-primary-emphasis',
      'underline decoration-1 underline-offset-2',
      'transition-colors duration-[var(--blocks-duration-fast)]',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2'
    ],
    icon: ['flex-shrink-0'],
    text: ['truncate']
  },

  variants: {
    size: {
      sm: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        link: 'text-xs gap-1',
        icon: 'w-3 h-3'
      },
      md: {
        container: TABLE_DIMENSIONS.padding.cellY.md,
        link: 'text-sm gap-1.5',
        icon: 'w-4 h-4'
      },
      lg: {
        container: TABLE_DIMENSIONS.padding.cellY.lg,
        link: 'text-base gap-2',
        icon: 'w-5 h-5'
      }
    },

    variant: {
      default: {},
      subtle: {
        link: 'text-text-primary hover:text-primary-text no-underline hover:underline'
      },
      external: {
        icon: 'opacity-60'
      }
    },

    disabled: {
      true: {
        link: 'text-text-disabled cursor-not-allowed no-underline pointer-events-none'
      },
      false: {}
    }
  },

  defaultVariants: {
    size: 'md',
    variant: 'default',
    disabled: false
  }
});

/**
 * PROGRESS CELL VARIANTS
 */
export const progressCellVariants = tv({
  slots: {
    container: [...CELL_BASE, 'flex-col gap-1'],
    label: ['flex justify-between w-full'],
    text: ['text-text-primary'],
    value: ['text-text-secondary text-xs'],
    // `surface-interactive`, matching Progress and Slider. `surface-subtle`
    // resolves to the same neutral step as `surface-elevated`, so the groove
    // vanished on any tinted row or elevated card — the last cell type still
    // carrying that bug after the primitives were fixed.
    track: ['w-full bg-surface-interactive rounded-commit overflow-hidden'],
    bar: [
      'h-full rounded-commit transition-[width,background-color] duration-[var(--blocks-duration-slow)]'
    ]
  },

  variants: {
    size: {
      sm: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        track: 'h-1.5',
        text: 'text-xs'
      },
      md: {
        container: TABLE_DIMENSIONS.padding.cellY.md,
        track: 'h-2',
        text: 'text-sm'
      },
      lg: {
        container: TABLE_DIMENSIONS.padding.cellY.lg,
        track: 'h-2.5',
        text: 'text-base'
      }
    },

    variant: {
      default: {
        bar: 'bg-primary'
      },
      success: {
        bar: 'bg-success'
      },
      warning: {
        bar: 'bg-warning'
      },
      danger: {
        bar: 'bg-danger'
      }
    },

    animated: {
      true: {
        bar: 'animate-pulse'
      },
      false: {}
    }
  },

  defaultVariants: {
    size: 'md',
    variant: 'default',
    animated: false
  }
});

/**
 * COPY BUTTON VARIANTS (compat)
 */
export const copyButtonVariants = tv({
  slots: {
    container: [...CELL_BASE],
    button: [],
    text: ['text-xs font-medium leading-none', 'hidden sm:inline'],
    textSuccess: ['text-xs font-medium leading-none text-success-text', 'hidden sm:inline'],
    icon: ['w-4 h-4 flex-shrink-0']
  },
  variants: {
    size: {
      xs: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        text: 'text-xs',
        textSuccess: 'text-xs',
        icon: 'w-3 h-3'
      },
      sm: {
        container: TABLE_DIMENSIONS.padding.cellY.sm,
        text: 'text-sm',
        textSuccess: 'text-sm',
        icon: 'w-4 h-4'
      },
      md: {
        container: TABLE_DIMENSIONS.padding.cellY.md,
        text: 'text-sm',
        textSuccess: 'text-sm',
        icon: 'w-5 h-5'
      }
    },
    align: {
      left: {
        container: 'justify-start text-left'
      },
      center: {
        container: 'justify-center text-center'
      },
      right: {
        container: 'justify-end text-right'
      }
    },
    responsive: {
      true: {
        text: 'hidden sm:inline',
        textSuccess: 'hidden sm:inline'
      },
      false: {
        text: 'inline',
        textSuccess: 'inline'
      }
    }
  },
  defaultVariants: {
    size: 'xs',
    align: 'left',
    responsive: true
  }
});

export type CopyButtonVariantProps = VariantProps<typeof copyButtonVariants>;

/**
 * CUSTOM CELL VARIANTS (compat)
 */
export const customCellVariants = tv({
  slots: {
    container: [
      // `translate`: the interactive container lifts on hover
      // (`hover:-translate-y-0.5`), a discrete property colours-only cannot animate.
      'h-full w-full flex items-center transition-[color,background-color,translate]',
      // No horizontal padding — see the note at the top of this file. This
      // container is the DEFAULT cell path, and its former `px-2` (at `md`) is
      // what `TABLE_DIMENSIONS.padding.cellX` absorbed, to the pixel, so the
      // default cell renders exactly where it did before.
      'py-2 text-sm leading-normal text-text-primary'
    ],
    content: ['flex items-center min-w-0 gap-2 h-full w-full'],
    text: ['block overflow-hidden text-ellipsis max-w-full line-clamp-1'],
    fallback: ['text-text-tertiary font-mono text-xs opacity-70']
  },
  variants: {
    align: {
      left: {
        container: 'justify-start text-left',
        content: 'justify-start'
      },
      center: {
        container: 'justify-center text-center',
        content: 'justify-center'
      },
      right: {
        container: 'justify-end text-right',
        content: 'justify-end'
      }
    },
    wrap: {
      true: {
        text: 'whitespace-normal break-words line-clamp-none'
      },
      false: {
        text: 'whitespace-nowrap overflow-hidden text-ellipsis'
      }
    },
    truncate: {
      true: {
        text: 'truncate max-w-full'
      },
      false: {
        text: 'break-words'
      }
    },
    interactive: {
      true: {
        container: [
          'cursor-pointer rounded-modify',
          // The transition list that covers this lift lives in the slot base
          // above (`transition-[color,background-color,translate]`) — this
          // compound does not need to restate it.
          'hover:bg-surface-hover hover:-translate-y-0.5',
          'active:translate-y-0 active:bg-surface-active',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary'
        ]
      },
      false: {
        container: 'cursor-default'
      }
    },
    size: {
      xs: {
        container: 'py-0.5 text-xs',
        text: 'text-xs'
      },
      sm: {
        container: 'py-1.5 text-xs',
        text: 'text-xs'
      },
      md: {
        container: 'py-1 text-sm',
        text: 'text-sm'
      },
      lg: {
        container: 'py-2 text-base',
        text: 'text-base'
      }
    }
  },
  // The interactive cell paints: hover ground, pressed ground, focus ring, and
  // a lift that shows all three. It therefore takes the cell's inset back as a
  // bleed/padding pair — see the note at the top of this file. `xs` has no
  // counterpart among the table sizes (no table renders at `xs`), so it takes
  // the smallest step; the pair cancels regardless, so a mismatch can only
  // paint a narrower ground, never move the text.
  compoundVariants: [
    {
      interactive: true,
      size: 'xs',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.sm }
    },
    {
      interactive: true,
      size: 'sm',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.sm }
    },
    {
      interactive: true,
      size: 'md',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.md }
    },
    {
      interactive: true,
      size: 'lg',
      class: { container: TABLE_DIMENSIONS.bleed.cellX.lg }
    }
  ],
  defaultVariants: {
    align: 'left',
    wrap: false,
    truncate: true,
    interactive: false,
    size: 'md'
  }
});

export type CustomCellVariantProps = VariantProps<typeof customCellVariants>;
// Type exports
export type TextCellVariantProps = VariantProps<typeof textCellVariants>;
export type NumberCellVariantProps = VariantProps<typeof numberCellVariants>;
export type DateCellVariantProps = VariantProps<typeof dateCellVariants>;
export type StatusCellVariantProps = VariantProps<typeof statusCellVariants>;
export type UserCellVariantProps = VariantProps<typeof userCellVariants>;
export type ActionCellVariantProps = VariantProps<typeof actionCellVariants>;
export type LinkCellVariantProps = VariantProps<typeof linkCellVariants>;
export type ProgressCellVariantProps = VariantProps<typeof progressCellVariants>;
