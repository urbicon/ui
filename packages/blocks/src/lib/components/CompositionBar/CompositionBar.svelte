<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import { chartNumberFormatter } from '#lib/internal/charts/utils.js';
  import { eachKeys } from '#lib/internal/each-keys.js';
  import { percentFormatter } from '#lib/internal/percent.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import { barShares } from './bar-shares';
  import { type CompositionBarVariants, compositionBarVariants } from './composition-bar.variants';
  import type { CompositionBarIntent, CompositionBarProps, CompositionItem } from './index';

  const bt = useBlocksI18n();
  const i18n = useI18n();

  const theme = useThemeProps('CompositionBar', () => preset);

  let {
    preset,
    items,
    total: totalOverride,
    formatValue,
    formatPercent,
    intent = theme.intent ?? 'primary',
    orientation = 'horizontal',
    size = theme.size ?? 'md',
    legendPlacement = 'bottom',
    showLegend = true,
    showPercentages = true,
    showTotal = false,
    showValues = false,
    totalLabel,
    minSegmentPercent = 1.5,
    onItemSelect,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    legendItem: legendItemSnippet,
    tooltip: tooltipSnippet,
    // Onto the group inside, which has the role that a name needs.
    'aria-label': ariaLabel,
    'aria-labelledby': ariaLabelledby,
    'aria-describedby': ariaDescribedby,
    ...restProps
  }: CompositionBarProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const variantProps: CompositionBarVariants = $derived({
    orientation,
    size,
    legendPlacement
  });

  const styles = $derived(compositionBarVariants(variantProps));

  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'CompositionBar',
      preset,
      variantProps,
      slotClassesProp,
      compositionBarVariants.config
    )
  );

  let barRef = $state<HTMLDivElement>();
  let hoveredKey = $state<string | null>(null);

  const itemsSum = $derived(items.reduce((s, i) => s + Math.max(0, i.value), 0));

  // Console warning when an explicit total < Σ items.value
  let warnedKey = '';
  $effect(() => {
    const key = `${totalOverride}|${itemsSum}`;
    if (key === warnedKey) return;
    warnedKey = key;
    if (totalOverride !== undefined && totalOverride > 0 && totalOverride < itemsSum) {
      console.warn(
        `[CompositionBar] total (${totalOverride}) < Σ items.value (${itemsSum}). ` +
          'Bar is scaled to 100 % of the items; the total override is ignored.'
      );
    }
  });

  // Effective scaling base: for total<Σ the sum is used (override ignored),
  // for total>Σ the remainder is rendered as a neutral rest segment.
  const scaleBase = $derived.by(() => {
    if (totalOverride === undefined) return itemsSum || 1;
    if (totalOverride <= 0) return itemsSum || 1;
    return Math.max(totalOverride, itemsSum) || 1;
  });

  const restValue = $derived(Math.max(0, scaleBase - itemsSum));

  // Raw percentage of each item + the rest segment, if any
  const rawPercents = $derived(items.map((i) => (Math.max(0, i.value) / scaleBase) * 100));
  const restPercent = $derived((restValue / scaleBase) * 100);

  // What the bar draws; the names, the summary and the table keep the raw
  // percents above.
  const shares = $derived(
    barShares(rawPercents, restPercent, Math.max(0, Math.min(20, minSegmentPercent)))
  );

  const locale = $derived(resolveDateLocale(undefined, i18n.locale));
  const fmtValue = $derived(formatValue ?? chartNumberFormatter(locale, { largest: scaleBase }));
  const fmtPercent = $derived(formatPercent ?? percentFormatter(locale, 1));

  // The accessible name of an item's segment and of its legend row. It has to
  // contain the row's visible text, label, value and percent in that order
  // (WCAG 2.5.3). No parentheses around the percent: axe drops a parenthetical
  // before it compares, so "Gas: 60 (60.0%)" fails against "Gas 60 · 60.0%".
  const itemName = (item: CompositionItem, percent: number) =>
    `${item.label}: ${fmtValue(item.value)}, ${fmtPercent(percent)}`;

  // One key per item for the three loops and the hover, distinct even when ids
  // repeat or one equals the position an item without an id falls back to.
  // `typeof` keeps the id `1` apart from `'1'`.
  const itemKeys = $derived(
    eachKeys(items, (item, index) =>
      item.id === undefined ? `index:${index}` : `${typeof item.id}:${item.id}`
    )
  );

  // Readable text color on the segment background (for showValues). Not a
  // variant axis like `fill` and `intent`: the element it lands on carries no
  // slot, so there is no consumer entry for it to be folded against.
  const onColorClass: Record<CompositionBarIntent, string> = {
    primary: 'text-text-on-primary',
    secondary: 'text-text-on-fill',
    success: 'text-text-on-fill',
    warning: 'text-text-on-warning',
    danger: 'text-text-on-fill',
    neutral: 'text-text-on-fill'
  };
  /** The item's own intent, falling back to the component's. */
  function itemIntent(item: CompositionItem): CompositionBarIntent {
    return item.intent ?? intent;
  }
  /** An explicit `color` paints through an inline style, so no fill class. */
  function itemFill(item: CompositionItem): CompositionBarIntent | undefined {
    return item.color ? undefined : itemIntent(item);
  }
  function getOnColorClass(item: CompositionItem) {
    if (item.color) return 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.4)]';
    return onColorClass[item.intent ?? intent];
  }
  function handleSelect(item: CompositionItem, index: number) {
    onItemSelect?.(item, index);
  }

  function handleSegmentKeydown(event: KeyboardEvent, item: CompositionItem, index: number) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleSelect(item, index);
      return;
    }

    // DOM-based navigation: items with value=0 are not rendered, so the item
    // index can differ from the DOM index. Navigate directly between the
    // segments that are actually rendered.
    const segments = Array.from(
      barRef?.querySelectorAll<HTMLElement>('[data-composition-segment]') ?? []
    );
    if (segments.length === 0) return;
    const current = segments.indexOf(event.currentTarget as HTMLElement);
    if (current === -1) return;

    let nextIdx: number | null = null;
    const lastIdx = segments.length - 1;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIdx = Math.min(lastIdx, current + 1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIdx = Math.max(0, current - 1);
    } else if (event.key === 'Home') {
      nextIdx = 0;
    } else if (event.key === 'End') {
      nextIdx = lastIdx;
    }

    if (nextIdx !== null && nextIdx !== current) {
      event.preventDefault();
      segments[nextIdx]?.focus();
    }
  }

  // ARIA summary: "Composition: 382,242 (4 shares) — Gas 57.7%, Power 29.5%, ..."
  const ariaSummary = $derived.by(() => {
    const totalText = fmtValue(scaleBase);
    const parts = items
      .map((item, i) => {
        const pctTxt = fmtPercent(rawPercents[i]);
        return `${item.label} ${pctTxt}`;
      })
      .join(', ');
    return bt('compositionBar.summary', {
      total: totalText,
      count: String(items.length),
      parts
    });
  });

  const resolvedTotalLabel = $derived(totalLabel ?? bt('compositionBar.total'));
</script>

<div
  class={unstyled
    ? resolveClassChain(slotClasses?.wrapper, className)
    : styles.wrapper({ class: [slotClasses?.wrapper, className] })}
  {...restProps}
>
  <!-- Bar + optional total header -->
  <div
    class={unstyled
      ? (slotClasses?.barWrapper ?? '')
      : styles.barWrapper({ class: slotClasses?.barWrapper })}
  >
    {#if showTotal}
      <div
        class={unstyled ? (slotClasses?.total ?? '') : styles.total({ class: slotClasses?.total })}
      >
        <span
          class={unstyled
            ? (slotClasses?.totalLabel ?? '')
            : styles.totalLabel({ class: slotClasses?.totalLabel })}
        >
          {resolvedTotalLabel}
        </span>
        <span>{fmtValue(scaleBase)}</span>
      </div>
    {/if}

    <!-- Bar — role="group", not "img": img flattens the subtree in the
         accessibility tree, which would hide the interactive segment <button>s
         inside. Convention: interactive charts (Sankey, CompositionBar) are a
         named group; purely static charts (ChartFrame, DonutChart) keep
         role="img" — atomic is only correct without interactive descendants. -->
    <!-- biome-ignore lint/a11y/useSemanticElements: a fieldset would add its UA border, padding and min-inline-size for the same group role and name -->
    <div
      bind:this={barRef}
      role="group"
      aria-label={ariaLabel ?? ariaSummary}
      aria-labelledby={ariaLabelledby}
      aria-describedby={ariaDescribedby}
      class={unstyled ? (slotClasses?.bar ?? '') : styles.bar({ class: slotClasses?.bar })}
    >
      {#each items as item, index (itemKeys[index])}
        {const pct = $derived(shares.segments[index])}
        {const rawPct = $derived(rawPercents[index])}
        {const k = $derived(itemKeys[index])}
        {const isHovered = $derived(hoveredKey === k)}
        {#if pct > 0}
          <!-- Vertical sizes by proportional flex: the bar's height comes from
               min-h (h-full resolves against an auto parent), so it is
               indefinite, and a percentage height or flex-basis against it
               falls back to the content. Hence a `0px` basis: with `0%`, a
               segment's value text or the rest's percent adds its own height
               to its share. A part whose share is shorter than its text line
               still grows to that line (min-height: auto). -->
          <div
            class={unstyled
              ? (slotClasses?.segmentWrapper ?? '')
              : styles.segmentWrapper({ class: slotClasses?.segmentWrapper })}
            style={orientation === 'horizontal' ? `width: ${pct}%` : `flex: ${pct} 1 0px`}
          >
            <button
              type="button"
              data-composition-segment
              data-segment-id={item.id ?? index}
              class={unstyled
                ? (slotClasses?.segment ?? '')
                : styles.segment({
                    intent: itemIntent(item),
                    fill: itemFill(item),
                    dimmed: hoveredKey !== null && !isHovered,
                    class: slotClasses?.segment
                  })}
              style={item.color ? `background-color: ${item.color}` : undefined}
              aria-label={itemName(item, rawPct)}
              tabindex="0"
              onmouseenter={() => (hoveredKey = k)}
              onmouseleave={() => (hoveredKey = null)}
              onfocus={() => (hoveredKey = k)}
              onblur={() => (hoveredKey = null)}
              onclick={() => handleSelect(item, index)}
              onkeydown={(e) => handleSegmentKeydown(e, item, index)}
            >
              {#if showValues && rawPct >= 8}
                <span
                  aria-hidden="true"
                  class={[
                    'text-3xs pointer-events-none truncate px-1.5 font-medium tabular-nums',
                    !unstyled && getOnColorClass(item)
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {fmtValue(item.value)}
                </span>
              {/if}
            </button>
            <span
              aria-hidden="true"
              class={unstyled
                ? (slotClasses?.tooltip ?? '')
                : styles.tooltip({ class: slotClasses?.tooltip })}
            >
              {#if tooltipSnippet}
                {@render tooltipSnippet(item, rawPct)}
              {:else}
                <span
                  class={unstyled
                    ? (slotClasses?.tooltipLabel ?? '')
                    : styles.tooltipLabel({ class: slotClasses?.tooltipLabel })}
                >
                  {item.label}
                </span>
                <span
                  class={unstyled
                    ? (slotClasses?.tooltipDetail ?? '')
                    : styles.tooltipDetail({ class: slotClasses?.tooltipDetail })}
                >
                  {fmtValue(item.value)}
                  {#if showPercentages}
                    · {fmtPercent(rawPct)}{/if}
                </span>
              {/if}
            </span>
          </div>
        {/if}
      {/each}

      {#if shares.rest > 0}
        <!-- Vertical by proportional flex on a `0px` basis, as the segments.
             Sized by its drawn share, labelled with its raw one. -->
        <div
          class={unstyled
            ? (slotClasses?.segmentRest ?? '')
            : styles.segmentRest({ class: slotClasses?.segmentRest })}
          style={orientation === 'horizontal'
            ? `width: ${shares.rest}%`
            : `flex: ${shares.rest} 1 0px`}
          aria-hidden="true"
        >
          {#if shares.rest >= 5}{fmtPercent(restPercent)}{/if}
        </div>
      {/if}
    </div>

    <!-- Screen-reader table as a backup. `sr-only` lives on a wrapper div,
         never on the table itself: a table treats `width: 1px` as a minimum,
         and `sr-only`'s `white-space: nowrap` stretches it thousands of pixels
         wide — absolutely positioned, that turns every scroll container above
         it into a horizontal phantom scroller. The div clamps to 1px and
         clips. -->
    <div class="sr-only">
      <table>
        <caption>{ariaSummary}</caption>
        <thead>
          <tr>
            <th scope="col">{bt('compositionBar.share')}</th>
            <th scope="col">{bt('compositionBar.value')}</th>
            <th scope="col">{bt('compositionBar.percent')}</th>
          </tr>
        </thead>
        <tbody>
          {#each items as item, index (itemKeys[index])}
            <tr>
              <td>{item.label}</td>
              <td>{fmtValue(item.value)}</td>
              <td>{fmtPercent(rawPercents[index])}</td>
            </tr>
          {/each}
          {#if restValue > 0}
            <tr>
              <td>{resolvedTotalLabel} ({bt('compositionBar.remaining')})</td>
              <td>{fmtValue(restValue)}</td>
              <td>{fmtPercent(restPercent)}</td>
            </tr>
          {/if}
        </tbody>
      </table>
    </div>
  </div>

  <!-- Legend -->
  {#if showLegend}
    <ul
      class={unstyled ? (slotClasses?.legend ?? '') : styles.legend({ class: slotClasses?.legend })}
    >
      {#each items as item, index (itemKeys[index])}
        {const k = $derived(itemKeys[index])}
        {const rawPct = $derived(rawPercents[index])}
        {const isHovered = $derived(hoveredKey === k)}
        <!-- So that a label with too little room is cut off, not the page widened. -->
        <li class={unstyled ? undefined : 'min-w-0'}>
          <button
            type="button"
            class={unstyled
              ? (slotClasses?.legendItem ?? '')
              : styles.legendItem({
                  intent: itemIntent(item),
                  isHovered,
                  dimmed: hoveredKey !== null && !isHovered,
                  class: slotClasses?.legendItem
                })}
            aria-label={itemName(item, rawPct)}
            onmouseenter={() => (hoveredKey = k)}
            onmouseleave={() => (hoveredKey = null)}
            onfocus={() => (hoveredKey = k)}
            onblur={() => (hoveredKey = null)}
            onclick={() => handleSelect(item, index)}
          >
            {#if legendItemSnippet}
              {@render legendItemSnippet(item, rawPct)}
            {:else}
              <span
                class={unstyled
                  ? (slotClasses?.legendDot ?? '')
                  : styles.legendDot({ fill: itemFill(item), class: slotClasses?.legendDot })}
                style={item.color ? `background-color: ${item.color}` : ''}
                aria-hidden="true"
              ></span>
              <span
                class={unstyled
                  ? (slotClasses?.legendLabel ?? '')
                  : styles.legendLabel({ class: slotClasses?.legendLabel })}
              >
                {item.label}
              </span>
              <span
                class={unstyled
                  ? (slotClasses?.legendValue ?? '')
                  : styles.legendValue({ class: slotClasses?.legendValue })}
              >
                {fmtValue(item.value)}{showPercentages ? ` · ${fmtPercent(rawPct)}` : ''}
              </span>
            {/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</div>
