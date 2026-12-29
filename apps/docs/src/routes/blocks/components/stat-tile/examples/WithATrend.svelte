<script lang="ts">
  import { Badge, Sparkline, StatTile } from '@urbicon-ui/blocks';
</script>

<div class="grid w-full gap-4 sm:grid-cols-2">
  <StatTile label="Revenue in May" value="€42,150" sublabel="vs. April">
    {#snippet trend()}
      <Badge intent="success" variant="soft" size="sm">+12.4%</Badge>
    {/snippet}
  </StatTile>
  <!-- Less water is good news, so the minus is green. -->
  <StatTile label="Water used in May" value="412 m³" sublabel="vs. April">
    {#snippet trend()}
      <Badge intent="success" variant="soft" size="sm">−6.1%</Badge>
    {/snippet}
    <Sparkline data={[470, 462, 468, 455, 439, 412]} width={200} height={32} />
  </StatTile>
</div>
