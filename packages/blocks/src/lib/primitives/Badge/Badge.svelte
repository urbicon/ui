<script lang="ts">
  import { mintAttachment, useBlocksI18n } from '#lib';
  import CloseIconDefault from '#lib/icons/CloseIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  // internal core, not the public component — keeps the public-to-public import graph clean (see internal/core/)
  import CoreIconButton from '#lib/internal/core/CoreIconButton.svelte';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';

  const CloseIcon = resolveIcon('close', CloseIconDefault);

  import { type BadgeVariants, badgeVariants } from '#lib/primitives/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { getTierContext } from '#lib/utils/tier-context.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { BadgeProps } from './index';

  const bt = useBlocksI18n();

  const theme = useThemeProps('Badge', () => preset);
  // The type admits no theme `dot`; an untyped config is held to the same, or
  // it would hide the content of every badge that names no variant.
  const themeVariant = (): BadgeProps['variant'] => {
    const value: string | undefined = theme.variant;
    return value === 'dot' ? undefined : theme.variant;
  };

  let {
    preset,
    tier,
    intent: intentProp,
    purpose,
    variant = themeVariant() ?? 'filled',
    size = theme.size ?? 'md',
    counter = false,
    pulse = false,
    removable = false,
    interactive = false,
    disabled = false,
    mint = 'none',
    placement,
    border = false,
    children,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    onRemove,
    onclick,
    onHover,
    role,
    onmouseenter: onmouseenterProp,
    onmouseleave: onmouseleaveProp,
    onkeydown: onkeydownProp,
    ...restProps
  }: BadgeProps = $props();

  const tierCtx = getTierContext();
  const effectiveTier = $derived(tier ?? tierCtx?.tier ?? theme.tier ?? 'commit');

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  // `purpose` is the canonical semantic axis; it orchestrates the low-level
  // visual props so the tv() config stays as-is. When set it wins over the
  // deprecated `variant="dot"` / `counter` boolean; when unset those apply
  // directly (back-compat).
  //
  // `tag` is the one purpose that also picks the intent, because its whole
  // meaning is "this label carries no severity": a category, a version, a type.
  // Until 2026-08-02 it inherited the `primary` default and rendered a
  // brand-coloured pill — the documented contract ("a neutral inline label")
  // and the behaviour disagreed, and the measured failure it invites is exactly
  // categories painted as statuses. An explicit `intent` still wins, so a
  // consumer who deliberately tints a tag keeps their colour; a theme's intent
  // does not, being a default for badges in general rather than for this one.
  const intent = $derived(
    intentProp ?? (purpose === 'tag' ? 'neutral' : (theme.intent ?? 'primary'))
  );
  const effVariant = $derived(purpose === 'dot' ? 'dot' : variant);
  const effCounter = $derived(purpose === 'counter' || counter);
  const isDot = $derived(effVariant === 'dot');
  const isInteractive = $derived(purpose === 'chip' || interactive || !!onclick);
  const isRemovable = $derived(removable && !isDot);

  // Button semantics follow the activation contract, not the visual
  // `interactive` axis: only an `onclick` badge answers Enter/Space, so only it
  // joins the tab order and is announced as a button. `purpose="chip"` /
  // `interactive` without a handler keep the interactive look (cursor, hover
  // scale, mint) but no button role — a focus stop on which every key is dead
  // helps nobody (#201). A removable badge's tab stop is its own ✕ control;
  // Delete/Backspace on the badge keep working there via bubbling. A disabled
  // badge is inert (pointer-events-none, guarded handlers), so it is never a
  // button.
  //
  // A static badge takes its role from `purpose`. `role="status"` is a live
  // region (implicit aria-live="polite"): right for a state marker and the dot
  // indicator, wrong for a category tag, a count or a chip — none of those
  // announces anything when it changes, so they render as a plain span, a label
  // inside a link rather than a live region inside one. Without `purpose` the
  // badge keeps `status`, and so does the deprecated `counter` boolean — that is
  // the contract of the low-level props. An explicit `role` always wins.
  //
  // The root deliberately carries NO aria-label: the accessible name must be
  // the visible label (name-from-contents). The removable aria-label this
  // component used to set replaced it, so a screen reader heard "Removable
  // badge" and never the text the badge carries (#201). The ✕ names itself.
  const isActivatable = $derived(!!onclick && !disabled);
  const effRole = $derived.by(() => {
    if (role) return role;
    if (isActivatable) return 'button';
    switch (purpose) {
      case 'tag':
      case 'counter':
      case 'chip':
        return undefined;
      default:
        return 'status';
    }
  });

  // `aria-disabled` is a widget-role attribute: of the roles here only
  // `button` supports it, and a static `status` or role-less span supports it
  // neither as `false` nor as `true`. So the root ships it only for a badge that
  // has something to disable — a handler — and is disabled; a static badge with
  // `disabled` keeps the look and carries no ARIA state. Unlike Button, a
  // consumer's own `aria-disabled` overrides even the internal `true`, because
  // `restProps` spreads after this attribute.

  const variantProps: BadgeVariants = $derived({
    tier: effectiveTier,
    intent,
    variant: effVariant,
    size,
    counter: effCounter || undefined,
    pulse: pulse || undefined,
    removable: isRemovable || undefined,
    interactive: isInteractive || undefined,
    disabled: disabled,
    placement,
    border: border || undefined
  });

  const styles = $derived(badgeVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Badge',
      preset,
      variantProps,
      slotClassesProp,
      badgeVariants.config
    )
  );

  function handleMouseEnter() {
    onHover?.(true);
  }

  function handleMouseLeave() {
    onHover?.(false);
  }

  function handleClick(event: MouseEvent) {
    if (disabled) return;
    onclick?.(event);
  }

  function handleRemove(event: Event) {
    event.stopPropagation();
    onRemove?.();
  }

  function handleKeydown(event: KeyboardEvent) {
    // Mirror the pointer path: `disabled` sets pointer-events-none (mouse dead) and
    // handleClick guards — without this guard the keyboard could still activate
    // or remove a disabled badge.
    if (disabled) return;
    if (isRemovable && (event.key === 'Delete' || event.key === 'Backspace')) {
      handleRemove(event);
    }
    if (onclick && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onclick?.(event as unknown as MouseEvent);
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- biome-ignore lint/a11y/noStaticElementInteractions: the role is an expression, which the rule reads as no role; it is set whenever the element needs it -->
<span
  {@attach mintAttachment(mint, { enabled: isInteractive && !disabled })}
  class={[
    `blocks-intent-${intent}`,
    unstyled
      ? resolveClassChain(slotClasses?.base, className)
      : styles.base({ class: [slotClasses?.base, className] })
  ]}
  role={effRole}
  data-purpose={purpose}
  tabindex={isActivatable ? 0 : undefined}
  onmouseenter={composeHandlers(handleMouseEnter, onmouseenterProp)}
  onmouseleave={composeHandlers(handleMouseLeave, onmouseleaveProp)}
  onclick={handleClick}
  onkeydown={composeHandlers(handleKeydown, onkeydownProp)}
  aria-disabled={disabled && onclick ? true : undefined}
  {...restProps}
>
  {#if !isDot}
    <span
      class={unstyled
        ? (slotClasses?.content ?? '')
        : styles.content({ class: slotClasses?.content })}
    >
      {@render children?.()}
    </span>
  {/if}

  {#if isRemovable}
    <CoreIconButton
      {disabled}
      class={unstyled
        ? (slotClasses?.removeButton ?? '')
        : styles.removeButton({ class: slotClasses?.removeButton })}
      onclick={handleRemove}
      aria-label={bt('accessibility.removeBadge')}
    >
      <CloseIcon
        class={unstyled
          ? (slotClasses?.removeIcon ?? '')
          : styles.removeIcon({ class: slotClasses?.removeIcon })}
      />
    </CoreIconButton>
  {/if}
</span>

<style>
  /* `.blocks-mint-*` rules live in `packages/blocks/src/lib/mint/styles.css`
     — see `docs/ARCHITECTURE.md` § Mint (micro-interactions). The local glow
     override used `currentColor`, which gave the wrong color in the badge's
     filled variants (white text → white glow → invisible). The global token
     cascades via `blocks-intent-*`. */

  /* `badge-pulse` keyframes live in blocks/style/index.css so the Tailwind
     arbitrary-animation utility on the badge (outside this component's
     Svelte scope) can resolve them. */
</style>
