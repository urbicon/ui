<script lang="ts">
  // Fixture for e2e/listbox-focus.spec.ts: a Combobox and a Select where the
  // focus has somewhere to go wrong, between two buttons, inside a Dialog and
  // behind a trigger of the consumer's own, plus a CommandPalette. "Quince" is
  // disabled, because a press on a disabled button moves the focus without a
  // `mousedown`. "Row" is long enough to scroll.
  import { Button, Combobox, CommandPalette, Dialog, Select } from '@urbicon-ui/blocks';

  const fruit = [
    { label: 'Apple', value: 'apple' },
    { label: 'Banana', value: 'banana' },
    { label: 'Mango', value: 'mango' },
    { label: 'Melon', value: 'melon' },
    { label: 'Quince', value: 'quince', disabled: true }
  ];

  const rows = Array.from({ length: 104 }, (_, i) => {
    const label = `${String.fromCharCode(65 + Math.floor(i / 4))} ${(i % 4) + 1}`;
    return { label, value: label };
  });

  let paletteOpen = $state(false);
  let dialogOpen = $state(false);
  let noticeOpen = $state(false);
</script>

<div class="max-w-md space-y-6 p-8">
  <Button data-testid="before">Before</Button>
  <Combobox label="Fruit" options={fruit} />
  <Button data-testid="after">After</Button>

  <Select label="Size" options={fruit} />
  <Select label="Row" options={rows} />

  <Button onclick={() => (paletteOpen = true)}>Commands</Button>
  <CommandPalette bind:open={paletteOpen} items={fruit} shortcut={false} />

  <Select options={fruit}>
    {#snippet customTrigger()}
      <Button class="hidden lg:inline-flex">Wide</Button>
      <Button class="lg:hidden">Narrow</Button>
    {/snippet}
  </Select>

  <Select options={fruit} multiple>
    {#snippet customTrigger(selected, _open, clear)}
      <Button variant="ghost">Tags {selected.length}</Button>
      <Button variant="ghost" onclick={clear}>Clear</Button>
    {/snippet}
  </Select>

  <Button onclick={() => (dialogOpen = true)}>Edit</Button>
  <Dialog bind:open={dialogOpen} title="Edit">
    <div class="space-y-6">
      <Combobox label="Topping" options={fruit} />
      <Select label="Topics" options={fruit} multiple />
      <Select options={fruit}>
        {#snippet customTrigger(_selected, open)}
          {#if open}<Button>Hide sizes</Button>{:else}<Button>Show sizes</Button>{/if}
        {/snippet}
      </Select>
      <Button onclick={() => (noticeOpen = true)}>Notice</Button>
    </div>
  </Dialog>

  <Combobox label="Ask first" options={fruit} onValueChange={() => (noticeOpen = true)} />
  <Dialog bind:open={noticeOpen} title="Notice">Noted.</Dialog>
</div>
