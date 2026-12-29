<script lang="ts">
  import { useBlocksI18n } from '#lib/i18n/index.js';
  // internal core, not the public component — keeps the public-to-public import graph clean (see internal/core/)
  import { SPINNER_ARC_PATH } from '#lib/internal/core/spinner-geometry.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type { SpinnerProps } from './index';
  import { type SpinnerVariants, spinnerVariants } from './spinner.variants';

  const bt = useBlocksI18n();
  const theme = useThemeProps('Spinner', () => preset);

  let {
    preset,
    variant = theme.variant ?? 'default',
    size = theme.size ?? 'md',
    intent = theme.intent ?? 'primary',
    speed = theme.speed ?? 'normal',
    visible = true,
    label: labelProp,
    children,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    ...restProps
  }: SpinnerProps = $props();

  const label = $derived(labelProp ?? bt('common.loading'));

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const variantProps: SpinnerVariants = $derived({ variant, size, intent, speed });
  const styles = $derived(spinnerVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Spinner',
      preset,
      variantProps,
      slotClassesProp,
      spinnerVariants.config
    )
  );
</script>

{#if visible}
  <div
    class={unstyled
      ? resolveClassChain(slotClasses?.base, className)
      : styles.base({ class: [slotClasses?.base, className] })}
    role="status"
    aria-label={label}
    aria-live="polite"
    aria-busy="true"
    {...restProps}
  >
    {#if variant === 'dots'}
      <div class={unstyled ? (slotClasses?.dots ?? '') : styles.dots({ class: slotClasses?.dots })}>
        <div
          class={unstyled ? (slotClasses?.dot ?? '') : styles.dot({ class: slotClasses?.dot })}
        ></div>
        <div
          class={unstyled ? (slotClasses?.dot ?? '') : styles.dot({ class: slotClasses?.dot })}
        ></div>
        <div
          class={unstyled ? (slotClasses?.dot ?? '') : styles.dot({ class: slotClasses?.dot })}
        ></div>
      </div>
    {:else if variant === 'pulse'}
      <div
        class={unstyled ? (slotClasses?.pulse ?? '') : styles.pulse({ class: slotClasses?.pulse })}
      >
        <div
          class={unstyled
            ? (slotClasses?.pulseRing ?? '')
            : styles.pulseRing({ class: slotClasses?.pulseRing })}
        ></div>
        <div
          class={unstyled
            ? (slotClasses?.pulseCenter ?? '')
            : styles.pulseCenter({ class: slotClasses?.pulseCenter })}
        ></div>
      </div>
    {:else if variant === 'ring'}
      <div class={unstyled ? (slotClasses?.ring ?? '') : styles.ring({ class: slotClasses?.ring })}>
        <div
          class={unstyled
            ? (slotClasses?.ringElement ?? '')
            : styles.ringElement({ class: slotClasses?.ringElement })}
        ></div>
        <div
          class={unstyled
            ? (slotClasses?.ringElement ?? '')
            : styles.ringElement({ class: slotClasses?.ringElement })}
        ></div>
        <div
          class={unstyled
            ? (slotClasses?.ringElement ?? '')
            : styles.ringElement({ class: slotClasses?.ringElement })}
        ></div>
        <div
          class={unstyled
            ? (slotClasses?.ringElement ?? '')
            : styles.ringElement({ class: slotClasses?.ringElement })}
        ></div>
      </div>
    {:else if variant === 'bars'}
      <div class={unstyled ? (slotClasses?.bars ?? '') : styles.bars({ class: slotClasses?.bars })}>
        <div
          class={unstyled ? (slotClasses?.bar ?? '') : styles.bar({ class: slotClasses?.bar })}
        ></div>
        <div
          class={unstyled ? (slotClasses?.bar ?? '') : styles.bar({ class: slotClasses?.bar })}
        ></div>
        <div
          class={unstyled ? (slotClasses?.bar ?? '') : styles.bar({ class: slotClasses?.bar })}
        ></div>
        <div
          class={unstyled ? (slotClasses?.bar ?? '') : styles.bar({ class: slotClasses?.bar })}
        ></div>
      </div>
    {:else}
      <svg
        aria-hidden="true"
        class={unstyled ? (slotClasses?.svg ?? '') : styles.svg({ class: slotClasses?.svg })}
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          stroke-width="4"
          class={unstyled
            ? (slotClasses?.svgCircle ?? '')
            : styles.svgCircle({ class: slotClasses?.svgCircle })}
        />
        <path
          class={unstyled
            ? (slotClasses?.svgPath ?? '')
            : styles.svgPath({ class: slotClasses?.svgPath })}
          d={SPINNER_ARC_PATH}
        />
      </svg>
    {/if}

    {#if children}
      <div
        class={unstyled
          ? (slotClasses?.content ?? '')
          : styles.content({ class: slotClasses?.content })}
      >
        {@render children()}
      </div>
    {/if}

    <!--
      sr-only stays applied even when `unstyled` so the label never becomes
      visible — the accessibility contract (screen readers announce the
      spinner's purpose) must not depend on consumer theming.
    -->
    <span
      class={unstyled
        ? resolveClassChain('sr-only', slotClasses?.srOnly)
        : styles.srOnly({ class: slotClasses?.srOnly })}
    >
      {label}
    </span>
  </div>
{/if}

<style>
  @keyframes -global-spinner-pulse {
    0% {
      transform: scale(1);
      opacity: 0.6;
    }
    100% {
      transform: scale(2);
      opacity: 0;
    }
  }

  @keyframes -global-spinner-bars {
    0%,
    40%,
    100% {
      transform: scaleY(0.4);
    }
    20% {
      transform: scaleY(1);
    }
  }

  /* No `:global()`: it would compile to a bare `[role='status']` and take every
     polite live region in the document — a status Alert, a status Badge, a
     Skeleton. Svelte's own scoping keeps the rule on the roots this component
     renders. */
  @media print {
    [role='status'] {
      /* biome-ignore lint/complexity/noImportantStyles: print hides the status root over any display utility or consumer class on it */
      display: none !important;
    }
  }
</style>
