<script lang="ts">
  import { SpecTable } from '@urbicon-ui/blocks';

  const costs = [
    { name: 'Heating', before: '€8,410', now: '€7,960' },
    { name: 'Water', before: '€2,180', now: '€2,240' },
    { name: 'Waste', before: '€1,120', now: '€1,120' }
  ];
</script>

<SpecTable caption="Running costs of the house" class="w-full max-w-md">
  <thead>
    <tr><th>Cost</th><th class="text-end">Last year</th><th class="text-end">This year</th></tr>
  </thead>
  <tbody class="tabular-nums">
    {#each costs as { name, before, now } (name)}
      <tr><th>{name}</th><td class="text-end">{before}</td><td class="text-end">{now}</td></tr>
    {/each}
  </tbody>
  <tfoot class="border-border-default border-t font-semibold tabular-nums">
    <tr><th>Total</th><td class="text-end">€11,710</td><td class="text-end">€11,320</td></tr>
  </tfoot>
</SpecTable>
