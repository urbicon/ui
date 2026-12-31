<script lang="ts">
  import {
    Badge,
    Button,
    Checkbox,
    getBlocksConfig,
    headingTag,
    Input,
    resolveClassChain,
    Select,
    Separator,
    Spinner
  } from '@urbicon-ui/blocks';
  import { onMount, untrack } from 'svelte';
  import { mergeAuthLocale, useAuthLocale } from '../../../i18n/index.js';
  import { csrfFetch } from '../../csrf.js';
  import { errorTextFromBody, getJson, parseJsonBody } from '../../utils/http.js';
  import { resolveAuthSlotClasses, slotClass } from '../../utils/slot-class.js';
  import FormErrorAlert from '../_shared/FormErrorAlert.svelte';
  import type { InvitationManagerProps } from './index.js';

  interface InvitationItem {
    id: string;
    email: string;
    role: string;
    usedAt: string | null;
    createdAt: string;
  }

  let {
    t: tProp,
    roles,
    apiPath = '/api/invitations',
    csrf,
    fetcher,
    headingLevel = 2,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    class: className
  }: InvitationManagerProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const slotClasses = $derived(
    resolveAuthSlotClasses(blocksConfig, 'InvitationManager', preset, slotClassesProp)
  );

  const authLocale = useAuthLocale();
  const t = $derived(mergeAuthLocale(authLocale(), tProp));

  let invitations = $state.raw<InvitationItem[]>([]);
  let email = $state('');
  // Seed the dropdown with the first role once; `roles` is a static prop, so we
  // untrack the read to make "initial value only" explicit (state_referenced_locally).
  let role = $state(untrack(() => roles[0]?.value ?? ''));
  let sendEmail = $state(true);
  // Two failures with different reach, kept apart so neither can silently
  // stand in for the other: `loadError` disowns the list region — spinner,
  // rows and "none yet" all describe a list that was actually fetched —
  // while `actionError` is a failed send or delete while the rows on screen stay
  // valid. Both speak through the one alert below, so the region can never go
  // blank without a message.
  let actionError = $state('');
  let loadError = $state('');
  const error = $derived(actionError || loadError);
  let loading = $state(true);
  let submitting = $state(false);
  // The link to hand over when no mail went out. It holds the
  // one-time token and `list()` cannot return it, because the server stores only
  // the hash (#68), so it stays on screen until the next invitation is created: a
  // refused submit in between must not take it away.
  let lastInvite = $state.raw<{ id?: string; email: string; url: string } | null>(null);
  let copied = $state(false);

  async function copyInviteUrl() {
    if (!lastInvite) return;
    try {
      await navigator.clipboard.writeText(lastInvite.url);
      copied = true;
      setTimeout(() => {
        copied = false;
      }, 2000);
    } catch {
      // Clipboard access can be denied outright (permissions, insecure origin).
      // The URL is on screen and selectable either way, so this is not an error
      // state — it just means the button did nothing.
      copied = false;
    }
  }

  async function loadInvitations() {
    loading = true;
    loadError = '';
    try {
      const { ok, data } = await getJson(apiPath, { fetcher });
      if (!ok) {
        // A 401/500 must not render as "no invitations yet".
        loadError = errorTextFromBody(data, t);
        return;
      }
      invitations = (data.invitations as InvitationItem[] | undefined) ?? [];
    } catch {
      // Surface the failure instead of rendering the empty state, which is
      // indistinguishable from "no invitations yet".
      loadError = t.auth.errors.networkError;
    } finally {
      loading = false;
    }
  }

  async function handleSendInvitation(e: SubmitEvent) {
    e.preventDefault();
    // Refused here and not by a `disabled` button: a focused control that is
    // disabled loses focus to <body>.
    if (submitting) return;
    actionError = '';
    submitting = true;
    // The field stays editable meanwhile, and the link below names its owner.
    const invitee = email;

    try {
      const res = await csrfFetch(
        apiPath,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: invitee, role, sendEmail })
        },
        csrf,
        fetcher
      );
      if (!res.ok) {
        actionError = errorTextFromBody(await parseJsonBody(res), t);
        return;
      }
      const created = await parseJsonBody(res);
      const { id } = (created.invitation ?? {}) as Partial<InvitationItem>;
      // A backend of its own may return the link beside a sent mail; the invitee has it then.
      lastInvite =
        typeof created.inviteUrl === 'string' && created.emailSent !== true
          ? { id, email: invitee, url: created.inviteUrl }
          : null;
      copied = false;
      if (email === invitee) email = '';
      await loadInvitations();
    } catch {
      actionError = t.auth.errors.networkError;
    } finally {
      submitting = false;
    }
  }

  async function deleteInvitation(id: string) {
    actionError = '';
    try {
      const res = await csrfFetch(
        `${apiPath}/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
        csrf,
        fetcher
      );
      if (!res.ok) {
        actionError = errorTextFromBody(await parseJsonBody(res), t);
        return;
      }
      // Drop it locally only once the server confirms — an unchecked optimistic
      // remove would hide a failed delete that still exists on the server.
      invitations = invitations.filter((inv) => inv.id !== id);
      if (lastInvite?.id === id) lastInvite = null;
    } catch {
      actionError = t.auth.errors.networkError;
    }
  }

  // Fire-once load on mount — not an $effect: this must run exactly once, and
  // re-running on a reactive read would re-fetch the list needlessly.
  onMount(() => {
    loadInvitations();
  });

  // Styling helper: in `unstyled` mode only the slot override applies.
  const cls = (base: string, slot?: string) => slotClass(unstyled, base, slot);
</script>

<div class={cls('flex flex-col gap-6', resolveClassChain(slotClasses.root, className))}>
  <svelte:element
    this={headingTag(headingLevel)}
    class={cls('text-text-primary text-xl font-semibold', slotClasses.title)}
  >
    {t.invitations.title}
  </svelte:element>

  <FormErrorAlert {error} {unstyled} class={slotClasses.error} />

  <form onsubmit={handleSendInvitation} class={cls('flex flex-col gap-4', slotClasses.form)}>
    <div class={cls('grid gap-3 sm:grid-cols-[1fr_auto]')}>
      <Input label={t.invitations.email} type="email" bind:value={email} required {unstyled} />
      <Select
        label={t.invitations.role}
        options={roles.map((r) => ({ value: r.value, label: r.label }))}
        bind:value={role}
        size="md"
        {unstyled}
        class={cls('sm:w-44')}
      />
    </div>

    <Checkbox bind:checked={sendEmail} label={t.invitations.sendEmail} {unstyled} />

    <Button
      type="submit"
      variant="filled"
      intent="primary"
      loading={submitting}
      {unstyled}
      class={cls('w-full sm:w-auto sm:self-start')}
    >
      {t.invitations.send}
    </Button>
  </form>

  {#if lastInvite}
    <!--
      Shown once, right after creating. The link carries the invitation's
      one-time token and the server keeps only its hash, so re-reading the list
      can never produce it again — leaving this row is the only chance to hand
      the invitation over without a mail transport (#68).
    -->
    <div
      class={cls(
        'border-border-subtle bg-surface-subtle flex flex-col gap-2 rounded-lg border px-4 py-3',
        slotClasses.inviteLink
      )}
    >
      <p class={cls('text-text-secondary text-sm wrap-anywhere')}>
        {t.invitations.linkNotSent.replace('{email}', lastInvite.email)}
      </p>
      <div class={cls('flex items-center gap-2')}>
        <code
          class={cls(
            'bg-surface-base border-border-subtle text-text-primary min-w-0 flex-1 truncate rounded border px-2 py-1 font-mono text-xs'
          )}>{lastInvite.url}</code
        >
        <Button
          type="button"
          variant="outlined"
          intent="neutral"
          size="sm"
          onclick={copyInviteUrl}
          {unstyled}
        >
          {copied ? t.invitations.linkCopied : t.invitations.linkCopy}
        </Button>
      </div>
      <p class={cls('text-text-tertiary text-xs')}>
        {t.invitations.linkTrustNote}
      </p>
    </div>
  {/if}

  <Separator {unstyled} />

  {#if loading}
    <div class={cls('flex justify-center py-4')}>
      <Spinner size="sm" {unstyled} />
    </div>
  {:else if loadError}
    <!-- The alert above carries the reason; a list that was never fetched has no
         reading of its own down here. -->
  {:else if invitations.length === 0}
    <p class={cls('text-text-tertiary py-4 text-center text-sm', slotClasses.empty)}>
      {t.invitations.empty}
    </p>
  {:else}
    <ul class={cls('flex flex-col gap-2', slotClasses.list)}>
      {#each invitations as inv (inv.id)}
        <li
          class={cls(
            'bg-surface-subtle border-border-subtle flex items-center justify-between gap-3 rounded-lg border px-4 py-3',
            slotClasses.item
          )}
        >
          <div class={cls('flex min-w-0 flex-col gap-0.5')}>
            <span class={cls('text-text-primary truncate text-sm font-medium')}>{inv.email}</span>
            <span class={cls('text-text-tertiary text-xs')}>{inv.role}</span>
          </div>
          <div class={cls('flex shrink-0 items-center gap-3')}>
            <Badge intent={inv.usedAt ? 'neutral' : 'success'} variant="soft" size="sm" {unstyled}>
              {inv.usedAt ? t.invitations.registered : t.invitations.pending}
            </Badge>
            {#if !inv.usedAt}
              <Button
                variant="ghost"
                intent="danger"
                size="sm"
                onclick={() => deleteInvitation(inv.id)}
                aria-label={`${t.invitations.delete} — ${inv.email}`}
                {unstyled}
              >
                {t.invitations.delete}
              </Button>
            {/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>
