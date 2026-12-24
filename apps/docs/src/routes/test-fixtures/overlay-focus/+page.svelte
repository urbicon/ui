<script lang="ts">
  // E2E fixture for e2e/overlay-focus.spec.ts: what the keyboard, the pointer and
  // the accessibility tree reach while a layer is open, and where focus is once it
  // has closed. The page is taller than the viewport, so a focus move that scrolls
  // shows up in `scrollY`.
  import {
    Button,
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
  let sidebarOpen = $state(false);
  let retries = $state(0);
  let dismissals = $state<string[]>([]);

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
    <Button data-testid="open-sidebar" onclick={() => (sidebarOpen = true)}>Sidebar</Button>
    <Tooltip label="Saves the draft">
      <Button data-testid="tip" aria-describedby="tip-note">Draft</Button>
    </Tooltip>
    <span id="tip-note">Last saved today.</span>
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
