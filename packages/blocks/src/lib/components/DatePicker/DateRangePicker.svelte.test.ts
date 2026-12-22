// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { type ComponentProps, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { typeAsBrowser } from '#lib/utils/__fixtures__/browser-input.js';
import type { DateRange, DateRangePickerProps } from '.';
import DateRangePickerHarness from './__fixtures__/DateRangePickerHarness.svelte';
import DateRangePicker from './DateRangePicker.svelte';

// Interaction layer for DateRangePicker — the range-specific paths its sibling
// DatePicker can't exercise. The two pickers mirror ~90% of their state-machine
// (comment on both files), so the shared input/commit/dismiss wiring is covered
// once in DatePicker.svelte.test.ts; here we assert what makes a *range* picker
// different, plus a thin regression layer over the mirrored mechanics (a copy-paste
// drift between the two files would only be caught by a DateRangePicker test):
//
//   • the two-click calendar contract — the first click sets an in-progress
//     `{ start: X, end: X }` visible ONLY through bind:value and withholds
//     onValueChange; the second completes the range, fires once, and closes;
//   • range text parsing (en-dash round-trip, inverted-range rejection) and the
//     rangesEqual guard against duplicate commits;
//   • the paired `{name}_start` / `{name}_end` hidden inputs and the range placeholder.
//
// The engine's parse/format (parseDateRangeInput, formatDateRangeInput) is unit-
// tested in datepicker.engine.test.ts; here we assert the component glue only.
//
// Mounted through a harness that binds `value` and projects it onto
// data-start / data-end, because the in-progress range is — by design — not
// reported via onValueChange. Same stack as the Combobox pilot: svelte's own
// mount/unmount, @testing-library/dom + user-event, native matchers.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
});

// These tests assert German display masks (DD.MM.YYYY) and month names, so they pass `locale`
// explicitly. Until 2026-07-31 they relied on the component default being the literal `'de-DE'`;
// that default now follows the i18n provider and falls back to `en`, so the expectation has to be
// stated rather than inherited. Pinning it here also keeps these tests about what they are for
// (mask parsing / anchor logic), independent of whatever the default becomes next.
function renderPicker(props: Partial<ComponentProps<typeof DateRangePickerHarness>> = {}) {
  const instance = mount(DateRangePickerHarness, {
    target: document.body,
    props: { locale: 'de-DE', ...props }
  });
  dispose = () => unmount(instance);
  flushSync();
}

const input = () => screen.getByRole('textbox') as HTMLInputElement;
const calendarButton = () =>
  screen.getByRole('button', { name: 'Open calendar' }) as HTMLButtonElement;
const day = (isoDate: string) => document.querySelector<HTMLElement>(`[data-date="${isoDate}"]`);
const rangeState = () => screen.getByTestId('range-state');

// Local YYYY-MM-DD, matching the calendar's data-date stamps, so committed Date
// objects can be asserted without timezone drift.
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function pickDay(user: ReturnType<typeof userEvent.setup>, isoDate: string) {
  const cell = day(isoDate);
  expect(cell, `calendar cell ${isoDate} should be rendered`).not.toBeNull();
  await user.click(cell as HTMLElement);
  flushSync();
}

const RANGE = () => ({ start: new Date(2026, 2, 10), end: new Date(2026, 2, 20) });

describe('DateRangePicker (component interaction)', () => {
  it('renders the bound range with the locale mask and en-dash separator (de-DE)', () => {
    renderPicker({ value: { start: new Date(2026, 2, 15), end: new Date(2026, 2, 20) } });
    // formatDateRangeInput joins the two halves with " – " (spaced en-dash).
    expect(input().value).toBe('15.03.2026 – 20.03.2026');
  });

  it('shows the range placeholder when empty', () => {
    renderPicker({});
    expect(input().getAttribute('placeholder')).toBe('Select a date range...');
  });

  it('parses a typed range string on blur and fires onValueChange once', () => {
    const onValueChange = vi.fn();
    renderPicker({ onValueChange });

    const el = input();
    fireEvent.focus(el);
    fireEvent.input(el, { target: { value: '10.03.2026 – 20.03.2026' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).toHaveBeenCalledTimes(1);
    const range = onValueChange.mock.calls[0][0] as DateRange;
    expect(iso(range.start)).toBe('2026-03-10');
    expect(iso(range.end)).toBe('2026-03-20');
  });

  it('commits a single typed date (no separator) as a single-day range that fires onValueChange', () => {
    const onValueChange = vi.fn();
    renderPicker({ onValueChange });

    // A lone date with no range separator parses to { start: d, end: d }. This is the
    // one place the typed and calendar paths diverge: the calendar's first click also
    // produces start === end but *withholds* onValueChange (mid-selection), whereas a
    // typed single date is a complete, deliberate entry — commitDraft fires for it.
    const el = input();
    fireEvent.focus(el);
    fireEvent.input(el, { target: { value: '15.03.2026' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).toHaveBeenCalledTimes(1);
    const range = onValueChange.mock.calls[0][0] as DateRange;
    expect(iso(range.start)).toBe('2026-03-15');
    expect(iso(range.end)).toBe('2026-03-15');
  });

  it('shows the range parse error and does not commit an unparseable draft', () => {
    const onValueChange = vi.fn();
    renderPicker({ onValueChange });

    const el = input();
    fireEvent.focus(el);
    fireEvent.input(el, { target: { value: 'not a range' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Invalid date range');
  });

  it('rejects an inverted range (start after end) with an error, no commit', () => {
    const onValueChange = vi.fn();
    renderPicker({ onValueChange });

    const el = input();
    fireEvent.focus(el);
    // Both halves parse, but start > end → parseDateRangeInput returns null,
    // surfacing the invalid-range error rather than committing a backwards span.
    fireEvent.input(el, { target: { value: '20.03.2026 – 10.03.2026' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Invalid date range');
  });

  it('rejects a range whose end falls after maxDate (validates the end half), no commit', () => {
    const onValueChange = vi.fn();
    // maxDate sits between the two halves: the start is allowed, the end is not — so
    // this specifically guards the second clause of commitDraft's dual isDateAllowed
    // check. The sibling DatePicker test covers a single out-of-range value but, by
    // construction, can never reach the end-half branch a range picker adds.
    renderPicker({ maxDate: new Date(2026, 2, 15), onValueChange });

    const el = input();
    fireEvent.focus(el);
    fireEvent.input(el, { target: { value: '10.03.2026 – 20.03.2026' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('outside the allowed range');
  });

  it('does not re-fire onValueChange when the typed range equals the current value', () => {
    const onValueChange = vi.fn();
    renderPicker({ value: RANGE(), onValueChange });

    const el = input();
    fireEvent.focus(el);
    // Re-type the identical range; the rangesEqual guard must short-circuit the
    // commit so consumers don't see a no-op change.
    fireEvent.input(el, { target: { value: '10.03.2026 – 20.03.2026' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('does not commit a draft when focus moves to a control inside the picker', () => {
    const onValueChange = vi.fn();
    renderPicker({ value: RANGE(), onValueChange });

    const el = input();
    fireEvent.focus(el);
    fireEvent.input(el, { target: { value: '11.03.2026 – 21.03.2026' } });
    // Blur into the picker's own open-calendar button → "still editing", not "done".
    fireEvent.focusOut(el, {
      relatedTarget: screen.getByRole('button', { name: 'Open calendar' })
    });
    flushSync();

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('opens the calendar popover on ArrowDown', () => {
    renderPicker({});

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();
    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
  });

  // APG date-picker-dialog shape, as on DatePicker: `aria-expanded` is not allowed on a textbox.
  it('keeps the expanded state off the text field and on the calendar button', async () => {
    const user = userEvent.setup();
    renderPicker({});

    expect(input().getAttribute('aria-haspopup')).toBe('dialog');
    await user.click(calendarButton());
    flushSync();

    expect(input().hasAttribute('aria-expanded')).toBe(false);
    expect(input().hasAttribute('aria-controls')).toBe(false);
    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
    const controlled = document.getElementById(
      calendarButton().getAttribute('aria-controls') ?? ''
    );
    expect(controlled?.getAttribute('role')).toBe('dialog');
    expect(controlled?.querySelector('[data-date]')).not.toBeNull();
  });

  it('opens from the calendar button on Enter after tabbing there from the field', async () => {
    const user = userEvent.setup();
    renderPicker({});

    await user.click(input());
    await user.tab();
    expect(document.activeElement).toBe(calendarButton());
    await user.keyboard('{Enter}');
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
  });

  // The first click leaves the popover open AND gives the field a value, which is what brings
  // the clear button in beside the calendar button — mid-selection, every time.
  it('keeps the same calendar button, still expanded, when the first click brings in the clear button', async () => {
    const user = userEvent.setup();
    renderPicker({ defaultMonth: 2, defaultYear: 2026 });

    const button = calendarButton();
    await user.click(button);
    flushSync();
    expect(screen.queryByRole('button', { name: 'Clear input' })).toBeNull();

    await pickDay(user, '2026-03-10');

    expect(screen.getByRole('button', { name: 'Clear input' })).not.toBeNull();
    expect(calendarButton()).toBe(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('first calendar click sets an in-progress range (bind:value) without firing onValueChange', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    // No value → open on a deterministic month via defaultMonth/defaultYear.
    renderPicker({ defaultMonth: 2, defaultYear: 2026, onValueChange });

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();

    await pickDay(user, '2026-03-10');

    // bind:value exposes the intermediate { start: X, end: X } …
    expect(rangeState().getAttribute('data-start')).toBe('2026-03-10');
    expect(rangeState().getAttribute('data-end')).toBe('2026-03-10');
    // … but onValueChange is withheld until the range is complete, and the popover
    // stays open for the second click.
    expect(onValueChange).not.toHaveBeenCalled();
    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('second calendar click completes the range, fires onValueChange once, and closes', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderPicker({ defaultMonth: 2, defaultYear: 2026, onValueChange });

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();

    await pickDay(user, '2026-03-10');
    await pickDay(user, '2026-03-20');

    expect(rangeState().getAttribute('data-start')).toBe('2026-03-10');
    expect(rangeState().getAttribute('data-end')).toBe('2026-03-20');

    expect(onValueChange).toHaveBeenCalledTimes(1);
    const range = onValueChange.mock.calls[0][0] as DateRange;
    expect(iso(range.start)).toBe('2026-03-10');
    expect(iso(range.end)).toBe('2026-03-20');

    // closeOnSelect (default) closes once the range is complete.
    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('keeps the popover open after completing a range when closeOnSelect is false', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderPicker({ defaultMonth: 2, defaultYear: 2026, onValueChange, closeOnSelect: false });

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();

    await pickDay(user, '2026-03-10');
    await pickDay(user, '2026-03-20');

    expect(onValueChange).toHaveBeenCalledTimes(1);
    // The range still completes, but the popover stays open for further picking.
    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
  });

  it('carries both range halves in paired hidden inputs for form submission', () => {
    renderPicker({ value: RANGE(), name: 'stay' });

    const start = document.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="stay_start"]'
    );
    const end = document.querySelector<HTMLInputElement>('input[type="hidden"][name="stay_end"]');
    // valueFormat 'date' (default) → YYYY-MM-DD for each half.
    expect(start?.value).toBe('2026-03-10');
    expect(end?.value).toBe('2026-03-20');
  });

  it("serialises both hidden inputs as ISO timestamps under valueFormat='iso'", () => {
    const range = RANGE();
    renderPicker({ value: range, name: 'stay', valueFormat: 'iso' });

    const start = document.querySelector<HTMLInputElement>(
      'input[type="hidden"][name="stay_start"]'
    );
    const end = document.querySelector<HTMLInputElement>('input[type="hidden"][name="stay_end"]');
    // Each half runs through serialize() → Date.toISOString(), in contrast to the 'date'
    // default above (bare YYYY-MM-DD per half).
    expect(start?.value).toBe(range.start.toISOString());
    expect(end?.value).toBe(range.end.toISOString());
    expect(start?.value).toContain('T');
  });

  it('clears the range via the clear button', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderPicker({ value: RANGE(), onValueChange });

    await user.click(screen.getByRole('button', { name: 'Clear input' }));
    flushSync();

    expect(onValueChange).toHaveBeenCalledWith(undefined);
    expect(input().value).toBe('');
  });

  it('clears the range when the field is typed empty (commitDraft empty-branch, not the Clear button)', () => {
    const onValueChange = vi.fn();
    renderPicker({ value: RANGE(), onValueChange });

    // An empty draft drives commitDraft's `trimmed === ''` branch — a different path from the
    // Clear button's handleClear (tested above). The bound value resets to undefined (the
    // harness projection empties) and onValueChange fires once with it.
    const el = input();
    fireEvent.focus(el);
    fireEvent.input(el, { target: { value: '' } });
    fireEvent.focusOut(el);
    flushSync();

    expect(onValueChange).toHaveBeenCalledTimes(1);
    expect(onValueChange).toHaveBeenCalledWith(undefined);
    expect(rangeState().getAttribute('data-start')).toBe('');
    expect(rangeState().getAttribute('data-end')).toBe('');
  });
});

// As on DatePicker: the typed range is what the field shows, so it must be what the form submits.
// Moving between the field and the picker's own buttons is still editing; leaving the picker, or
// opening the calendar from its button, commits.
describe('DateRangePicker (committing a typed draft)', () => {
  it.each([
    ['Tab → Enter → Escape → Tab', ['{Tab}', '{Enter}', '{Escape}', '{Tab}']],
    ['Tab → Tab', ['{Tab}', '{Tab}']],
    ['Tab → Space → Escape → Tab', ['{Tab}', ' ', '{Escape}', '{Tab}']]
  ])('commits once on %s, and the form submits the typed range', async (_, keys) => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();
    renderPicker({
      value: { start: new Date(2026, 0, 1), end: new Date(2026, 0, 5) },
      name: 'stay',
      clearable: false,
      onValueChange
    });
    const after = document.createElement('button');
    after.textContent = 'after';
    document.body.append(after);

    await user.click(input());
    fireEvent.input(input(), { target: { value: '10.03.2026 – 20.03.2026' } });
    for (const key of keys) await user.keyboard(key);
    flushSync();

    expect(document.activeElement).toBe(after);
    expect(onValueChange).toHaveBeenCalledTimes(1);
    const range = onValueChange.mock.calls[0][0] as DateRange;
    expect([iso(range.start), iso(range.end)]).toEqual(['2026-03-10', '2026-03-20']);
    const submitted = (half: string) =>
      document.querySelector<HTMLInputElement>(`input[type="hidden"][name="stay_${half}"]`)?.value;
    expect([submitted('start'), submitted('end')]).toEqual(['2026-03-10', '2026-03-20']);
  });
});

/** Mounts the picker in a form with its range bound, a submit button after it. */
function renderInForm(initial: DateRangePickerProps) {
  type Limits = Pick<DateRangePickerProps, 'minDate' | 'maxDate' | 'isDateDisabled'>;
  let value = $state.raw<DateRange | undefined>(initial.value);
  const { minDate, maxDate, isDateDisabled } = initial;
  const limits = $state<Limits>({ minDate, maxDate, isDateDisabled });
  const onValueChange = vi.fn();
  const form = document.createElement('form');
  const submit = document.createElement('button');
  document.body.append(form);
  const instance = mount(DateRangePicker, {
    target: form,
    props: {
      locale: 'de-DE',
      name: 'stay',
      ...initial,
      onValueChange,
      get minDate() {
        return limits.minDate;
      },
      get maxDate() {
        return limits.maxDate;
      },
      get isDateDisabled() {
        return limits.isDateDisabled;
      },
      get value() {
        return value;
      },
      set value(next) {
        value = next;
      }
    }
  });
  form.append(submit);
  dispose = () => unmount(instance);
  flushSync();
  return {
    form,
    submit,
    onValueChange,
    get value() {
      return value;
    },
    set value(next) {
      value = next;
      flushSync();
    },
    limit(next: Limits) {
      Object.assign(limits, next);
      flushSync();
    },
    posted: () =>
      [...form.querySelectorAll<HTMLInputElement>('input[type="hidden"]')].map((el) => el.value)
  };
}

// Focus alone is not an edit.
describe('DateRangePicker (tabbing through)', () => {
  it.each<[string, DateRangePickerProps, DateRange]>([
    [
      'a two-digit year of another century',
      { displayFormat: { day: '2-digit', month: '2-digit', year: '2-digit' } },
      { start: new Date(1960, 4, 6), end: new Date(1960, 4, 9) }
    ],
    [
      'a display format without a year',
      { displayFormat: { day: '2-digit', month: 'long' } },
      RANGE()
    ],
    ...['de-DE', 'en-US', 'th', 'fa', 'ar-EG', 'ar-SA'].map(
      (locale): [string, DateRangePickerProps, DateRange] => [locale, { locale }, RANGE()]
    )
  ])('leaves the range and its text alone: %s', async (_, props, value) => {
    const user = userEvent.setup();
    const host = renderInForm({ ...props, value });
    const shown = input().value;

    await user.click(input());
    host.submit.focus();
    flushSync();

    expect(host.onValueChange).not.toHaveBeenCalled();
    expect(host.value).toBe(value);
    expect(input().value).toBe(shown);
    expect(input().hasAttribute('aria-invalid')).toBe(false);
  });

  it('does not write back the range it showed when another one arrives in between', async () => {
    const user = userEvent.setup();
    const host = renderInForm({ value: RANGE() });

    await user.click(input());
    host.value = { start: new Date(2026, 5, 7), end: new Date(2026, 5, 9) };
    host.submit.focus();
    flushSync();

    expect(host.onValueChange).not.toHaveBeenCalled();
    expect(host.posted()).toEqual(['2026-06-07', '2026-06-09']);
  });
});

describe('DateRangePicker (text that is no range, in a form)', () => {
  function typeAndLeave(host: ReturnType<typeof renderInForm>, text: string) {
    input().focus();
    fireEvent.input(input(), { target: { value: text } });
    host.submit.focus();
    flushSync();
  }

  it.each([
    ['unreadable', '31.02.2026 – 05.03.2026', 'Invalid date range'],
    ['inverted', '20.03.2026 – 10.03.2026', 'Invalid date range'],
    ['out of range', '10.03.2026 – 10.01.2027', 'Date is outside the allowed range']
  ])('stops the submit and posts neither old half: %s', (_, text, message) => {
    const host = renderInForm({ value: RANGE(), maxDate: new Date(2026, 11, 31) });
    expect(host.form.checkValidity()).toBe(true);

    typeAndLeave(host, text);

    expect(input().validationMessage).toBe(message);
    expect(host.form.checkValidity()).toBe(false);
    expect(host.posted()).toEqual(['', '']);
    expect(host.value).toEqual(RANGE());
    expect(host.onValueChange).not.toHaveBeenCalled();
  });

  it.each<[string, (host: ReturnType<typeof renderInForm>) => unknown, string[]]>([
    [
      'a readable range',
      (host) => typeAndLeave(host, '01.03.2026 – 02.03.2026'),
      ['2026-03-01', '2026-03-02']
    ],
    ['emptying the field', (host) => typeAndLeave(host, ''), ['', '']],
    [
      'a range set from outside',
      (host) => (host.value = { start: new Date(2026, 5, 7), end: new Date(2026, 5, 9) }),
      ['2026-06-07', '2026-06-09']
    ],
    ['a range cleared from outside', (host) => (host.value = undefined), ['', '']],
    [
      'the clear button',
      () => screen.getByRole('button', { name: 'Clear input' }).click(),
      ['', '']
    ],
    ['Escape', () => fireEvent.keyDown(input(), { key: 'Escape' }), ['2026-03-10', '2026-03-20']],
    [
      'two picks in the calendar',
      () => {
        for (const act of [
          () => calendarButton().click(),
          () => day('2026-03-05')?.click(),
          () => day('2026-03-07')?.click()
        ]) {
          act();
          flushSync();
        }
      },
      ['2026-03-05', '2026-03-07']
    ]
  ])('is released by %s', (_, act, posted) => {
    const host = renderInForm({ value: RANGE() });
    typeAndLeave(host, 'nonsense');
    expect(host.form.checkValidity()).toBe(false);

    act(host);
    flushSync();

    expect(host.form.checkValidity()).toBe(true);
    expect(input().hasAttribute('aria-invalid')).toBe(false);
    expect(host.posted()).toEqual(posted);
  });

  it('is settled before a handler further up submits on the same Enter', () => {
    const host = renderInForm({ value: RANGE() });
    const seen: [string[], boolean][] = [];
    host.form.addEventListener('keydown', () => {
      seen.push([host.posted(), host.form.checkValidity()]);
    });
    input().focus();
    for (const text of ['01.03.2026 – 02.03.2026', 'nonsense']) {
      fireEvent.input(input(), { target: { value: text } });
      fireEvent.keyDown(input(), { key: 'Enter', metaKey: true });
    }
    expect(seen).toEqual([
      [['2026-03-01', '2026-03-02'], true],
      [['', ''], false]
    ]);
  });
});

describe('DateRangePicker (Enter with the calendar open)', () => {
  it('settles the typed range in the same event and closes the calendar', () => {
    const host = renderInForm({ value: RANGE() });
    const seen: [string[], boolean][] = [];
    host.form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') seen.push([host.posted(), host.form.checkValidity()]);
    });
    input().focus();
    for (const text of ['01.03.2026 – 02.03.2026', 'nonsense']) {
      fireEvent.keyDown(input(), { key: 'ArrowDown' });
      flushSync();
      expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
      fireEvent.input(input(), { target: { value: text } });
      fireEvent.keyDown(input(), { key: 'Enter', metaKey: true });
      expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    }
    expect(seen).toEqual([
      [['2026-03-01', '2026-03-02'], true],
      [['', ''], false]
    ]);
    expect(host.onValueChange).toHaveBeenCalledTimes(1);
  });

  it('only closes the calendar when nothing was typed', () => {
    const host = renderInForm({ value: RANGE() });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();
    fireEvent.keyDown(input(), { key: 'Enter' });
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(host.onValueChange).not.toHaveBeenCalled();
    expect(host.value).toEqual(RANGE());
  });
});

// As on DatePicker, with two ends to allow.
describe('DateRangePicker (limits that change after a range was refused)', () => {
  const typed = { start: new Date(2026, 4, 10), end: new Date(2026, 4, 20) };
  function renderRefused(limits: DateRangePickerProps) {
    const host = renderInForm({ value: RANGE(), ...limits });
    fireEvent.input(input(), { target: { value: '10.05.2026 – 20.05.2026' } });
    fireEvent.focusOut(input());
    flushSync();
    expect(host.posted()).toEqual(['', '']);
    expect(host.form.checkValidity()).toBe(false);
    return host;
  }

  it.each<[string, DateRangePickerProps, DateRangePickerProps]>([
    ['maxDate', { maxDate: new Date(2026, 4, 1) }, { maxDate: new Date(2026, 4, 20) }],
    ['minDate', { minDate: new Date(2026, 4, 15) }, { minDate: undefined }],
    ['isDateDisabled', { isDateDisabled: () => true }, { isDateDisabled: () => false }]
  ])('takes the range, once, as soon as %s allows both ends', (_, refusing, allowing) => {
    const host = renderRefused(refusing);

    host.limit(allowing);
    host.limit(refusing);
    host.limit(allowing);

    expect(input().value).toBe('10.05.2026 – 20.05.2026');
    expect(host.form.checkValidity()).toBe(true);
    expect(input().hasAttribute('aria-invalid')).toBe(false);
    expect(host.posted()).toEqual(['2026-05-10', '2026-05-20']);
    expect(host.value).toEqual(typed);
    expect(host.onValueChange.mock.calls).toEqual([[typed]]);
  });

  it('keeps refusing it while one end is excluded', () => {
    const host = renderRefused({ maxDate: new Date(2026, 4, 1) });
    host.limit({ maxDate: new Date(2026, 4, 15) });
    expect(input().validationMessage).toBe('Date is outside the allowed range');
    expect(host.posted()).toEqual(['', '']);
    expect(host.value).toEqual(RANGE());
    expect(host.onValueChange).not.toHaveBeenCalled();
  });

  it('keeps refusing text that is no range', () => {
    const host = renderInForm({ value: RANGE(), maxDate: new Date(2026, 4, 1) });
    fireEvent.input(input(), { target: { value: '20.03.2026 – 10.03.2026' } });
    fireEvent.focusOut(input());
    host.limit({ maxDate: undefined });
    expect(input().validationMessage).toBe('Invalid date range');
    expect(host.posted()).toEqual(['', '']);
    expect(host.onValueChange).not.toHaveBeenCalled();
  });
});

describe('DateRangePicker (a keystroke as a browser delivers it)', () => {
  it('commits a typed range into the bound value once focus leaves the picker', async () => {
    renderPicker({ value: { start: new Date(2026, 8, 3), end: new Date(2026, 8, 5) } });
    const after = document.createElement('button');
    document.body.append(after);

    input().focus();
    await typeAsBrowser(input(), '01.09.2026 – 05.09.2026');
    expect(input().value).toBe('01.09.2026 – 05.09.2026');
    after.focus();
    flushSync();

    expect([rangeState().dataset.start, rangeState().dataset.end]).toEqual([
      '2026-09-01',
      '2026-09-05'
    ]);
  });
});

describe('DateRangePicker (draft and focus around the calendar)', () => {
  function renderWithOutside() {
    const onValueChange = vi.fn();
    renderPicker({
      value: { start: new Date(2026, 0, 1), end: new Date(2026, 0, 5) },
      clearable: false,
      onValueChange
    });
    const after = document.createElement('button');
    after.textContent = 'after';
    document.body.append(after);
    return { onValueChange, after };
  }

  it('keeps the typed range through a trip into the calendar and back to the field', async () => {
    const user = userEvent.setup();
    const { onValueChange } = renderWithOutside();

    await user.click(input());
    fireEvent.input(input(), { target: { value: '10.03.2026 – 20.03.2026' } });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();
    await user.click(
      document.querySelector<HTMLElement>('button[aria-label="Previous month"]') as HTMLElement
    );
    await user.click(input());
    flushSync();

    expect(input().value).toBe('10.03.2026 – 20.03.2026');
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it('reports a completed range even when it equals the one the button just committed', async () => {
    const user = userEvent.setup();
    const { onValueChange } = renderWithOutside();

    await user.click(input());
    fireEvent.input(input(), { target: { value: '10.03.2026 – 20.03.2026' } });
    await user.click(calendarButton());
    flushSync();
    expect(onValueChange).toHaveBeenCalledTimes(1);

    await pickDay(user, '2026-03-10');
    await pickDay(user, '2026-03-20');

    expect(onValueChange).toHaveBeenCalledTimes(2);
    const again = onValueChange.mock.calls[1][0] as DateRange;
    expect([iso(again.start), iso(again.end)]).toEqual(['2026-03-10', '2026-03-20']);
    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
  });

  it('reports a range picked back to the one the calendar opened on after a commit in between', async () => {
    const user = userEvent.setup();
    const { onValueChange, after } = renderWithOutside();

    await user.click(input());
    fireEvent.input(input(), { target: { value: '10.03.2026 – 20.03.2026' } });
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();
    // Keyboard focus leaving commits the typed range; the calendar stays open on January.
    after.focus();
    flushSync();
    expect(onValueChange).toHaveBeenCalledTimes(1);

    await pickDay(user, '2026-01-01');
    await pickDay(user, '2026-01-05');

    expect(onValueChange).toHaveBeenCalledTimes(2);
    const back = onValueChange.mock.calls[1][0] as DateRange;
    expect([iso(back.start), iso(back.end)]).toEqual(['2026-01-01', '2026-01-05']);
  });

  it('leaves focus where it is on Escape once it has left the calendar', async () => {
    const user = userEvent.setup();
    const { after } = renderWithOutside();

    await user.click(calendarButton());
    flushSync();
    after.focus();
    await user.keyboard('{Escape}');
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(after);
  });

  it('returns focus to the calendar button once a range is picked from the keyboard', async () => {
    const user = userEvent.setup();
    renderPicker({ defaultMonth: 2, defaultYear: 2026 });

    await user.click(calendarButton());
    flushSync();
    (day('2026-03-10') as HTMLElement).focus();
    await user.keyboard('{Enter}');
    flushSync();
    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
    // The grid re-focuses the picked day one frame after a key; let that land first, or it
    // pulls focus back from the second day and Enter picks the first one again.
    await new Promise((resolve) => requestAnimationFrame(resolve));
    (day('2026-03-20') as HTMLElement).focus();
    await user.keyboard('{Enter}');
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(calendarButton());
  });
});

describe('DateRangePicker (focus and keys)', () => {
  it('returns focus to the calendar button on Escape from inside the calendar', async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    renderPicker({ defaultMonth: 2, defaultYear: 2026, onEscape });

    await user.click(calendarButton());
    flushSync();
    (day('2026-03-20') as HTMLElement).focus();
    await user.keyboard('{Escape}');
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(calendarButton());
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it('runs a consumer onkeydown once, after ArrowDown has opened the calendar', () => {
    const seen: boolean[] = [];
    renderPicker({ onkeydown: (event: KeyboardEvent) => seen.push(event.defaultPrevented) });

    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('true');
    expect(seen).toEqual([true]);
  });
});

// A popover that sizes to its month changes height while paging, and the cells move out from
// under the pointer; the range picker keeps 6 week rows by default, as DatePicker does.
describe('DateRangePicker (fixedWeeks)', () => {
  // The weekday header is a row too.
  const weekRows = () => document.querySelectorAll('[role="grid"] [role="row"]').length - 1;

  it.each([
    ['by default', {}, 6],
    ['unless fixedWeeks is false', { fixedWeeks: false }, 5]
  ])('renders the calendar for a 5-row month with its week rows %s', async (_, props, rows) => {
    const user = userEvent.setup();
    // February 2026 starts on a Sunday and needs 5 rows with the week starting on Monday.
    renderPicker({ defaultMonth: 1, defaultYear: 2026, ...props });

    await user.click(calendarButton());
    flushSync();

    expect(weekRows()).toBe(rows);
  });
});

// Popover closes itself on an outside pointerdown and on Escape inside the calendar panel,
// writing `bind:open` without passing through the picker's own open state; those closes must
// reach onOpenChange too, and the paths the picker closes itself must not report twice.
describe('DateRangePicker (onOpenChange)', () => {
  function renderWithOutside() {
    const onOpenChange = vi.fn();
    renderPicker({ defaultMonth: 2, defaultYear: 2026, onOpenChange });
    const after = document.createElement('button');
    after.textContent = 'after';
    document.body.append(after);
    return { onOpenChange, after };
  }

  it('reports the close by a pointerdown outside the picker', async () => {
    const user = userEvent.setup();
    const { onOpenChange, after } = renderWithOutside();

    await user.click(calendarButton());
    flushSync();
    await user.click(after);
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it('reports the close by Escape inside the calendar', async () => {
    const user = userEvent.setup();
    const { onOpenChange } = renderWithOutside();

    await user.click(calendarButton());
    flushSync();
    (day('2026-03-20') as HTMLElement).focus();
    await user.keyboard('{Escape}');
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(onOpenChange.mock.calls).toEqual([[true], [false]]);
  });

  it('reports every open and close once, whichever path takes it', async () => {
    const user = userEvent.setup();
    const { onOpenChange, after } = renderWithOutside();

    // Escape in the field: the picker closes and claims the key, so the popover stays out.
    fireEvent.keyDown(input(), { key: 'ArrowDown' });
    flushSync();
    fireEvent.keyDown(input(), { key: 'Escape' });
    flushSync();
    // The calendar button toggles it.
    await user.click(calendarButton());
    flushSync();
    await user.click(calendarButton());
    flushSync();
    // Completing a range closes it.
    await user.click(calendarButton());
    flushSync();
    await pickDay(user, '2026-03-10');
    await pickDay(user, '2026-03-20');
    // The two paths the popover takes on its own.
    await user.click(calendarButton());
    flushSync();
    await user.click(after);
    flushSync();
    await user.click(calendarButton());
    flushSync();
    (day('2026-03-20') as HTMLElement).focus();
    await user.keyboard('{Escape}');
    flushSync();

    expect(calendarButton().getAttribute('aria-expanded')).toBe('false');
    expect(onOpenChange.mock.calls).toEqual([
      [true],
      [false],
      [true],
      [false],
      [true],
      [false],
      [true],
      [false],
      [true],
      [false]
    ]);
  });
});
