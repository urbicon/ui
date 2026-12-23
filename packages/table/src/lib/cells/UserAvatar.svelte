<script lang="ts" generics="Item">
  // Use our own Avatar component instead of Flowbite
  import { Avatar } from '@urbicon-ui/blocks';
  import { getNestedValue, toText } from '#lib/utils/index.js';
  import { type UserCellVariantProps, userCellVariants } from '#lib/variants/index.js';
  import SearchHighlight from '../features/SearchHighlight.svelte';

  export type UserAvatarProps<Item> = {
    item: Item;
    nameKey?: keyof Item;
    emailKey?: keyof Item;
    avatarKey?: keyof Item;
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
    layout?: 'horizontal' | 'vertical' | 'compact';
    showEmail?: boolean;
    clickable?: boolean;
    onClick?: (item: Item) => void;
    mobile?: boolean;
  } & UserCellVariantProps;

  let {
    item,
    nameKey = 'name' as keyof Item,
    emailKey = 'email' as keyof Item,
    avatarKey = 'avatar' as keyof Item,
    size = 'md',
    layout = 'horizontal',
    showEmail = true,
    clickable = false,
    onClick = undefined,
    mobile = false
  }: UserAvatarProps<Item> = $props();

  // Performance-optimized values via $derived
  const textAt = (key: PropertyKey) => {
    const value = getNestedValue(item, String(key));
    return value != null ? toText(value) : '';
  };
  const name = $derived.by(() => textAt(nameKey));
  const email = $derived.by(() => textAt(emailKey));
  const avatarUrl = $derived.by(() => textAt(avatarKey));

  const avatarSize = $derived(mobile ? (size === 'lg' ? 'md' : 'sm') : size);

  const styles = $derived(userCellVariants({ layout, size, clickable }));

  function handleClick() {
    if (clickable && onClick) {
      onClick(item);
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (!clickable || (event.key !== 'Enter' && event.key !== ' ')) return;
    // Claimed even when ignored: an unclaimed Space scrolls the page.
    event.preventDefault();
    // A held Space activates a native button once; Enter repeats.
    if (event.key === ' ' && event.repeat) return;
    handleClick();
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- biome-ignore lint/a11y/noStaticElementInteractions: the role is an expression, which the rule reads as no role; it is set whenever the element needs it -->
<div
  class={styles.container()}
  onclick={handleClick}
  onkeydown={handleKeyDown}
  role={clickable ? 'button' : undefined}
  tabindex={clickable ? 0 : undefined}
>
  <div class={styles.avatar()}>
    <Avatar size={avatarSize} src={avatarUrl} alt={name} {name} variant="circle" />
  </div>

  <div class={styles.content()}>
    <div class={styles.name()} title={name}>
      <SearchHighlight text={name} />
    </div>

    {#if showEmail && email}
      <div class={styles.email()} title={email}>
        <SearchHighlight text={email} />
      </div>
    {/if}
  </div>
</div>
