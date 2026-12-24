<script lang="ts">
  // E2E fixture for e2e/overlay-focus.spec.ts: what the keyboard, the pointer and
  // the accessibility tree reach while a layer is open, and where focus is once it
  // has closed. The page is taller than the viewport, so a focus move that scrolls
  // shows up in `scrollY`.
  import {
    Button,
    ConfirmDialog,
    Dialog,
    Drawer,
    Popover,
    Sidebar,
    Toaster,
    Tooltip,
    toaster
  } from '@urbicon-ui/blocks';

  let formOpen = $state(false);
  let termsOpen = $state(false);
  let drawerOpen = $state(false);
  let stepOneOpen = $state(false);
  let stepTwoOpen = $state(false);
  let saveOpen = $state(false);
  let agreeOpen = $state(false);
  let laterOpen = $state(false);
  let noteOpen = $state(false);
  let editOpen = $state(false);
  let discardOpen = $state(false);
  let blinkOpen = $state(false);
  let sidebarOpen = $state(false);
  let retries = $state(0);
  let dismissals = $state<string[]>([]);
  let clicks = $state<string[]>([]);

  const paragraphs = Array.from({ length: 40 }, (_, i) => `Paragraph ${i + 1} of the terms.`);
</script>

<svelte:head>
  <title>Overlay Focus Test Fixtures</title>
</svelte:head>

<div class="bg-surface-base p-8" data-testid="overlay-focus-fixtures">
  <Toaster />

  <div class="flex flex-wrap gap-4">
    <Button data-testid="open-form" onclick={() => (formOpen = true)}>Form</Button>
    <Button data-testid="open-terms" onclick={() => (termsOpen = true)}>Terms</Button>
    <Button data-testid="open-drawer" onclick={() => (drawerOpen = true)}>Drawer</Button>
    <Button data-testid="open-steps" onclick={() => (stepOneOpen = true)}>Steps</Button>
    <Button data-testid="open-save" onclick={() => (saveOpen = true)}>Save</Button>
    <Button data-testid="open-agree" onclick={() => (agreeOpen = true)}>Agree</Button>
    <Button data-testid="open-later" onclick={() => (laterOpen = true)}>Later</Button>
    <Button data-testid="open-note" onclick={() => (noteOpen = true)}>Note</Button>
    <Button data-testid="open-edit" onclick={() => (editOpen = true)}>Edit</Button>
    <Button data-testid="open-blink" onclick={() => (blinkOpen = true)}>Blink</Button>
    <Button data-testid="timed-toast" onclick={() => toaster.info('Timed', { duration: 60_000 })}>
      Toast
    </Button>
    <Button data-testid="open-sidebar" onclick={() => (sidebarOpen = true)}>Sidebar</Button>
    <Tooltip label="Saves the draft">
      <Button data-testid="tip" aria-describedby="tip-note">Draft</Button>
    </Tooltip>
    <span id="tip-note">Last saved today.</span>
  </div>

  <!-- Rows so low that the tooltip of one lies on the button of the row above. -->
  <div class="mt-8">
    {#each ['one', 'two'] as row (row)}
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <!-- biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the clickable row of a table, whose own click must not run for a click on a tooltip -->
      <div class="h-8 w-fit" onclick={() => clicks.push(`row ${row}`)}>
        <Tooltip label="Deletes {row}">
          <button
            type="button"
            class="h-8"
            data-testid="delete-{row}"
            onclick={(event) => {
              event.stopPropagation();
              clicks.push(`delete ${row}`);
            }}
          >
            Delete {row}
          </button>
        </Tooltip>
      </div>
    {/each}
    <output data-testid="clicks">{clicks.join(', ')}</output>
  </div>

  <Dialog bind:open={formOpen} data-testid="form">
    <details>
      <summary data-testid="form-first">More</summary>
      <p>Details</p>
    </details>
    <input aria-label="Name" data-testid="form-name" />
    <Tooltip label="Sends the form">
      <Button data-testid="form-tip">Send</Button>
    </Tooltip>
    <details>
      <summary data-testid="form-last">Even more</summary>
      <p>Details</p>
    </details>
  </Dialog>

  {#snippet terms()}
    {#each paragraphs as paragraph (paragraph)}<p class="py-2">{paragraph}</p>{/each}
  {/snippet}
  <Dialog bind:open={termsOpen} title="Terms" data-testid="terms">{@render terms()}</Dialog>
  <Drawer bind:open={drawerOpen} title="Terms" data-testid="drawer">{@render terms()}</Drawer>
  <Dialog bind:open={agreeOpen} hideCloseButton data-testid="agree">
    {@render terms()}
    <Button>Accept</Button>
  </Dialog>
  <Dialog bind:open={laterOpen} hideCloseButton data-testid="later">
    {@render terms()}
    <!-- biome-ignore lint/a11y/noAutofocus: what is under test -->
    <Button autofocus>Accept</Button>
  </Dialog>
  <Dialog bind:open={noteOpen} hideCloseButton data-testid="note">
    <p contenteditable="true" data-testid="note-text">Editable</p>
    {@render terms()}
  </Dialog>

  <Dialog bind:open={editOpen} title="Edit" data-testid="edit">
    <Button data-testid="discard" onclick={() => (discardOpen = true)}>Discard</Button>
    <ConfirmDialog
      bind:open={discardOpen}
      title="Discard?"
      data-testid="confirm"
      onCancel={() => dismissals.push('cancel')}
    >
      <Button data-testid="end-edit" onclick={() => (editOpen = false)}>End session</Button>
    </ConfirmDialog>
  </Dialog>

  <Dialog bind:open={blinkOpen} title="Blink" data-testid="blink">
    <Button
      data-testid="reopen"
      onclick={() => {
        blinkOpen = false;
        setTimeout(() => (blinkOpen = true), 40);
      }}
    >
      Reopen
    </Button>
  </Dialog>

  <Dialog bind:open={stepOneOpen} title="Step one" data-testid="step-one">
    <Button
      data-testid="next"
      onclick={() => {
        stepOneOpen = false;
        stepTwoOpen = true;
      }}
    >
      Next
    </Button>
  </Dialog>
  <Dialog bind:open={stepTwoOpen} title="Step two" data-testid="step-two">Done.</Dialog>

  <Dialog bind:open={saveOpen} title="Edit" data-testid="save">
    <Button
      data-testid="save-fails"
      onclick={() =>
        toaster.danger('Save failed', {
          duration: 0,
          action: { label: 'Retry', dismissOnClick: false, onClick: () => (retries += 1) }
        })}
    >
      Save
    </Button>
  </Dialog>

  <Sidebar bind:open={sidebarOpen} data-testid="sidebar">
    <Popover>
      {#snippet trigger()}<Button data-testid="sidebar-popover">Filter</Button>{/snippet}
      <p data-testid="sidebar-popover-content">Filters</p>
    </Popover>
  </Sidebar>

  <output data-testid="retries">{retries}</output>
  <output data-testid="dismissals">{dismissals.join(' ')}</output>

  <div class="h-[60rem]"></div>

  <div class="flex gap-4">
    <Popover
      onEscape={() => dismissals.push('escape')}
      onClickOutside={() => dismissals.push('outside')}
    >
      {#snippet trigger()}<Button data-testid="popover">Popover</Button>{/snippet}
      <div data-testid="popover-content" class="flex gap-4 p-4">
        <Popover placement="right">
          {#snippet trigger()}<Button data-testid="inner-popover">Inner</Button>{/snippet}
          <button type="button" data-testid="inner-content">Inside</button>
        </Popover>
        <Button data-testid="popover-form" onclick={() => (formOpen = true)}>Open form</Button>
      </div>
    </Popover>
  </div>

  <div class="h-[60rem]"></div>
  <input aria-label="Far away" data-testid="far-field" />
  <p data-testid="far-text">Plain text.</p>
</div>
