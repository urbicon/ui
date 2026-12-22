<script lang="ts">
  import { Kbd } from '@urbicon-ui/blocks';
  import { CodeExample, Note, NoteList, Section } from '@urbicon-ui/docs';
  import { resolve } from '$app/paths';
  import { BasicDatePicker, DateRangeExample, WithConstraints } from './examples';

  import basicDatePickerCode from './examples/BasicDatePicker.svelte?raw';
  import dateRangeExampleCode from './examples/DateRangeExample.svelte?raw';
  import withConstraintsCode from './examples/WithConstraints.svelte?raw';
</script>

<!-- ─── Examples ─── -->

<Section marker id="examples" title="Examples">
  <div class="space-y-10">
    <CodeExample
      title="Basic DatePicker"
      description="A labelled date field with a calendar popover. The bound value is a Date; the field shows it formatted for the locale."
      code={basicDatePickerCode}
    >
      <BasicDatePicker />
    </CodeExample>

    <CodeExample
      title="DateRangePicker"
      description="The separate DateRangePicker picks a start and end date in two clicks, and closes once both are set. Use it for bookings or a report filter."
      code={dateRangeExampleCode}
    >
      <DateRangeExample />
    </CodeExample>

    <CodeExample
      title="With Constraints"
      description="minDate and maxDate bound the calendar to March 2026; isDateDisabled locks out weekends by rule and two holidays by list. The list is a Set of toIso keys, because the picker hands the predicate its own Date objects."
      code={withConstraintsCode}
    >
      <WithConstraints />
    </CodeExample>
  </div>
</Section>

<!-- ─── Accessibility ─── -->

<Section marker id="accessibility" title="Accessibility">
  <NoteList>
    <Note title="ARIA Roles">
      <p>
        The text field carries <code class="text-text-primary">aria-haspopup="dialog"</code>; the
        calendar button beside it carries <code class="text-text-primary">aria-expanded</code> and,
        while the calendar is open, <code class="text-text-primary">aria-controls</code> pointing at
        the calendar. The calendar opens in a
        <code class="text-text-primary">role="dialog"</code> popover and is a
        <code class="text-text-primary">role="grid"</code> of day cells, with the same keyboard
        model as
        <a href={resolve('/blocks/components/calendar')}>Calendar</a>.
      </p>
    </Note>
    <Note title="Keyboard Navigation">
      <p>
        <Kbd keys="ArrowDown" />
        opens the calendar from the field,
        <Kbd keys="Enter" />
        or
        <Kbd keys="Space" />
        from the calendar button;
        <Kbd keys="Escape" />
        closes it. Opening leaves focus where it is, and <Kbd keys="Tab" /> from the calendar button moves
        into the calendar. There the arrow keys move between days and weeks and
        <Kbd keys="PageUp" />/<Kbd keys="PageDown" />
        between months, and <Kbd keys="Escape" /> or picking a date returns focus to the calendar button.
        In the field, <Kbd keys="Enter" /> commits the date you typed and closes an open calendar. A typed
        date also commits when the calendar button opens the calendar and when focus leaves the picker.
      </p>
    </Note>
    <Note title="Text that is no date">
      <p>
        Typed text the picker cannot read, or a date outside the allowed ones, stays in the field
        with a message under it, and <code class="text-text-primary">value</code> keeps the last
        date taken. The field is invalid until the text is corrected or
        <code class="text-text-primary">value</code> changes, so the browser holds the form's submit
        back. A form with <code class="text-text-primary">novalidate</code> submits an empty string for
        it.
      </p>
      <p>
        When <code class="text-text-primary">minDate</code>,
        <code class="text-text-primary">maxDate</code> or
        <code class="text-text-primary">isDateDisabled</code> changes to allow the typed date, the
        picker takes it and fires <code class="text-text-primary">onValueChange</code>. An end date
        typed before its start date counts as soon as the start is corrected.
      </p>
    </Note>
    <Note title="Screen Reader Labels">
      <p>
        <code class="text-text-primary">label</code> names the text field. Every day cell carries an
        <code class="text-text-primary">aria-label</code> with the full date ("Thursday, March 12,
        2026"), and error and helper text are linked through
        <code class="text-text-primary">aria-describedby</code>.
      </p>
    </Note>
    <Note title="Internationalisation">
      <p>
        Formatting goes through the native
        <code class="text-text-primary">Intl.DateTimeFormat</code> with the configured
        <code class="text-text-primary">locale</code>, so weekday names, month names and the input
        format follow the language without further configuration. Years and months are Gregorian in
        every locale, also in Thai and Persian. A typed date is read in the format the field shows,
        in the locale's numeric format or as
        <code class="text-text-primary">2026-03-12</code>.
      </p>
    </Note>
  </NoteList>
</Section>
