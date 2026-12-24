<script lang="ts">
  import type { StripProps } from './index';

  let {
    cells,
    wraps = true,
    gap = 4,
    slotClasses = {},
    value = $bindable(''),
    ...rest
  }: StripProps = $props();
</script>

<input {...rest} bind:value />{@render cells?.()}{wraps}{gap}{slotClasses.base}
