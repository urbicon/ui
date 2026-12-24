<script lang="ts">
  import type { GridCellProps } from './cell.types';

  let { badge }: GridCellProps = $props();
</script>

{badge?.text}
