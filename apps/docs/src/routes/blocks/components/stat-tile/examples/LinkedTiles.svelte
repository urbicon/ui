<script lang="ts">
  import { HomeIcon, ReceiptIcon, StatTile, WrenchIcon } from '@urbicon-ui/blocks';
</script>

<div class="grid w-full gap-4 sm:grid-cols-3">
  <StatTile label="Flats" value="38" href="#flats">
    {#snippet icon()}<HomeIcon />{/snippet}
  </StatTile>
  <StatTile label="Open invoices" value="5" href="#invoices">
    {#snippet icon()}<ReceiptIcon />{/snippet}
  </StatTile>
  <StatTile label="Repairs under way" value="3" href="#repairs">
    {#snippet icon()}<WrenchIcon />{/snippet}
  </StatTile>
</div>
