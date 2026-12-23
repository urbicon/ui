<script lang="ts">
  import {
    Button,
    getBlocksConfig,
    headingTag,
    resolveClassChain,
    Separator
  } from '@urbicon-ui/blocks';
  import { mergeAuthLocale, useAuthLocale } from '../../../i18n/index.js';
  import { resolveAuthSlotClasses, slotClass } from '../../utils/slot-class.js';
  import { uniqueById } from '../../utils/unique-by-id.js';
  import type { NotificationCenterProps } from './index.js';

  let {
    t: tProp,
    notifications: notificationsProp,
    onMarkAsRead,
    onMarkAllAsRead,
    onDelete,
    onNotificationClick,
    item: itemSnippet,
    headingLevel = 2,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    class: className
  }: NotificationCenterProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const slotClasses = $derived(
    resolveAuthSlotClasses(blocksConfig, 'NotificationCenter', preset, slotClassesProp)
  );

  const authLocale = useAuthLocale();
  const t = $derived(mergeAuthLocale(authLocale(), tProp));
  // One row per notification: read and delete go by `id`, so a second row could
  // only repeat the first.
  const notifications = $derived(uniqueById(notificationsProp));
  const unreadCount = $derived(notifications.filter((n) => !n.readAt).length);

  /**
   * The machine-readable half of `<time>`: the reader gets the exact instant,
   * the label the rounded one. `toISOString()` throws on an unparseable date
   * and would take the whole list down with it, so a record whose timestamp
   * does not parse loses the attribute instead — the same record the relative
   * label already renders as best it can.
   */
  function iso(date: Date | string): string | undefined {
    const value = date instanceof Date ? date : new Date(date);
    return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  }

  function timeAgo(date: Date | string): string {
    const now = Date.now();
    const then = (date instanceof Date ? date : new Date(date)).getTime();
    const diffMs = now - then;
    const diffMin = Math.floor(diffMs / 60000);
    const diffHrs = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    const labels = t.common.timeAgo;
    if (diffMin < 1) return labels.now;
    if (diffMin < 60) return labels.minutes.replace('{n}', String(diffMin));
    if (diffHrs < 24) return labels.hours.replace('{n}', String(diffHrs));
    return labels.days.replace('{n}', String(diffDays));
  }

  // Styling helper: in `unstyled` mode only the slot override applies.
  const cls = (base: string, slot?: string) => slotClass(unstyled, base, slot);
</script>

<div class={cls('flex flex-col', resolveClassChain(slotClasses.root, className))}>
  <div class={cls('flex items-center justify-between px-4 py-3', slotClasses.header)}>
    <svelte:element
      this={headingTag(headingLevel)}
      class={cls('text-text-primary text-base font-semibold')}
      >{t.notifications.center.title}</svelte:element
    >
    {#if unreadCount > 0}
      <Button variant="ghost" size="sm" onclick={() => onMarkAllAsRead?.()} {unstyled}>
        {t.notifications.center.markAllRead}
      </Button>
    {/if}
  </div>

  <Separator {unstyled} />

  {#if notifications.length === 0}
    <p class={cls('text-text-tertiary px-4 py-8 text-center text-sm', slotClasses.empty)}>
      {t.notifications.center.empty}
    </p>
  {:else}
    <ul class={cls('flex flex-col', slotClasses.list)}>
      {#each notifications as notification (notification.id)}
        <!-- `data-unread` carries the read state structurally so unstyled
             consumers can style it — the bg-surface-quiet tint is dropped
             with the other default classes. -->
        <li
          class={unstyled
            ? slotClasses.item
            : resolveClassChain(
                'hover:bg-surface-hover border-border-subtle flex items-start gap-3 border-b px-4 py-3 transition-colors',
                !notification.readAt ? 'bg-surface-quiet' : '',
                slotClasses.item
              )}
          data-unread={!notification.readAt || undefined}
        >
          {#if itemSnippet}
            {@render itemSnippet(notification)}
          {:else}
            <button
              type="button"
              class={cls('flex min-w-0 flex-1 flex-col gap-0.5 text-left')}
              onclick={() => {
                if (!notification.readAt) onMarkAsRead?.(notification.id);
                onNotificationClick?.(notification);
              }}
            >
              <span class={cls('text-text-primary text-sm font-medium')}>
                {#if !notification.readAt}
                  <span
                    class={cls('bg-primary mr-1.5 inline-block h-2 w-2 rounded-full')}
                    aria-hidden="true"
                  ></span>
                  <!-- The dot carries the unread state visually and nothing
                       else; this is the same state for a reader, so it joins
                       the row button's name, ahead of the title. `sr-only` is
                       literal, not routed through `cls()`: dropped in
                       `unstyled` mode the text would become visible. -->
                  <span class="sr-only">{t.notifications.center.unread}</span>
                {/if}
                {notification.title}
              </span>
              {#if notification.body}
                <span class={cls('text-text-secondary line-clamp-2 text-xs')}>
                  {notification.body}
                </span>
              {/if}
              <time
                class={cls('text-text-tertiary text-xs')}
                datetime={iso(notification.createdAt)}
              >
                {timeAgo(notification.createdAt)}
              </time>
            </button>
            <Button
              variant="ghost"
              size="sm"
              intent="neutral"
              onclick={() => onDelete?.(notification.id)}
              {unstyled}
              class={cls('shrink-0')}
              aria-label={`${t.notifications.center.delete} — ${notification.title}`}
            >
              &times;
            </Button>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
