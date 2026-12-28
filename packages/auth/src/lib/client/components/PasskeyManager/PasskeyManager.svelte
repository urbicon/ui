<script lang="ts">
  import {
    Button,
    getBlocksConfig,
    headingTag,
    Input,
    resolveClassChain,
    Separator,
    Spinner
  } from '@urbicon-ui/blocks';
  import { resolveDateLocale, useI18n } from '@urbicon-ui/i18n';
  import { onMount, tick } from 'svelte';
  import { MAX_DISPLAY_NAME_LENGTH } from '../../../display-name.js';
  import { mergeAuthLocale, useAuthLocale } from '../../../i18n/index.js';
  import { csrfFetch } from '../../csrf.js';
  import { errorTextFromBody, getJson, parseJsonBody, postJson } from '../../utils/http.js';
  import { resolveAuthSlotClasses, slotClass } from '../../utils/slot-class.js';
  import { createCredential, getAssertion } from '../../utils/webauthn.js';
  import FormErrorAlert from '../_shared/FormErrorAlert.svelte';
  import type { PasskeyManagerProps } from './index.js';

  let {
    t: tProp,
    apiPath = '/api/auth/passkey',
    csrf,
    fetcher,
    headingLevel = 2,
    unstyled: unstyledProp = false,
    slotClasses: slotClassesProp = {},
    preset,
    class: className
  }: PasskeyManagerProps = $props();

  const blocksConfig = getBlocksConfig();
  const unstyled = $derived(unstyledProp || blocksConfig?.unstyled || false);
  const slotClasses = $derived(
    resolveAuthSlotClasses(blocksConfig, 'PasskeyManager', preset, slotClassesProp)
  );

  const i18n = useI18n();
  const authLocale = useAuthLocale();
  const t = $derived(mergeAuthLocale(authLocale(), tProp));
  const formatDay = (iso: string) =>
    new Date(iso).toLocaleDateString(resolveDateLocale(undefined, i18n.locale), {
      // The month as a word: `en` serves readers of `4/3` and of `3/4`.
      dateStyle: 'medium'
    });

  interface PasskeyItem {
    credentialId: string;
    name: string;
    createdAt: string;
    lastUsedAt: string | null;
    aaguid: string;
  }

  let passkeys = $state.raw<PasskeyItem[]>([]);
  let loading = $state(true);
  let registering = $state(false);
  // Two failures with different reach, kept apart so neither can silently
  // stand in for the other: `loadError` disowns the list region — spinner,
  // rows and "none yet" all describe a list that was actually fetched —
  // while `actionError` is a failed add or delete while the rows on screen stay
  // valid. Both speak through the one alert below, so the region can never go
  // blank without a message.
  let actionError = $state('');
  let loadError = $state('');
  const error = $derived(actionError || loadError);
  // Reported through the same live region as the errors, so a screen reader
  // hears the rename land — the row's own text changes silently otherwise.
  let actionSuccess = $state('');

  // The row being renamed, its draft, and whether the write is in flight. One
  // row at a time: a second open form would put two submit buttons and two
  // fields with the same label in the list at once.
  let renamingId = $state<string | null>(null);
  let renameDraft = $state('');
  let renameBusy = $state(false);

  // Adding a passkey starts with a form: the server issues creation options only
  // against the current password or an existing passkey.
  let confirming = $state(false);
  let password = $state('');
  /**
   * Creation options a confirmation was answered with, and until when the server
   * accepts them. A cancelled browser prompt does not spend them, so they are
   * kept to open it again without a second confirmation.
   */
  let issued = $state.raw<{
    options: PublicKeyCredentialCreationOptionsJSON;
    until: number;
  } | null>(null);

  const propsId = $props.id();
  // The rename trigger is unmounted while its row is in edit mode, so a stored
  // element reference would be stale by the time focus goes back to it. The id
  // survives the swap; `credentialId` is base64url, whose alphabet is valid in
  // one.
  const renameTriggerId = (credentialId: string) => `pk-rename-${propsId}-${credentialId}`;
  const addId = `pk-add-${propsId}`;
  const confirmTitleId = `pk-confirm-title-${propsId}`;
  const confirmFieldId = `pk-confirm-field-${propsId}`;
  const confirmSubmitId = `pk-confirm-submit-${propsId}`;

  /**
   * Put the caret in the freshly-opened field with the current name selected,
   * so typing replaces it. A `const`, not an inline arrow: an attachment re-runs
   * whenever its value changes, and a new closure per render would re-select the
   * text on every keystroke.
   */
  const focusOnOpen = (node: HTMLElement) => {
    node.focus();
    (node as HTMLInputElement).select?.();
  };

  function onRenameKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    // The panel is mountable inside a Dialog or Drawer, which close on Escape.
    // The key belongs to the innermost thing it can dismiss — the rename form.
    e.stopPropagation();
    cancelRename();
  }

  /**
   * Focus a control that the state change just made renders: the trigger a
   * closing form gives back, or what a step of the confirmation continues with.
   *
   * Only when focus is still inside the panel or nowhere: a user who clicked
   * into something else while the write ran did not ask to come back, and a
   * settled request is not a reason to move them.
   */
  async function focusAfterSwap(id: string) {
    const held = document.activeElement;
    const ours = held === null || held === document.body || panel?.contains(held) === true;
    await tick();
    if (ours) document.getElementById(id)?.focus();
  }

  /** The panel root, read to tell focus inside it from focus a user moved away. */
  let panel: HTMLDivElement | undefined = $state();

  function startRename(passkey: PasskeyItem) {
    // One row at a time, and not while another row's write is in flight: the
    // response closes whichever form is open and restores focus, so a form
    // opened during the flight would be torn out from under the typing.
    if (renameBusy) return;
    actionError = '';
    actionSuccess = '';
    renamingId = passkey.credentialId;
    renameDraft = passkey.name;
  }

  async function cancelRename() {
    // Inert, not unfocusable, while the write is in flight — abandoning the
    // form mid-request would leave the panel showing the old name for a rename
    // the server is about to commit.
    if (renameBusy) return;
    const credentialId = renamingId;
    renamingId = null;
    renameDraft = '';
    if (credentialId) await focusAfterSwap(renameTriggerId(credentialId));
  }

  async function saveRename(e: SubmitEvent) {
    e.preventDefault();
    // A consumer may wrap this panel in a form of their own — a settings page
    // is the obvious one — and a rename is not their submit. Same reason
    // `onRenameKeydown` stops Escape.
    e.stopPropagation();
    // Enter during a flight would submit a second time: the field stays
    // focusable while the request runs (see the markup), so the guard is here
    // rather than on the control.
    if (renameBusy) return;
    const credentialId = renamingId;
    if (!credentialId) return;
    actionError = '';
    actionSuccess = '';
    renameBusy = true;
    try {
      const res = await csrfFetch(
        `${apiPath}/${encodeURIComponent(credentialId)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: renameDraft })
        },
        csrf,
        fetcher
      );
      if (!res.ok) {
        // The form stays open on its draft and nothing here moves focus, which
        // is only a true statement because the in-flight state leaves every
        // control focusable — a `disabled` field loses focus to <body> the
        // moment it is set, and the refusal would strand the user at the top of
        // the document. Measured in Chromium and Firefox; jsdom does not
        // implement it, so the guarding test is an e2e one.
        actionError = errorTextFromBody(await parseJsonBody(res), t);
        return;
      }
      const updated = (await parseJsonBody(res)).passkey as PasskeyItem | undefined;
      if (updated) {
        // Adopt the server's row rather than the draft — the server trims, so
        // echoing the draft would show a name the store does not hold.
        passkeys = passkeys.map((p) => (p.credentialId === credentialId ? updated : p));
      } else {
        // A 2xx carrying no row says the rename happened but not what was
        // stored. Re-read instead of guessing.
        await loadPasskeys();
      }
      renamingId = null;
      renameDraft = '';
      actionSuccess = t.passkeys.renamed;
      await focusAfterSwap(renameTriggerId(credentialId));
    } catch {
      actionError = t.auth.errors.networkError;
    } finally {
      renameBusy = false;
    }
  }

  async function loadPasskeys() {
    loading = true;
    loadError = '';
    try {
      const { ok, data } = await getJson(`${apiPath}/list`, { fetcher });
      if (!ok) {
        // A 401/500 must not render as "no passkeys registered".
        loadError = errorTextFromBody(data, t);
        return;
      }
      passkeys = (data.passkeys as PasskeyItem[] | undefined) ?? [];
    } catch {
      // Surface the failure instead of rendering the empty state, which is
      // indistinguishable from "no passkeys registered".
      loadError = t.auth.errors.networkError;
    } finally {
      loading = false;
    }
  }

  function startAdd() {
    actionError = '';
    actionSuccess = '';
    // Asking for a password that no passkey can follow would be asking in vain.
    if (!navigator.credentials) {
      actionError = t.passkeys.addFailed;
      return;
    }
    confirming = true;
    void focusAfterSwap(confirmFieldId);
  }

  function closeConfirm() {
    confirming = false;
    password = '';
    issued = null;
    void focusAfterSwap(addId);
  }

  function cancelAdd() {
    // Inert while a request or the browser's prompt is open, like cancelRename.
    if (registering) return;
    actionError = '';
    closeConfirm();
  }

  function onConfirmKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape') return;
    // Kept from a surrounding Dialog, as in onRenameKeydown.
    e.preventDefault();
    e.stopPropagation();
    cancelAdd();
  }

  /** POST a step of the ceremony; a refusal is reported and answers `null`. */
  async function step(path: string, body: unknown) {
    const { ok, data } = await postJson(`${apiPath}/${path}`, body, { csrf, fetcher });
    if (ok) return data;
    actionError = errorTextFromBody(data, t);
    return null;
  }

  /** Trade a confirmation for creation options. */
  async function redeem(body: { currentPassword: string } | { credential: unknown }) {
    const data = await step('registration-options', body);
    if (!data) return;
    const options = data.options as PublicKeyCredentialCreationOptionsJSON;
    issued = { options, until: Date.now() + (options.timeout ?? Number.POSITIVE_INFINITY) };
    password = '';
    await focusAfterSwap(confirmSubmitId);
  }

  /** Back to the password field: what was issued is spent or has run out. */
  function requireConfirmation() {
    issued = null;
    void focusAfterSwap(confirmFieldId);
  }

  async function createPasskey() {
    if (!issued) return;
    const timeout = issued.until - Date.now();
    if (timeout <= 0) {
      actionError = t.auth.errors.passkeyConfirmationRequired;
      requireConfirmation();
      return;
    }
    const credential = await createCredential({
      ...issued.options,
      ...(Number.isFinite(timeout) ? { timeout } : {})
    });
    if (!credential) {
      actionError = t.passkeys.cancelled;
      return;
    }
    let stored: Record<string, unknown> | null = null;
    try {
      stored = await step('registration-verify', { credential });
    } finally {
      // The server spends the challenge on the first answer to it, right or wrong.
      if (!stored) requireConfirmation();
    }
    if (!stored) return;
    closeConfirm();
    actionSuccess = t.passkeys.added;
    await loadPasskeys();
  }

  /**
   * Run one way through the ceremony. The guard is here and not on the controls:
   * they stay focusable meanwhile, for the reason given in saveRename.
   */
  async function register(confirmation: () => Promise<void>) {
    if (registering) return;
    actionError = '';
    actionSuccess = '';
    registering = true;
    try {
      if (!issued) await confirmation();
      await createPasskey();
    } catch (err) {
      const reason = err instanceof DOMException ? err.name : '';
      if (reason === 'InvalidStateError') {
        // `create()` found a passkey from `excludeCredentials` on the device. It
        // would answer the kept options the same way, so there is no retry.
        actionError = t.passkeys.alreadyAdded;
        closeConfirm();
      } else {
        actionError = reason === 'NotAllowedError' ? t.passkeys.cancelled : t.passkeys.addFailed;
      }
    } finally {
      registering = false;
    }
  }

  function submitConfirm(e: SubmitEvent) {
    // Kept from a form around the panel, as in saveRename.
    e.preventDefault();
    e.stopPropagation();
    void register(() => redeem({ currentPassword: password }));
  }

  const confirmWithPasskey = () =>
    register(async () => {
      const data = await step('registration-options', { confirmWith: 'passkey' });
      if (!data) return;
      const credential = await getAssertion(
        data.confirmOptions as PublicKeyCredentialRequestOptionsJSON
      );
      if (credential) await redeem({ credential });
      else actionError = t.passkeys.cancelled;
    });

  async function deletePasskey(credentialId: string) {
    actionError = '';
    actionSuccess = '';
    try {
      const res = await csrfFetch(
        `${apiPath}/${encodeURIComponent(credentialId)}`,
        { method: 'DELETE' },
        csrf,
        fetcher
      );
      if (!res.ok) {
        actionError = errorTextFromBody(await parseJsonBody(res), t);
        return;
      }
      // Drop it locally only once the server confirms — an unchecked optimistic
      // remove would hide a failed delete and could lock the user out of a key
      // they think is gone.
      passkeys = passkeys.filter((p) => p.credentialId !== credentialId);
    } catch {
      actionError = t.auth.errors.networkError;
    }
  }

  // Fire-once load on mount — not an $effect: this must run exactly once, and
  // re-running on a reactive read (e.g. apiPath) would re-fetch needlessly.
  onMount(() => {
    loadPasskeys();
  });

  // Styling helper: in `unstyled` mode only the slot override applies.
  const cls = (base: string, slot?: string) => slotClass(unstyled, base, slot);
</script>

<div
  bind:this={panel}
  class={cls('flex flex-col gap-4', resolveClassChain(slotClasses.root, className))}
>
  <div class={cls('flex items-center justify-between gap-4')}>
    <svelte:element
      this={headingTag(headingLevel)}
      class={cls('text-text-primary min-w-0 truncate text-lg font-semibold', slotClasses.title)}
    >
      {t.passkeys.title}
    </svelte:element>
    {#if !confirming}
      <Button
        id={addId}
        variant="filled"
        intent="primary"
        size="sm"
        onclick={startAdd}
        {unstyled}
        class={cls('shrink-0')}
      >
        {t.passkeys.add}
      </Button>
    {/if}
  </div>

  <FormErrorAlert
    {error}
    success={actionSuccess}
    {unstyled}
    class={slotClasses.error}
    successClass={slotClasses.success}
  />

  {#if confirming}
    <!-- The key listener sits on the form for the reason given at the rename form. -->
    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
    <form
      class={cls('flex flex-col gap-3', slotClasses.confirmForm)}
      aria-labelledby={confirmTitleId}
      onsubmit={submitConfirm}
      onkeydown={onConfirmKeydown}
    >
      <svelte:element
        this={headingTag(headingLevel, { offset: 1 })}
        id={confirmTitleId}
        class={cls('text-text-primary text-sm font-semibold')}
      >
        {t.passkeys.confirmTitle}
      </svelte:element>
      {#if !issued}
        <Input
          id={confirmFieldId}
          label={t.passkeys.confirmPassword}
          type="password"
          autoComplete="current-password"
          bind:value={password}
          readonly={registering}
          aria-busy={registering}
          {unstyled}
          class={slotClasses.confirmField}
        />
      {/if}
      <div class={cls('flex flex-wrap gap-2')}>
        <Button
          id={confirmSubmitId}
          type="submit"
          variant="filled"
          intent="primary"
          size="sm"
          loading={registering}
          disabled={!issued && !registering && password === ''}
          {unstyled}
        >
          {issued && !registering ? t.passkeys.addRetry : t.passkeys.confirmSubmit}
        </Button>
        {#if !issued && passkeys.length > 0}
          <Button
            type="button"
            variant="outlined"
            intent="neutral"
            size="sm"
            aria-disabled={registering}
            onclick={confirmWithPasskey}
            {unstyled}
          >
            {t.passkeys.confirmWithPasskey}
          </Button>
        {/if}
        <Button
          type="button"
          variant="ghost"
          intent="neutral"
          size="sm"
          aria-disabled={registering}
          onclick={cancelAdd}
          {unstyled}
        >
          {t.passkeys.confirmCancel}
        </Button>
      </div>
    </form>
  {/if}

  <Separator {unstyled} />

  {#if loading}
    <div class={cls('flex justify-center py-4')}>
      <Spinner size="sm" {unstyled} />
    </div>
  {:else if loadError}
    <!-- The alert above carries the reason; a list that was never fetched has no
         reading of its own down here. -->
  {:else if passkeys.length === 0}
    <p class={cls('text-text-tertiary py-4 text-center text-sm', slotClasses.empty)}>
      {t.passkeys.empty}
    </p>
  {:else}
    <ul class={cls('flex flex-col gap-2', slotClasses.list)}>
      {#each passkeys as passkey (passkey.credentialId)}
        <li
          class={cls(
            'bg-surface-subtle border-border-subtle flex items-center justify-between gap-3 rounded-lg border px-4 py-3',
            slotClasses.item
          )}
        >
          {#if renamingId === passkey.credentialId}
            <!-- Escape is handled on the form, not on the field: one Tab puts
                 focus on Save, and from there the key reaches a surrounding
                 Dialog and closes it with the rename form still open. The
                 listener sits on the container so a control added later is
                 covered without anyone remembering to wire it; every element
                 that can hold focus inside is itself interactive, which is what
                 the rule below is actually about. -->
            <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
            <form
              class={cls('flex w-full items-end gap-2', slotClasses.renameForm)}
              onsubmit={saveRename}
              onkeydown={onRenameKeydown}
            >
              <Input
                label={t.passkeys.renameLabel}
                bind:value={renameDraft}
                maxlength={MAX_DISPLAY_NAME_LENGTH}
                readonly={renameBusy}
                aria-busy={renameBusy}
                {@attach focusOnOpen}
                {unstyled}
                class={cls('min-w-0 flex-1', slotClasses.renameField)}
              />
              <Button
                type="submit"
                variant="filled"
                intent="primary"
                size="sm"
                loading={renameBusy}
                disabled={renameDraft.trim() === ''}
                {unstyled}
                class={cls('shrink-0')}
              >
                {t.passkeys.renameSave}
              </Button>
              <Button
                type="button"
                variant="ghost"
                intent="neutral"
                size="sm"
                aria-disabled={renameBusy}
                onclick={cancelRename}
                {unstyled}
                class={cls('shrink-0')}
              >
                {t.passkeys.renameCancel}
              </Button>
            </form>
          {:else}
            <div class={cls('flex min-w-0 flex-col gap-0.5')}>
              <span class={cls('text-text-primary truncate text-sm font-medium')}
                >{passkey.name}</span
              >
              <span class={cls('text-text-tertiary text-xs')}>
                {formatDay(passkey.createdAt)}
                {#if passkey.lastUsedAt}
                  &middot; {t.passkeys.lastUsed}: {formatDay(passkey.lastUsedAt)}
                {/if}
              </span>
            </div>
            <div class={cls('flex shrink-0 items-center gap-1')}>
              <Button
                id={renameTriggerId(passkey.credentialId)}
                variant="ghost"
                intent="neutral"
                size="sm"
                onclick={() => startRename(passkey)}
                aria-label={`${t.passkeys.rename} — ${passkey.name}`}
                {unstyled}
              >
                {t.passkeys.rename}
              </Button>
              <Button
                variant="ghost"
                intent="danger"
                size="sm"
                onclick={() => deletePasskey(passkey.credentialId)}
                aria-label={`${t.passkeys.delete} — ${passkey.name}`}
                {unstyled}
              >
                {t.passkeys.delete}
              </Button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
