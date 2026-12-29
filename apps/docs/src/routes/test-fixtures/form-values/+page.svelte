<script lang="ts">
  import {
    Combobox,
    CurrencyInput,
    DatePicker,
    type DateRange,
    DateRangePicker,
    Input,
    NumberInput,
    RadioGroup,
    RadioItem,
    Select,
    Slider,
    Textarea,
    TimeInput
  } from '@urbicon-ui/blocks';
  import { onMount } from 'svelte';
  // E2E fixture for what a form posts against what its fields show
  // (e2e/form-values.spec.ts). Rendered on the server, unlike most fixtures, so
  // the spec also covers the text a hydrated field starts from.
  import { page } from '$app/state';

  const fruit = [
    { value: 'apple', label: 'Apple' },
    { value: 'banana', label: 'Banana' },
    { value: 'cherry', label: 'Cherry' }
  ];

  let due = $state<Date | string | null | undefined>('2026-01-05T10:30:00');
  let stay = $state<DateRange | undefined>({
    start: new Date(2026, 2, 10),
    end: new Date(2026, 2, 20)
  });
  let choice = $state<string | null>(page.url.searchParams.has('empty') ? null : 'apple');
  let from = $state<Date | undefined>(new Date(2026, 0, 15));
  let until = $state<Date | undefined>(new Date(2026, 0, 20));
  let weekdaysOnly = $state(false);
  let day = $state<Date | undefined>(new Date(2026, 0, 7));
  let trip = $state<DateRange | undefined>({
    start: new Date(2026, 0, 7),
    end: new Date(2026, 0, 8)
  });

  let amount = $state<number | null>(5);
  let share = $state<number | null>(null);
  let refund = $state<number | null>(null);
  let start = $state<string | null | undefined>();
  let plan = $state('free');
  let country = $state<string | null>(null);
  let locked = $state(false);

  // In place of a field of a Kit remote form, which reads its controls off
  // `input` as `readFields` below does.
  function remoteField(name: string) {
    let held = $state<string>();
    let sets = $state(0);
    return {
      as: () => ({ name }),
      issues: () => undefined,
      value: () => held,
      set(value: string | undefined) {
        held = value;
        sets += 1;
      },
      read(value: string) {
        held = value;
      },
      get report() {
        return `${name}=${held} after ${sets} set()`;
      }
    };
  }
  const remote = {
    city: remoteField('city'),
    code: remoteField('code'),
    note: remoteField('note')
  };
  let city = $state('Berlin');
  let code = $state('');
  let note = $state('');

  function readFields(form: HTMLFormElement) {
    const read = ({ target }: Event) => {
      const { name, value } = target as HTMLInputElement;
      remote[name as keyof typeof remote]?.read(value);
    };
    form.addEventListener('input', read);
    return () => form.removeEventListener('input', read);
  }

  let hydrated = $state(false);
  let changes = $state(0);
  let submitted = $state('');

  const count = () => (changes += 1);
  const isClosed = (d: Date) => weekdaysOnly && (d.getDay() === 0 || d.getDay() === 6);

  onMount(() => {
    hydrated = true;
  });

  function onsubmit(event: SubmitEvent) {
    event.preventDefault();
    const entries = new FormData(event.currentTarget as HTMLFormElement);
    submitted = JSON.stringify(Object.fromEntries(entries));
  }

  // What an app does for Cmd+Enter: it submits in the event the field handles too.
  function onkeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey)) return;
    (event.target as Element).closest('form')?.requestSubmit();
  }
</script>

<svelte:window {onkeydown} />

<svelte:head>
  <title>Form Values Test Fixtures</title>
</svelte:head>

<div
  class="bg-surface-base min-h-screen p-8"
  data-testid="form-values-fixtures"
  data-hydrated={hydrated || undefined}
>
  <h1 class="text-text-primary mb-6 text-xl font-bold">Form values fixtures</h1>

  <!-- Every button sits above or beside the fields: an open listbox covers what
       is below it, and a message appearing on blur moves it away from the click. -->
  <button type="submit" form="values">Submit from outside</button>
  <button
    type="button"
    onclick={() => {
      due = new Date(2026, 5, 7);
      choice = 'cherry';
    }}>Set from code</button
  >
  <button
    type="button"
    onclick={() => {
      due = null;
      choice = null;
    }}>Clear from code</button
  >

  <form
    id="values"
    class="flex items-start gap-8"
    novalidate={page.url.searchParams.has('novalidate')}
    {onsubmit}
  >
    <div class="w-xs space-y-6">
      <DatePicker label="Due" name="due" locale="de-DE" bind:value={due} onValueChange={count} />
      <DateRangePicker
        label="Stay"
        name="stay"
        locale="de-DE"
        bind:value={stay}
        onValueChange={count}
      />
      <Combobox
        label="Fruit"
        name="fruit"
        options={fruit}
        bind:value={choice}
        onValueChange={count}
      />
    </div>
    <button type="submit">Submit</button>
    <button type="reset">Reset</button>
  </form>

  <form
    class="mt-6 flex items-start gap-8"
    {onsubmit}
    onreset={() => {
      from = new Date(2026, 0, 5);
      until = new Date(2026, 0, 20);
    }}
  >
    <div class="w-xs space-y-6">
      <DatePicker label="From" name="from" locale="de-DE" bind:value={from} />
      <DatePicker label="Until" name="until" locale="de-DE" bind:value={until} minDate={from} />
    </div>
    <button type="submit">Book</button>
    <button type="reset">Reset booking</button>
  </form>

  <form class="mt-6 flex items-start gap-8" {onsubmit}>
    <div class="w-xs space-y-6">
      <label><input type="checkbox" bind:checked={weekdaysOnly} /> Weekdays only</label>
      <DatePicker
        label="Day"
        name="day"
        locale="de-DE"
        bind:value={day}
        isDateDisabled={isClosed}
        onValueChange={count}
      />
      <DateRangePicker
        label="Trip"
        name="trip"
        locale="de-DE"
        bind:value={trip}
        isDateDisabled={isClosed}
        onValueChange={count}
      />
    </div>
    <button type="submit">Plan</button>
    <button type="reset">Reset plan</button>
  </form>

  <!-- Outside its form on purpose: `form` has to reach the input that posts. -->
  <div class="mt-6 w-xs">
    <NumberInput label="Extra" name="extra" form="numbers" value={7} disabled={locked} />
  </div>
  <form id="numbers" class="mt-6 flex items-start gap-8" {onsubmit}>
    <div class="w-xs space-y-6">
      <label><input type="checkbox" bind:checked={locked} /> Locked</label>
      <NumberInput
        label="Share"
        name="share"
        bind:value={share}
        max={100}
        precision={2}
        disabled={locked}
      />
      <CurrencyInput
        label="Refund"
        name="refund"
        locale="sv"
        currency="SEK"
        bind:value={refund}
        disabled={locked}
      />
      <TimeInput label="Start" name="start" min="08:00" bind:value={start} disabled={locked} />
      <Select label="Size" name="size" options={fruit} value="apple" disabled={locked} />
      <!-- No name, so it posts nothing. The parent wants a number and never null. -->
      <NumberInput label="Count" value={amount} onValueChange={(next) => (amount = next ?? 0)} />
      <Slider
        label="Level"
        name="level"
        min={100}
        max={200}
        disabled={locked}
        marks={[
          { value: 100, label: '100' },
          { value: 150, label: '150' },
          { value: 200, label: '200 at most' }
        ]}
        helper="Around 150 is common, and nobody has needed more than that."
      />
      <Combobox
        label="Country"
        name="country"
        required
        options={fruit}
        bind:value={country}
        disabled={locked}
      />
      <!-- The parent keeps the plan whatever is picked. -->
      <RadioGroup
        label="Plan"
        name="plan"
        bind:value={plan}
        onValueChange={() => (plan = 'free')}
        disabled={locked}
      >
        <RadioItem value="free" label="Free" />
        <RadioItem value="pro" label="Pro" />
      </RadioGroup>
    </div>
    <button type="submit">Send</button>
  </form>

  <form class="mt-6 flex items-start gap-8" {onsubmit} {@attach readFields}>
    <div class="w-xs space-y-6">
      <Input label="City" field={remote.city} bind:value={city} clearable />
      <Input
        label="Code"
        field={remote.code}
        bind:value={() => code, (next) => (code = next.toUpperCase())}
      />
      <Textarea label="Note" field={remote.note} bind:value={note} />
    </div>
    <button type="submit">Save</button>
    <button type="reset">Reset address</button>
    <button type="button" onclick={() => (city = 'Kiel')}>Move to Kiel</button>
    <ul data-testid="fv-fields">
      {#each Object.entries(remote) as [name, field] (name)}
        <li>{field.report}</li>
      {/each}
    </ul>
  </form>

  <output data-testid="fv-changes">{changes}</output>
  <output data-testid="fv-submitted">{submitted}</output>
</div>
