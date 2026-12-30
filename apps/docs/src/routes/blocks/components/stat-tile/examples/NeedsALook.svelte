<script lang="ts">
  import { StatTile } from '@urbicon-ui/blocks';
</script>

<div class="grid w-full gap-4 sm:grid-cols-3">
  <StatTile label="Let" value="34 of 38" sublabel="4 flats are empty" />
  <StatTile label="Meters read" value="31 of 38" sublabel="due on 15 January" intent="warning" />
  <StatTile label="Rent overdue" value="€1,240" sublabel="from 2 tenants" intent="danger" />
</div>
