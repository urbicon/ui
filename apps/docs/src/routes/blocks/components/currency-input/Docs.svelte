<script lang="ts">
  import { CurrencyInput, centsToMajor, majorToCents } from '@urbicon-ui/blocks';
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';

  let priceCents = $state(1234_56);

  let usdCents = $state(99_00);

  let jpyValue = $state(15_000);

  // Imagine these arrived as major-unit floats from an API.
  const apiAmount = 1234.56;
  let majorBackedCents = $state(majorToCents(apiAmount));
  const exportedAsMajor = $derived(centsToMajor(majorBackedCents));
</script>

<Section marker id="examples" title="Examples">
  <div class="space-y-8">
    <CodeExample
      title="Follows the active locale"
      description="With no locale prop, grouping and decimal separators follow the active <I18nProvider> locale, applied on every keystroke. The bound value stays an integer count of cents; the currency symbol is a fixed adornment."
      previewClass="flex w-full max-w-xs flex-col gap-4"
      code={`<` +
        `script>
  import { CurrencyInput } from '@urbicon-ui/blocks';
  let priceCents = $state(1234_56); // grouped per the active locale
<` +
        `/script>
<CurrencyInput label="Price" bind:value={priceCents} />`}
      language="svelte"
    >
      <CurrencyInput label="Price" bind:value={priceCents} />
    </CodeExample>

    <CodeExample
      title="USD with prefix symbol"
      previewClass="flex w-full max-w-xs flex-col gap-4"
      code={`<CurrencyInput
  label="Amount"
  bind:value={amountCents}
  locale="en-US"
  currency="USD"
  symbolPosition="prefix"
/>`}
      language="svelte"
    >
      <CurrencyInput
        label="Amount"
        bind:value={usdCents}
        locale="en-US"
        currency="USD"
        symbolPosition="prefix"
      />
    </CodeExample>

    <CodeExample
      title="JPY: zero decimal precision"
      description={'Currencies like JPY have no minor units. Set precision={0} so the integer value is treated as-is.'}
      previewClass="flex w-full max-w-xs flex-col gap-4"
      code={`<CurrencyInput
  label="Amount"
  bind:value={yen}
  locale="ja-JP"
  currency="JPY"
  precision={0}
/>`}
      language="svelte"
    >
      <CurrencyInput
        label="Amount"
        bind:value={jpyValue}
        locale="ja-JP"
        currency="JPY"
        precision={0}
      />
    </CodeExample>
  </div>
</Section>

<Section marker id="separators" title="Dot or comma">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      The field reads both <code>.</code> and <code>,</code>, typed or pasted. The locale's decimal
      separator opens the cents. The other one is read by the digits behind it: exactly three make
      it a thousands separator, anything else makes it a decimal one. Under <code>de</code>,
      <code>85.50</code> becomes <code>85,50</code> and <code>1.234</code> becomes
      <code>1.234,00</code>.
    </p>
    <p>
      In an amount with both, such as <code>1,234.56</code>, the last one is the decimal separator.
    </p>
  </div>
</Section>

<Section marker id="major-units" title="Working with major units">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      <code>CurrencyInput</code> stores values in <strong>minor units</strong> (cents) so summing,
      sorting, and persisting amounts stay free of floating-point drift. When integrating with an
      API or datastore that uses major-unit floats (e.g. <code>1234.56</code> for €1,234.56), use
      the exported <code>centsToMajor</code> / <code>majorToCents</code> helpers at the boundary, and
      keep the in-memory value in cents.
    </p>
  </div>

  <CodeExample
    title="Cents in, major units out"
    description="majorToCents on ingest, centsToMajor on export. The bound value stays in cents."
    previewClass="flex w-full max-w-xs flex-col gap-4"
    code={`<script>
  import { CurrencyInput, centsToMajor, majorToCents } from '@urbicon-ui/blocks';

  // Major-unit float arrives from an external API.
  const apiAmount = 1234.56;
  let cents = $state(majorToCents(apiAmount)); // 123456
  const exportedAsMajor = $derived(centsToMajor(cents)); // 1234.56
<\/script>

<CurrencyInput label="Price" bind:value={cents} />
<p>Major: {exportedAsMajor}</p>`}
    language="svelte"
  >
    <CurrencyInput label="Price" bind:value={majorBackedCents} />
    <p class="text-text-secondary text-sm break-words">
      Stored as cents: <code>{majorBackedCents}</code> · Exported as major:
      <code>{exportedAsMajor}</code>
    </p>
  </CodeExample>

  <div class="text-text-secondary mt-4 space-y-3 text-sm leading-relaxed">
    <p>
      <strong>Float-precision caveat:</strong> a major-unit value that has already lost precision
      before reaching <code>majorToCents</code> (e.g. <code>0.1 + 0.2</code>) cannot be recovered.
      For values that must round-trip exactly across system boundaries, transport them as minor-unit
      integers (or as strings) instead of major-unit floats.
    </p>
  </div>
</Section>

<Section marker id="customization" title="Customization">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      <code>CurrencyInput</code> builds on <code>&lt;Input&gt;</code>, so its
      <code>InputProps</code> (label, helper, error, slotClasses, …) apply here too. The cents-based
      <code>value</code>, <code>locale</code>, <code>currency</code>,
      <code>symbolPosition</code>, and <code>precision</code> props add the locale-aware behaviour.
    </p>
    <p>
      Use <code>symbolPosition="none"</code> for headless numeric editing where you want the locale formatting
      (grouping / decimal separator) without the currency symbol.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="Inherited from Input">
      <p>
        Inherits <code>aria-invalid</code> / <code>aria-describedby</code> wiring from the
        underlying
        <code>&lt;Input&gt;</code> via the <code>label</code>, <code>error</code>, and
        <code>helper</code> props.
      </p>
    </Note>
    <Note title="Numeric keyboard">
      <p>
        Sets <code>inputmode="decimal"</code> so mobile keyboards open the numeric pad with a decimal
        separator.
      </p>
    </Note>
    <Note title="The caret stays where the user put it">
      <p>
        The field re-formats on every keystroke, so grouping separators appear and disappear under
        the caret. It is carried across as a digit position rather than a character offset, and the
        fraction is a fixed row of slots: deleting a cent digit zeroes it instead of pulling the
        separator along.
      </p>
    </Note>
  </NoteList>
</Section>
