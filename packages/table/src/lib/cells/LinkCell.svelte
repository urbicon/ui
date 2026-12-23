<script lang="ts" generics="Item">
  import { ExternalLinkIcon as ExternalLinkIconDefault, resolveIcon } from '@urbicon-ui/blocks';
  import { getNestedValue, toText } from '#lib/utils/index.js';
  import { type LinkCellVariantProps, linkCellVariants } from '#lib/variants/index.js';
  import { useTableI18n } from '../i18n';
  import { isLinkAddress } from './link-address';

  const tt = useTableI18n();

  const ExternalLinkIcon = resolveIcon('externalLink', ExternalLinkIconDefault);

  export type LinkCellProps<Item> = {
    item: Item;
    /**
     * The address, or a function that reads it off the row. An address that
     * carries what it opens (`javascript:`, `vbscript:`, `data:`) is drawn as an
     * invalid link, whichever of the two props it comes from.
     */
    href?: string | ((item: Item) => string);
    /** The row's field that holds the address, when there is no `href`. */
    urlKey?: keyof Item;
    text?: string | ((item: Item) => string);
    textKey?: keyof Item;
    target?: '_blank' | '_self' | '_parent' | '_top';
    external?: boolean;
    download?: boolean | string;
    rel?: string;
    onClick?: (item: Item, event: MouseEvent) => void;
    fallback?: string;
    maxLength?: number;
    showIcon?: boolean;
    className?: string;
    testId?: string;
  } & LinkCellVariantProps;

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

  // Generate tooltip
  const tooltipText = $derived.by(() => {
    const url = computedHref();
    const label = computedText();

    if (!url) return undefined;

    if (maxLength && label.length > maxLength) {
      return `${label}\n${url}`;
    }

    if (label !== url) {
      return url;
    }

    return undefined;
  });

  const tooltipValue = $derived(tooltipText);

  // Generate test ID
  const computedTestId = $derived(() => {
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

{#if isValidLink()}
  <div class={styles.container()}>
    <!-- `href` is consumer-provided at runtime; `resolve()` only applies to
         internal SvelteKit routes and would false-positive on any external
         (mailto:/tel:/http) link the consumer configures. -->
    <a
      href={computedHref()}
      {target}
      rel={computedRel()}
      download={download === true ? true : download || undefined}
      class="{styles.link()} {className}"
      title={tooltipValue}
      data-testid={computedTestId}
      onclick={handleClick}
      onkeydown={handleKeyDown}
    >
      <span class={styles.text()}>
        {displayText}
      </span>

      {#if showIcon && isExternal()}
        <ExternalLinkIcon size={14} class={styles.icon()} />
      {/if}
    </a>
  </div>
{:else}
  <div class={styles.container()}>
    <span
      class="{styles.link()} {className}"
      title={tt('table.link.invalid')}
      data-testid={computedTestId}
    >
      <span class={styles.text()}>
        {displayText}
      </span>
    </span>
  </div>
{/if}
