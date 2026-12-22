<script lang="ts">
  import { type DateRange, DateRangePicker, Kbd } from '@urbicon-ui/blocks';
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';

  let stay = $state<DateRange | undefined>(undefined);
  let reportRange = $state<DateRange | undefined>(undefined);
  let bookable = $state<DateRange | undefined>(undefined);

  // A fixed anchor keeps the min/max demo deterministic across renders —
  // no `new Date()` drifting the bounds between SSR and hydration.
  const TODAY = new Date(2026, 7, 3);
  const IN_90_DAYS = new Date(2026, 10, 1);
</script>

<!-- ─── Examples ─── -->

<Section marker id="examples" title="Examples">
  <div class="space-y-8">
    <CodeExample
      title="Booking a stay"
      description="Two clicks on one dual calendar: the first sets the start, the second the end. `closeOnSelect` (the default) dismisses the popover once the range is complete, so the flow ends without a second gesture."
      code={`<script lang="ts">
  import { DateRangePicker, type DateRange } from '@urbicon-ui/blocks';
  let stay = $state<DateRange | undefined>(undefined);
<\/script>

<DateRangePicker
  label="Check-in / check-out"
  bind:value={stay}
  placeholder="Pick your dates"
  clearable
/>`}
      previewClass="flex max-w-sm flex-col gap-4"
    >
      <DateRangePicker
        label="Check-in / check-out"
        bind:value={stay}
        placeholder="Pick your dates"
        clearable
      />
    </CodeExample>

    <CodeExample
      title="Bounded to a bookable window"
      description="`minDate` and `maxDate` fence the calendar; `isDateDisabled` blocks the irregular gaps a fixed range cannot express, here every Sunday."
      code={`<script lang="ts">
  import { DateRangePicker, type DateRange } from '@urbicon-ui/blocks';
  let bookable = $state<DateRange | undefined>(undefined);
  const TODAY = new Date(2026, 7, 3);
  const IN_90_DAYS = new Date(2026, 10, 1);
<\/script>

<DateRangePicker
  label="Bookable period"
  bind:value={bookable}
  minDate={TODAY}
  maxDate={IN_90_DAYS}
  isDateDisabled={(d) => d.getDay() === 0}
  helper="Next 90 days, Sundays excluded"
/>`}
      previewClass="flex max-w-sm flex-col gap-4"
    >
      <DateRangePicker
        label="Bookable period"
        bind:value={bookable}
        minDate={TODAY}
        maxDate={IN_90_DAYS}
        isDateDisabled={(d) => d.getDay() === 0}
        helper="Next 90 days, Sundays excluded"
      />
    </CodeExample>

    <CodeExample
      title="Reporting period in a form"
      description="`name` writes two hidden inputs, `period_start` and `period_end`, each carrying the serialised date, so the submitted form has the ISO values, not the locale-formatted display text. An empty range submits both as an empty string."
      code={`<script lang="ts">
  import { DateRangePicker, type DateRange } from '@urbicon-ui/blocks';
  let reportRange = $state<DateRange | undefined>(undefined);
<\/script>

<DateRangePicker
  label="Reporting period"
  name="period"
  bind:value={reportRange}
  required
  helper="Submitted as period_start and period_end"
/>`}
      previewClass="flex max-w-sm flex-col gap-4"
    >
      <DateRangePicker
        label="Reporting period"
        name="period"
        bind:value={reportRange}
        required
        helper="Submitted as period_start and period_end"
      />
    </CodeExample>
  </div>
</Section>

<!-- ─── Customization ─── -->

<Section marker id="customization" title="Customization">
  <div class="text-text-secondary space-y-3 text-sm leading-relaxed">
    <p>
      The trigger and the calendar are styled separately:
      <code class="text-text-primary">inputVariant</code> takes the Input ladder (<code
        class="text-text-primary">outlined</code
      >,
      <code class="text-text-primary">filled</code>, <code class="text-text-primary">ghost</code>,
      <code class="text-text-primary">underline</code>) and
      <code class="text-text-primary">calendarVariant</code> the Calendar one (<code
        class="text-text-primary">default</code
      >,
      <code class="text-text-primary">bordered</code>,
      <code class="text-text-primary">ghost</code>).
      <code class="text-text-primary">size</code> applies to both.
    </p>
    <p>
      The calendar props pass straight through:
      <code class="text-text-primary">locale</code>,
      <code class="text-text-primary">weekStartsOn</code>,
      <code class="text-text-primary">showWeekNumbers</code>,
      <code class="text-text-primary">showOutsideDays</code>,
      <code class="text-text-primary">fixedWeeks</code>.
      <code class="text-text-primary">locale</code>
      defaults to <code class="text-text-primary">'auto'</code>, which follows the active
      <code class="text-text-primary">&lt;I18nProvider&gt;</code>, so an app that already declares
      its language does not repeat it here.
    </p>
    <p>
      For a single date use
      <a href={resolve('/blocks/components/date-picker')}>DatePicker</a>; for the calendar without
      an input, see
      <a href={resolve('/blocks/components/calendar')}>Calendar</a>. See
      <a href={resolve('/customization')}>Customization</a> for the general contract.
    </p>
  </div>
</Section>

<!-- ─── Accessibility ─── -->

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="Popup state on the calendar button">
      <p>
        The text field carries <code class="text-text-primary">aria-haspopup="dialog"</code>, so
        assistive tech reports that a calendar exists. The calendar button beside it carries
        <code class="text-text-primary">aria-expanded</code> and, while the calendar is open,
        <code class="text-text-primary">aria-controls</code> pointing at the calendar.
      </p>
    </Note>
    <Note title="Keyboard">
      <p>
        <Kbd keys="↓" /> opens the calendar from the field; on the calendar button,
        <Kbd keys="Enter" /> or <Kbd keys="Space" /> opens and closes it. Opening leaves focus where it
        is, and <Kbd keys="Tab" /> from the calendar button moves into the calendar, whose grid navigation
        follows the
        <a href={resolve('/blocks/components/calendar')}>Calendar</a>
        pattern. From inside the calendar, <Kbd keys="Esc" /> or completing a range returns focus to the
        calendar button. In the field, <Kbd keys="Enter" /> commits what you typed and closes an open
        calendar. <Kbd keys="Esc" /> closes the calendar; with the calendar already closed, it discards
        a typed draft and keeps the selection.
      </p>
    </Note>
    <Note title="Both embedded buttons are named">
      <p>
        When <code class="text-text-primary">clearable</code> is set the field carries two controls,
        and each gets its own localized
        <code class="text-text-primary">aria-label</code>: "Clear input" and "Open calendar".
      </p>
    </Note>
    <Note title="Typing is a first-class path">
      <p>
        The range can be typed as well as clicked. What you type is parsed on
        <Kbd keys="Enter" />, when the calendar button opens the calendar, and when focus leaves the
        picker; moving to its own buttons or into the calendar keeps the draft. Text that is no
        range, or one that ends outside the allowed dates, stays in the field with a message under
        it, and <code class="text-text-primary">value</code> keeps the last range taken. The field
        is invalid until the text is corrected or
        <code class="text-text-primary">value</code> changes, so the browser holds the form's submit
        back. A form with <code class="text-text-primary">novalidate</code> submits both halves as empty
        strings.
      </p>
      <p>
        When <code class="text-text-primary">minDate</code>,
        <code class="text-text-primary">maxDate</code> or
        <code class="text-text-primary">isDateDisabled</code> changes to allow both ends, the picker
        takes the typed range and fires <code class="text-text-primary">onValueChange</code>.
      </p>
    </Note>
    <Note title="Dismissal is separable from notification">
      <p>
        <code class="text-text-primary">closeOnEscape</code> and
        <code class="text-text-primary">closeOnClickOutside</code> govern whether the popover
        closes;
        <code class="text-text-primary">onEscape</code> and
        <code class="text-text-primary">onClickOutside</code> only tell you it happened.
      </p>
    </Note>
  </NoteList>
</Section>
