<script lang="ts">
  import { StatTile } from '@urbicon-ui/blocks';

  const year = [
    { label: 'Films seen', value: '64' },
    { label: 'Evenings at the cinema', value: '22' },
    { label: 'Hours in the dark', value: '118' }
  ];
</script>

<div class="grid w-full gap-8 sm:grid-cols-3">
  {#each year as { label, value } (label)}
    <StatTile {label} {value} size="lg" padding="none" class="bg-transparent" />
  {/each}
</div>
