<script lang="ts">
  import type { StripItemProps } from './index';

  let { value, pressable = true, ...rest }: StripItemProps = $props();
</script>

<button type="button" {...rest}>{value}{pressable}</button>
