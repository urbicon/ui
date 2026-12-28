<script lang="ts">
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { useBlocksI18n } from '#lib';
  import CartesianAxes from '#lib/internal/charts/CartesianAxes.svelte';
  import { LabelWidths } from '#lib/internal/charts/label-widths.svelte.js';
  import type { ChartSeries } from '#lib/internal/charts/types.js';
  import {
    bandScale,
    chartNumberFormatter,
    extent,
    linearScale,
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
  import type { BarChartProps } from './index';

  let {
    data,
    series: seriesProp,
    stacked = false,
    height = 240,
    width,
    margin,
    formatValue,
    locale,
    showLegend = true,
    showGrid = true,
    ariaLabel,
    // A plain aria-label names the chart as `ariaLabel` does. Left in rest it
    // would reach ChartFrame, which ranks it below the generated summary.
    'aria-label': restAriaLabel,
    class: className,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    ...rest
  }: BarChartProps = $props();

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
      'BarChart',
      preset,
      variantProps,
      slotClassesProp,
      chartVariants.config
    )
  );
  const slot = $derived(chartSlotResolver(unstyled, slotClasses, variantProps));

  // Resolve series: explicit prop wins; otherwise derive one entry per value
  // column found in the data (single bars when each datum has one value).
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

  // Value-axis domain — pixel-independent, so it lives in the script.
  const domain = $derived.by<[number, number]>(() => {
    if (stacked) {
      let max = 0;
      let min = 0;
      for (const d of data) {
        let pos = 0;
        let neg = 0;
        resolvedSeries.forEach((_s, si) => {
          const v = d.values[si] ?? 0;
          if (v >= 0) pos += v;
          else neg += v;
        });
        if (pos > max) max = pos;
        if (neg < min) min = neg;
      }
      return [min, max];
    }
    const all = data.flatMap((d) => resolvedSeries.map((_s, si) => d.values[si] ?? 0));
    return extent(all);
  });

  const nice = $derived(niceScale(domain[0], domain[1], 5, true));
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

  interface BarRect {
    x: number;
    y: number;
    width: number;
    height: number;
    color: string;
    value: number;
    datumIndex: number;
    seriesIndex: number;
    label: string;
    seriesLabel: string;
  }

  // Pure layout — called inside the ChartFrame snippet where the measured plot
  // dimensions are available.
  function computeBars(innerWidth: number, innerHeight: number): BarRect[] {
    const bands = bandScale(data.length, [0, innerWidth], 0.25);
    const y = linearScale([nice.min, nice.max], [innerHeight, 0]);
    const zeroY = y(0);
    const rects: BarRect[] = [];

    data.forEach((datum, di) => {
      const bandX = bands.position(di);
      if (stacked) {
        let posAcc = 0;
        let negAcc = 0;
        resolvedSeries.forEach((s, si) => {
          const v = datum.values[si] ?? 0;
          const base = v >= 0 ? posAcc : negAcc;
          const top = base + v;
          const yTop = y(Math.max(base, top));
          const yBottom = y(Math.min(base, top));
          rects.push({
            x: bandX,
            y: yTop,
            width: bands.bandwidth,
            height: Math.max(0, yBottom - yTop),
            color: seriesColor(si, s.color),
            value: v,
            datumIndex: di,
            seriesIndex: si,
            label: datum.label,
            seriesLabel: s.label
          });
          if (v >= 0) posAcc = top;
          else negAcc = top;
        });
      } else {
        const inner = bandScale(resolvedSeries.length, [bandX, bandX + bands.bandwidth], 0.1);
        resolvedSeries.forEach((s, si) => {
          const v = datum.values[si] ?? 0;
          const yv = y(v);
          rects.push({
            x: inner.position(si),
            y: Math.min(zeroY, yv),
            width: inner.bandwidth,
            height: Math.abs(yv - zeroY),
            color: seriesColor(si, s.color),
            value: v,
            datumIndex: di,
            seriesIndex: si,
            label: datum.label,
            seriesLabel: s.label
          });
        });
      }
    });
    return rects;
  }

  const resolvedAriaLabel = $derived(
    ariaLabel ??
      restAriaLabel ??
      bt('chart.barSummary', { categories: data.length, series: resolvedSeries.length })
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
    {const bands = $derived(bandScale(data.length, [0, plot.innerWidth], 0.25))}
    {const bars = $derived(computeBars(plot.innerWidth, plot.innerHeight))}

    <CartesianAxes
      {data}
      {plot}
      {nice}
      {formatTick}
      labelX={bands.center}
      {widths}
      {showGrid}
      showZero
      slotClass={slot}
    />

    <!-- bars -->
    <g>
      {#each bars as bar (`${bar.datumIndex}:${bar.seriesIndex}`)}
        <rect
          class={slot('bar')}
          x={bar.x}
          y={bar.y}
          width={bar.width}
          height={bar.height}
          rx="1"
          fill={bar.color}
        >
          <title
            >{bar.seriesLabel ? `${bar.seriesLabel} — ` : ''}{bar.label}: {fmt(bar.value)}</title
          >
        </rect>
      {/each}
    </g>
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
