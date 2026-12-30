import {
  FIELD_DISABLED_FRAME,
  FIELD_LABEL,
  FIELD_LABEL_DISABLED,
  FIELD_MESSAGE_TONES,
  FIELD_NATIVE_DISABLED,
  FIELD_NATIVE_READONLY,
  FIELD_OUTLINED_SURFACE,
  FIELD_REQUIRED_MARK,
  FIELD_SURFACE,
  FIELD_TRANSITION,
  fieldErrorFrame,
  fieldFilledSurface,
  fieldFocusRing,
  fieldGhostSurface,
  fieldIntentFrames
} from '#lib/internal/field-chrome.js';
import { type SlotNames, tv, type VariantProps } from '#lib/utils/variants.js';

// Each cell is directly focusable, so the ring lives on the cell itself.
const focus = 'focus-visible';
const intents = fieldIntentFrames(focus);

export const pinInputVariants = tv({
  slots: {
    root: ['flex flex-col gap-1.5'],
    label: [FIELD_LABEL],
    requiredMark: [],
    group: ['flex items-center'],
    cell: [
      // Height only: six cells of 44px side by side do not fit a 320px screen. `min-w-0` lets
      // them share a row that is narrower than they are.
      'box-border min-w-0 blocks-touch-height text-center font-medium tabular-nums caret-primary',
      FIELD_SURFACE,
      FIELD_TRANSITION,
      // `focus-visible:z-10` lifts the focused cell's ring above its neighbours.
      `focus-visible:outline-none ${fieldFocusRing(focus)} focus-visible:z-10`,
      'hover:border-border-default',
      FIELD_NATIVE_DISABLED,
      FIELD_NATIVE_READONLY
    ],
    separator: ['text-text-tertiary select-none'],
    message: ['text-xs']
  },
  variants: {
    // 3-tier semantic radius. Default `modify` (soft) — pin cells read as fields.
    // Inherited from a wrapping <Toolbar tier="commit"> via TierContext.
    tier: {
      modify: { cell: 'rounded-modify' },
      commit: { cell: 'rounded-commit' }
    },
    // Three of the family's four surfaces, taken one by one rather than off
    // `fieldSurfaceVariants()`: that record also holds `bare`, which this
    // component has no value for, and a record is retained whole.
    variant: {
      outlined: { cell: FIELD_OUTLINED_SURFACE },
      filled: { cell: fieldFilledSurface(focus) },
      ghost: { cell: fieldGhostSurface(focus) }
    },
    size: {
      sm: {
        // `pointer-coarse:text-base` floors the font to 16px on touch-primary
        // devices — below 16px iOS Safari auto-zooms the field on focus.
        cell: 'h-9 w-9 text-sm pointer-coarse:text-base',
        group: 'gap-1.5',
        separator: 'mx-0.5 text-sm'
      },
      md: {
        cell: 'h-11 w-11 text-lg',
        group: 'gap-2',
        separator: 'mx-1 text-lg'
      },
      lg: {
        cell: 'h-14 w-14 text-2xl',
        group: 'gap-2.5',
        separator: 'mx-1.5 text-2xl'
      }
    },
    intent: {
      default: {},
      success: { cell: intents.success },
      warning: { cell: intents.warning },
      danger: { cell: intents.danger }
    },
    disabled: {
      true: {
        cell: FIELD_DISABLED_FRAME,
        label: FIELD_LABEL_DISABLED
      }
    },
    readonly: {
      true: { cell: 'bg-surface-subtle cursor-default' }
    },
    // Declared BEFORE `error` so the error tone wins the message-color bucket
    // in every call shape — `{ error: true }` alone must read red.
    messageType: {
      error: { message: FIELD_MESSAGE_TONES.error },
      helper: { message: FIELD_MESSAGE_TONES.helper }
    },
    // The error FRAME is not declared here — it lives in the compound stage
    // below, where it beats `intent` by construction. See the precedence note
    // on the first compound entry.
    error: {
      true: {
        message: FIELD_MESSAGE_TONES.error
      }
    },
    required: {
      true: { requiredMark: FIELD_REQUIRED_MARK }
    }
  },
  compoundVariants: [
    // ── Validation precedence: `error` beats `intent`, explicitly ────────────
    // Both axes paint the SAME three buckets (border-color plus the focused
    // border/ring tint), so exactly one of them can win. Emitting the error
    // frame here rather than on the `error` axis makes that rule structural:
    // compounds always fold after every axis, so `error: true` overrides
    // whatever `intent` painted regardless of how the axes are ordered above
    // (it used to hinge purely on `error` being DECLARED after `intent`).
    {
      error: true,
      class: { cell: fieldErrorFrame(focus) }
    },
    // Ghost keeps a transparent border at rest — even under an intent. The error
    // state drops this so validation feedback (border-danger) stays visible.
    {
      variant: 'ghost',
      error: false,
      class: { cell: 'border-transparent' }
    }
  ],
  defaultVariants: {
    tier: 'modify',
    variant: 'outlined',
    size: 'md',
    intent: 'default',
    disabled: false,
    readonly: false,
    error: false,
    required: false,
    messageType: 'helper'
  }
});

export type PinInputVariants = VariantProps<typeof pinInputVariants>;
/** The slot names `slotClasses` accepts. */
export type PinInputSlots = SlotNames<typeof pinInputVariants>;
