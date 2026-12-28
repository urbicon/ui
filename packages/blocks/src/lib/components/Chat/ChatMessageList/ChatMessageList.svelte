<script lang="ts">
  import ArrowDownIconDefault from '#lib/icons/ArrowDownIcon.svelte';
  import { resolveIcon } from '#lib/icons/index.js';
  import MessageSquareIconDefault from '#lib/icons/MessageSquareIcon.svelte';
  import { keepEachKeys } from '#lib/internal/keep-each-keys.svelte.js';
  import { repeatedIds, warnSharedIds } from '#lib/internal/warn-shared-ids.svelte.js';
  import { Badge } from '#lib/primitives/Badge/index.js';
  import { getBlocksConfig, resolveSlotClasses, useThemeProps } from '#lib/provider/index.js';
  import { resolveClassChain } from '#lib/utils/variants.js';
  import { EmptyState } from '../../EmptyState';
  import ChatMessage from '../ChatMessage/ChatMessage.svelte';
  import type { ChatMessageData, ChatMessageStatus } from '../chat.types';
  import { markdownToText } from '../markdown/plain-text';
  import { chatMessageListVariants } from './chat-message-list.variants';
  import {
    appendedCount,
    classifyTransition,
    type ListIdSnapshot,
    resolveScrollIntent
  } from './chat-scroll';
  import type { ChatMessageListProps } from './index';

  const ArrowDownIcon = resolveIcon('arrowDown', ArrowDownIconDefault);
  const MessageSquareIcon = resolveIcon('messageSquare', MessageSquareIconDefault);

  const theme = useThemeProps('ChatMessageList', () => preset);

  let {
    preset,
    messages,
    message: messageSnippet,
    empty,
    urlPolicy,
    partRenderers,
    layout,
    density = theme.density,
    onRegenerate,
    onRetry,
    onStickChange,
    listLabel = 'Conversation',
    scrollToBottomLabel = 'Scroll to bottom',
    newMessagesLabel = 'New messages',
    generatingLabel = 'Generating response…',
    errorLabel = 'Something went wrong',
    abortedLabel = 'Generation stopped',
    emptyTitle = 'No messages yet',
    emptyDescription,
    class: className = '',
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    ...restProps
  }: ChatMessageListProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);

  const styles = $derived(chatMessageListVariants({}));
  const slotClasses = $derived(
    resolveSlotClasses(
      blocksConfig,
      'ChatMessageList',
      preset,
      {},
      slotClassesProp,
      chatMessageListVariants.config
    )
  );

  function slot(name: keyof typeof styles, extra?: string | false): string {
    const overrides = resolveClassChain(slotClasses?.[name], extra);
    if (unstyled) return overrides;
    return styles[name]({ class: overrides });
  }

  // ── Identity ─────────────────────────────────────────────────────────────
  // Everything below that follows a message from one list to the next goes by
  // its key: a backend can number a question and its answer alike, and history
  // loaded in front can repeat an id the list already holds.
  const messageKeys = keepEachKeys<ChatMessageData>(
    () => messages,
    (msg) => msg.id,
    (msg) => `${msg.role} ${msg.createdAt} ${messageText(msg)}`
  );

  warnSharedIds(
    () => repeatedIds(messages.map((msg) => msg.id)),
    '[ChatMessageList] messages share an id. Each is shown, and the callbacks get the one that ' +
      'was used: find it by the message itself, since its id finds the others too'
  );

  // ── Stick state ──────────────────────────────────────────────────────────
  // `stuck` = the list follows growing content. See chat-scroll.ts for the
  // direction/proximity model that classifies scroll events without any
  // "programmatic scroll" suppression flag.
  let viewportRef = $state<HTMLDivElement>();
  let contentRef = $state<HTMLDivElement>();
  let stuck = $state(true);
  let newCount = $state(0);
  let lastScrollTop = 0;

  // The content height from the viewport's top edge to its end, as of the last
  // scroll, resize or transition. A prepend adds height above that edge only,
  // so `scrollHeight - tailHeight` is the scrollTop that keeps the same content
  // at that edge. A resize the ResizeObserver has not delivered yet (it reports
  // once per frame) is not in it: a prepend in that frame moves the view by
  // the unreported growth below the edge.
  let tailHeight = 0;

  function recordTailHeight() {
    const el = viewportRef;
    if (el) tailHeight = el.scrollHeight - el.scrollTop;
  }

  const showJumpButton = $derived(!stuck && messages.length > 0);

  function scrollNow(behavior: ScrollBehavior = 'instant') {
    const el = viewportRef;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }

  /**
   * Scroll to the newest message and resume following. Exposed on the
   * instance (`bind:this`) for consumer-driven jumps.
   */
  export function scrollToBottom(behavior: ScrollBehavior = 'instant') {
    setStuck(true);
    scrollNow(behavior);
  }

  function setStuck(next: boolean) {
    if (stuck === next) return;
    stuck = next;
    if (next) newCount = 0;
    onStickChange?.(next);
  }

  function handleScroll() {
    const el = viewportRef;
    if (!el) return;
    const snapshot = {
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight
    };
    const intent = resolveScrollIntent(snapshot, lastScrollTop);
    lastScrollTop = snapshot.scrollTop;
    recordTailHeight();
    if (intent === 'stick') setStuck(true);
    else if (intent === 'unstick') setStuck(false);
  }

  // Follow growing content (streaming tokens) and viewport resizes while
  // stuck, and record the tail height either way. Content growth below the
  // fold never fires scroll events, so the engine observes sizes instead.
  $effect(() => {
    const viewport = viewportRef;
    const content = contentRef;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      if (stuck) scrollNow();
      recordTailHeight();
    });
    ro.observe(viewport);
    if (content) ro.observe(content);
    return () => ro.disconnect();
  });

  // ── List transitions (append / prepend / replace) ────────────────────────
  // Classified from the keys and corrected after the DOM has updated. Nothing
  // here may read the layout from before the update: under experimental.async
  // the `{#each}` has inserted the new messages before an `$effect.pre` runs
  // (SVELTE5-PATTERNS.md § Do not rely on effect order within one flush).
  let prevIds: ListIdSnapshot = { firstId: undefined, lastId: undefined, length: 0 };

  $effect(() => {
    // Length and boundary keys rather than the array reference: an in-place
    // `messages.push(m)`, the idiomatic Svelte-5 stream append, changes the
    // length but not the reference.
    const keys = messageKeys();
    const next: ListIdSnapshot = {
      firstId: keys[0],
      lastId: keys[keys.length - 1],
      length: keys.length
    };
    const transition = classifyTransition(prevIds, next);
    const appended = transition === 'append' ? appendedCount(prevIds.length, next.length) : 0;
    prevIds = next;

    if (transition === 'prepend' && viewportRef) {
      viewportRef.scrollTop = viewportRef.scrollHeight - tailHeight;
      lastScrollTop = viewportRef.scrollTop;
    } else if (transition === 'initial' || transition === 'replace') {
      // A conversation opens (or resets) at its newest message.
      setStuck(true);
      scrollNow();
    } else if (transition === 'append') {
      if (stuck) scrollNow();
      else newCount += appended;
    }
    recordTailHeight();
  });

  // ── Screen-reader strategy ───────────────────────────────────────────────
  // The visible log is aria-live="off" — announcing every streamed token is
  // spam. A visually hidden status region announces the start of generation
  // and, when a reply settles, its full text once, as it is shown (a deliberate trade-off:
  // the answer is what the user asked for; a short cue would force a manual
  // hunt through the log). Transitions settling in the SAME tick collapse to
  // the last one — accepted: parallel assistant streams are out of scope.
  // An object, because two replies can say the same: a region whose text stays as
  // it is announces nothing, so each announcement is a new element in it.
  let announcement = $state.raw({ text: '' });
  // biome-ignore lint/nursery/useSvelteReactiveClasses: read and written only inside the effect below — a SvelteMap would re-trigger that very effect
  const announcedStatus = new Map<string, ChatMessageStatus | undefined>();
  // First effect run only REGISTERS the mounted history — announcing it would
  // read the newest old message aloud on every conversation open.
  let announceSyncDone = false;

  function messageText(msg: ChatMessageData): string {
    const citationIds = new Set(msg.parts.flatMap((p) => (p.type === 'source' ? [p.id] : [])));
    return msg.parts
      .flatMap((p) => (p.type === 'text' ? [markdownToText(p.text, { citationIds })] : []))
      .join('\n');
  }

  function settledAnnouncement(msg: ChatMessageData): string {
    if (msg.status === 'error') return errorLabel;
    if (msg.status === 'aborted') return abortedLabel;
    return messageText(msg);
  }

  $effect(() => {
    const seen = new Set<string>();
    const announceable = announceSyncDone;
    const keys = messageKeys();
    for (const [i, msg] of messages.entries()) {
      const key = keys[i];
      seen.add(key);
      if (msg.role !== 'assistant') continue;
      const prev = announcedStatus.get(key);
      const known = announcedStatus.has(key);
      if (msg.status === 'streaming' && prev !== 'streaming') {
        if (announceable || !known) announcement = { text: generatingLabel };
      } else if (known && prev === 'streaming' && msg.status !== 'streaming') {
        // Settle: text when there is any, the error/aborted label otherwise —
        // never leave a stale "generating" in the region (review finding).
        announcement = { text: settledAnnouncement(msg) };
      } else if (announceable && !known && msg.status !== 'streaming') {
        // A reply that arrives already settled (fast/cached models stream
        // nothing) must still be announced (review finding).
        const text = settledAnnouncement(msg);
        if (text) announcement = { text };
      }
      announcedStatus.set(key, msg.status);
    }
    for (const key of announcedStatus.keys()) {
      if (!seen.has(key)) announcedStatus.delete(key);
    }
    announceSyncDone = true;
  });
</script>

<div
  {...restProps}
  class={unstyled
    ? resolveClassChain(slotClasses?.root, className)
    : styles.root({ class: [slotClasses?.root, className] })}
  data-stuck={stuck || undefined}
>
  <!-- Focusable scroll container (axe: scrollable-region-focusable) -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- biome-ignore-start lint/a11y/noNoninteractiveTabindex lint/a11y/useSemanticElements: a scroll container takes tabindex=0 so keyboard users can scroll it; tests and consumers select `[role="region"]`; a section would drop that attribute or repeat it as a redundant role -->
  <div
    bind:this={viewportRef}
    class={slot('viewport')}
    role="region"
    aria-label={listLabel}
    tabindex="0"
    onscroll={handleScroll}
  >
    <!-- biome-ignore-end lint/a11y/noNoninteractiveTabindex lint/a11y/useSemanticElements: closes the range above -->
    {#if messages.length === 0}
      <div class={slot('empty')}>
        {#if empty}
          {@render empty()}
        {:else}
          <EmptyState
            {unstyled}
            icon={MessageSquareIcon}
            title={emptyTitle}
            description={emptyDescription}
          />
        {/if}
      </div>
    {:else}
      <div bind:this={contentRef} class={slot('content')} role="log" aria-live="off">
        {#each messages as msg, i (messageKeys()[i])}
          {const isLast = $derived(i === messages.length - 1)}
          {#if messageSnippet}
            {@render messageSnippet({ message: msg, index: i, isLast })}
          {:else}
            <ChatMessage
              {unstyled}
              message={msg}
              {urlPolicy}
              {partRenderers}
              {layout}
              {density}
              onRegenerate={isLast && msg.role === 'assistant' && onRegenerate
                ? () => onRegenerate(msg)
                : undefined}
              onRetry={onRetry ? () => onRetry(msg) : undefined}
            />
          {/if}
        {/each}
      </div>
    {/if}
  </div>

  {#if showJumpButton}
    <button
      type="button"
      class={slot('newButton')}
      aria-label={newCount > 0 ? `${newCount} ${newMessagesLabel}` : scrollToBottomLabel}
      onclick={() => {
        scrollToBottom();
        // Re-sticking unmounts this button — hand focus to the viewport so a
        // keyboard activation does not drop focus to <body> (WCAG 2.4.3).
        viewportRef?.focus();
      }}
    >
      <ArrowDownIcon size={16} />
      {#if newCount > 0}
        <Badge {unstyled} intent="primary" size="xs" counter>{newCount}</Badge>
      {/if}
    </button>
  {/if}

  <div class="sr-only" role="status">
    {#key announcement}<span>{announcement.text}</span>{/key}
  </div>
</div>
