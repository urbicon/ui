<script lang="ts">
  import type { NoticeProps } from './index';

  let { corner = 'top', ...rest }: NoticeProps = $props();
</script>

<div {...rest}>{corner}</div>
