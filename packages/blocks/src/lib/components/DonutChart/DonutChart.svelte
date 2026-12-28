<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import { arcPath, chartNumberFormatter, seriesColor } from '#lib/internal/charts/utils.js';
  import {
    type ChartVariants,
    chartSlotResolver,
    chartVariants
  } from '#lib/internal/charts/variants.js';
  import { percentFormatter } from '#lib/internal/percent.js';
  import { getBlocksConfig, resolveSlotClasses } from '#lib/provider/index.js';
  import type { DonutChartProps } from './index';

  let {
    data,
    size = 220,
    innerRadiusRatio = 0.6,
    padAngle = 0,
    formatValue,
    locale,
    showTotal = false,
    totalLabel,
    showLegend = true,
    ariaLabel,
    // Out of rest and onto the svg, which carries role="img": on the figure
    // the rest lands on, they would name the figure and leave the image
    // unnamed.
    'aria-label': restAriaLabel,
    'aria-labelledby': ariaLabelledby,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    ...rest
  }: DonutChartProps = $props();

  const blocksConfig = getBlocksConfig();
  const bt = useBlocksI18n();
  const i18n = useI18n();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  // The one non-default chart layout. Read by both the styling call and the
  // override cascade, so a rule keyed `{ layout: 'donut' }` cannot see a
  // different shape than the one being painted.
  const variantProps: ChartVariants = { layout: 'donut' };
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'DonutChart',
      preset,
      variantProps,
      slotClassesProp,
      chartVariants.config
    )
  );
  const slot = $derived(chartSlotResolver(unstyled, slotClasses, variantProps));

  const resolvedLocale = $derived(resolveDateLocale(locale, i18n.locale));
  const pct = $derived(percentFormatter(resolvedLocale, 0));
  // Each slice's value as the ring counts it: at or below zero, none.
  const ringValues = $derived(data.map((d) => Math.max(0, d.value)));
  const total = $derived(ringValues.reduce((sum, value) => sum + value, 0));
  const fmt = $derived(formatValue ?? chartNumberFormatter(resolvedLocale, { largest: total }));

  const TAU = Math.PI * 2;
  const pad = $derived((padAngle * Math.PI) / 180);

  interface Segment {
    d: string;
    color: string;
    label: string;
    value: number;
    percent: number;
  }

  const segments = $derived.by<Segment[]>(() => {
    if (total <= 0) return [];
    const center = size / 2;
    const outer = size / 2;
    const inner = outer * Math.min(0.95, Math.max(0, innerRadiusRatio));
    // A gap sits between two slices with a share; one alone closes the ring.
    const half = ringValues.filter((value) => value > 0).length > 1 ? pad / 2 : 0;
    let angle = 0;
    return data.map((d, i) => {
      const value = ringValues[i];
      const sweep = (value / total) * TAU;
      const start = angle + half;
      const end = angle + sweep - half;
      angle += sweep;
      return {
        d: end > start ? arcPath(center, center, outer, inner, start, end) : '',
        color: seriesColor(i, d.color),
        label: d.label,
        value,
        percent: (value / total) * 100
      };
    });
  });

  const resolvedAriaLabel = $derived(
    ariaLabel ??
      restAriaLabel ??
      bt('chart.donutSummary', { segments: data.length, total: fmt(total) })
  );
</script>

<figure {...rest} class={slot('root', className)}>
  <svg
    class={slot('svg')}
    viewBox="0 0 {size} {size}"
    role="img"
    aria-label={resolvedAriaLabel}
    aria-labelledby={ariaLabelledby}
    style="max-width: {size}px; height: auto;"
  >
    {#each segments as seg, i (`${seg.label} ${i}`)}
      {#if seg.d}
        <path class={slot('arc')} d={seg.d} fill={seg.color}>
          <title>{seg.label}: {fmt(seg.value)} ({pct(seg.percent)})</title>
        </path>
      {/if}
    {/each}

    {#if showTotal && innerRadiusRatio > 0}
      <text
        x={size / 2}
        y={size / 2}
        text-anchor="middle"
        dy={totalLabel ? '-0.1em' : '0.32em'}
        class={slot('centerLabel')}
      >
        {fmt(total)}
      </text>
      {#if totalLabel}
        <text
          x={size / 2}
          y={size / 2}
          text-anchor="middle"
          dy="1.25em"
          class={slot('centerSubLabel')}
        >
          {totalLabel}
        </text>
      {/if}
    {/if}
  </svg>

  {#if showLegend}
    <ul class={slot('legend')}>
      {#each data as d, i (`${d.label} ${i}`)}
        <li class={slot('legendItem')}>
          <span class={slot('legendSwatch')} style="background-color: {seriesColor(i, d.color)}"
          ></span>
          {d.label}
        </li>
      {/each}
    </ul>
  {/if}

  <div class="sr-only">
    <table>
      <caption>{resolvedAriaLabel}</caption>
      <thead>
        <tr>
          <th scope="col">{bt('chart.segment')}</th>
          <th scope="col">{bt('chart.value')}</th>
          <th scope="col">{bt('chart.share')}</th>
        </tr>
      </thead>
      <tbody>
        {#each data as d, i (`${d.label} ${i}`)}
          <tr>
            <th scope="row">{d.label}</th>
            <td>{fmt(ringValues[i])}</td>
            <td>{pct(total > 0 ? (ringValues[i] / total) * 100 : 0)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</figure>
