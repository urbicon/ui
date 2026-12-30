<script lang="ts">
  import { ChartFrame } from '@urbicon-ui/blocks';

  // Your own domain data — ChartFrame stays data-agnostic.
  const data = [
    { day: 'Mon', value: 12 },
    { day: 'Tue', value: 18 },
    { day: 'Wed', value: 14 },
    { day: 'Thu', value: 22 },
    { day: 'Fri', value: 19 },
    { day: 'Sat', value: 26 },
    { day: 'Sun', value: 24 }
  ];
</script>

<!--
  ChartFrame measures its width and hands the drawable plot geometry to the
  `children` snippet. You map your data onto `innerWidth`/`innerHeight` and draw
  raw SVG marks — here a baseline, a trend line and data points.
-->
<ChartFrame height={200} ariaLabel="Weekly values" class="max-w-md">
  {#snippet children({ innerWidth, innerHeight })}
    {const max = $derived(Math.max(...data.map(({ value }) => value)))}
    {const points = $derived(
      data.map(({ day, value }, i) => ({
        day,
        x: (i / (data.length - 1)) * innerWidth,
        y: innerHeight - (value / max) * innerHeight
      }))
    )}
    <line x1="0" y1={innerHeight} x2={innerWidth} y2={innerHeight} class="stroke-border-default" />
    <polyline
      points={points.map((p) => `${p.x},${p.y}`).join(' ')}
      fill="none"
      class="stroke-primary"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    {#each points as p (p.day)}
      <circle cx={p.x} cy={p.y} r="3.5" class="fill-primary" />
    {/each}
  {/snippet}
</ChartFrame>
