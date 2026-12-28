<script lang="ts">
  import { Kbd, NumberInput } from '@urbicon-ui/blocks';
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';

  let quantity = $state(1);
  let rate = $state(0.15);
  let servings = $state(4);
</script>

<!-- ─── Examples ─── -->

<Section marker id="examples" title="Examples">
  <div class="space-y-8">
    <CodeExample
      title="Quantity in a line item"
      description="The common case: a bounded integer the user nudges rather than types. `min` keeps it out of negatives, `max` caps it at what is in stock, and the stepper clamps immediately instead of waiting for blur."
      isolate
      previewClass="flex w-full max-w-xs flex-col gap-4"
    >
      <NumberInput label="Quantity" bind:value={quantity} min={0} max={99} step={1} />
    </CodeExample>

    <CodeExample
      title="Decimal rate with fixed precision"
      description="`step` and `precision` are separate: `step` is how far one press moves, `precision` is how many decimals are displayed and rounded to. Without `precision` the value shows as typed and the step's own decimals drive the rounding."
      isolate
      previewClass="flex w-full max-w-xs flex-col gap-4"
    >
      <NumberInput
        label="Commission rate"
        bind:value={rate}
        min={0}
        max={1}
        step={0.05}
        precision={2}
        helper="Between 0 and 1"
      />
    </CodeExample>

    <CodeExample
      title="Without the stepper"
      description="`hideStepper` removes the buttons; Arrow keys and the wheel still step. Useful in a dense row where two more hit targets per field would crowd the layout."
      isolate
      previewClass="flex w-full max-w-xs flex-col gap-4"
    >
      <NumberInput label="Servings" bind:value={servings} min={1} max={12} hideStepper />
    </CodeExample>
  </div>
</Section>

<!-- ─── Customization ─── -->

<Section marker id="customization" title="Customization">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      <code class="text-text-primary">NumberInput</code> wraps
      <code class="text-text-primary">&lt;Input&gt;</code>, so
      <code class="text-text-primary">size</code>, <code class="text-text-primary">variant</code>,
      <code class="text-text-primary">label</code>, <code class="text-text-primary">helper</code>,
      <code class="text-text-primary">error</code> and the Input
      <code class="text-text-primary">slotClasses</code> keys all behave exactly as they do there. A
      few Input props are held back: the raw string
      <code class="text-text-primary">value</code>, the fixed
      <code class="text-text-primary">type</code>/<code class="text-text-primary">inputmode</code>,
      the numeric event handlers, and
      <code class="text-text-primary">clearable</code>. Input's clear button would overwrite the
      numeric value with its own string, so NumberInput leaves it out.
    </p>
    <p>
      <code class="text-text-primary">rightIcon</code> puts your own adornment where the stepper
      sits. The Arrow keys still step, but the +/− buttons are gone, so pair it with
      <code class="text-text-primary">hideStepper</code> or add your own controls. See the
      <a href={resolve('/customization')}>global Customization guide</a>
      for the general contract.
    </p>
    <p>
      For money use
      <a href={resolve('/blocks/components/currency-input')}>CurrencyInput</a>
      instead: it stores minor units, so summing and comparison stay exact. NumberInput's values are plain
      numbers and carry the usual float caveats.
    </p>
  </div>
</Section>

<!-- ─── Accessibility ─── -->

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="Spinbutton semantics">
      <p>
        The field is a <code class="text-text-primary">role="spinbutton"</code> carrying
        <code class="text-text-primary">aria-valuenow</code>,
        <code class="text-text-primary">aria-valuemin</code> and
        <code class="text-text-primary">aria-valuemax</code>, so assistive tech announces both the
        current value and the range it sits in.
      </p>
    </Note>
    <Note title="Keyboard">
      <p>
        <Kbd keys="↑" /> / <Kbd keys="↓" /> step by <code class="text-text-primary">step</code> and
        clamp immediately. A typed number clamps to the range when you leave the field, and on
        <Kbd keys="Enter" />, which submits the form around it. A
        <code class="text-text-primary">value</code> from your code that nobody has edited stays as it
        is.
      </p>
    </Note>
    <Note title="What the text may look like">
      <p>
        One <code class="text-text-primary">.</code> or
        <code class="text-text-primary">,</code> is the decimal separator, so
        <code class="text-text-primary">1.234</code> is a little over one in every locale. With both
        in the text the last one is: <code class="text-text-primary">1.234,50</code> and
        <code class="text-text-primary">1,234.50</code> are the same number. A unit behind it is
        left out, as in <code class="text-text-primary">85 m²</code>.
      </p>
      <p>
        Text that spells no number stays where it is. <code class="text-text-primary">value</code>
        is
        <code class="text-text-primary">null</code> then, the field says "Invalid number" once you
        leave it, and the browser holds the form back. Your own
        <code class="text-text-primary">error</code> takes the place of that message.
      </p>
      <p>
        Setting <code class="text-text-primary">value</code> to
        <code class="text-text-primary">null</code> does not remove such a text, because it is
        <code class="text-text-primary">null</code> already. A form reset does, and so does a
        <code class="text-text-primary">{'{#key}'}</code> around the field where it shows another record.
      </p>
    </Note>
    <Note title="The steppers stay out of the tab order">
      <p>
        Both stepper buttons carry <code class="text-text-primary">aria-hidden</code> and
        <code class="text-text-primary">tabindex="-1"</code>. The
        <code class="text-text-primary">spinbutton</code> role already exposes increment and decrement
        on the field itself, so the buttons are the pointer affordance for what the Arrow keys do, not
        a second pair of tab stops.
      </p>
    </Note>
    <Note title="Numeric keyboard on mobile">
      <p>
        <code class="text-text-primary">inputmode="decimal"</code> is fixed, so mobile keyboards open
        the numeric pad with a decimal separator rather than the full alphabetic layout.
      </p>
    </Note>
    <Note title="The wheel only steps a focused field">
      <p>
        Wheel stepping is gated on focus. An unfocused field scrolled past in a long form would
        otherwise change its value while the user is only trying to reach the bottom of the page.
      </p>
    </Note>
  </NoteList>
</Section>
