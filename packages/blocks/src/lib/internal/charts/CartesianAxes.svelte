<svelte:options namespace="svg" />

<script lang="ts">
  import type { LabelWidths } from './label-widths.svelte';
  import type { CartesianDatum, ChartPlot } from './types';
  import { labelStep, linearScale, type niceScale } from './utils';
  import type { chartSlotResolver } from './variants';

  let {
    data,
    plot,
    nice,
    formatTick,
    labelX,
    widths,
    showGrid,
    showZero = false,
    slotClass
  }: {
    data: readonly CartesianDatum[];
    plot: ChartPlot;
    nice: ReturnType<typeof niceScale>;
    formatTick: (value: number) => string;
    /** Centre of the category label at `index`. */
    labelX: (index: number) => number;
    widths: LabelWidths;
    showGrid: boolean;
    /** Draw the line at zero, which has to be inside the scale. */
    showZero?: boolean;
    slotClass: ReturnType<typeof chartSlotResolver>;
  } = $props();

  const y = $derived(linearScale([nice.min, nice.max], [plot.innerHeight, 0]));
  const labels = $derived(
    data.map((datum, i) => {
      const width = widths.of(datum.label);
      // Inside the chart, 2px from its edge: the last point of a line stands at the end
      // of the plot.
      const leftmost = width / 2 + 2 - plot.margin.left;
      const rightmost = plot.innerWidth + plot.margin.right - width / 2 - 2;
      return { x: Math.max(leftmost, Math.min(labelX(i), rightmost)), width };
    })
  );
  const step = $derived(labelStep(labels));

  const labelClass = $derived(slotClass('axisLabel'));
  function texts(): string[] {
    void labelClass;
    return [...nice.ticks.map((tick) => formatTick(tick)), ...data.map((datum) => datum.label)];
  }
</script>

{#if showGrid}
  <g class={slotClass('grid')} aria-hidden="true">
    {#each nice.ticks as tick (tick)}
      <line x1="0" x2={plot.innerWidth} y1={y(tick)} y2={y(tick)} />
    {/each}
  </g>
{/if}

<!-- value axis -->
<g class={slotClass('axis')} aria-hidden="true" {@attach widths.measure(texts)}>
  {#each nice.ticks as tick (tick)}
    <text x="-8" y={y(tick)} dy="0.32em" text-anchor="end" class={labelClass}>
      {formatTick(tick)}
    </text>
  {/each}
  {#if showZero}
    <line class={slotClass('axisLine')} x1="0" x2={plot.innerWidth} y1={y(0)} y2={y(0)} />
  {/if}
</g>

<!-- category axis -->
<g class={slotClass('axis')} aria-hidden="true">
  {#each data as datum, i (`${datum.label} ${i}`)}
    {#if i % step === 0}
      <text x={labels[i].x} y={plot.innerHeight + 16} text-anchor="middle" class={labelClass}>
        {datum.label}
      </text>
    {/if}
  {/each}
</g>
