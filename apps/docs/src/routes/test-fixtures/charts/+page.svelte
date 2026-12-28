<script lang="ts">
  import { AreaChart, BarChart, DonutChart, LineChart } from '@urbicon-ui/blocks';

  // What jsdom cannot measure: how wide a label is, and whether an arc shows.
  const days = Array.from({ length: 31 }, (_, i) => ({ label: `Mar ${i + 1}`, values: [i] }));
  const dates = Array.from({ length: 90 }, (_, i) => ({
    label: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
    values: [i * 30_000]
  }));
  const months = [
    'JANUAR',
    'Februar',
    'März',
    'April',
    'Mai',
    'Juni',
    'Juli',
    'August',
    'September',
    'Oktober',
    'November',
    'DEZEMBER'
  ].map((label, i) => ({ label, values: [i / 10_000] }));
  const cities = ['東京都', '大阪府', '神奈川県', '北海道', '서울특별시', '부산광역시'].map(
    (label, i) => ({ label, values: [i * 400_000] })
  );
  // Narrow letters: an estimate by the number of characters leaves the second one out.
  const pair = ['Filialliste Lilienthal', 'Titel still filtern'].map((label, i) => ({
    label,
    values: [i]
  }));
  const sets = { days, dates, months, cities, pair };
</script>

<main class="flex flex-col gap-6 p-6">
  <h1>Charts</h1>
  {#each Object.entries(sets) as [name, data] (name)}
    <section data-testid="axes-{name}" class="flex flex-col gap-4">
      <BarChart {data} height={120} />
      <LineChart {data} height={120} />
      <AreaChart {data} height={120} />
    </section>
  {/each}
  <section data-testid="axes-large" class="flex flex-col gap-4">
    <BarChart data={dates} height={120} slotClasses={{ axisLabel: 'text-lg' }} />
    <LineChart data={dates} height={120} slotClasses={{ axisLabel: 'text-lg uppercase' }} />
    <AreaChart data={months} height={120} slotClasses={{ axisLabel: 'text-lg tracking-widest' }} />
  </section>
  <section data-testid="no-values">
    <LineChart data={dates} height={120} formatValue={() => ''} />
  </section>
  <!-- `width` keeps the frame from reporting a new size when the test shows it. -->
  <section data-testid="shown-later" hidden>
    <LineChart data={dates} height={120} width={600} slotClasses={{ axisLabel: 'text-lg' }} />
  </section>
  <DonutChart
    data-testid="sliver"
    data={[
      { label: 'Up', value: 1_000_000 },
      { label: 'Down', value: 5 }
    ]}
  />
</main>
