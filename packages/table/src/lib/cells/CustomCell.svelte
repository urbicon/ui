<script module lang="ts">
  import Self from './CustomCell.svelte';
  import { holdAtWidth } from './held-cells';

  // Only the text of `content` ends in an ellipsis. A component or a snippet in
  // here is not cut, and neither is text that wraps.
  holdAtWidth(
    () => Self,
    ({ content, component, truncate = true, wrap = false }) =>
      Boolean(content && !component && truncate && !wrap)
  );
</script>

<script lang="ts" generics="Item">
  import type { Component } from 'svelte';
  import { useTableI18n } from '#lib/i18n/index.js';
  import { toLineTitle } from '#lib/utils/index.js';
  import { customCellVariants } from '#lib/variants/index.js';
  import type { CustomCellProps } from './cells.types';

  const tt = useTableI18n();

  let {
    item,
    content = undefined,
    component = undefined,
    componentProps = {},
    class: className = '',
    style = '',
    align = 'left',
    wrap = false,
    truncate = true,
    interactive = false,
    size = 'md',
    onClick = undefined,
    onDoubleClick = undefined,
    title = undefined,
    testId = undefined,
    children = undefined
  }: CustomCellProps<Item> = $props();

  // Compute dynamic properties
  const isClickable = $derived(Boolean(onClick || onDoubleClick || interactive));

  const text = $derived(content && !component ? content(item) : '');

  // Without a `title` of its own the cell shows its text, which may be cut.
  const computedTitle = $derived(
    (typeof title === 'function' ? title(item) : title) ?? (wrap ? undefined : toLineTitle(text))
  );

  const computedTestId = $derived.by(() => {
    if (testId) return testId;
    if (item && typeof item === 'object' && 'id' in item) {
      return `custom-cell-${item.id}`;
    }
    return 'custom-cell';
  });

  // Tailwind-Variants styling
  const styles = $derived(
    customCellVariants({
      align,
      wrap,
      truncate,
      interactive: isClickable,
      size
    })
  );

  // Event handlers
  function handleClick(event: MouseEvent) {
    if (onClick) {
      event.stopPropagation();
      onClick(item);
    }
  }

  function handleDoubleClick(event: MouseEvent) {
    if (onDoubleClick) {
      event.stopPropagation();
      onDoubleClick(item);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (isClickable && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      if (onClick) {
        onClick(item);
      }
    }
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useAriaPropsSupportedByRole: the role is an expression, which the rule reads as no role; it is set whenever the element needs it -->
<div
  class="{styles.container()} {className}"
  {style}
  title={computedTitle}
  data-testid={computedTestId}
  onclick={handleClick}
  ondblclick={handleDoubleClick}
  onkeydown={handleKeyDown}
  role={isClickable ? 'button' : undefined}
  tabindex={isClickable ? 0 : undefined}
  aria-label={isClickable ? tt('aria.interactiveCell') : undefined}
>
  <div class={styles.content()}>
    {#if component}
      <!-- Svelte Component Rendering -->
      {const Component = $derived(component)}
      <Component {item} {...componentProps} />
    {:else if content}
      <div class={styles.text()}>
        {text}
      </div>
    {:else if children}
      <!-- Snippet-based Content -->
      {@render children(item)}
    {:else}
      <!-- Default fallback content -->
      <span class={styles.fallback()}>
        {JSON.stringify(item)}
      </span>
    {/if}
  </div>
</div>
