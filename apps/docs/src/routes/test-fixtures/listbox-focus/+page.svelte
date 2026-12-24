<script lang="ts">
  // Fixture for e2e/listbox-focus.spec.ts: a Combobox and a Select where the
  // focus has somewhere to go wrong, between two buttons, inside a Dialog and
  // behind a trigger of the consumer's own. "Quince" is disabled, because a
  // press on a disabled button moves the focus without a `mousedown`.
  import { Button, Combobox, Dialog, Select } from '@urbicon-ui/blocks';

  const fruit = [
    { label: 'Apple', value: 'apple' },
    { label: 'Banana', value: 'banana' },
    { label: 'Mango', value: 'mango' },
    { label: 'Melon', value: 'melon' },
    { label: 'Quince', value: 'quince', disabled: true }
  ];

  let dialogOpen = $state(false);
  let noticeOpen = $state(false);
</script>

<div class="max-w-md space-y-6 p-8">
  <Button data-testid="before">Before</Button>
  <Combobox label="Fruit" options={fruit} />
  <Button data-testid="after">After</Button>

  <Select label="Size" options={fruit} />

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
      <Button onclick={() => (noticeOpen = true)}>Notice</Button>
    </div>
  </Dialog>

  <Combobox label="Ask first" options={fruit} onValueChange={() => (noticeOpen = true)} />
  <Dialog bind:open={noticeOpen} title="Notice">Noted.</Dialog>
</div>
