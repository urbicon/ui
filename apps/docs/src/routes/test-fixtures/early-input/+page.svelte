<script lang="ts">
  import {
    Checkbox,
    DatePicker,
    type DateRange,
    DateRangePicker,
    FileUpload,
    type FileUploadFile,
    PinInput,
    RadioGroup,
    RadioItem,
    TimeInput,
    Toggle
  } from '@urbicon-ui/blocks';
  import { onMount } from 'svelte';

  // E2E fixture for what the user enters while the page's JavaScript is still
  // loading (e2e/early-input.spec.ts). Rendered on the server, and every value
  // starts out empty, so whatever a field keeps was entered by the user.
  let due = $state<Date | string | null | undefined>();
  let stay = $state<DateRange | undefined>();
  let at = $state<string | null | undefined>();
  let pin = $state('');
  let plan = $state<string | undefined>('free');
  let agree = $state(false);
  let news = $state(false);
  let files = $state<FileUploadFile[]>([]);

  // What Kit's field returns on the page that answers a refused submit.
  const sent = {
    as: () => ({ name: 'sent' }),
    issues: () => undefined,
    set: () => undefined,
    value: () => 'on'
  };
  let again = $state(false);

  let hydrated = $state(false);
  let reported = $state<string[]>([]);
  let submitted = $state('');
  const report = (name: string) => () => {
    reported.push(name);
  };

  onMount(() => {
    hydrated = true;
  });

  function onsubmit(event: SubmitEvent) {
    event.preventDefault();
    const entries = [...new FormData(event.currentTarget as HTMLFormElement)];
    submitted = JSON.stringify(
      Object.fromEntries(
        entries.map(([name, value]) => [name, value instanceof File ? value.name : value])
      )
    );
  }
</script>

<svelte:head>
  <title>Early Input Test Fixtures</title>
</svelte:head>

<div
  class="bg-surface-base min-h-screen p-8"
  data-testid="early-input-fixtures"
  data-hydrated={hydrated || undefined}
>
  <h1 class="text-text-primary mb-6 text-xl font-bold">Early input fixtures</h1>

  <form class="flex items-start gap-8" {onsubmit}>
    <div class="w-xs space-y-6">
      <DatePicker
        label="Due"
        name="due"
        locale="de-DE"
        bind:value={due}
        onValueChange={report('due')}
      />
      <DateRangePicker
        label="Stay"
        name="stay"
        locale="de-DE"
        bind:value={stay}
        onValueChange={report('stay')}
      />
      <TimeInput label="At" name="at" bind:value={at} onValueChange={report('at')} />
      <PinInput label="Code" name="pin" length={4} bind:value={pin} onComplete={report('pin')} />
    </div>
    <div class="w-xs space-y-6">
      <RadioGroup label="Plan" name="plan" bind:value={plan} onValueChange={report('plan')}>
        <RadioItem value="free" label="Free" />
        <RadioItem value="pro" label="Pro" />
      </RadioGroup>
      <Checkbox label="Agree" name="agree" bind:checked={agree} onCheckedChange={report('agree')} />
      <Toggle label="News" name="news" bind:checked={news} onCheckedChange={report('news')} />
      <FileUpload aria-label="Papers" name="papers" bind:files onFilesChange={report('papers')} />
    </div>
    <button type="submit">Submit</button>
  </form>

  <div class="mt-6 space-y-4">
    <Toggle label="Sent" field={sent} />
    <button type="button" onclick={() => (again = true)}>Open again</button>
    {#if again}
      <Toggle label="Opened" field={sent} />
    {/if}
  </div>

  <output data-testid="ei-reported">{reported.join(' ')}</output>
  <output data-testid="ei-submitted">{submitted}</output>
</div>
