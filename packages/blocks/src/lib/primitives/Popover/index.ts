import type { Snippet } from 'svelte';
import type { HTMLAttributes } from 'svelte/elements';
import type { Placement } from '#lib/utils/floating.js';
import type { PopoverVariants } from './popover.variants';

/**
 * @summary A floating panel that hangs off a trigger and closes when you look away.
 * @description Any content, anchored to its trigger element. The panel sits in the top layer of
 * the browser, so `overflow: hidden` around it does not cut it off, flips and shifts to stay on
 * screen, and closes on Escape or a click outside. Inside a sentence it needs `inline`. For a list
 * of actions use `Menu`, for a line of text `Tooltip`.
 * @tag overlay
 * @synonym popper
 * @synonym toggle tip
 * @related Tooltip
 * @related Menu
 *
 * @example
 * ```svelte
 * <Popover placement="bottom-start">
 *   {#snippet trigger()}
 *     <Button>Open</Button>
 *   {/snippet}
 *   {#snippet children()}
 *     <div class="p-3">Popover content</div>
 *   {/snippet}
 * </Popover>
 * ```
 *
 * @example
 * ```svelte
 * <Popover placement="top" bind:open={showInfo}>
 *   {#snippet trigger()}
 *     <Button variant="ghost" size="sm">More info</Button>
 *   {/snippet}
 *   {#snippet children()}
 *     <div class="max-w-xs p-4">
 *       <h4 class="font-semibold">Details</h4>
 *       <p class="text-text-secondary text-sm">Additional context shown in a floating panel.</p>
 *     </div>
 *   {/snippet}
 * </Popover>
 * ```
 */
export interface PopoverProps
  extends PopoverVariants,
    Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  // ── Content ──────────────────────────────────────────
  /** Popover body rendered inside the floating panel. */
  children: Snippet;
  /** Trigger element that anchors and toggles the popover. Receives click/keyboard handlers when `autoTrigger` is true. */
  trigger?: Snippet;
  /**
   * External trigger element ref. Use instead of the `trigger` snippet when the
   * trigger lives outside the Popover tree. The panel is named by it, unless you
   * give the Popover an `aria-label`, and gets an `id` for that if it has
   * none. Supports `bind:triggerElement`.
   */
  triggerElement?: HTMLElement;

  // ── Positioning ──────────────────────────────────────
  /**
   * Where the popover appears relative to the trigger. All standard
   * `Placement` values (side plus optional `-start`/`-end` alignment) are
   * supported.
   * @default 'bottom-start'
   * @summary Which side of the trigger the popover opens on, and how it aligns there.
   */
  placement?: Placement;
  /** Gap in px between the trigger edge and the popover. */
  offsetDistance?: number;
  /**
   * Minimum px padding the popover keeps from the edge it shifts against to stay
   * visible: the viewport, or the scroll box that clips an in-flow popover.
   */
  shiftPadding?: number;
  /**
   * Match the popover width to the trigger width. Useful for
   * select/autocomplete patterns where the floating panel should align with
   * the input.
   * @summary Match the panel width to the trigger, as select and autocomplete patterns want.
   */
  syncWidth?: boolean;
  /** Match the popover's *minimum* width to the trigger width while still letting content grow the panel beyond it. Useful for menu-style overlays where items longer than the trigger should not get truncated. Ignored when `syncWidth` is true (hard width wins). */
  syncMinWidth?: boolean;

  /**
   * Render the floating panel into the browser's top layer via the native
   * `popover` attribute, so it cannot be clipped by `overflow: auto` ancestors.
   * Set to `false` when the popover is itself embedded inside another floating
   * surface (Dialog, Drawer, another Popover) — nested top-layer rendering
   * stacks unpredictably across browsers and stealing focus from the parent
   * surface is usually unwanted. In-flow mode positions the panel absolutely
   * relative to the trigger's offset parent; a scroll box that holds the offset
   * parent clips it, so the panel flips, shifts and caps its height to stay
   * inside that box.
   * @default true
   */
  usePortal?: boolean;

  // ── State ────────────────────────────────────────────
  /** Controlled open state. Supports `bind:open`. */
  open?: boolean;
  /** When true (default), the trigger wrapper handles click and keyboard to toggle the popover. Set to `false` to manage `open` yourself. */
  autoTrigger?: boolean;

  /**
   * Render in a way that is legal inside **phrasing content** — a paragraph or a
   * heading. Set this when the trigger sits in flowing text, as a citation chip
   * does inside a markdown paragraph.
   *
   * A `<label>` is phrasing content too, but think twice there: after mount the
   * panel is a DOM descendant of the label, so a click on non-interactive panel
   * content forwards activation to the labelled control. Top-layer promotion
   * changes where the panel *paints*, not where it sits in the tree.
   *
   * Two things change. The trigger wrapper becomes a `<span>` instead of a
   * `<div>`, and the panel is not rendered on the server at all — it appears
   * after mount. Both are needed together: a `<div>` start tag closes an open
   * `<p>` regardless of how deeply it is nested, so wrapping the trigger alone
   * leaves the panel to break the paragraph instead.
   *
   * Withholding the panel costs nothing the server render was providing: it is
   * hidden and `inert` until opened, and opening requires the client anyway.
   *
   * Without it, an SSR'd page with a popover in a paragraph emits invalid HTML.
   * The parser repairs it by closing the `<p>` early, which makes the server DOM
   * differ from the component tree — Svelte logs `node_invalid_placement_ssr`
   * and then `hydration_mismatch`, and the layout visibly shifts on hydration.
   *
   * **Cost:** the panel is absent from the prerendered HTML, so a non-rendering
   * crawler never sees its content and the first paint has nothing to show if
   * the popover is meant to open immediately. Leave it off for popovers in
   * block context, where the default markup is already valid.
   *
   * @default false
   * @summary Renders legally inside a paragraph — for triggers that sit in flowing text.
   */
  inline?: boolean;

  // ── Motion ───────────────────────────────────────────
  /**
   * Override the enter/exit fade duration in ms. Defaults to the shared token
   * `--blocks-popover-duration` (150ms; collapses to 1ms under
   * `prefers-reduced-motion`).
   */
  transitionDuration?: number;
  /**
   * Override the enter/exit easing as a CSS `<easing-function>` (e.g.
   * `'linear'`, `'ease-out'`, `'cubic-bezier(0.4,0,0.2,1)'`). Defaults to the
   * token `--blocks-popover-easing`. A CSS string, not a JS easing fn, because
   * the popover motion is a pure CSS transition.
   */
  transitionEasing?: string;

  // ── Dismiss behavior ─────────────────────────────────
  /**
   * Whether the popover closes on Escape key. Default `true`.
   * Set to `false` for cases where Escape should be intercepted by an
   * inner widget (e.g. an editable cell that wants to revert on Escape).
   *
   * Inside an open modal dialog (a `Dialog`, a `Drawer`, or a `<dialog>` of
   * your own opened with `showModal()`), an open popover is a layer of the
   * overlay stack above it: Escape closes the popover first wherever focus
   * sits in the dialog, the next one the dialog, and `overlayStack.closeAll()`
   * closes it before the dialog. With `false` there, the popover holds Escape —
   * neither it nor the dialog closes until it is closed some other way.
   */
  closeOnEscape?: boolean;
  /**
   * Whether the popover closes on outside click / pointer interaction.
   * Default `true`. Set to `false` to pin the popover open until the
   * consumer explicitly toggles `open`.
   */
  closeOnClickOutside?: boolean;

  // ── Callbacks ────────────────────────────────────────
  /** Fires when the popover opens or closes from user interaction (click, escape, click-outside). Receives the new open state. */
  onOpenChange?: (open: boolean) => void;
  /**
   * Fires after an outside click closes the popover. Use for analytics
   * or to clear ephemeral state on dismiss. Does NOT control whether the
   * popover closes — that is governed by `closeOnClickOutside`. Focus stays
   * on the control that was clicked. A click on something that takes none
   * gives it back to the trigger, unless `closeOnEscape` or `autoTrigger` is
   * `false`.
   */
  onClickOutside?: () => void;
  /**
   * Fires after Escape closes the popover. Use for analytics or to clear
   * ephemeral state on dismiss. Does NOT control whether the popover
   * closes — that is governed by `closeOnEscape`. Focus goes back to the
   * trigger.
   */
  onEscape?: () => void;

  // ── Styling ──────────────────────────────────────────
  /** Extra classes merged onto the floating panel element. */
  class?: string;
  /** Strip all default tv() classes (including the enter/exit motion). Combine with `class` or `slotClasses` for full custom styling; the panel always carries `data-state="open" | "closed"`, so custom motion can rebuild on that hook (see `popoverMotion` in popover.variants.ts for the reference implementation). */
  unstyled?: boolean;
  /** Per-slot class overrides. Available slots: `base` (the floating panel). */
  slotClasses?: Partial<Record<'base', string>>;
  /**
   * Apply a named preset registered via `<BlocksProvider presets={{ Popover: {...} }}>`.
   * Prefer this over `class` overrides when the requested look falls outside the
   * semantic intent palette — presets keep hover/active/dark-mode logic coherent
   * and make the custom look reusable across the project.
   */
  preset?: string;
}

export { default as Popover } from './Popover.svelte';
export { type PopoverVariants, popoverMotion, popoverVariants } from './popover.variants';
