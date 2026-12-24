<script lang="ts">
  import {
    Button,
    Combobox,
    Dialog,
    Input,
    Menu,
    type MenuObjectOption,
    Pagination,
    Popover,
    SegmentGroup,
    SegmentItem,
    Select,
    SplitPane,
    Stepper,
    StepperStep,
    Tab,
    TabItem
  } from '@urbicon-ui/blocks';
  import { page } from '$app/state';

  // Fixture for e2e/composite-keyboard.spec.ts, one case per `?case=`.
  const shown = $derived(page.url.searchParams.get('case'));

  let log = $state<string[]>([]);
  const say = (entry: string) => () => {
    log.push(entry);
  };

  const account: MenuObjectOption[] = [
    { label: 'Profile', onSelect: say('Profile') },
    { label: 'Billing', disabled: true },
    { label: 'Team', onSelect: say('Team') }
  ];
  const share: MenuObjectOption[] = [
    { label: 'Edit', onSelect: say('Edit') },
    {
      label: 'Share',
      children: [
        { label: 'Mail', onSelect: say('Mail') },
        { label: 'Link', onSelect: say('Link') }
      ]
    },
    { label: 'Delete', onSelect: say('Delete') }
  ];

  let query = $state('');
  let dialogOpen = $state(false);
  let popoverOpen = $state(false);
  let withB = $state(false);
  let letters = $derived(withB ? ['A', 'B', 'C'] : ['A', 'C']);

  let current = $state(1);
  let loading = $state(false);
  let slow = $state(false);
  let step = $state(0);
  let ratio = $state(0.5);
  let mounted = $state(false);

  function goTo(next: number) {
    log.push(`page:${next}`);
    current = next;
    if (!slow) return;
    loading = true;
    setTimeout(() => (loading = false), 300);
  }

  const fruit = ['Apple', 'Banana'].map((label) => ({ label, value: label }));
</script>

{#snippet header()}
  <div class="flex flex-col gap-1">
    <span data-testid="header-text">Signed in as Jane</span>
    <Input size="sm" type="search" aria-label="Search" bind:value={query} />
  </div>
{/snippet}
{#snippet focusedHeader()}
  <!-- biome-ignore lint/a11y/noAutofocus: what is under test -->
  <Input size="sm" type="search" aria-label="Search" autofocus />
{/snippet}
{#snippet footer()}
  <Button size="sm" disabled>Upgrade</Button>
  <Button size="sm" onclick={say('Sign out')}>Sign out</Button>
{/snippet}

<div class="flex min-h-screen flex-col items-start gap-4 p-6" data-case={shown}>
  <button type="button" data-testid="before">before</button>

  {#if shown === 'menu'}
    <Menu
      placeholder="Account"
      items={account}
      customHeader={header}
      customFooter={footer}
      onOpenChange={(open) => log.push(`open:${open}`)}
    />
    <Menu placeholder="Actions" items={share} />
    <Menu placeholder="Search menu" items={account} customHeader={focusedHeader} />
    <Menu placeholder="Only controls" customHeader={header} customFooter={footer} />
    <Popover bind:open={popoverOpen}>
      {#snippet trigger()}<Button>Filters</Button>{/snippet}
      <Menu placeholder="Inner" items={share} customFooter={footer} />
    </Popover>
  {:else if shown === 'dialog'}
    <Button onclick={() => (dialogOpen = true)}>Edit</Button>
    <Dialog bind:open={dialogOpen} title="Edit">
      <Menu placeholder="Actions" items={share} customFooter={footer} />
      <button type="button" data-testid="last">last</button>
    </Dialog>
  {:else if shown === 'order'}
    <Button onclick={() => (withB = true)}>Insert B</Button>
    <Button onclick={() => (letters = ['C', 'B', 'A'])}>Reverse</Button>
    <Tab defaultValue="A" aria-label="Tabs">
      {#snippet tabs()}
        {#each letters as letter (letter)}<TabItem value={letter}>{letter}</TabItem>{/each}
      {/snippet}
    </Tab>
    <SegmentGroup value="A" aria-label="Segments">
      {#each letters as letter (letter)}<SegmentItem value={letter}>{letter}</SegmentItem>{/each}
    </SegmentGroup>
  {:else if shown === 'pagination'}
    <label><input type="checkbox" bind:checked={slow} /> slow</label>
    <Pagination currentPage={current} totalPages={20} {loading} onPageChange={goTo} />
  {:else if shown === 'stepper'}
    <Stepper bind:activeStep={step} clickable onStepChange={(next) => log.push(`step:${next}`)}>
      <StepperStep label="Cart" />
      <StepperStep label="Address" />
      <StepperStep label="Payment" />
    </Stepper>
  {:else if shown === 'split'}
    <div class="h-40 w-[600px]">
      <SplitPane bind:ratio aria-label="Divider">
        {#snippet start()}<p>first</p>{/snippet}
        {#snippet end()}<p>second</p>{/snippet}
      </SplitPane>
    </div>
  {:else if shown?.startsWith('autofocus-')}
    {const kind = $derived(shown.slice('autofocus-'.length))}
    <button
      type="button"
      data-testid="mount"
      onclick={(event) => {
        event.currentTarget.blur();
        mounted = true;
      }}>mount</button
    >
    <Button onclick={() => (dialogOpen = true)}>Edit</Button>
    {#snippet field()}
      {#if kind === 'combobox'}
        <!-- biome-ignore lint/a11y/noAutofocus: what is under test -->
        <Combobox label="Fruit" options={fruit} autofocus />
      {:else if kind === 'select'}
        <!-- biome-ignore lint/a11y/noAutofocus: what is under test -->
        <Select label="Fruit" options={fruit} autofocus />
      {:else}
        <!-- biome-ignore lint/a11y/noAutofocus: what is under test -->
        <Select label="Fruit" options={fruit} autofocus>
          {#snippet customTrigger()}<Button>Pick</Button>{/snippet}
        </Select>
      {/if}
    {/snippet}
    {#if mounted}{@render field()}{/if}
    <Dialog bind:open={dialogOpen} title="Edit">
      <Input label="Name" />
      {@render field()}
    </Dialog>
  {/if}

  <button type="button" data-testid="after">after</button>
  <output data-testid="log">{log.join(' ')}</output>
</div>
