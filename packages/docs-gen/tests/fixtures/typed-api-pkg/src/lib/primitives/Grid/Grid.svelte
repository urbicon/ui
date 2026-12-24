<script lang="ts">
  import type { GridProps } from './index';

  let { columns = [], ...rest }: GridProps = $props();
</script>

<div {...rest}>{columns.length}</div>
