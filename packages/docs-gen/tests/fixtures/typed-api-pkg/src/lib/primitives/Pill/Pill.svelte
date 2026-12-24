<script lang="ts">
  import type { PillProps } from './index';

  let {
    purpose,
    look = 'filled',
    label,
    removable = false,
    size,
    pulse,
    ...rest
  }: PillProps = $props();
</script>

<span {...rest}>{label}{purpose}{look}{removable}{size}{pulse}</span>
