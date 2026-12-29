<script lang="ts">
  import { FormField } from '@urbicon-ui/blocks';
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';

  const remoteCode = `import { form } from '$app/server';
import { z } from 'zod';

export const checkout = form(
  z.object({
    // CurrencyInput posts cents, as a number
    amount: z.number().min(100),
    country: z.enum(['de', 'fr']),
    // an empty multiple Select posts nothing, so the array needs a default
    tags: z.array(z.string()).default([]),
    // so does an unchecked Checkbox
    newsletter: z.boolean().default(false)
  }),
  async (data) => {
    // data.amount: number, data.tags: string[], data.newsletter: boolean
  }
);`;

  const pageCode = `<script lang="ts">
  import { Checkbox, CurrencyInput, Select } from '@urbicon-ui/blocks';
  import { checkout } from './checkout.remote';

  const countries = [
    { label: 'Germany', value: 'de' },
    { label: 'France', value: 'fr' }
  ];
  const tags = [/* … your options … */];
<\/script>

<form {...checkout}>
  <CurrencyInput label="Amount" field={checkout.fields.amount} />
  <Select label="Country" options={countries} field={checkout.fields.country} />
  <Select label="Tags" multiple options={tags} field={checkout.fields.tags} />
  <Checkbox label="Send me the newsletter" field={checkout.fields.newsletter} />
  <button>Pay</button>
</form>`;

  const SCHEMA_TYPES = [
    {
      block: 'Input, Textarea',
      type: 'string',
      receives: 'The text; an empty field arrives as an empty string.'
    },
    {
      block: 'NumberInput',
      type: 'number',
      receives: 'The number; an empty field arrives as undefined.'
    },
    {
      block: 'CurrencyInput',
      type: 'number',
      receives: 'The amount in minor units; an empty field arrives as undefined.'
    },
    {
      block: 'Slider',
      type: 'number, twice with range',
      receives: 'The value; with range, one number per thumb, through minField and maxField.'
    },
    {
      block: 'PinInput',
      type: 'string',
      receives: 'The code; empty cells arrive as an empty string.'
    },
    {
      block: 'TimeInput',
      type: 'string',
      receives:
        'HH:MM, or HH:MM:SS with withSeconds; an empty or half-typed time arrives as an empty string.'
    },
    {
      block: 'DatePicker',
      type: 'string',
      receives: 'YYYY-MM-DD, or a full ISO timestamp with valueFormat="iso".'
    },
    {
      block: 'DateRangePicker',
      type: 'string, twice',
      receives: 'One string per half, through startField and endField.'
    },
    {
      block: 'Select, Combobox',
      type: 'string, or string[] with multiple',
      receives: 'The selected value; an empty multiple selection arrives as undefined.'
    },
    {
      block: 'RadioGroup',
      type: 'string, or an enum of the item values',
      receives: 'The checked value; nothing checked arrives as undefined.'
    },
    {
      block: 'Checkbox, Toggle',
      type: 'boolean',
      receives: 'true when checked; unchecked arrives as undefined.'
    },
    {
      block: 'FileUpload',
      type: 'File with maxFiles={1}, otherwise File[]',
      receives:
        'The files the upload holds. The form needs enctype="multipart/form-data", and FileUpload shows no message, so render one beside it, as below.'
    }
  ];
</script>

<Section marker id="examples" title="Examples">
  <p class="text-text-secondary mb-6 text-sm leading-relaxed">
    Reach for <code class="text-text-primary">FormField</code> around a control that brings no
    label, helper or error of its own: a native file or colour input, a widget from somewhere else.
    The form blocks here take <code class="text-text-primary">label</code>,
    <code class="text-text-primary">helper</code> and <code class="text-text-primary">error</code>
    as props, so a <code class="text-text-primary">FormField</code> around one of them puts a second
    label above the first. The <code class="text-text-primary">children</code> snippet hands out a
    <code class="text-text-primary">FormFieldSlotContext</code>, and each of its fields reaches the
    control through a line you write.
  </p>

  <div class="space-y-8">
    <CodeExample
      title="Wrapping a native file input"
      description="`required` puts the asterisk on the label and appears in the snippet context. Whether the control enforces anything is down to the attribute you set on it, which is the same division of labour as for the id and the description."
      code={`<FormField label="Document" required helper="PDF, JPG or PNG, max 10 MB">
  {#snippet children({ id, describedBy, invalid, required })}
    <input
      {id}
      type="file"
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
      {required}
    />
  {/snippet}
</FormField>`}
      language="svelte"
    >
      <FormField label="Document" required helper="PDF, JPG or PNG, max 10 MB">
        {#snippet children(ctx)}
          <input
            id={ctx.id}
            type="file"
            aria-describedby={ctx.describedBy}
            aria-invalid={ctx.invalid || undefined}
            required={ctx.required}
            class="border-border-subtle w-full rounded-md border px-3 py-2 text-sm"
          />
        {/snippet}
      </FormField>
    </CodeExample>

    <CodeExample
      title="A native control with an error"
      description="Setting `error` swaps the helper for the message, points `describedBy` at that message instead, and flips `invalid` for the control to pick up. `invalid` is a boolean, so pass it on as `invalid || undefined` unless you want an `aria-invalid=false` sitting in the markup."
      code={`<FormField label="Brand color" error="Pick a color with more contrast">
  {#snippet children({ id, describedBy, invalid })}
    <input
      {id}
      type="color"
      aria-describedby={describedBy}
      aria-invalid={invalid || undefined}
    />
  {/snippet}
</FormField>`}
      language="svelte"
    >
      <FormField label="Brand color" error="Pick a color with more contrast">
        {#snippet children(ctx)}
          <input
            id={ctx.id}
            type="color"
            aria-describedby={ctx.describedBy}
            aria-invalid={ctx.invalid || undefined}
            class="border-border-subtle h-10 w-16 rounded-md border"
          />
        {/snippet}
      </FormField>
    </CodeExample>
  </div>
</Section>

<Section marker id="remote-forms" title="SvelteKit remote forms">
  <p class="text-text-secondary mb-6 text-sm leading-relaxed">
    A remote <code class="text-text-primary">form()</code> accepts only the names its
    <code class="text-text-primary">fields</code> hand out, and throws on a
    <code class="text-text-primary">name</code> you write yourself. Pass the field to a form block
    as <code class="text-text-primary">field</code>: the block posts under the field's name, in the
    type your schema expects, and shows the field's first issue as its
    <code class="text-text-primary">error</code>.
  </p>

  <div class="space-y-8">
    <CodeExample title="checkout.remote.ts" code={remoteCode} language="ts" preview={false} />
    <CodeExample title="Checkout.svelte" code={pageCode} language="svelte" preview={false} />
  </div>

  <p class="text-text-secondary mt-6 mb-4 text-sm leading-relaxed">
    Each block posts one schema type:
  </p>

  <div class="overflow-x-auto">
    <table class="w-full text-left text-sm">
      <thead class="text-text-tertiary">
        <tr>
          <th class="py-2 pr-4 font-medium">Block</th>
          <th class="py-2 pr-4 font-medium">Schema type</th>
          <th class="py-2 font-medium">What the server receives</th>
        </tr>
      </thead>
      <tbody class="text-text-secondary">
        {#each SCHEMA_TYPES as row (row.block)}
          <tr class="border-border-subtle border-t">
            <td class="py-2 pr-4"><code class="text-text-primary">{row.block}</code></td>
            <td class="py-2 pr-4"><code>{row.type}</code></td>
            <td class="py-2">{row.receives}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>

  <p class="text-text-secondary mt-6 text-sm leading-relaxed">
    What the user does in a block reaches the form as from a native control: an
    <code class="text-text-primary">input</code> event as the value changes, a
    <code class="text-text-primary">change</code>
    event, and
    <code class="text-text-primary">focusout</code> once focus leaves the block. A form that
    validates in
    <code class="text-text-primary">oninput</code> or
    <code class="text-text-primary">onchange</code>
    needs nothing more, and Kit shows no issue of a field before the user has changed and left it. Select,
    Combobox, DatePicker and FileUpload fire
    <code class="text-text-primary">change</code> with each choice, the blocks whose value is typed or
    dragged when focus leaves them. What your code writes fires no event.
  </p>

  <p class="text-text-secondary mt-6 text-sm leading-relaxed">
    A form with several files or tags can have an issue on one of them. A block shows it, but Kit
    leaves it out of the field's own <code class="text-text-primary">issues()</code>. For
    FileUpload, read it from the form:
    <code class="text-text-primary"
      >{"{form.fields.allIssues()?.find((issue) => issue.path[0] === 'photos')?.message}"}</code
    >.
  </p>

  <p class="text-text-secondary mt-6 text-sm leading-relaxed">
    A submit before the page's JavaScript has loaded posts what the user entered in Checkbox,
    Toggle, RadioGroup, Input and Textarea, and if the server refuses it, the page comes back with
    it. FileUpload posts its files too, but no browser puts them back. The other blocks post through
    a hidden input, which holds the value the page started with until the JavaScript runs. What the
    user has entered in them by then is kept.
  </p>

  <p class="text-text-secondary mt-6 text-sm leading-relaxed">
    Kit resets the form after a successful submit. A block with a
    <code class="text-text-primary">field</code> keeps its value through a form reset, so what was
    saved stays on screen and the field reads it back with
    <code class="text-text-primary">dirty()</code> false. To empty a block, write its
    <code class="text-text-primary">value</code> (<code class="text-text-primary">checked</code>
    for Checkbox and Toggle) from the form's <code class="text-text-primary">onreset</code>.
    FileUpload empties with the reset, and so does an Input with
    <code class="text-text-primary">type="password"</code>.
  </p>

  <p class="text-text-secondary mt-6 text-sm leading-relaxed">
    A block shows its own value and never the one the form still holds, so a dialog opened for the
    next record starts with that record. Spreading
    <code class="text-text-primary">{"{...profile.fields.name.as('text')}"}</code> onto an Input does
    the opposite: it shows what was typed last time, and no issue.
  </p>

  <p class="text-text-secondary mt-6 mb-6 text-sm leading-relaxed">
    An <code class="text-text-primary">error</code> you pass yourself wins over the field's issue.
    The field follows the block and not the other way round: to change a value from your code, write
    the block's <code class="text-text-primary">value</code> (<code class="text-text-primary"
      >checked</code
    >, <code class="text-text-primary">files</code>), because
    <code class="text-text-primary">field.set()</code> does not reach it. Around a native control in
    a <code class="text-text-primary">FormField</code>, spread the field onto the control and hand
    its first issue to <code class="text-text-primary">error</code>:
  </p>

  <CodeExample
    title="A native control"
    code={`<FormField
  label="Nickname"
  error={profile.fields.nickname.issues()?.[0]?.message}
>
  {#snippet children({ id, describedBy })}
    <input
      {id}
      {...profile.fields.nickname.as('text')}
      aria-describedby={describedBy}
    />
  {/snippet}
</FormField>`}
    language="svelte"
    preview={false}
  />
</Section>

<Section marker id="customization" title="Customization">
  <div class="space-y-3">
    <p class="text-text-secondary text-sm leading-relaxed">
      FormField takes <code class="text-text-primary">class</code> on its outer element and
      <code class="text-text-primary">slotClasses</code> keyed by
      <code class="text-text-primary">wrapper</code>, <code class="text-text-primary">label</code>,
      <code class="text-text-primary">requiredMark</code>,
      <code class="text-text-primary">helper</code> and
      <code class="text-text-primary">message</code>, which is the error. It takes no
      <code class="text-text-primary">unstyled</code> or
      <code class="text-text-primary">preset</code> prop and resolves no provider cascade, so its look
      is set at the call site and nowhere else.
    </p>
    <p class="text-text-secondary text-sm leading-relaxed">
      <code class="text-text-primary">requiredMark</code> is the asterisk beside the label. Because
      it is a slot, a form where every field is required marks nothing —
      <code class="text-text-primary">slotClasses={'{'}{'{'} requiredMark: 'hidden' {'}'}{'}'}</code
      >
      here, and — on the fields that do resolve a provider cascade — the same entry under
      <code class="text-text-primary">defaults</code> on a
      <code class="text-text-primary">BlocksProvider</code>.
    </p>
    <p class="text-text-secondary text-sm leading-relaxed">
      See <a href={resolve('/customization')}>Customization</a>
      for the <code class="text-text-primary">class</code> and
      <code class="text-text-primary">slotClasses</code> contract shared across blocks.
    </p>
  </div>
</Section>

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="One label, one control">
      <p>
        The <code class="text-text-primary">&lt;label for=…&gt;</code> points at the single
        <code class="text-text-primary">id</code> the snippet hands out, so a FormField labels one
        control. Two controls in one field want a
        <code class="text-text-primary">&lt;fieldset&gt;</code> with a legend instead, and a control
        that is not a labelable element wants
        <code class="text-text-primary">aria-labelledby</code> pointing at your own label.
      </p>
    </Note>
    <Note title="Errors are announced">
      <p>
        The error message renders with <code class="text-text-primary">role="alert"</code>, so a
        message that appears after a failed submit is read out without the user going looking for
        it.
      </p>
    </Note>
  </NoteList>
</Section>
