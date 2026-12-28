<script lang="ts">
  import { mintAttachment, useBlocksI18n } from '#lib';
  import { type AvatarVariants, avatarVariants } from '#lib/primitives/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { AvatarProps } from './index';

  const bt = useBlocksI18n();

  const theme = useThemeProps('Avatar', () => preset);

  let {
    preset,
    src,
    alt,
    name,
    children,
    size = theme.size ?? 'md',
    variant = theme.variant ?? 'circle',
    intent = theme.intent ?? 'neutral',
    status,
    statusPosition = theme.statusPosition ?? 'bottom-right',
    pulse = false,
    ring = false,
    ringIntent = theme.ringIntent ?? 'primary',
    ringColor,
    randomColor = false,
    interactive = false,
    clickable = false,
    mint = 'none',
    onclick,
    onHover,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    onmouseenter: onmouseenterProp,
    onmouseleave: onmouseleaveProp,
    onkeydown: onkeydownProp,
    ...restProps
  }: AvatarProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  let imageError = $state(false);

  const isInteractive = $derived(clickable || interactive || !!onclick);

  // The identity palette lives in `style/semantic.css` (--color-avatar-1..12),
  // so a brand rethemes it without touching this component and dark mode
  // resolves through light-dark() like every other token. Spelled out one
  // `var()` per slot rather than built from a template string: Tailwind's
  // scanner only keeps @theme variables it can see referenced in the source,
  // and a computed `--color-avatar-${n}` is invisible to it — the same reason
  // `internal/charts/utils.ts` enumerates its chart palette literally.
  const identityPalette = [
    'var(--color-avatar-1)',
    'var(--color-avatar-2)',
    'var(--color-avatar-3)',
    'var(--color-avatar-4)',
    'var(--color-avatar-5)',
    'var(--color-avatar-6)',
    'var(--color-avatar-7)',
    'var(--color-avatar-8)',
    'var(--color-avatar-9)',
    'var(--color-avatar-10)',
    'var(--color-avatar-11)',
    'var(--color-avatar-12)'
  ];

  // Deterministic name → slot. The same name must always land on the same hue,
  // so this stays a pure function of `name` with no randomness despite the
  // `randomColor` prop name.
  function getIdentityColor(fullName?: string): string | undefined {
    // No name means no identity to encode — fall through to the `frame` slot's
    // neutral surface tokens instead of inventing a grey.
    if (!fullName) return undefined;

    let hash = 0;
    for (let i = 0; i < fullName.length; i++) {
      hash = fullName.charCodeAt(i) + ((hash << 5) - hash);
    }

    return identityPalette[Math.abs(hash) % identityPalette.length];
  }

  function getInitials(fullName?: string): string {
    if (!fullName) return '?';
    return fullName
      .split(' ')
      .map((word) => word.charAt(0))
      .join('')
      .toUpperCase()
      .slice(0, 2);
  }

  const randomBg = $derived(randomColor ? getIdentityColor(name) : undefined);

  const variantProps: AvatarVariants = $derived({
    size,
    variant,
    intent: randomColor ? undefined : intent,
    status,
    statusPosition,
    pulse,
    ring,
    ringIntent: ringColor ? undefined : ringIntent,
    interactive: isInteractive
  });

  const styles = $derived(avatarVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Avatar',
      preset,
      variantProps,
      slotClassesProp,
      avatarVariants.config
    )
  );

  // `randomColor` paints the visible fill, so it targets the `frame` slot.
  // Inline property names stay kebab-case — a previous camelCase
  // `backgroundColor` was silently ignored by browsers, dropping the avatar back
  // to surface-interactive + white text.
  //
  // The initials take `--color-text-on-dark`, the palette's contrast partner: it
  // flips white → neutral-900 in step with the fills going dark → light, so the
  // initials stay legible in both modes. A literal `white` (the previous value)
  // only worked because the old fills were frozen dark in dark mode too.
  const frameStyle = $derived(
    randomColor && randomBg
      ? `background-color: ${randomBg}; color: var(--color-text-on-dark)`
      : undefined
  );

  // `ringColor` recolours the ring on the outer `base`. The ring is a
  // Tailwind `ring-2` box-shadow, so it reads `--tw-ring-color` — setting
  // `border-color` (the previous approach) was a no-op, as the avatar has no
  // border. Only meaningful together with `ring`.
  const baseStyle = $derived(ringColor ? `--tw-ring-color: ${ringColor}` : undefined);

  function handleMouseEnter() {
    onHover?.(true);
  }

  function handleMouseLeave() {
    onHover?.(false);
  }

  function handleClick(event: MouseEvent) {
    if (onclick) {
      onclick(event);
    }
  }

  function handleKeydown(event: KeyboardEvent) {
    if (isInteractive && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      onclick?.(event as unknown as MouseEvent);
    }
  }

  function handleImageError() {
    imageError = true;
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: the role is an expression, which the rule reads as no role; it is set whenever the element needs it -->
<div
  {@attach mintAttachment(mint, { enabled: isInteractive })}
  class={[
    'blocks-avatar',
    `blocks-intent-${intent}`,
    unstyled
      ? resolveClassChain(slotClasses?.base, className)
      : styles.base({ class: [slotClasses?.base, className] })
  ]}
  style={baseStyle}
  role={isInteractive ? 'button' : undefined}
  tabindex={isInteractive ? 0 : undefined}
  aria-label={isInteractive ? alt || name || bt('accessibility.avatar') : undefined}
  onmouseenter={composeHandlers(handleMouseEnter, onmouseenterProp)}
  onmouseleave={composeHandlers(handleMouseLeave, onmouseleaveProp)}
  onclick={handleClick}
  onkeydown={composeHandlers(handleKeydown, onkeydownProp)}
  {...restProps}
>
  <!-- `frame` clips the image/initials to the avatar shape; the status dot
       below is a sibling so it renders outside the clip and stays whole. -->
  <div
    class={unstyled ? (slotClasses?.frame ?? '') : styles.frame({ class: slotClasses?.frame })}
    style={frameStyle}
  >
    {#if src && !imageError}
      <img
        {src}
        alt={alt || name || bt('accessibility.avatar')}
        class={unstyled ? (slotClasses?.image ?? '') : styles.image({ class: slotClasses?.image })}
        onerror={handleImageError}
      />
    {:else if children}
      {@render children()}
    {:else}
      <!-- `data-avatar-fallback` marks the initials specifically — not an image,
           not a consumer's `children`. AvatarGroup needs to reach exactly this
           node to shift it out from under the next avatar; a selector on the
           frame would move an image too, which is the one case where the overlap
           is the intended effect. -->
      <span
        data-avatar-fallback
        class={unstyled
          ? (slotClasses?.fallback ?? '')
          : styles.fallback({ class: slotClasses?.fallback })}
      >
        {getInitials(name)}
      </span>
    {/if}
  </div>

  {#if status}
    <span
      class={unstyled ? (slotClasses?.status ?? '') : styles.status({ class: slotClasses?.status })}
      role="img"
      aria-label={bt(`avatar.status.${status}`)}
    ></span>
  {/if}
</div>

<style>
  /* `.blocks-mint-*` rules live in `packages/blocks/src/lib/mint/styles.css`
     — see `docs/ARCHITECTURE.md` § Mint (micro-interactions). Previously
     Avatar duplicated scale/translate/rotate/glow and used `currentColor` for
     the glow, which made it impossible to consume the global intent-aware
     glow token.

     The pulse override is scoped to the avatar root: an unscoped
     `:global(.blocks-mint-pulse)` redefined the pulse for every mint user on
     the page as soon as Avatar's CSS was loaded. */
  /* Reads the same per-effect config vars as the shared pulse rule, so a
     consumer-configured duration/easing works on Avatar too. Known limit of
     the rename: the keyframes are not `blocks-mint-pulse`, so a click/focus
     -triggered pulse on Avatar settles on the fallback timeout instead of
     the iteration boundary (see MintSettleSignal). */
  :global(.blocks-avatar.blocks-mint-pulse) {
    animation: avatar-pulse var(--blocks-mint-pulse-duration, 2s)
      var(--blocks-mint-pulse-easing, var(--blocks-ease-smooth)) infinite;
  }

  @keyframes avatar-pulse {
    0%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
    50% {
      opacity: 0.8;
      transform: scale(1.05);
    }
  }

  /* Opt-in "live" pulse on the status dot. A radar ring radiates via an
     animated box-shadow — no extra DOM — coloured to match the status through
     the per-status `--blocks-avatar-pulse-color` set in avatar.variants.ts.
     The dot now sits outside the frame's overflow-hidden clip, so the ring is
     never cut off. */
  :global(.blocks-avatar-status-pulse) {
    animation: avatar-status-pulse 1.6s var(--blocks-ease-confident) infinite;
  }

  /* The ring must reach its brightest while it is already clear of the dot —
     a shadow at spread 0 hides behind the opaque dot, so a plain from/to fade
     only ever shows the faint, expanded tail. The mid stop lights it up at a
     visible radius; it then keeps growing and fades to nothing. */
  @keyframes avatar-status-pulse {
    0% {
      box-shadow: 0 0 0 0 color-mix(in oklab, var(--blocks-avatar-pulse-color) 0%, transparent);
    }
    35% {
      box-shadow: 0 0 0 0.22rem
        color-mix(in oklab, var(--blocks-avatar-pulse-color) 60%, transparent);
    }
    100% {
      box-shadow: 0 0 0 0.6rem color-mix(in oklab, var(--blocks-avatar-pulse-color) 0%, transparent);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    :global(.blocks-avatar.blocks-mint-pulse),
    :global(.blocks-avatar-status-pulse) {
      animation: none;
    }
  }

  /* High-contrast delineation for the avatar disc. Targets the stable
     `blocks-avatar` root marker exactly — not `[class*='blocks-avatar']`, which
     would also catch the `blocks-avatar-status-pulse` dot and ring it. */
  @media (prefers-contrast: more) {
    :global(.blocks-avatar) {
      outline: 2px solid currentColor;
      outline-offset: -2px;
    }
  }
</style>
