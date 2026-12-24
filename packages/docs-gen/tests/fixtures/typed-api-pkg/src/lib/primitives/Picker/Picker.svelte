<script lang="ts" generics="T">
  import type { PickerProps } from './index';

  const theme = { size: undefined };
  let {
    options,
    multiple = false,
    value = $bindable(),
    open = $bindable(false),
    error,
    markSize,
    tinted,
    onPick,
    mark,
    max,
    size = theme.size ?? 'md',
    ...rest
  }: PickerProps<T> = $props();
</script>

<div {...rest}>
  {options.length}{multiple}{value}{open}{error}{markSize}{tinted}{mark}{max}{size}
</div>
