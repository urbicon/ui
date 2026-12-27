<script module lang="ts">
  import { markAsButtons } from './button-cells';
  import Self from './CopyButton.svelte';

  markAsButtons(() => Self);
</script>

<script lang="ts" generics="Item">
  import {
    Button,
    CheckCircleIcon as CheckCircleIconDefault,
    CopyIcon as CopyIconDefault,
    resolveIcon
  } from '@urbicon-ui/blocks';

  const CheckCircleIcon = resolveIcon('checkCircle', CheckCircleIconDefault);
  const CopyIcon = resolveIcon('copy', CopyIconDefault);

  import { getNestedValue, toText } from '#lib/utils/index.js';
  import { copyButtonVariants } from '#lib/variants/index.js';
  import { useTableI18n } from '../i18n';
  import type { CopyButtonProps } from './cells.types';

  const tt = useTableI18n();

  let {
    item,
    valueKey = 'email' as keyof Item,
    label: labelProp = undefined as string | undefined,
    size = 'xs',
    responsive = true,
    className = ''
  }: CopyButtonProps<Item> = $props();

  const label = $derived(labelProp ?? tt('copy.button'));

  let copied = $state(false);
  let failed = $state(false);

  // Reactive value extraction
  const value = $derived(toText(getNestedValue(item, String(valueKey)) || ''));

  // Tailwind-Variants styling
  const styles = $derived(copyButtonVariants({ size, responsive }));

  async function copyToClipboard(event: MouseEvent) {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
      failed = false;
      setTimeout(() => (copied = false), 2000);
    } catch (err) {
      console.error('Copy failed:', err);
      failed = true;
      setTimeout(() => (failed = false), 2000);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      copyToClipboard(event as unknown as MouseEvent);
    }
  }
</script>

<div class="{styles.container()} {className}">
  <Button
    variant="ghost"
    size="xs"
    intent={copied ? 'success' : failed ? 'danger' : 'neutral'}
    onclick={copyToClipboard}
    onkeydown={handleKeyDown}
    title={copied ? tt('copy.copied') : failed ? tt('copy.failed') : `${label}: ${value}`}
    class={styles.button()}
    aria-label={copied ? tt('copy.copied') : failed ? tt('copy.failed') : label}
  >
    {#if copied}
      <CheckCircleIcon class={styles.icon()} />
      <span class={styles.textSuccess()}>{tt('copy.copied')}</span>
    {:else if failed}
      <CopyIcon class={styles.icon()} />
      <span class={styles.text()}>{tt('copy.failed')}</span>
    {:else}
      <CopyIcon class={styles.icon()} />
      <span class={styles.text()}>{label}</span>
    {/if}
  </Button>
</div>
