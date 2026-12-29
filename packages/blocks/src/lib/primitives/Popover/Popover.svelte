<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { asksToClose } from '#lib/internal/composition.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import {
    floatingPanelHidden,
    maxTransitionDurationMs,
    useFloatingPanel
  } from '#lib/utils/index.js';
  import { enclosingReturnPath, setFocusReturnPath } from '#lib/utils/overlay.js';
  import { overlayStack } from '#lib/utils/overlay-stack.svelte.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { PopoverProps } from './index';
  import { idOf, popoverTriggerId } from './popover.ids';
  import { popoverVariants } from './popover.variants';

  const theme = useThemeProps('Popover', () => preset);

  let {
    preset,
    children,
    trigger,
    triggerElement = $bindable(),

    placement = 'bottom-start',
    // 4 is a real 4 since #197. Before that fix the panel was measured mid-enter,
    // while `popoverMotion` still had it at `scale(0.98)`, and the resulting
    // origin error pulled it a further 1% of its own height towards the trigger —
    // which is what "sits about two pixels too close" was. Raising the default
    // was considered and dropped: it would have compensated a measurement bug
    // with a design value. Menu overrides this per tier (8 / 4).
    offsetDistance = 4,
    shiftPadding = 8,
    syncWidth = false,
    syncMinWidth = false,
    usePortal = true,

    open = $bindable(false),
    autoTrigger = true,
    inline = false,
    size = theme.size ?? 'md',

    transitionDuration,
    transitionEasing,

    onOpenChange,
    onClickOutside: onClickOutsideProp,
    onEscape: onEscapeProp,

    closeOnEscape = true,
    closeOnClickOutside = true,

    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    style = '',

    role = 'dialog',
    'aria-modal': ariaModal,
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    id,
    // Pulled out of restProps so the panel's own Escape handler composes with
    // it instead of replacing it (see docs/COMPONENT-API-CONVENTIONS.md).
    onkeydown: onkeydownProp,

    ...restProps
  }: PopoverProps = $props();

  const propsId = $props.id();
  const overlayId = `popover-${propsId}`;
  let stacked = $state(false);

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Popover',
      preset,
      { size },
      slotClassesProp,
      popoverVariants.config
    )
  );

  // Per-instance motion overrides. Set the shared popover CSS variables inline
  // only when a prop is provided, so the unset default keeps inheriting the
  // reduced-motion-aware token (mirrors Tooltip's transitionDuration path).
  const popoverDurationInline = $derived(
    transitionDuration != null ? `${transitionDuration}ms` : undefined
  );

  let internalTriggerElement = $state<HTMLElement | null>(null);
  let popoverElement = $state<HTMLElement | null>(null);

  // `inline` mode keeps the panel out of the server render entirely — a `<div>`
  // start tag closes an open `<p>`, and the panel is a `<div>` whose children are
  // the consumer's, so no wrapper element can make it phrasing-safe.
  //
  // This is NOT a hydration hazard, it is the cure for one: the flag starts false
  // on the client too, so the first client render matches the server output, and
  // the panel is appended only afterwards. `onMount` (rather than an `$effect`
  // assigning state) is what pins that ordering — it is the one hook that means
  // "after the first client render, and never on the server", which is exactly
  // the condition being expressed.
  let hydrated = $state(false);
  onMount(() => {
    hydrated = true;
  });
  const panelRendered = $derived(!inline || hydrated);

  const effectiveTriggerElement = $derived(triggerElement || internalTriggerElement);

  // ── Exit-motion lag ────────────────────────────────────────
  //
  // Without a lag, closing tears three things down in one flush: `open` flips,
  // the children block unmounts, and `useFloatingPanel` hides the panel. The
  // CSS exit transition (see `popoverMotion` in popover.variants.ts) keeps the
  // *panel element* painted via `allow-discrete`, but the children must
  // outlive `open` or the panel fades out empty. `exitLagMs` lags the teardown
  // by the panel's actual computed transition duration — read from the live
  // style so per-instance props, theme token overrides, and reduced motion all
  // shorten it automatically. A zero duration (jsdom/node tests, browsers
  // without the CSS, `unstyled` without rebuilt motion) is no lag: all three
  // go in the flush that closes.
  //
  // The lag is a derived of `open`, so the `{#if panelVisible}` below reads it
  // in the same flush that renders `open === false`. Set from an effect, it
  // would land after that block has already unmounted the children under
  // experimental.async, and mount them again for the fade (SVELTE5-PATTERNS.md
  // § Do not rely on effect order within one flush). `openSeen` is a latch,
  // set once an open has rendered and cleared by a close, when its lag ends or
  // at once if it has none: a popover closed at mount, or opened and closed
  // again before a flush, has nothing on screen to fade.
  const EXIT_MOTION_BUFFER_MS = 50;
  let openSeen = $state(false);
  $effect(() => {
    if (open) openSeen = true;
  });
  const exitLagMs = $derived(
    !open && openSeen ? maxTransitionDurationMs(untrack(() => popoverElement)) : 0
  );
  $effect(() => {
    if (exitLagMs <= 0) {
      if (!open) openSeen = false;
      return;
    }
    const timer = setTimeout(() => {
      openSeen = false;
    }, exitLagMs + EXIT_MOTION_BUFFER_MS);
    return () => clearTimeout(timer);
  });

  // During the lag the panel is still fading: keep children mounted and (in
  // the in-place modes) keep `display` un-hidden. `useFloatingPanel` stays on
  // the raw `open` on purpose — `hidePopover()` fires immediately and the
  // discrete transition carries the visual exit, so a re-open during the fade
  // reverses smoothly instead of waiting out the lag.
  const panelVisible = $derived(open || exitLagMs > 0);

  // ── Floating UI positioning + native show/hide ─────────────
  //
  // Delegated to the shared `useFloatingPanel` helper — the same positioning
  // codepath Select/Combobox use — so the iOS/visualViewport handling and the
  // keyboard-aware height cap (`--blocks-overlay-available-height`, consumed by
  // popoverVariants/menuVariants) land here too instead of being a second,
  // drifting copy. The helper drives `showPopover()`/`hidePopover()` purely from
  // `open` and reports the effective render mode (`panel.topLayer` /
  // `panel.strategy`), read below by `popoverMode` (so a panel that leaves the
  // top layer inside a modal dialog switches to manual dismiss) and by the panel
  // markup. The `popover="auto"`/`"manual"` dismiss wiring stays independent of
  // show/hide.
  const panel = useFloatingPanel({
    reference: () => effectiveTriggerElement,
    floating: () => popoverElement,
    open: () => open,
    portal: () => usePortal,
    placement: () => placement,
    offsetDistance: () => offsetDistance,
    shiftPadding: () => shiftPadding,
    syncWidth: () => syncWidth,
    syncMinWidth: () => syncMinWidth
  });

  // Forward aria-expanded / aria-haspopup to the first interactive descendant
  // of the trigger wrapper. Without this, the wrapper div itself would need
  // those attributes — but axe flags `aria-expanded` on an element with no
  // interactive role as `aria-allowed-attr`. Consumers are expected to pass
  // an interactive trigger (Button, <a href>, native <button>). If not, the
  // attributes simply aren't set — a non-interactive trigger isn't WAI-ARIA
  // compliant anyway.
  //
  // Cleanup removes the attributes when the effect re-runs or the component
  // unmounts, so a swapped-out trigger doesn't keep stale aria-expanded.
  $effect(() => {
    const wrapper = internalTriggerElement;
    if (!wrapper || !autoTrigger) return;

    const interactive = wrapper.querySelector<HTMLElement>('button, a[href], [role="button"]');
    if (!interactive) return;

    interactive.setAttribute('aria-expanded', String(open));
    interactive.setAttribute('aria-haspopup', 'dialog');
    return () => {
      interactive.removeAttribute('aria-expanded');
      interactive.removeAttribute('aria-haspopup');
    };
  });

  // ── Accessible name ────────────────────────────────────────
  //
  // A dialog needs a name, and `dialog` is a role this component sets by
  // itself. So unless the consumer names the panel, it reads as its trigger
  // does. For the snippet that is the wrapper, whose content is the trigger
  // whatever it is made of; an external trigger is the control itself, which
  // gets an id if it has none. Any other role is the consumer's, and so is its
  // name.
  const triggerId = $derived(popoverTriggerId(id ?? overlayId));
  const readsAsTrigger = $derived(role === 'dialog' && !ariaLabel && ariaLabelledby == null);
  let externalTriggerId = $state<string>();
  $effect(() => {
    externalTriggerId = readsAsTrigger && triggerElement ? idOf(triggerElement) : undefined;
  });
  const nameId = $derived(
    readsAsTrigger ? (externalTriggerId ?? (trigger ? triggerId : undefined)) : ariaLabelledby
  );

  const popoverClasses = $derived(
    unstyled
      ? resolveClassChain(slotClasses?.base, className)
      : popoverVariants({ size, class: [slotClasses?.base, className] })
  );

  // ── Dismiss mode ──────────────────────────────────────────
  //
  // When both close conditions are at their default (true), we use the
  // native `popover="auto"` behavior — the browser handles Escape and
  // light dismiss for free, including stacking (one auto-popover at a
  // time) and inert handling. The toggle event tells us which path the
  // dismiss came from so we can fire the right callback.
  //
  // When either condition is `false` we switch to `popover="manual"` and
  // wire up our own listeners for the dismiss paths that remain enabled.
  // Manual mode disables the browser's automatic dismiss entirely, which
  // is the only way to veto Escape or outside-click selectively — the
  // `beforetoggle` event is intentionally not cancelable when closing.
  //
  // `autoTrigger=false` (external trigger) ALSO forces manual mode. Native
  // `popover="auto"` light-dismiss treats the external trigger as "outside"
  // (the browser only exempts a real `popovertarget` invoker, which we do
  // not wire through Floating UI). So a tap on an open external trigger
  // light-dismisses the popover on `pointerdown`, then the consumer's own
  // `onclick` toggle re-opens it — the close-then-reopen flicker seen on
  // mobile. Manual mode's outside-pointerdown handler instead excludes the
  // trigger via `contains`, so the consumer's toggle is the single source
  // of truth. Deterministic across browsers; no reliance on light-dismiss
  // timing. Consumers with an external CLICK trigger (Menu, DatePicker)
  // get a clean toggle; hover-driven external triggers (Calendar event
  // popovers) are unaffected since they never relied on light-dismiss.
  // A panel that is NOT top-layer-promoted (nested in a modal dialog → Codeberg
  // #23) emits no native `toggle` events, so `auto` mode's browser-driven
  // Escape / light-dismiss never fires. Force `manual` there so the explicit
  // Escape / outside-pointerdown listeners below own the dismiss instead.
  const popoverMode = $derived<'auto' | 'manual'>(
    panel.topLayer && autoTrigger && closeOnEscape && closeOnClickOutside ? 'auto' : 'manual'
  );

  // ── Native popover state sync (popover="auto" mode only) ──

  // Track if the dismiss was caused by clicking the trigger (pointerdown → light dismiss).
  // This prevents the click handler from re-opening the popover after light dismiss closed it.
  let dismissedByTrigger = false;

  // The Escape the user's latest key or press was, if it was one. The browser
  // hides an `auto` popover as the default action of that keydown, so the
  // hide's `beforetoggle` can ask it whether something else took the key
  // (`defaultPrevented`), and an Escape that closed a layer above this one is
  // forgotten with the next key or press.
  let latestEscape: KeyboardEvent | null = null;

  $effect(() => {
    if (!open || popoverMode !== 'auto') return;
    const trackKey = (e: KeyboardEvent) => {
      latestEscape = e.key === 'Escape' ? e : null;
    };
    const trackPress = () => {
      latestEscape = null;
    };
    document.addEventListener('keydown', trackKey, true);
    document.addEventListener('pointerdown', trackPress, true);
    return () => {
      document.removeEventListener('keydown', trackKey, true);
      document.removeEventListener('pointerdown', trackPress, true);
      latestEscape = null;
    };
  });

  // Listen for native popover toggle events (light dismiss, Escape, programmatic).
  // Only relevant in `auto` mode — in manual mode the browser doesn't fire
  // toggle events for outside clicks or Escape, so the dismiss callbacks
  // come from our own listeners below.
  //
  // A close is a dismiss only if this listener saw it begin: `beforetoggle`
  // records its cause and the `toggle` consumes it. The cause is read at the
  // hide itself because the `toggle` task runs after the gesture's `click`,
  // which has consumed `dismissedByTrigger` by then, and after a click outside
  // may have removed the anchor too. Not a dismiss: the hide `useFloatingPanel`
  // makes when the anchor is gone (the panel stays open, hidden, and shows
  // again when an anchor returns, as in manual mode), and a close that began
  // before this listener existed, while the panel was manual. A press on the
  // trigger reports no click outside.
  //
  // Escape gives focus back to the trigger. Any other dismiss leaves it where
  // the user has put it, and only picks it up where the dismiss would lose it:
  // in the panel that is going away, or on `<body>` after a press on something
  // that takes no focus. That one must not scroll, the user is looking at the
  // place they pressed.
  $effect(() => {
    if (!popoverElement || popoverMode !== 'auto') return;
    const el = popoverElement;
    let pendingClose: { withoutAnchor: boolean; byTrigger: boolean; byEscape: boolean } | null =
      null;
    function handleBeforeToggle(e: Event) {
      if ((e as ToggleEvent).newState !== 'closed') return;
      pendingClose = {
        withoutAnchor: !effectiveTriggerElement,
        byTrigger: dismissedByTrigger,
        byEscape: !!latestEscape && !latestEscape.defaultPrevented
      };
    }
    function handleToggle(e: Event) {
      const cause = pendingClose;
      pendingClose = null;
      if ((e as ToggleEvent).newState !== 'closed' || !open || !cause || cause.withoutAnchor) {
        return;
      }

      open = false;
      onOpenChange?.(false);

      if (cause.byEscape) {
        onEscapeProp?.();
        focusTrigger();
        return;
      }
      if (!cause.byTrigger) onClickOutsideProp?.();
      const active = document.activeElement;
      if (!active || active === document.body || el.contains(active)) {
        focusTrigger({ preventScroll: true });
      }
    }
    el.addEventListener('beforetoggle', handleBeforeToggle);
    el.addEventListener('toggle', handleToggle);
    return () => {
      el.removeEventListener('beforetoggle', handleBeforeToggle);
      el.removeEventListener('toggle', handleToggle);
    };
  });

  // ── Manual-mode dismiss listeners ─────────────────────────
  //
  // In manual mode the browser does not auto-dismiss the popover, so we
  // implement the dismiss paths that remain enabled. Each listener is
  // gated by both `open` and the relevant `closeOn*` prop so the right
  // set of behaviors stays active when only one of the two is disabled.

  // Escape is taken in two places. The panel and the trigger wrapper claim it
  // at element level (`handleEscapeKeydown`, wired in the markup): inside a
  // modal Dialog or Drawer — one of the cases that put the Popover in manual
  // mode — the surface acts on Escape from its own `<dialog>` element, an
  // ancestor of both, and has to find it consumed or it closes in the
  // Popover's place. The document listener below takes an Escape that starts
  // anywhere else. It runs after the element-level handlers in the bubble
  // phase, so once one of them has closed the Popover it finds
  // `defaultPrevented` set and `open` false.
  function dismissOnEscape(e: KeyboardEvent) {
    if (!asksToClose(e)) return;
    // Re-check `open` (like the auto-mode toggle handler does): the
    // listener teardown is deferred to the next effect flush, so a
    // consumer handler earlier in this same dispatch may already have
    // closed via `bind:open` — without this guard we'd report a second,
    // transition-less onOpenChange(false) + onEscape and steal focus.
    if (!open) return;
    // Registered in the overlay stack (below), only the top layer acts: a
    // Popover or a surface opened from inside this one takes the key first.
    if (stacked && !overlayStack.isTop(overlayId)) return;
    e.preventDefault();
    // With `closeOnEscape` off this is reached only from the document
    // listener, which runs for such a Popover only while it is a layer in the
    // stack. It holds the key and closes nothing: left unclaimed, the key
    // would reach the browser's close watcher, which closes the modal dialog
    // underneath whatever that dialog's own `closeOnEscape` says.
    if (!closeOnEscape) return;
    open = false;
    onOpenChange?.(false);
    onEscapeProp?.();
    focusTrigger();
  }

  function handleEscapeKeydown(e: KeyboardEvent) {
    if (popoverMode !== 'manual' || !closeOnEscape) return;
    dismissOnEscape(e);
  }

  $effect(() => {
    if (!open || popoverMode !== 'manual' || !(closeOnEscape || stacked)) return;
    // Bubble phase intentionally — inner widgets (e.g. an editable input
    // inside the popover) get the first chance to handle Escape via
    // `e.preventDefault()` or `e.stopPropagation()`. Capture phase would
    // close the popover before the inner widget could react. The
    // `defaultPrevented` guard then honors inner widgets that
    // intentionally consume Escape.
    document.addEventListener('keydown', dismissOnEscape);
    return () => document.removeEventListener('keydown', dismissOnEscape);
  });

  // Anchored in an open modal dialog, the Popover is one more layer above the
  // surface: it registers in the overlay stack, so the surface leaves an
  // Escape to it from anywhere in its content (focus need not be on the
  // trigger or in the panel) and `overlayStack.closeAll()` closes it first.
  // Only there: a guided tour derives its paused state from the top of the
  // stack, and a Popover open anywhere else must not pause it. `:modal` is
  // read once per open, so the dialog's own `close` ends the registration
  // too — a consumer's `<dialog>` can close and leave this Popover mounted.
  // `inModalDialog` stays true after that close, and through a `showModal()`
  // that reopens the dialog, so the Escape paths ask `stacked`: whether the
  // entry is in the stack now.
  $effect(() => {
    if (!panel.inModalDialog) return;
    const dialog = untrack(() => effectiveTriggerElement)?.closest('dialog');
    const removeEntry = overlayStack.register(overlayId, () => {
      if (!open) return;
      open = false;
      onOpenChange?.(false);
    });
    stacked = true;
    const unregister = () => {
      stacked = false;
      removeEntry();
    };
    dialog?.addEventListener('close', unregister);
    return () => {
      dialog?.removeEventListener('close', unregister);
      unregister();
    };
  });

  $effect(() => {
    if (!open || popoverMode !== 'manual' || !closeOnClickOutside) return;
    // Capture phase here is correct — pointerdown fires before click, and
    // we need to know whether the target is inside the popover or trigger
    // before any inner click handler runs. The `contains` checks correctly
    // exclude descendants even when the popover is in the top layer
    // (top-layer rendering changes paint, not DOM containment).
    function handlePointerDown(e: PointerEvent) {
      const target = e.target as Node | null;
      if (!target) return;
      if (popoverElement?.contains(target)) return;
      if (effectiveTriggerElement?.contains(target)) return;
      // Same deferred-teardown re-check as dismissOnEscape above: a consumer
      // capture-phase pointerdown handler may have closed via `bind:open`
      // within this dispatch — don't report a second close.
      if (!open) return;
      open = false;
      onOpenChange?.(false);
      onClickOutsideProp?.();
    }
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  });

  // ── Mode change while open ─────────────────────────────────
  //
  // Writing `popover="manual"` over `"auto"` (or back) on a showing panel makes
  // the browser hide it: the attribute-change steps run the hide-popover
  // algorithm, and a panel that was shown as `auto` hands focus back to the
  // element focused before it opened. `open` is unchanged, so the panel is
  // shown again under the new value and focus put back where it was. The
  // re-show runs in the same flush as the template's attribute write, so no
  // frame paints the hidden panel, and the browser folds the hide's queued
  // `toggle` and the show's into one `open → open`, which the toggle handler
  // does not read as a dismiss. What the write changes is read before it, in
  // the `$effect.pre`: whether the panel was showing, where focus was, and
  // which transitions were already running. A panel without an anchor is not
  // shown again, as `useFloatingPanel` keeps it hidden, also when the anchor
  // goes in the same flush as the write: the `$effect.pre` still sees that
  // panel showing.
  //
  // The show puts the panel last in the top layer, above every popover opened
  // from inside it (a listbox, a tooltip, a nested manual Popover), so those
  // are shown again after it. Other top-layer elements stay under it: a modal
  // `<dialog>` opened from inside the panel (`close()` + `showModal()` would
  // fire `close`; only the paint is wrong, the modal keeps the panel inert),
  // and top-layer elements outside the panel shown after it, such as a Guide
  // step. A nested `auto` Popover is lost on auto → manual: the write itself
  // closes it, and it reports a click outside. The control focus is put back
  // on has seen a blur and now sees a focus. A change to `null` renders the
  // panel in place, and focus is put back there too.
  const popoverAttribute = $derived(panel.topLayer ? popoverMode : null);
  let prevPopoverAttribute = untrack(() => popoverAttribute);
  let beforeAttributeChange: { focused: HTMLElement | null; running: Set<Animation> } | null = null;
  $effect.pre(() => {
    if (popoverAttribute === prevPopoverAttribute) return;
    const el = untrack(() => popoverElement);
    if (!el?.matches(':popover-open')) {
      beforeAttributeChange = null;
      return;
    }
    const active = document.activeElement;
    beforeAttributeChange = {
      focused: active instanceof HTMLElement && el.contains(active) ? active : null,
      // jsdom has no `getAnimations`, and a Popover stub that keeps the panel
      // showing through the write (this repo's does) gets here.
      running: new Set(el.getAnimations?.() ?? [])
    };
  });
  $effect(() => {
    if (popoverAttribute === prevPopoverAttribute) return;
    prevPopoverAttribute = popoverAttribute;
    const before = beforeAttributeChange;
    beforeAttributeChange = null;
    if (!before || !open || !popoverElement) return;
    const refocus = () => {
      if (before.focused && document.activeElement !== before.focused)
        before.focused.focus({ preventScroll: true });
    };
    if (popoverAttribute === null) {
      refocus();
      return;
    }
    if (popoverElement.matches(':popover-open') || !effectiveTriggerElement) return;
    const inner = [...popoverElement.querySelectorAll<HTMLElement>(':popover-open')];
    try {
      popoverElement.showPopover();
      for (const popover of inner) {
        popover.hidePopover();
        popover.showPopover();
      }
    } catch (err) {
      console.warn('[Popover] showPopover after a mode change failed', err);
      return;
    }
    refocus();
    // Firefox has already computed the hidden panel at this point (the focus
    // hand-back forces a style update), so the show replays the enter
    // transition from its `@starting-style` and the panel blinks to
    // transparent. Finishing what the show started paints the shown state; an
    // enter transition that was already running keeps running.
    for (const animation of popoverElement.getAnimations()) {
      if (animation instanceof CSSTransition && !before.running.has(animation)) animation.finish();
    }
  });

  // ── Trigger handlers ───────────────────────────────────────

  // Restore focus to the trigger after a dismiss. The snippet trigger is
  // wrapped in a plain (non-focusable) div — `focus()` on it is a spec no-op —
  // so target the interactive descendant instead (same query as the
  // aria-expanded effect). An external `triggerElement` is the consumer's
  // real control: focus it directly.
  function focusTarget(): HTMLElement | null {
    return (
      triggerElement ??
      internalTriggerElement?.querySelector<HTMLElement>(
        'button, a[href], [role="button"], [tabindex]'
      ) ??
      internalTriggerElement
    );
  }

  function focusTrigger(options?: FocusOptions) {
    focusTarget()?.focus(options);
  }

  // A Dialog opened from inside the panel closes this Popover, and its opener
  // goes with it. The trigger is what focus can still go back to then.
  $effect(() => {
    const el = popoverElement;
    if (!el) return;
    setFocusReturnPath(el, () => {
      const target = focusTarget();
      const outer = enclosingReturnPath(el.parentElement);
      return target ? [target, ...outer] : outer;
    });
  });

  // Un-arm `dismissedByTrigger` at the start of the NEXT pointer gesture,
  // wherever it lands. Registered as a one-shot capture listener when the
  // guard arms: capture order (document before trigger) guarantees a stale
  // flag is cleared before any new arm, and `once` keeps at most one listener
  // pending. This closes the aborted-click hole (pointerdown on the trigger,
  // pointer released elsewhere → no click ever consumed the flag → the next
  // trigger click was swallowed once).
  function disarmDismissedByTrigger() {
    dismissedByTrigger = false;
  }

  // Unmount cleanup for a still-armed disarm listener. Dependency-free → runs
  // once, teardown on destroy.
  $effect(() => {
    return () => {
      document.removeEventListener('pointerdown', disarmDismissedByTrigger, true);
    };
  });

  function handleTriggerPointerDown() {
    // Arm the "this pointerdown already dismissed it" guard only in auto
    // mode, where the browser's light dismiss really closes the popover
    // between pointerdown and click (the guard stops that click from
    // re-opening it). In manual mode nothing light-dismisses — the click
    // itself must toggle-close, so arming the guard there left the trigger
    // unable to close its own popover.
    if (open && popoverMode === 'auto') {
      dismissedByTrigger = true;
      // This event has already passed the document's capture phase, so the
      // listener can only fire on a LATER pointerdown.
      document.addEventListener('pointerdown', disarmDismissedByTrigger, {
        capture: true,
        once: true
      });
    }
  }

  function handleTriggerClick(event: MouseEvent) {
    event.stopPropagation();
    if (dismissedByTrigger) {
      dismissedByTrigger = false;
      return;
    }
    open = !open;
    onOpenChange?.(open);
  }

  function handleTriggerKeydown(e: KeyboardEvent) {
    handleEscapeKeydown(e);
    if (!autoTrigger) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      open = !open;
      onOpenChange?.(open);
    }
  }
</script>

{#if trigger}
  <!-- The a11y suppression is kept for the record, not because it fires: the
       compiler cannot know a `<svelte:element>`'s tag, so it emits no
       `a11y_no_static_element_interactions` here at all (verified — svelte-check
       reports the same six warnings with and without it, none in this file).
       The handlers below still sit on a non-interactive wrapper, which is the
       thing the rule is about; the trigger snippet supplies the real control. -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <svelte:element
    this={inline ? 'span' : 'div'}
    bind:this={internalTriggerElement}
    class="inline-flex"
    id={triggerId}
    onclick={autoTrigger ? handleTriggerClick : undefined}
    onkeydown={handleTriggerKeydown}
    onpointerdown={autoTrigger ? handleTriggerPointerDown : undefined}
  >
    {@render trigger()}
  </svelte:element>
{/if}{#if panelRendered}
  <!--
    The two blocks touch: any whitespace between them is a text node after the
    trigger, and with `inline` a word space in front of the next character.
  -->

  <!--
    Load-bearing attributes (`popover`, `role`, `id`, `aria-modal`) follow
    `{...restProps}` so a consumer-supplied `popover="manual"` or override
    of `role`/`id` cannot silently break the show/hide flow or ARIA pairing.

    The consumer `style` prop is the static `style` attribute; the load-bearing
    positioning frame follows as per-property `style:` directives, which the
    browser applies on top of (and so win over) the consumer string. A consumer
    passing `style="background: red"` still works; `style="position: absolute"`
    is overridden by `style:position` and cannot break Floating UI's coordinates.
    Keep the prop static — a reactive `style` recompiles to `setAttribute('style')`
    and would momentarily wipe the directive + Floating UI writes.

    Non-top-layer render (`panel.topLayer === false`): the `popover` attribute is
    suppressed so the browser does not promote the element to the top layer; the
    `style:` directives drive `position` + `display` while Floating UI drives
    `left` / `top` and the hook stamps the in-place `z-index` imperatively. Per-property `style:` directives are used (never a single
    dynamic `style={…}` string) so Svelte's `setAttribute('style')` can't wipe the
    imperative `left`/`top` writes — the iOS `inset: auto` clobber (Codeberg #23).
    Two triggers:
      • `usePortal=false` (e.g. Menu / Select inside another popover) →
        `position: absolute`, avoiding nested-top-layer focus & z-index quirks.
      • nested in an open modal `<dialog>` → `position: fixed`, so the panel paints
        in the dialog's own top-layer subtree instead of a second popover WebKit
        drops over a modal dialog (Codeberg #23).
  -->

  <!--
    `data-state` sits after `{...restProps}` like the other load-bearing
    attributes: it drives the enter/exit motion CSS (popoverMotion) and is the
    documented styling hook for consumers rebuilding motion under `unstyled`.
    `{#if panelVisible}` (not `open`) keeps the children mounted while the exit
    transition plays; `style:display` follows the same lagged flag so the
    in-place modes can fade out before they hide.

    `inert` while closed (GuidePanel's pattern): the exit-fading children are
    still mounted and displayed, so without it a Tab right after dismiss would
    focus into the visually dismissed panel and Enter could re-fire a consumer
    action; pointer-events-none (popoverMotion) only covers mouse/touch. Also
    drops the fading subtree from the a11y tree immediately.
  -->
  <!-- biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: the role is an expression the rule reads as none; the default `dialog` supports `aria-modal` and the Escape handler, and any other role is the consumer's -->
  <div
    bind:this={popoverElement}
    class={popoverClasses}
    {...restProps}
    onkeydown={composeHandlers(handleEscapeKeydown, onkeydownProp)}
    popover={popoverAttribute}
    style={style || null}
    style:position={panel.strategy}
    style:inset="auto"
    style:margin="0"
    style:display={floatingPanelHidden(panel, panelVisible) ? 'none' : null}
    style:--blocks-popover-duration={popoverDurationInline}
    style:--blocks-popover-easing={transitionEasing}
    data-state={open ? 'open' : 'closed'}
    inert={!open || undefined}
    {role}
    aria-label={ariaLabel}
    aria-labelledby={nameId}
    aria-modal={ariaModal || undefined}
    {id}
  >
    {#if panelVisible}
      {@render children()}
    {/if}
  </div>
{/if}
