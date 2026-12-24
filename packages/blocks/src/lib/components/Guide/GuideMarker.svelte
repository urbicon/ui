<script lang="ts">
  import { tick } from 'svelte';
  import { useBlocksI18n } from '#lib/i18n/index.js';
  import { InfoCircleIcon } from '#lib/icons/index.js';
  import { isModalHost } from '#lib/internal/modal-hosts.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { composeHandlers } from '#lib/utils/compose-handlers.js';
  import { isAnchoredInModalDialog } from '#lib/utils/overlay.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import { getGuideContext } from './guide.context';
  import { type GuideMarkerVariants, guideMarkerVariants } from './guide.variants';
  import type { GuideMarkerProps } from './index';

  const bt = useBlocksI18n();

  const theme = useThemeProps('GuideMarker', () => preset);

  let {
    preset,
    for: topicId,
    article,
    direction,
    label,
    size = theme.size ?? 'md',
    children,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    onclick: onclickProp,
    'aria-label': ariaLabelProp,
    ...restProps
  }: GuideMarkerProps = $props();

  const guide = getGuideContext();

  if (import.meta.env?.DEV && !guide) {
    console.warn(
      '[Guide] <GuideMarker> is used without a <GuideProvider> ancestor — it renders inert.'
    );
  }

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const variantProps: GuideMarkerVariants = $derived({ size });
  const styles = $derived(guideMarkerVariants(variantProps));
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'GuideMarker',
      preset,
      variantProps,
      slotClassesProp,
      guideMarkerVariants.config
    )
  );

  // A Marker is the UI→Guide affordance; it is live unless the resolved direction
  // is 'to-ui' only. With no `for` there is no topic to gate on (the prop wins).
  const effectiveDirection = $derived(
    topicId ? (guide?.resolveDirection(topicId, direction) ?? 'both') : (direction ?? 'both')
  );
  const active = $derived(!!guide && effectiveDirection !== 'to-ui');

  // Which article to open: explicit prop > topic meta > the topic id itself.
  const targetArticle = $derived(
    article ?? (topicId ? guide?.getTopicMeta(topicId)?.article : undefined) ?? topicId
  );
  const topicLabel = $derived(topicId ? guide?.getTopicMeta(topicId)?.label : undefined);
  const ariaLabel = $derived(
    label ??
      ariaLabelProp ??
      (topicLabel ? bt('guide.infoAbout', { label: topicLabel }) : bt('guide.info', {}))
  );
  // Reflects whether *this* marker's article is the one currently shown.
  const expanded = $derived(
    !!guide?.panelOpen && targetArticle !== undefined && guide?.activeArticle === targetArticle
  );

  function activate(event: Event & { currentTarget: EventTarget & Element }) {
    if (!guide || !active) return;
    guide.openPanel(targetArticle ?? undefined);
    if (import.meta.env?.DEV) warnOutOfReach(event.currentTarget.closest('dialog'));
  }

  // The panel follows into a Dialog or Drawer only. In a `<dialog>` the app opens itself this
  // marker can be clicked, so that dialog is the topmost, and a panel outside it is inert.
  function warnOutOfReach(dialog: HTMLDialogElement | null) {
    if (!dialog || !isAnchoredInModalDialog(dialog) || isModalHost(dialog)) return;
    tick().then(() => {
      const panel = guide?.panelId && document.getElementById(guide.panelId);
      if (!panel || dialog.contains(panel)) return;
      console.warn(
        '[Guide] <GuideMarker> is in a <dialog> opened with showModal(), and the <GuidePanel> is outside it, so the reader cannot use it. Use <Dialog> or <Drawer>, which take the open panel in, or render the panel inside that <dialog>.'
      );
    });
  }
</script>

{#if active}
  <button
    {...restProps}
    type="button"
    class={unstyled
      ? resolveClassChain(slotClasses?.marker, className)
      : styles.marker({ class: [slotClasses?.marker, className] })}
    aria-controls={guide?.panelId ?? undefined}
    aria-expanded={expanded}
    aria-label={ariaLabel}
    data-guide-marker
    onclick={composeHandlers(activate, onclickProp)}
  >
    {#if children}
      {@render children()}
    {:else}
      <InfoCircleIcon
        class={unstyled ? slotClasses?.icon : styles.icon({ class: slotClasses?.icon })}
      />
    {/if}
  </button>
{/if}
