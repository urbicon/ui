<script module lang="ts">
  import { holdAtWidth } from './held-cells';
  import Self from './LinkCell.svelte';

  holdAtWidth(() => Self);
</script>

<script lang="ts" generics="Item">
  import { ExternalLinkIcon as ExternalLinkIconDefault, resolveIcon } from '@urbicon-ui/blocks';
  import { getNestedValue, toLineTitle, toText } from '#lib/utils/index.js';
  import { linkCellVariants } from '#lib/variants/index.js';
  import { useTableI18n } from '../i18n';
  import type { LinkCellProps } from './cells.types';
  import { isLinkAddress } from './link-address';

  const tt = useTableI18n();

  const ExternalLinkIcon = resolveIcon('externalLink', ExternalLinkIconDefault);

  // Props with sensible defaults
  let {
    item,
    href = undefined,
    urlKey = undefined,
    text = undefined,
    textKey = undefined,
    target = '_self',
    external = false,
    download = false,
    rel = undefined,
    onClick = undefined,
    fallback = '—',
    maxLength = undefined,
    showIcon = true,
    className = '',
    testId = undefined,
    size = 'md',
    variant = 'default',
    disabled = false
  }: LinkCellProps<Item> = $props();

  // Extract URL from item or prop
  const extractUrl = (row: Item): string | null => {
    let value: unknown = null;
    if (typeof href === 'function') value = href(row);
    else if (typeof href === 'string') value = href;
    else if (urlKey) value = getNestedValue(row, String(urlKey));
    return typeof value === 'string' ? value : null;
  };

  // Extract display text from item or prop
  const extractText = (row: Item): string => {
    if (typeof text === 'function') {
      // A row without a label reads like one whose `textKey` is empty.
      const label: unknown = text(row);
      if (label !== null && label !== undefined) return toText(label);
    }
    if (typeof text === 'string') {
      return text;
    }
    if (textKey) {
      const value = getNestedValue(row, String(textKey));
      if (typeof value === 'string') return value;
    }

    // Fallback to URL if no text specified
    const url = extractUrl(row);
    if (url) {
      // An address that is no link is shown as it stands in the row.
      if (!isLinkAddress(url)) return url;
      try {
        const urlObj = new URL(url);
        return urlObj.hostname + urlObj.pathname;
      } catch {
        return url;
      }
    }

    return fallback;
  };

  // Get computed values
  const computedHref = $derived(() => extractUrl(item));
  const computedText = $derived(() => extractText(item));

  // Determine if link is valid
  const isValidLink = $derived(() => {
    const url = computedHref();
    return url !== null && url.trim().length > 0 && isLinkAddress(url);
  });

  // Determine if link should open externally
  const isExternal = $derived(() => {
    if (external) return true;
    if (target === '_blank') return true;

    const url = computedHref();
    if (!url) return false;

    try {
      const urlObj = new URL(url);
      return urlObj.origin !== window.location.origin;
    } catch {
      return false;
    }
  });

  // Compute rel attribute
  const computedRel = $derived(() => {
    if (rel) return rel;
    if (isExternal()) return 'noopener noreferrer';
    return undefined;
  });

  // Truncate text if maxLength is specified
  const displayText = $derived.by(() => {
    const label = computedText();
    if (!maxLength || label.length <= maxLength) {
      return label;
    }
    return `${label.substring(0, maxLength - 3)}...`;
  });

  // `maxLength` or the column's width may have cut the label, so the hover shows it whole
  // above the address. Where the address contains it, the link's own title says it all.
  const hoverText = $derived.by(() => {
    const url = computedHref() ?? '';
    const label = computedText();
    return url.includes(label) ? undefined : `${label}\n${url}`;
  });

  // Generate test ID
  const computedTestId = $derived.by(() => {
    if (testId) return testId;
    if (item && typeof item === 'object' && 'id' in item) {
      return `link-cell-${item.id}`;
    }
    return undefined;
  });

  // Determine variant based on state
  const linkVariant = $derived.by(() => {
    if (!isValidLink()) return 'default'; // Will be overridden by disabled state in template
    if (isExternal()) return 'external';
    return variant;
  });

  const styles = $derived(
    linkCellVariants({ size, variant: linkVariant, disabled: !isValidLink() || disabled })
  );

  // Event handlers
  function handleClick(event: MouseEvent) {
    if (onClick) {
      onClick(item, event);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const linkElement = event.target as HTMLAnchorElement;
      linkElement.click();
    }
  }
</script>

<!-- An invalid or disabled link takes no pointer events: the hover is that of the box. -->
<div
  class={styles.container()}
  title={isValidLink() && !disabled ? undefined : toLineTitle(computedText())}
>
  {#if isValidLink() && !disabled}
    <!-- `href` is consumer-provided at runtime; `resolve()` only applies to
         internal SvelteKit routes and would false-positive on any external
         (mailto:/tel:/http) link the consumer configures.
         The link is named by its label, and the text hidden in its favour: a
         `title` that repeats the label would be read out as a description, and
         text cut by `maxLength` would be the name. -->
    <a
      href={computedHref()}
      {target}
      rel={computedRel()}
      download={download === true ? true : download || undefined}
      class="{styles.link()} {className}"
      title={computedHref()}
      aria-label={computedText()}
      data-testid={computedTestId}
      onclick={handleClick}
      onkeydown={handleKeyDown}
    >
      <span class={styles.text()} title={hoverText} aria-hidden="true">
        {displayText}
      </span>

      {#if showIcon && isExternal()}
        <ExternalLinkIcon size={14} class={styles.icon()} />
      {/if}
    </a>
  {:else}
    <!-- Without an `href` there is nothing for a key to follow. A disabled link
         takes its name from the text: an `aria-label` beside the `title` of the
         box makes Firefox read the label of the cell twice. -->
    <span
      class="{styles.link()} {className}"
      role={isValidLink() ? 'link' : undefined}
      aria-disabled={isValidLink() ? 'true' : undefined}
      title={isValidLink() ? undefined : tt('table.link.invalid')}
      data-testid={computedTestId}
    >
      <span class={styles.text()}>
        {displayText}
      </span>

      {#if isValidLink() && showIcon && isExternal()}
        <ExternalLinkIcon size={14} class={styles.icon()} />
      {/if}
    </span>
  {/if}
</div>
