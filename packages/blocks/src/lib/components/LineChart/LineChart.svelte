<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import CartesianAxes from '#lib/internal/charts/CartesianAxes.svelte';
  import { LabelWidths } from '#lib/internal/charts/label-widths.svelte.js';
  import type { ChartSeries } from '#lib/internal/charts/types.js';
  import type { ChartPoint } from '#lib/internal/charts/utils.js';
  import {
    chartNumberFormatter,
    extent,
    linearScale,
    linePath,
    niceScale,
    seriesColor,
    valueAxisMargin
  } from '#lib/internal/charts/utils.js';
  import {
    type ChartVariants,
    chartSlotResolver,
    chartVariants
  } from '#lib/internal/charts/variants.js';
  import { getBlocksConfig, resolveSlotClasses } from '#lib/provider/index.js';
  import ChartFrame from '../ChartFrame/ChartFrame.svelte';
  import type { LineChartProps } from './index';

  let {
    data,
    series: seriesProp,
    height = 240,
    width,
    margin,
    formatValue,
    locale,
    showPoints = true,
    showLegend = true,
    showGrid = true,
    includeZero = false,
    ariaLabel,
    // A plain aria-label names the chart as `ariaLabel` does. Left in rest it
    // would reach ChartFrame, which ranks it below the generated summary.
    'aria-label': restAriaLabel,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    ...rest
  }: LineChartProps = $props();

  const blocksConfig = getBlocksConfig();
  const bt = useBlocksI18n();
  const i18n = useI18n();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  // Cartesian is the shape these charts render, and it is named rather than
  // left to the config default: the same value reaches the styling call and
  // the override cascade, so a rule keyed on the layout cannot see a shape
  // other than the one being painted.
  const variantProps: ChartVariants = { layout: 'cartesian' };
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'LineChart',
      preset,
      variantProps,
      slotClassesProp,
      chartVariants.config
    )
  );
  const slot = $derived(chartSlotResolver(unstyled, slotClasses, variantProps));

  const seriesCount = $derived(
    Math.max(1, seriesProp?.length ?? 0, ...data.map((d) => d.values.length))
  );
  const resolvedSeries = $derived<ChartSeries[]>(
    seriesProp && seriesProp.length > 0
      ? seriesProp
      : Array.from({ length: seriesCount }, (_, i) => ({
          label: bt('chart.series', { index: i + 1 })
        }))
  );

  const resolvedLocale = $derived(resolveDateLocale(locale, i18n.locale));

  const domain = $derived.by<[number, number]>(() => {
    const all = data.flatMap((d) => resolvedSeries.map((_s, si) => d.values[si] ?? 0));
    return extent(all);
  });
  const nice = $derived(niceScale(domain[0], domain[1], 5, includeZero));
  const largest = $derived(Math.max(Math.abs(nice.min), Math.abs(nice.max)));
  const fmt = $derived(formatValue ?? chartNumberFormatter(resolvedLocale, { largest }));
  const formatTick = $derived(
    formatValue ?? chartNumberFormatter(resolvedLocale, { largest, decimals: nice.decimals })
  );
  const widths = new LabelWidths();
  const frameMargin = $derived({
    ...margin,
    left: margin?.left ?? valueAxisMargin(nice.ticks.map((tick) => widths.of(formatTick(tick))))
  });

  // Point x-positions span the full plot width (first at 0, last at innerWidth).
  function xAt(index: number, innerWidth: number): number {
    return data.length <= 1 ? innerWidth / 2 : (index / (data.length - 1)) * innerWidth;
  }

  interface SeriesLine {
    color: string;
    label: string;
    d: string;
    points: ChartPoint[];
  }

  function computeLines(innerWidth: number, innerHeight: number): SeriesLine[] {
    const y = linearScale([nice.min, nice.max], [innerHeight, 0]);
    return resolvedSeries.map((s, si) => {
      const points: ChartPoint[] = data.map((d, i) => [xAt(i, innerWidth), y(d.values[si] ?? 0)]);
      return { color: seriesColor(si, s.color), label: s.label, d: linePath(points), points };
    });
  }

  const resolvedAriaLabel = $derived(
    ariaLabel ??
      restAriaLabel ??
      bt('chart.lineSummary', { points: data.length, series: resolvedSeries.length })
  );
</script>

<ChartFrame
  {height}
  {width}
  margin={frameMargin}
  ariaLabel={resolvedAriaLabel}
  {unstyled}
  {slotClasses}
  class={className}
  {...rest}
>
  {#snippet children(plot)}
    {const lines = $derived(computeLines(plot.innerWidth, plot.innerHeight))}

    <CartesianAxes
      {data}
      {plot}
      {nice}
      {formatTick}
      labelX={(i) => xAt(i, plot.innerWidth)}
      {widths}
      {showGrid}
      slotClass={slot}
    />

    <!-- series -->
    {#each lines as line, si (`${line.label} ${si}`)}
      <path
        class={slot('mark')}
        d={line.d}
        fill="none"
        stroke={line.color}
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
      {#if showPoints}
        {#each line.points as point, pi (pi)}
          <circle class={slot('point')} cx={point[0]} cy={point[1]} r="2.5" fill={line.color}>
            <title
              >{line.label ? `${line.label} — ` : ''}{data[pi].label}: {fmt(
                data[pi].values[si] ?? 0
              )}</title
            >
          </circle>
        {/each}
      {/if}
    {/each}
  {/snippet}

  {#snippet legend()}
    {#if showLegend && resolvedSeries.length > 1}
      <ul class={slot('legend')}>
        {#each resolvedSeries as s, i (`${s.label} ${i}`)}
          <li class={slot('legendItem')}>
            <span class={slot('legendSwatch')} style="background-color: {seriesColor(i, s.color)}"
            ></span>
            {s.label}
          </li>
        {/each}
      </ul>
    {/if}
  {/snippet}

  {#snippet fallback()}
    <table>
      <caption>{resolvedAriaLabel}</caption>
      <thead>
        <tr>
          <th scope="col">{bt('chart.category')}</th>
          {#each resolvedSeries as s, i (`${s.label} ${i}`)}
            <th scope="col">{s.label || bt('chart.series', { index: i + 1 })}</th>
          {/each}
        </tr>
      </thead>
      <tbody>
        {#each data as datum, di (`${datum.label} ${di}`)}
          {const cells = $derived(resolvedSeries.map((_s, si) => datum.values[si] ?? 0))}
          <tr>
            <th scope="row">{datum.label}</th>
            {#each cells as cell, ci (ci)}
              <td>{fmt(cell)}</td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  {/snippet}
</ChartFrame>
