<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import { chartNumberFormatter } from '#lib/internal/charts/utils.js';
  import { eachKeys } from '#lib/internal/each-keys.js';
  import { percentFormatter } from '#lib/internal/percent.js';
  import {
    computeSankeyLayout,
    type SankeyLaidOutLink,
    type SankeyLaidOutNode,
    sankeyLinkPath
  } from '#lib/internal/sankey/layout.js';
  import { repeatedIds, warnSharedIds } from '#lib/internal/warn-shared-ids.svelte.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import type {
    SankeyIntent,
    SankeyLaidOutLinkWithMeta,
    SankeyLaidOutNodeWithMeta,
    SankeyProps
  } from './index';
  import { type SankeyVariants, sankeyVariants } from './sankey.variants';

  const bt = useBlocksI18n();
  const i18n = useI18n();

  const theme = useThemeProps('Sankey', () => preset);

  let {
    preset,
    nodes,
    links,
    formatValue,
    formatPercent,
    intent = theme.intent ?? 'neutral',
    nodeAlign = 'justify',
    nodeWidth = 24,
    nodePadding = 16,
    iterations = 6,
    height = 400,
    width: widthProp,
    highlightOnHover = true,
    showValues = false,
    dimmedOpacity = 0.25,
    highlightedOpacity = 0.7,
    defaultOpacity = 0.45,
    onNodeClick,
    onLinkClick,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    nodeContent: nodeContentSnippet,
    linkContent: linkContentSnippet,
    tooltip: tooltipSnippet,
    onmousemove: userOnMouseMove,
    // Onto the group inside, which has the role that a name needs.
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    'aria-describedby': ariaDescribedby,
    ...restProps
  }: SankeyProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const variantProps: SankeyVariants = $derived({ intent });

  const styles = $derived(sankeyVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'Sankey',
      preset,
      variantProps,
      slotClassesProp,
      sankeyVariants.config
    )
  );

  let wrapperRef = $state<HTMLDivElement>();
  let measuredWidth = $state(600);
  // Hover state: can be a node or a link
  type HoveredId = { kind: 'node'; key: string } | { kind: 'link'; index: number } | null;
  let hovered = $state.raw<HoveredId>(null);
  let tooltipPos = $state.raw<{ x: number; y: number; visible: boolean }>({
    x: 0,
    y: 0,
    visible: false
  });

  const effectiveWidth = $derived(widthProp ?? measuredWidth);

  const effectiveHeight = $derived.by(() => {
    if (height !== 'auto') return height;
    const minNodeHeight = 12;
    const estimate = nodes.length * (minNodeHeight + nodePadding);
    return Math.max(280, Math.min(800, estimate));
  });

  // ResizeObserver for responsive width
  $effect(() => {
    if (!wrapperRef || widthProp !== undefined) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) measuredWidth = w;
    });
    ro.observe(wrapperRef);
    return () => ro.disconnect();
  });

  const layout = $derived(
    computeSankeyLayout(nodes, links, {
      width: effectiveWidth,
      height: effectiveHeight,
      nodeWidth,
      nodePadding,
      iterations,
      nodeAlign
    })
  );

  // A node is told apart by its key or by its laid-out object, never by its `id`:
  // two nodes can share one. The layout keeps the order of `nodes`.
  const nodeKeys = $derived(eachKeys(nodes, (node) => node.id));
  const inputByNode = $derived(new Map(layout.nodes.map((node, i) => [node, nodes[i]])));

  warnSharedIds(
    () => repeatedIds(nodes.map((node) => node.id)),
    '[Sankey] nodes share an id. Links attach to the first of them and the others stand alone; ' +
      'give each node an id of its own'
  );

  function getNodeIntent(node: SankeyLaidOutNode): SankeyIntent {
    return inputByNode.get(node)?.intent ?? intent;
  }
  function getNodeLabel(node: SankeyLaidOutNode): string {
    return inputByNode.get(node)?.label ?? node.id;
  }

  // The `{#each}` key of an input link, in the paths and in the screen-reader
  // table. The input index is what makes it unique: parallel links share source
  // and target, and with a `-` inside an id `a-b→c` and `a→b-c` spell the same.
  function linkKey(source: string, target: string, inputIndex: number) {
    return `${source}-${target}-${inputIndex}`;
  }

  // Link intent: explicit > source-node intent > component default
  function getLinkIntent(
    orig: { intent?: SankeyIntent } | undefined,
    source: SankeyLaidOutNode
  ): SankeyIntent {
    return orig?.intent ?? getNodeIntent(source);
  }

  const hoveredNode = $derived(
    hovered?.kind === 'node' ? layout.nodes[nodeKeys.indexOf(hovered.key)] : undefined
  );

  // Highlight logic: is this node/link currently focused or connected?
  function isLinkHighlighted(link: SankeyLaidOutLink, linkIdx: number): boolean {
    if (!hovered) return false;
    if (hovered.kind === 'link') return hovered.index === linkIdx;
    return link.source === hoveredNode || link.target === hoveredNode;
  }
  function isNodeHighlighted(node: SankeyLaidOutNode): boolean {
    if (!hovered) return false;
    if (hovered.kind === 'node') return node === hoveredNode;
    const link = layout.links[hovered.index];
    return link !== undefined && (link.source === node || link.target === node);
  }

  // What enters the diagram: what each node gives beyond what it gets. Adding up the
  // links instead counts a flow once per step. In a circle nothing enters, and what goes
  // round can be more than what does, so it is at least the largest node.
  const totalFlow = $derived.by(() => {
    const sum = (flows: readonly SankeyLaidOutLink[]) => flows.reduce((s, l) => s + l.value, 0);
    let entering = 0;
    let largest = 0;
    for (const node of layout.nodes) {
      entering += Math.max(0, sum(node.sourceLinks) - sum(node.targetLinks));
      largest = Math.max(largest, node.value);
    }
    return Math.max(entering, largest);
  });

  const locale = $derived(resolveDateLocale(undefined, i18n.locale));
  const fmtValue = $derived(formatValue ?? chartNumberFormatter(locale, { largest: totalFlow }));
  const fmtPercent = $derived(formatPercent ?? percentFormatter(locale, 1));

  function showTooltip(event: MouseEvent | FocusEvent, h: NonNullable<HoveredId>) {
    if (!wrapperRef) return;
    hovered = h;
    const rect = wrapperRef.getBoundingClientRect();
    const x = 'clientX' in event ? event.clientX : rect.left + rect.width / 2;
    const y = 'clientY' in event ? event.clientY : rect.top + rect.height / 2;
    tooltipPos = {
      x: x - rect.left + 8,
      y: y - rect.top + 8,
      visible: true
    };
  }
  function moveTooltip(event: MouseEvent) {
    if (!wrapperRef || !tooltipPos.visible) return;
    const rect = wrapperRef.getBoundingClientRect();
    tooltipPos = {
      x: event.clientX - rect.left + 8,
      y: event.clientY - rect.top + 8,
      visible: true
    };
  }
  // The wrapper hardcodes onmousemove for tooltip tracking, so a consumer's
  // onmousemove would otherwise silently replace it via the restProps spread.
  // Run the internal handler first, then forward to the consumer (same pattern
  // as Input's onkeydown / Textarea's oninput merge).
  function handleWrapperMouseMove(
    event: MouseEvent & { currentTarget: EventTarget & HTMLDivElement }
  ) {
    moveTooltip(event);
    userOnMouseMove?.(event);
  }
  function hideTooltip() {
    hovered = null;
    tooltipPos = { ...tooltipPos, visible: false };
  }

  // Tooltip data based on the hovered state
  const tooltipDatum = $derived.by<
    | { kind: 'node'; node: SankeyLaidOutNodeWithMeta; inputLabel: string }
    | { kind: 'link'; link: SankeyLaidOutLinkWithMeta; sourceLabel: string; targetLabel: string }
    | null
  >(() => {
    const h = hovered;
    if (!h) return null;
    if (h.kind === 'node') {
      if (!hoveredNode) return null;
      return {
        kind: 'node',
        node: hoveredNode as SankeyLaidOutNodeWithMeta,
        inputLabel: getNodeLabel(hoveredNode)
      };
    }
    const link = layout.links[h.index];
    if (!link) return null;
    return {
      kind: 'link',
      link: link as SankeyLaidOutLinkWithMeta,
      sourceLabel: getNodeLabel(link.source),
      targetLabel: getNodeLabel(link.target)
    };
  });

  // For the summary and the table, which list `links` as they came in: an id in
  // there can name no node at all. The first node with an id, as in the layout.
  const labelById = $derived.by(() => {
    const labels = new Map<string, string>();
    for (const { id, label } of nodes) if (!labels.has(id)) labels.set(id, label);
    return labels;
  });
  function nodeLabelById(id: string) {
    return labelById.get(id) ?? id;
  }

  // Keyboard navigation between focusable elements (rects + paths)
  function handleNodeKeydown(event: KeyboardEvent, node: SankeyLaidOutNode) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onNodeClick?.(node as SankeyLaidOutNodeWithMeta);
    }
  }
  function handleLinkKeydown(event: KeyboardEvent, link: SankeyLaidOutLink) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onLinkClick?.(link as SankeyLaidOutLinkWithMeta);
    }
  }

  // ARIA summary
  const ariaSummary = $derived.by(() => {
    const summary = links
      .map((l) => `${nodeLabelById(l.source)} → ${nodeLabelById(l.target)}: ${fmtValue(l.value)}`)
      .join('; ');
    return bt('sankey.summary', {
      nodes: String(nodes.length),
      links: String(links.length),
      flows: summary
    });
  });
</script>

<!-- biome-ignore lint/a11y/noStaticElementInteractions: tracks the pointer for the tooltip; nodes and links take focus on their own -->
<div
  bind:this={wrapperRef}
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
  style="height: {effectiveHeight}px"
  onmousemove={handleWrapperMouseMove}
  {...restProps}
>
  <!-- role="group", not "img": img flattens the subtree in the accessibility
       tree, which would hide the interactive role="button" nodes/paths inside.
       Convention: interactive charts (Sankey, CompositionBar) are a named
       group; purely static charts (ChartFrame, DonutChart) keep role="img" —
       atomic is only correct without interactive descendants. -->
  <!-- biome-ignore lint/a11y/useSemanticElements: the svg root; HTML grouping elements do not exist in SVG -->
  <svg
    role="group"
    aria-label={ariaLabel ?? ariaSummary}
    aria-labelledby={ariaLabelledby}
    aria-describedby={ariaDescribedby}
    class={unstyled ? (slotClasses?.svg ?? '') : styles.svg({ class: slotClasses?.svg })}
    viewBox="0 0 {effectiveWidth} {effectiveHeight}"
    width={effectiveWidth}
    height={effectiveHeight}
    preserveAspectRatio="none"
  >
    <!-- Links first so nodes render on top -->
    <g class="sankey-links">
      {#each layout.links as link, idx (linkKey(link.source.id, link.target.id, link.index))}
        {const orig = $derived(links[link.index])}
        {const highlighted = $derived(isLinkHighlighted(link, idx))}
        {const dimmed = $derived(hovered !== null && !highlighted)}
        {#if linkContentSnippet}
          {@render linkContentSnippet(link as SankeyLaidOutLinkWithMeta)}
        {:else}
          <!-- biome-ignore lint/a11y/useSemanticElements: an SVG shape; an HTML button cannot live inside an svg -->
          <path
            tabindex="0"
            role="button"
            aria-label={`${getNodeLabel(link.source)} → ${getNodeLabel(link.target)}: ${fmtValue(link.value)}`}
            class={unstyled
              ? (slotClasses?.link ?? '')
              : styles.link({
                  intent: getLinkIntent(orig, link.source),
                  class: slotClasses?.link
                })}
            d={sankeyLinkPath(link)}
            stroke-width={Math.max(1, link.width)}
            style:stroke-opacity={dimmed
              ? dimmedOpacity
              : highlighted
                ? highlightedOpacity
                : defaultOpacity}
            onmouseenter={(e) => highlightOnHover && showTooltip(e, { kind: 'link', index: idx })}
            onmouseleave={hideTooltip}
            onfocus={(e) => showTooltip(e, { kind: 'link', index: idx })}
            onblur={hideTooltip}
            onclick={() => onLinkClick?.(link as SankeyLaidOutLinkWithMeta)}
            onkeydown={(e) => handleLinkKeydown(e, link)}
          ></path>
        {/if}
      {/each}
    </g>

    <!-- Nodes -->
    <g class="sankey-nodes">
      {#each layout.nodes as node, i (nodeKeys[i])}
        {const highlighted = $derived(isNodeHighlighted(node))}
        {const dimmed = $derived(hovered !== null && !highlighted)}
        <!-- biome-ignore lint/a11y/useSemanticElements: an SVG shape; an HTML button cannot live inside an svg -->
        <g
          tabindex="0"
          role="button"
          aria-label={`${getNodeLabel(node)}: ${fmtValue(node.value)}`}
          class={unstyled ? (slotClasses?.node ?? '') : styles.node({ class: slotClasses?.node })}
          style:opacity={dimmed ? dimmedOpacity * 1.5 : 1}
          onmouseenter={(e) =>
            highlightOnHover && showTooltip(e, { kind: 'node', key: nodeKeys[i] })}
          onmouseleave={hideTooltip}
          onfocus={(e) => showTooltip(e, { kind: 'node', key: nodeKeys[i] })}
          onblur={hideTooltip}
          onclick={() => onNodeClick?.(node as SankeyLaidOutNodeWithMeta)}
          onkeydown={(e) => handleNodeKeydown(e, node)}
        >
          {#if nodeContentSnippet}
            {@render nodeContentSnippet(node as SankeyLaidOutNodeWithMeta)}
          {:else}
            <rect
              class={unstyled
                ? (slotClasses?.nodeRect ?? '')
                : styles.nodeRect({ intent: getNodeIntent(node), class: slotClasses?.nodeRect })}
              x={node.x0}
              y={node.y0}
              width={node.x1 - node.x0}
              height={Math.max(0, node.y1 - node.y0)}
              rx="2"
            ></rect>
            {const labelOnRight = $derived(node.x0 < effectiveWidth / 2)}
            <text
              class={unstyled
                ? (slotClasses?.nodeLabel ?? '')
                : styles.nodeLabel({ class: slotClasses?.nodeLabel })}
              x={labelOnRight ? node.x1 + 6 : node.x0 - 6}
              y={(node.y0 + node.y1) / 2}
              dy={showValues ? '-0.05em' : '0.32em'}
              text-anchor={labelOnRight ? 'start' : 'end'}
            >
              {getNodeLabel(node)}
            </text>
            {#if showValues}
              <text
                class={unstyled
                  ? (slotClasses?.nodeValue ?? '')
                  : styles.nodeValue({ class: slotClasses?.nodeValue })}
                x={labelOnRight ? node.x1 + 6 : node.x0 - 6}
                y={(node.y0 + node.y1) / 2}
                dy="1.05em"
                text-anchor={labelOnRight ? 'start' : 'end'}
              >
                {fmtValue(node.value)}
              </text>
            {/if}
          {/if}
        </g>
      {/each}
    </g>
  </svg>

  <!-- HTML tooltip overlay -->
  <div
    class={unstyled
      ? (slotClasses?.tooltip ?? '')
      : styles.tooltip({ class: slotClasses?.tooltip })}
    style:left="{tooltipPos.x}px"
    style:top="{tooltipPos.y}px"
    data-visible={tooltipPos.visible ? 'true' : 'false'}
    aria-hidden="true"
  >
    {#if tooltipDatum && tooltipSnippet}
      {#if tooltipDatum.kind === 'node'}
        {@render tooltipSnippet(tooltipDatum.node, 'node')}
      {:else}
        {@render tooltipSnippet(tooltipDatum.link, 'link')}
      {/if}
    {:else if tooltipDatum?.kind === 'node'}
      <span
        class={unstyled
          ? (slotClasses?.tooltipLabel ?? '')
          : styles.tooltipLabel({ class: slotClasses?.tooltipLabel })}
      >
        {tooltipDatum.inputLabel}
      </span>
      <span
        class={unstyled
          ? (slotClasses?.tooltipDetail ?? '')
          : styles.tooltipDetail({ class: slotClasses?.tooltipDetail })}
      >
        {fmtValue(tooltipDatum.node.value)}
        {#if totalFlow > 0}
          · {fmtPercent((tooltipDatum.node.value / totalFlow) * 100)}
        {/if}
      </span>
    {:else if tooltipDatum?.kind === 'link'}
      <span
        class={unstyled
          ? (slotClasses?.tooltipLabel ?? '')
          : styles.tooltipLabel({ class: slotClasses?.tooltipLabel })}
      >
        {tooltipDatum.sourceLabel} → {tooltipDatum.targetLabel}
      </span>
      <span
        class={unstyled
          ? (slotClasses?.tooltipDetail ?? '')
          : styles.tooltipDetail({ class: slotClasses?.tooltipDetail })}
      >
        {fmtValue(tooltipDatum.link.value)}
        {#if totalFlow > 0}
          · {fmtPercent((tooltipDatum.link.value / totalFlow) * 100)}
        {/if}
      </span>
    {/if}
  </div>

  <!-- Screen-reader table. `sr-only` lives on a wrapper div, never on the
       table itself: a table treats `width: 1px` as a minimum, and `sr-only`'s
       `white-space: nowrap` stretches it thousands of pixels wide — absolutely
       positioned, that turns every scroll container above it into a horizontal
       phantom scroller. The div clamps to 1px and clips. -->
  <div class="sr-only">
    <table>
      <caption>{ariaSummary}</caption>
      <thead>
        <tr>
          <th scope="col">{bt('sankey.source')}</th>
          <th scope="col">{bt('sankey.target')}</th>
          <th scope="col">{bt('sankey.value')}</th>
        </tr>
      </thead>
      <tbody>
        {#each links as link, i (linkKey(link.source, link.target, i))}
          <tr>
            <td>{nodeLabelById(link.source)}</td>
            <td>{nodeLabelById(link.target)}</td>
            <td>{fmtValue(link.value)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>
