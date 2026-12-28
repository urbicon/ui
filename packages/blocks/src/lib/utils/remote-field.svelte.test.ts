// @vitest-environment jsdom
import { type Component, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CurrencyInput from '#lib/components/CurrencyInput/CurrencyInput.svelte';
import DatePicker from '#lib/components/DatePicker/DatePicker.svelte';
import DateRangePicker from '#lib/components/DatePicker/DateRangePicker.svelte';
import FileUpload from '#lib/components/FileUpload/FileUpload.svelte';
import NumberInput from '#lib/components/NumberInput/NumberInput.svelte';
import PinInput from '#lib/components/PinInput/PinInput.svelte';
import TimeInput from '#lib/components/TimeInput/TimeInput.svelte';
import Checkbox from '#lib/primitives/Checkbox/Checkbox.svelte';
import Combobox from '#lib/primitives/Combobox/Combobox.svelte';
import RadioHarness from '#lib/primitives/RadioGroup/__fixtures__/RadioHarness.svelte';
import Select from '#lib/primitives/Select/Select.svelte';
import Slider from '#lib/primitives/Slider/Slider.svelte';
import Toggle from '#lib/primitives/Toggle/Toggle.svelte';
import { fakeRemoteField, fakeRemoteForm } from './__fixtures__/fake-remote-field.svelte';
import { createIntakeEntry } from './file-intake';

// Each component bound to a field that names inputs as Kit's runtime does. What
// a remote form receives is decided by the posted input's name and value at
// submit (Kit builds the payload from `new FormData(form)`), so that is what
// these assert; the real round trip through Kit is the scratch-app rig in the
// PR, not this file.

let dispose: (() => void) | undefined;

afterEach(() => {
  dispose?.();
  dispose = undefined;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render(component: Component<any>, initial: Record<string, unknown>) {
  const props = $state(initial);
  const instance = mount(component, { target: document.body, props });
  dispose = () => unmount(instance);
  flushSync();
  return props;
}

/**
 * Props with accessors, so a component's write to a `$bindable` prop lands
 * here, as it does through `bind:`.
 */
function bound<T extends Record<string, unknown>>(initial: T): T {
  const state = $state(initial);
  const props = {} as T;
  for (const key of Object.keys(initial) as (keyof T)[]) {
    Object.defineProperty(props, key, {
      enumerable: true,
      get: () => state[key],
      set: (next) => {
        state[key] = next;
      }
    });
  }
  return props;
}

/**
 * A form with a fake remote form attached before the component mounts, so its
 * reset listener runs first, as Kit's does.
 */
function inForm() {
  const kit = fakeRemoteForm();
  const form = document.createElement('form');
  document.body.append(form);
  kit.attach(form);
  return {
    kit,
    form,
    mountIn(component: Component<any>, props: Record<string, unknown>) {
      const instance = mount(component, { target: form, props });
      dispose = () => unmount(instance);
      flushSync();
    }
  };
}

const task = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
// Two turns: Svelte's own `bind:value` reset handling waits a microtask, then a tick.
async function settle() {
  await task();
  flushSync();
  await task();
  flushSync();
}

// What `new FormData(form)` takes from the inputs of one name: an unchecked
// radio or checkbox posts nothing.
const posted = (name: string) =>
  [...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)]
    .filter((el) => (el.type !== 'radio' && el.type !== 'checkbox') || el.checked)
    .map((el) => el.value);
const alertText = () => document.querySelector('[role="alert"]')?.textContent?.trim();
const invalidCount = () => document.querySelectorAll('[aria-invalid="true"]').length;

const OPTIONS = [
  { label: 'Germany', value: 'de' },
  { label: 'France', value: 'fr' }
];

const PLANS = [
  { label: 'Free', value: 'free' },
  { label: 'Pro', value: 'pro' }
];

interface Case {
  title: string;
  component: Component<any>;
  path: string;
  /** The name Kit's `as()` gives the posted input. */
  name: string;
  props: Record<string, unknown>;
  /** What the posted inputs carry for `props`. */
  value: string[];
  /** What they carry under a plain `name`, where it differs. */
  plainValue?: string[];
  /** A programmatic change after mount … */
  change: Record<string, unknown>;
  /** … and what it hands `field.set()`. */
  set: unknown;
  /** `false` where the component renders no message of its own (FileUpload). */
  message?: boolean;
}

const CASES: Case[] = [
  {
    title: 'CurrencyInput posts the minor-unit amount under n:',
    component: CurrencyInput,
    path: 'amount',
    name: 'n:amount/f1',
    props: { locale: 'en-US', value: 1234 },
    value: ['1234'],
    change: { value: null },
    set: undefined
  },
  {
    title: 'DatePicker posts the serialised date',
    component: DatePicker,
    path: 'due',
    name: 'due/f1',
    props: { value: '2026-03-04', locale: 'en-US' },
    value: ['2026-03-04'],
    change: { value: '2026-05-06' },
    set: '2026-05-06'
  },
  {
    title: 'Select posts the single choice',
    component: Select,
    path: 'country',
    name: 'country/f1',
    props: { options: OPTIONS, value: 'de' },
    value: ['de'],
    change: { value: 'fr' },
    set: 'fr'
  },
  {
    title: 'Select multiple posts one entry per value under name[]',
    component: Select,
    path: 'tags',
    name: 'tags[]/f1',
    props: { options: OPTIONS, multiple: true, value: ['de', 'fr'] },
    value: ['de', 'fr'],
    change: { value: ['fr'] },
    set: ['fr']
  },
  {
    title: 'Combobox posts the single choice',
    component: Combobox,
    path: 'country',
    name: 'country/f1',
    props: { options: OPTIONS, value: 'fr' },
    value: ['fr'],
    change: { value: null },
    set: ''
  },
  {
    title: 'Combobox multiple posts one entry per value under name[]',
    component: Combobox,
    path: 'tags',
    name: 'tags[]/f1',
    props: { options: OPTIONS, multiple: true, value: ['fr'] },
    value: ['fr'],
    change: { value: ['fr', 'de'] },
    set: ['fr', 'de']
  },
  {
    title: 'Toggle posts on under b:, whatever value says',
    component: Toggle,
    path: 'subscribe',
    name: 'b:subscribe/f1',
    props: { checked: true, value: 'yes', label: 'Subscribe' },
    value: ['on'],
    plainValue: ['yes'],
    change: { checked: false },
    set: false
  },
  {
    title: 'Checkbox posts on under b:, whatever value says',
    component: Checkbox,
    path: 'terms',
    name: 'b:terms/f1',
    props: { checked: true, value: 'yes', label: 'Terms' },
    value: ['on'],
    plainValue: ['yes'],
    change: { checked: false },
    set: false
  },
  {
    title: 'NumberInput posts the number under n:',
    component: NumberInput,
    path: 'qty',
    name: 'n:qty/f1',
    props: { value: 3 },
    value: ['3'],
    change: { value: 7 },
    set: 7
  },
  {
    title: 'PinInput posts the code',
    component: PinInput,
    path: 'code',
    name: 'code/f1',
    props: { value: '1234', length: 4 },
    value: ['1234'],
    change: { value: '12' },
    set: '12'
  },
  {
    title: 'TimeInput posts the canonical time',
    component: TimeInput,
    path: 'start',
    name: 'start/f1',
    props: { value: '09:30' },
    value: ['09:30'],
    change: { value: '10:15' },
    set: '10:15'
  },
  {
    title: 'Slider posts the single value under n:',
    component: Slider,
    path: 'volume',
    name: 'n:volume/f1',
    props: { value: 40, label: 'Volume' },
    value: ['40'],
    change: { value: 60 },
    set: 60
  },
  {
    title: 'RadioGroup posts the checked value under one name',
    component: RadioHarness,
    path: 'plan',
    name: 'plan/f1',
    props: { items: PLANS, value: 'pro', label: 'Plan' },
    value: ['pro'],
    change: { value: 'free' },
    set: 'free'
  },
  {
    title: 'FileUpload under maxFiles={1} names a single-file input',
    component: FileUpload,
    path: 'avatar',
    name: 'avatar/f1',
    props: { maxFiles: 1 },
    value: [''],
    change: {},
    set: undefined,
    message: false
  },
  {
    title: 'FileUpload names a multiple-file input name[]',
    component: FileUpload,
    path: 'attachments',
    name: 'attachments[]/f1',
    props: {},
    value: [''],
    change: {},
    set: undefined,
    message: false
  }
];

describe('field prop', () => {
  describe.each(CASES)('$title', (c) => {
    it('posts under the name the field gives', () => {
      render(c.component, { ...c.props, field: fakeRemoteField(c.path) });
      expect(posted(c.name)).toEqual(c.value);
    });

    it('shows the first issue as the error, with aria-invalid', () => {
      const field = fakeRemoteField(c.path);
      render(c.component, { ...c.props, field });
      expect(invalidCount()).toBe(0);

      field.setIssues([{ message: 'First problem' }, { message: 'Second problem' }]);
      flushSync();

      expect(invalidCount()).toBeGreaterThan(0);
      if (c.message !== false) expect(alertText()).toBe('First problem');
    });

    it('lets an explicit error win over the issue, an empty one included', () => {
      const field = fakeRemoteField(c.path);
      field.setIssues([{ message: 'From the server' }]);
      const props = render(c.component, { ...c.props, field, error: 'Explicit' });
      if (c.message !== false) expect(alertText()).toBe('Explicit');

      props.error = '';
      flushSync();
      if (c.message !== false) {
        expect(alertText()).toBeUndefined();
        expect(invalidCount()).toBe(0);
      }
    });

    it('keeps the plain name path unchanged', () => {
      render(c.component, { ...c.props, name: 'plain' });
      expect(posted('plain')).toEqual(c.plainValue ?? c.value);
      expect(posted(c.name)).toEqual([]);
    });

    it('posts the field name and warns in development when name is set too', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      render(c.component, { ...c.props, name: 'plain', field: fakeRemoteField(c.path) });
      expect(posted(c.name)).toEqual(c.value);
      expect(posted('plain')).toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('`name` is ignored'));
    });

    it.skipIf(Object.keys(c.change).length === 0)(
      'hands a change after mount, not the mount, to field.set()',
      () => {
        const field = fakeRemoteField(c.path);
        const props = render(c.component, { ...c.props, field });
        expect(field.sets).toEqual([]);

        Object.assign(props, c.change);
        flushSync();
        expect(field.sets).toEqual([c.set]);
      }
    );
  });

  describe.each([
    { title: 'Select', component: Select },
    { title: 'Combobox', component: Combobox }
  ])('$title multiple', ({ component }) => {
    it('hands an equal options copy nothing: the posted array is equal', () => {
      const field = fakeRemoteField('tags');
      const props = render(component, { options: OPTIONS, multiple: true, value: ['de'], field });

      props.options = OPTIONS.map((option) => ({ ...option }));
      flushSync();

      expect(posted('tags[]/f1')).toEqual(['de']);
      expect(field.sets).toEqual([]);
    });
  });

  describe('DateRangePicker', () => {
    const range = { start: new Date(2026, 2, 4), end: new Date(2026, 2, 9) };

    it('posts each half under its own field', () => {
      render(DateRangePicker, {
        value: range,
        startField: fakeRemoteField('from'),
        endField: fakeRemoteField('to')
      });
      expect(posted('from/f1')).toEqual(['2026-03-04']);
      expect(posted('to/f1')).toEqual(['2026-03-09']);
      expect(document.querySelectorAll('input[type="hidden"]')).toHaveLength(2);
    });

    it("shows the start field's issue first, the end field's without one", () => {
      const startField = fakeRemoteField('from');
      const endField = fakeRemoteField('to');
      render(DateRangePicker, { value: range, startField, endField });

      endField.setIssues([{ message: 'End before start' }]);
      flushSync();
      expect(alertText()).toBe('End before start');

      startField.setIssues([{ message: 'Start in the past' }]);
      flushSync();
      expect(alertText()).toBe('Start in the past');
    });

    it('keeps {name}_start / {name}_end without fields', () => {
      render(DateRangePicker, { value: range, name: 'stay' });
      expect(posted('stay_start')).toEqual(['2026-03-04']);
      expect(posted('stay_end')).toEqual(['2026-03-09']);
    });

    it('hands both halves to their fields after a change', () => {
      const startField = fakeRemoteField('from');
      const endField = fakeRemoteField('to');
      const props = render(DateRangePicker, { value: range, startField, endField });
      props.value = undefined;
      flushSync();
      expect(startField.sets).toEqual(['']);
      expect(endField.sets).toEqual(['']);
    });
  });

  describe('Slider range', () => {
    it('posts each thumb under its own field', () => {
      render(Slider, {
        range: true,
        value: [20, 80],
        minField: fakeRemoteField('lo'),
        maxField: fakeRemoteField('hi')
      });
      expect(posted('n:lo/f1')).toEqual(['20']);
      expect(posted('n:hi/f1')).toEqual(['80']);
      expect(document.querySelectorAll('input[type="hidden"]')).toHaveLength(2);
    });

    it("shows the min field's issue first, the max field's without one", () => {
      const minField = fakeRemoteField('lo');
      const maxField = fakeRemoteField('hi');
      render(Slider, { range: true, value: [20, 80], minField, maxField });

      maxField.setIssues([{ message: 'High end at most 90' }]);
      flushSync();
      expect(alertText()).toBe('High end at most 90');

      minField.setIssues([{ message: 'Low end at least 10' }]);
      flushSync();
      expect(alertText()).toBe('Low end at least 10');
    });

    it('keeps {name}_min / {name}_max without fields', () => {
      render(Slider, { range: true, value: [20, 80], name: 'price' });
      expect(posted('price_min')).toEqual(['20']);
      expect(posted('price_max')).toEqual(['80']);
    });

    it('hands both thumbs to their fields after a change', () => {
      const minField = fakeRemoteField('lo');
      const maxField = fakeRemoteField('hi');
      const props = render(Slider, { range: true, value: [20, 80], minField, maxField });
      props.value = [30, 70];
      flushSync();
      expect(minField.sets).toEqual([30]);
      expect(maxField.sets).toEqual([70]);
    });

    it('posts and shows nothing of a field whose mode is off', () => {
      const field = fakeRemoteField('volume');
      const minField = fakeRemoteField('lo');
      field.setIssues([{ message: 'Single only' }]);
      minField.setIssues([{ message: 'Range only' }]);
      const props = render(Slider, { range: true, value: [20, 80], field, minField });
      expect(posted('n:volume/f1')).toEqual([]);
      expect(alertText()).toBe('Range only');

      props.range = false;
      props.value = 50;
      flushSync();
      expect(posted('n:lo/f1')).toEqual([]);
      expect(posted('n:volume/f1')).toEqual(['50']);
      expect(alertText()).toBe('Single only');
      expect(minField.sets).toEqual([]);
    });
  });

  describe('RadioGroup', () => {
    it('names every radio for the field, so only the checked one posts', () => {
      render(RadioHarness, { items: PLANS, value: 'free', field: fakeRemoteField('plan') });
      const radios = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
      expect(radios.map((radio) => radio.name)).toEqual(['plan/f1', 'plan/f1']);
      expect(posted('plan/f1')).toEqual(['free']);
    });

    it('hands nothing checked to the field as undefined', () => {
      const field = fakeRemoteField('plan');
      const props = render(RadioHarness, { items: PLANS, value: 'free', field });
      props.value = undefined;
      flushSync();
      expect(posted('plan/f1')).toEqual([]);
      expect(field.sets).toEqual([undefined]);
    });

    // The form reads a radio off its `input` event, before the parent has said
    // no, and the posted value never changes, so nothing else would correct it.
    it('hands the field the value the parent kept when it refuses a choice', () => {
      const field = fakeRemoteField('plan');
      const props = render(RadioHarness, {
        items: PLANS,
        value: 'free',
        field,
        onValueChange: () => {
          props.value = 'free';
        }
      });
      document.querySelector<HTMLInputElement>('input[value="pro"]')?.click();
      flushSync();
      expect(posted('plan/f1')).toEqual(['free']);
      expect(field.sets).toEqual(['free']);
    });
  });

  describe('FileUpload', () => {
    // vitest-setup's DataTransfer stub refuses files, because jsdom cannot
    // build the FileList the mirror effect assigns; the list is what is under
    // test here, not the mirror.
    const permissiveTransfer = () =>
      vi.stubGlobal(
        'DataTransfer',
        class {
          readonly items = { add: () => {} };
          get files() {
            return document.createElement('input').files;
          }
        }
      );

    it('hands the file list to a File[] field', () => {
      permissiveTransfer();
      const field = fakeRemoteField('attachments');
      const props = render(FileUpload, { field, files: [] });
      const pdf = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });
      props.files = [createIntakeEntry(pdf)];
      flushSync();
      expect(field.sets).toEqual([[pdf]]);
    });

    it('lets an explicit aria-invalid win over the issue', () => {
      const field = fakeRemoteField('attachments');
      field.setIssues([{ message: 'Too large' }]);
      render(FileUpload, { field, 'aria-invalid': 'false' });
      const input = document.querySelector<HTMLInputElement>('input[type="file"]');
      expect(input?.getAttribute('aria-invalid')).toBe('false');
    });

    it('hands the one file to a File field under maxFiles={1}', () => {
      permissiveTransfer();
      const field = fakeRemoteField('avatar');
      const props = render(FileUpload, { field, maxFiles: 1, files: [] });
      const png = new File(['png'], 'me.png', { type: 'image/png' });
      props.files = [createIntakeEntry(png)];
      flushSync();
      expect(field.sets.at(-1)).toBe(png);
    });
  });
});

/**
 * Lets a test pick files into the upload's input. jsdom cannot build a
 * FileList, so the input's `files` and `value` become plain accessors (setting
 * `value` to `""` empties the files, as a browser does) and DataTransfer hands
 * over the files it was given. Installed after the mount, whose first mirror
 * still meets jsdom's own setter.
 */
function pickableFiles(input: HTMLInputElement) {
  let files: File[] = [];
  vi.stubGlobal(
    'DataTransfer',
    class {
      #files: File[] = [];
      readonly items = {
        add: (file: File) => {
          this.#files.push(file);
        }
      };
      get files() {
        return [...this.#files];
      }
    }
  );
  Object.defineProperty(input, 'files', {
    configurable: true,
    get: () => files,
    set: (next: ArrayLike<File>) => {
      files = Array.from(next);
    }
  });
  Object.defineProperty(input, 'value', {
    configurable: true,
    get: () => files[0]?.name ?? '',
    set: (next: string) => {
      if (next === '') files = [];
    }
  });
  // A browser's reset empties a file input once the dispatch is over, before
  // any microtask, unless a listener cancelled it; the accessors' list stands
  // in for the input's, so this empties it at that point.
  const form = input.form;
  if (form) {
    let event: Event | undefined;
    form.addEventListener('reset', (e) => {
      event = e;
    });
    const reset = form.reset.bind(form);
    form.reset = () => {
      reset();
      if (!event?.defaultPrevented) files = [];
    };
  }
  return {
    get names() {
      return files.map((file) => file.name);
    },
    /** What a pick through the dialog fires: `input`, then `change`. */
    pick(...picked: File[]) {
      files = picked;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
  };
}

const listed = () =>
  [...document.querySelectorAll('[role="list"] > *')].map(
    (item) => item.textContent?.match(/[\w-]+\.\w+/)?.[0]
  );
const textInput = (form: HTMLFormElement) =>
  form.querySelector<HTMLInputElement>('input:not([type="hidden"])') as HTMLInputElement;

describe('a rejected pick', () => {
  it('leaves the input, the list and the field on the files kept', () => {
    const { kit, form, mountIn } = inForm();
    const field = kit.field('avatar');
    mountIn(FileUpload, bound({ field, maxFiles: 1, files: [] as unknown[] }));
    const picker = pickableFiles(form.querySelector('input[type="file"]') as HTMLInputElement);
    const first = new File(['first'], 'first.png', { type: 'image/png' });
    const second = new File(['second'], 'second.png', { type: 'image/png' });

    picker.pick(first);
    picker.pick(second);

    expect(listed()).toEqual(['first.png']);
    expect(picker.names).toEqual(['first.png']);
    expect(field.sets.at(-1)).toBe(first);
    expect(field.value()).toBe(first);
  });
});

interface PickerCase {
  title: string;
  component: Component<any>;
  /** Field prop → field path. */
  fields: Record<string, string>;
  mounted: unknown;
  /** A pick, typed as the picker formats it. */
  typed: string;
  picked: unknown;
  /** Field path → what its hidden input posts after the pick. */
  posted: Record<string, string>;
}

const PICKERS: PickerCase[] = [
  {
    title: 'DatePicker',
    component: DatePicker,
    fields: { field: 'due' },
    mounted: '2026-03-04',
    typed: '05/06/2026',
    picked: new Date(2026, 4, 6),
    posted: { due: '2026-05-06' }
  },
  {
    title: 'DateRangePicker',
    component: DateRangePicker,
    fields: { startField: 'from', endField: 'to' },
    mounted: { start: new Date(2026, 2, 4), end: new Date(2026, 2, 9) },
    typed: '05/01/2026 – 05/02/2026',
    picked: { start: new Date(2026, 4, 1), end: new Date(2026, 4, 2) },
    posted: { from: '2026-05-01', to: '2026-05-02' }
  }
];

/**
 * Mounts a picker bound to fields of a fake remote form. `beforeMount` adds
 * listeners where a consumer's `<form onreset>` sits: on the form, ahead of
 * the picker's own.
 */
function mountPicker(
  c: PickerCase,
  beforeMount?: (form: HTMLFormElement, props: { value: unknown }) => void
) {
  const { kit, form, mountIn } = inForm();
  const fieldProps = Object.fromEntries(
    Object.entries(c.fields).map(([prop, path]) => [prop, kit.field(path)])
  );
  const props = bound({
    value: c.mounted,
    locale: 'en-US',
    maxDate: undefined as Date | undefined,
    disabled: false,
    ...fieldProps
  });
  beforeMount?.(form, props);
  mountIn(c.component, props);
  return { kit, form, props, fieldProps, text: textInput(form) };
}

// Focus seeds the draft, input updates it, focusout to nowhere commits it.
function typeAndLeave(text: HTMLInputElement, typed: string) {
  text.focus();
  text.value = typed;
  text.dispatchEvent(new Event('input', { bubbles: true }));
  text.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  flushSync();
}

/** Typed text refused for a `maxDate` that a test can lift. */
function mountRefused(c: PickerCase) {
  const picker = mountPicker(c);
  const { props, text, fieldProps } = picker;
  const mountedText = text.value;
  props.maxDate = new Date(2026, 3, 1);
  typeAndLeave(text, c.typed);
  expect(alertText()).toBe('Date is outside the allowed range');
  return {
    ...picker,
    mountedText,
    /** What each field's `set()` received, by path. */
    sets: () =>
      Object.entries(c.fields).map(([prop, path]): [string, unknown[]] => [
        path,
        fieldProps[prop].sets
      ])
  };
}

describe('a refused date', () => {
  it.each(PICKERS)('reaches the fields of $title once, when the limits come to allow it', (c) => {
    const { props, sets } = mountRefused(c);
    props.maxDate = undefined;
    flushSync();

    expect(props.value).toEqual(c.picked);
    for (const [path, seen] of sets()) {
      expect(seen).toEqual(['', c.posted[path]]);
      expect(posted(`${path}/f1`)).toEqual([c.posted[path]]);
    }
  });

  it.each(PICKERS)('waits for $title to be enabled again', (c) => {
    const { props, text, sets } = mountRefused(c);
    props.disabled = true;
    flushSync();
    props.maxDate = undefined;
    flushSync();
    expect(props.value).toEqual(c.mounted);
    expect(text.value).toBe(c.typed);
    for (const [, seen] of sets()) expect(seen).toEqual(['']);

    props.disabled = false;
    flushSync();
    expect(props.value).toEqual(c.picked);
    for (const [path, seen] of sets()) expect(seen).toEqual(['', c.posted[path]]);
  });
});

describe('a form reset', () => {
  it.each(PICKERS)(
    'keeps the $title value a user picked: shown, posted, held and bound alike',
    async (c) => {
      const { kit, form, props, text } = mountPicker(c);
      typeAndLeave(text, c.typed);
      expect(text.value).toBe(c.typed);

      form.reset();
      await settle();

      expect(props.value).toEqual(c.picked);
      expect(text.value).toBe(c.typed);
      for (const [path, value] of Object.entries(c.posted)) {
        expect(posted(`${path}/f1`)).toEqual([value]);
        expect(kit.field(path).value()).toBe(value);
        expect(kit.field(path).dirty()).toBe(false);
      }
    }
  );

  it.each(PICKERS)(
    "lets the form's onreset clear $title: shown, posted and bound alike",
    async (c) => {
      const { kit, form, props, text } = mountPicker(c, (target, consumer) => {
        target.addEventListener('reset', () => {
          consumer.value = undefined;
        });
      });
      typeAndLeave(text, c.typed);

      form.reset();
      await settle();

      expect(props.value).toBeUndefined();
      expect(text.value).toBe('');
      for (const path of Object.keys(c.posted)) {
        expect(posted(`${path}/f1`)).toEqual(['']);
        expect(kit.field(path).value()).toBe('');
      }
    }
  );

  it.each(PICKERS)('discards a typed $title draft and its parse error', async (c) => {
    const { form, props, text } = mountPicker(c);
    const mountedText = text.value;
    typeAndLeave(text, 'not a date');
    expect(alertText()).toMatch(/^Invalid date/);
    expect(form.checkValidity()).toBe(false);

    form.reset();
    await settle();

    expect(text.value).toBe(mountedText);
    expect(alertText()).toBeUndefined();
    expect(form.checkValidity()).toBe(true);
    expect(props.value).toEqual(c.mounted);
  });

  it.each(PICKERS)('tells the fields of $title what a refused draft posts', async (c) => {
    const { kit, form, text } = mountPicker(c);
    const paths = Object.values(c.fields);
    const mounted = paths.map((path) => posted(`${path}/f1`));

    typeAndLeave(text, 'not a date');
    for (const path of paths) {
      expect(posted(`${path}/f1`)).toEqual(['']);
      expect(kit.field(path).value()).toBe('');
    }

    form.reset();
    await settle();
    expect(paths.map((path) => posted(`${path}/f1`))).toEqual(mounted);
    expect(paths.map((path) => [kit.field(path).value()])).toEqual(mounted);
  });

  it('keeps the draft and its parse error when a listener cancels the reset', async () => {
    const { form, text } = mountPicker(PICKERS[0]);
    typeAndLeave(text, 'not a date');
    const cancel = (event: Event) => event.preventDefault();
    document.addEventListener('reset', cancel);

    form.reset();
    await settle();
    document.removeEventListener('reset', cancel);

    expect(text.value).toBe('not a date');
    expect(alertText()).toBe('Invalid date');
  });

  // A hydrated input has no default text (Svelte drops the server-rendered
  // `value` attribute), and neither has this one, so the reset blanks it.
  it.each(PICKERS)(
    'keeps the $title text when the value is still the one it mounted with',
    async (c) => {
      const { kit, form, text } = mountPicker(c);
      const mountedText = text.value;
      expect(text.defaultValue).toBe('');

      form.reset();
      await settle();

      expect(text.value).toBe(mountedText);
      expect(kit.field(Object.values(c.fields)[0]).value()).toBe('2026-03-04');
    }
  );

  it('empties FileUpload: the list, the input and the field', async () => {
    const { kit, form, mountIn } = inForm();
    const field = kit.field('attachments');
    const props = bound({ field, files: [] as unknown[] });
    mountIn(FileUpload, props);
    const picker = pickableFiles(form.querySelector('input[type="file"]') as HTMLInputElement);
    const pdf = new File(['%PDF'], 'a.pdf', { type: 'application/pdf' });

    picker.pick(pdf);
    expect(listed()).toEqual(['a.pdf']);
    expect(field.value()).toEqual([pdf]);

    form.reset();
    await settle();

    expect(listed()).toEqual([]);
    expect(props.files).toEqual([]);
    expect(picker.names).toEqual([]);
    expect(field.value()).toEqual([]);
    expect(field.dirty()).toBe(false);
  });

  // A reset button's dispatch runs microtasks between listeners, so the
  // consumer's write is flushed into the native input before the reset empties
  // it; a script's `form.reset()` flushes only after the reset. `flush` picks
  // the first. The list is read from `files`: the picked item's outro never
  // finishes under the test setup's `animate` stub, so it stays in the DOM.
  const writes = [
    {
      title: 'files',
      path: 'attachments',
      props: {},
      write: (props: Record<string, unknown>, kept: File) => {
        props.files = [createIntakeEntry(kept)];
      },
      held: (kept: File) => [kept]
    },
    {
      title: 'file',
      path: 'avatar',
      props: { maxFiles: 1, file: null },
      write: (props: Record<string, unknown>, kept: File) => {
        props.file = kept;
      },
      held: (kept: File) => kept
    }
  ];
  it.each(
    writes.flatMap((write) => [
      { ...write, flush: true, dispatch: 'flushed before the reset, as by a reset button' },
      { ...write, flush: false, dispatch: 'flushed after it, as by form.reset()' }
    ])
  )("keeps the FileUpload $title the form's onreset sets, $dispatch", async (c) => {
    const { kit, form, mountIn } = inForm();
    const field = kit.field(c.path);
    const props = bound({ field, files: [] as unknown[], ...c.props });
    const kept = new File(['kept'], 'kept.pdf', { type: 'application/pdf' });
    form.addEventListener('reset', () => {
      c.write(props, kept);
      if (c.flush) flushSync();
    });
    mountIn(FileUpload, props);
    const picker = pickableFiles(form.querySelector('input[type="file"]') as HTMLInputElement);
    picker.pick(new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }));

    form.reset();
    await settle();

    expect((props.files as { file: File }[]).map((entry) => entry.file)).toEqual([kept]);
    expect(picker.names).toEqual(['kept.pdf']);
    expect(field.value()).toEqual(c.held(kept));
    expect(field.dirty()).toBe(false);
  });
});

/**
 * A reset as a reset button dispatches it. A browser runs microtasks after
 * each listener of an event it dispatches itself, while the event is still in
 * dispatch, so work that waits for the dispatch to end (`eventPhase` back at
 * NONE) waits a task, behind what the listeners queued as microtasks: Kit's
 * read-back outside async mode. jsdom runs no microtask before the dispatch is
 * over, so here the event reports a phase until the microtasks it queued have
 * run.
 */
function resetAsByButton(form: HTMLFormElement) {
  let dispatching = true;
  window.addEventListener(
    'reset',
    (event) => {
      Object.defineProperty(event, 'eventPhase', {
        get: () => (dispatching ? Event.AT_TARGET : Event.NONE)
      });
    },
    { capture: true, once: true }
  );
  form.reset();
  queueMicrotask(() => {
    dispatching = false;
  });
}

const resets = [
  { dispatch: 'form.reset()', reset: (form: HTMLFormElement) => form.reset() },
  { dispatch: 'a reset button', reset: resetAsByButton }
];

describe('a form reset that lifts the limit a date was refused for', () => {
  const lifts: {
    by: string;
    lift: (form: HTMLFormElement, props: { maxDate: Date | undefined }) => void;
  }[] = [
    {
      by: "the form's onreset, on a reset button",
      lift(form, props) {
        form.addEventListener('reset', () => {
          props.maxDate = undefined;
          flushSync();
        });
        resetAsByButton(form);
      }
    },
    {
      by: 'code, ahead of form.reset()',
      lift(form, props) {
        props.maxDate = undefined;
        form.reset();
      }
    }
  ];
  it.each(PICKERS.flatMap((c) => lifts.map((l) => ({ ...c, ...l }))))(
    'discards the text of $title, lifted by $by',
    async (c) => {
      const { form, props, text, mountedText } = mountRefused(c);
      c.lift(form, props);
      await settle();

      expect(props.value).toEqual(c.mounted);
      expect(text.value).toBe(mountedText);
      expect(alertText()).toBeUndefined();
      expect(form.checkValidity()).toBe(true);
    }
  );

  it.each(PICKERS.flatMap((c) => resets.map((r) => ({ ...c, ...r }))))(
    'is none when a listener cancels it: $title takes the date, $dispatch',
    async (c) => {
      const { form, props, text, sets } = mountRefused(c);
      form.addEventListener('reset', (event) => {
        event.preventDefault();
        props.maxDate = undefined;
        flushSync();
      });
      c.reset(form);
      await settle();

      expect(props.value).toEqual(c.picked);
      expect(text.value).toBe(c.typed);
      expect(alertText()).toBeUndefined();
      for (const [path, seen] of sets()) expect(seen).toEqual(['', c.posted[path]]);
    }
  );
});

describe('a FileUpload reset', () => {
  it.each(resets)(
    'empties the list on $dispatch without marking the field dirty again',
    async ({ dispatch, reset }) => {
      const { kit, form, mountIn } = inForm();
      const field = kit.field('attachments');
      const props = bound({ field, files: [] as unknown[] });
      mountIn(FileUpload, props);
      const picker = pickableFiles(form.querySelector('input[type="file"]') as HTMLInputElement);
      picker.pick(new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }));
      expect(field.dirty()).toBe(true);

      reset(form);
      await settle();

      expect(props.files).toEqual([]);
      expect(picker.names).toEqual([]);
      expect(field.dirty()).toBe(false);
      // After a reset button outside async mode, Kit reads the form before the
      // browser empties the file input, so `value()` keeps the old list there,
      // as it does for a native file input spread with `as('file multiple')`.
      // The fake reads after jsdom's reset and cannot show that.
      if (dispatch === 'form.reset()') expect(field.value()).toEqual([]);
    }
  );

  it("drops its work when the form's onreset unmounts the upload", async () => {
    const { form } = inForm();
    const onFilesChange = vi.fn();
    const instance = mount(FileUpload, { target: form, props: { onFilesChange } });
    dispose = () => unmount(instance);
    flushSync();
    const picker = pickableFiles(form.querySelector('input[type="file"]') as HTMLInputElement);
    picker.pick(new File(['%PDF'], 'a.pdf', { type: 'application/pdf' }));
    expect(onFilesChange).toHaveBeenCalledOnce();
    form.addEventListener('reset', () => {
      dispose?.();
      dispose = undefined;
    });

    form.reset();
    await settle();

    expect(onFilesChange).toHaveBeenCalledOnce();
  });
});

const typeText = (input: HTMLInputElement, text: string) => {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
};
const visibleInputs = (form: HTMLFormElement) => [
  ...form.querySelectorAll<HTMLInputElement>('input:not([type="hidden"])')
];
const thumbsNow = (form: HTMLFormElement) =>
  [...form.querySelectorAll('[role="slider"]')].map((thumb) => thumb.getAttribute('aria-valuenow'));
const pressOnThumb = (form: HTMLFormElement, key: string) => {
  const thumb = form.querySelector('[role="slider"]') as HTMLElement;
  thumb.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  flushSync();
};

interface KeeperCase {
  title: string;
  component: Component<any>;
  /** Field prop → field path. */
  fields: Record<string, string>;
  props: Record<string, unknown>;
  /** A change after mount, by the user where jsdom can type it. */
  edit: (form: HTMLFormElement, props: Record<string, unknown>) => void;
  /** What the control shows, read off the DOM. */
  shown: (form: HTMLFormElement) => unknown;
  /** After the edit: shown, posted (input name → values), held (path → `value()`), bound. */
  edited: {
    shown: unknown;
    posted: Record<string, string[]>;
    held: Record<string, unknown>;
    value: unknown;
  };
  /** What the form's `onreset` writes to clear the control, and what that leaves. */
  cleared: {
    value: unknown;
    shown: unknown;
    posted: Record<string, string[]>;
    held: Record<string, unknown>;
  };
}

const KEEPERS: KeeperCase[] = [
  {
    title: 'NumberInput',
    component: NumberInput,
    fields: { field: 'qty' },
    props: { value: 5, label: 'Quantity' },
    edit: (form) => typeText(textInput(form), '12'),
    shown: (form) => textInput(form).value,
    edited: { shown: '12', posted: { 'n:qty/f1': ['12'] }, held: { qty: 12 }, value: 12 },
    cleared: { value: null, shown: '', posted: { 'n:qty/f1': [''] }, held: { qty: undefined } }
  },
  {
    title: 'CurrencyInput',
    component: CurrencyInput,
    fields: { field: 'amount' },
    props: { value: 1234, locale: 'en-US', label: 'Amount' },
    edit: (_form, props) => {
      props.value = 5000;
      flushSync();
    },
    shown: (form) => textInput(form).value,
    edited: {
      shown: '50.00',
      posted: { 'n:amount/f1': ['5000'] },
      held: { amount: 5000 },
      value: 5000
    },
    cleared: {
      value: null,
      shown: '',
      posted: { 'n:amount/f1': [''] },
      held: { amount: undefined }
    }
  },
  {
    title: 'PinInput',
    component: PinInput,
    fields: { field: 'code' },
    props: { value: '', length: 4, label: 'Code' },
    edit: (form) => {
      for (const [i, digit] of [...'1234'].entries()) typeText(visibleInputs(form)[i], digit);
    },
    shown: (form) => visibleInputs(form).map((cell) => cell.value),
    edited: {
      shown: ['1', '2', '3', '4'],
      posted: { 'code/f1': ['1234'] },
      held: { code: '1234' },
      value: '1234'
    },
    cleared: { value: '', shown: ['', '', '', ''], posted: { 'code/f1': [''] }, held: { code: '' } }
  },
  {
    title: 'TimeInput',
    component: TimeInput,
    fields: { field: 'start' },
    props: { value: undefined, label: 'Start' },
    edit: (form) => {
      const [hour, minute] = visibleInputs(form);
      typeText(hour, '09');
      typeText(minute, '30');
    },
    shown: (form) => visibleInputs(form).map((segment) => segment.value),
    edited: {
      shown: ['09', '30'],
      posted: { 'start/f1': ['09:30'] },
      held: { start: '09:30' },
      value: '09:30'
    },
    cleared: {
      value: undefined,
      shown: ['', ''],
      posted: { 'start/f1': [''] },
      held: { start: '' }
    }
  },
  {
    title: 'Combobox',
    component: Combobox,
    fields: { field: 'country' },
    props: { options: OPTIONS, value: 'de', label: 'Country' },
    edit: (form) => {
      textInput(form).click();
      flushSync();
      form.querySelectorAll<HTMLElement>('[role="option"]')[1].click();
      flushSync();
    },
    shown: (form) => textInput(form).value,
    edited: {
      shown: 'France',
      posted: { 'country/f1': ['fr'] },
      held: { country: 'fr' },
      value: 'fr'
    },
    cleared: { value: null, shown: '', posted: { 'country/f1': [''] }, held: { country: '' } }
  },
  {
    title: 'RadioGroup',
    component: RadioHarness,
    fields: { field: 'plan' },
    props: { items: PLANS, value: 'free', label: 'Plan' },
    edit: (form) => {
      form.querySelector<HTMLInputElement>('input[value="pro"]')?.click();
      flushSync();
    },
    // The checked radio, which posts, and the row whose indicator shows checked.
    shown: (form) => ({
      radio: form.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.value ?? null,
      indicator:
        [...form.querySelectorAll('label')]
          .find((row) => row.querySelector('[data-state="checked"]'))
          ?.querySelector('input')?.value ?? null
    }),
    edited: {
      shown: { radio: 'pro', indicator: 'pro' },
      posted: { 'plan/f1': ['pro'] },
      held: { plan: 'pro' },
      value: 'pro'
    },
    cleared: {
      value: undefined,
      shown: { radio: null, indicator: null },
      posted: { 'plan/f1': [] },
      held: { plan: undefined }
    }
  },
  {
    title: 'Slider',
    component: Slider,
    fields: { field: 'volume' },
    props: { value: 40, label: 'Volume' },
    edit: (form) => pressOnThumb(form, 'ArrowRight'),
    shown: thumbsNow,
    edited: { shown: ['41'], posted: { 'n:volume/f1': ['41'] }, held: { volume: 41 }, value: 41 },
    cleared: { value: 0, shown: ['0'], posted: { 'n:volume/f1': ['0'] }, held: { volume: 0 } }
  },
  {
    title: 'Slider range',
    component: Slider,
    fields: { minField: 'lo', maxField: 'hi' },
    props: { range: true, value: [20, 80], label: 'Price' },
    edit: (form) => pressOnThumb(form, 'ArrowRight'),
    shown: thumbsNow,
    edited: {
      shown: ['21', '80'],
      posted: { 'n:lo/f1': ['21'], 'n:hi/f1': ['80'] },
      held: { lo: 21, hi: 80 },
      value: [21, 80]
    },
    cleared: {
      value: [0, 100],
      shown: ['0', '100'],
      posted: { 'n:lo/f1': ['0'], 'n:hi/f1': ['100'] },
      held: { lo: 0, hi: 100 }
    }
  }
];

/**
 * Mounts a control bound to fields of a fake remote form. `beforeMount` adds
 * listeners where a consumer's `<form onreset>` sits: on the form, ahead of
 * the control's own.
 */
function mountKeeper(
  c: KeeperCase,
  beforeMount?: (form: HTMLFormElement, props: Record<string, unknown>) => void
) {
  const { kit, form, mountIn } = inForm();
  const fieldProps = Object.fromEntries(
    Object.entries(c.fields).map(([prop, path]) => [prop, kit.field(path)])
  );
  const props = bound({ ...c.props, ...fieldProps });
  beforeMount?.(form, props);
  mountIn(c.component, props);
  return { kit, form, props };
}

function expectPostedAndHeld(
  kit: ReturnType<typeof fakeRemoteForm>,
  expected: { posted: Record<string, string[]>; held: Record<string, unknown> }
) {
  for (const [name, values] of Object.entries(expected.posted)) {
    expect(posted(name)).toEqual(values);
  }
  for (const [path, value] of Object.entries(expected.held)) {
    expect(kit.field(path).value()).toEqual(value);
    expect(kit.field(path).dirty()).toBe(false);
  }
}

describe('a form reset of a number, text or choice field', () => {
  it.each(KEEPERS.flatMap((c) => resets.map((r) => ({ ...c, ...r }))))(
    'keeps the $title value on $dispatch: shown, posted, held and bound alike',
    async (c) => {
      const { kit, form, props } = mountKeeper(c);
      c.edit(form, props);
      expect(c.shown(form)).toEqual(c.edited.shown);
      expect(props.value).toEqual(c.edited.value);

      c.reset(form);
      await settle();

      expect(c.shown(form)).toEqual(c.edited.shown);
      expect(props.value).toEqual(c.edited.value);
      expectPostedAndHeld(kit, c.edited);
    }
  );

  it.each(KEEPERS.flatMap((c) => resets.map((r) => ({ ...c, ...r }))))(
    "lets the form's onreset clear $title on $dispatch: shown, posted, held and bound alike",
    async (c) => {
      const { kit, form, props } = mountKeeper(c, (target, consumer) => {
        target.addEventListener('reset', () => {
          consumer.value = c.cleared.value;
        });
      });
      c.edit(form, props);

      c.reset(form);
      await settle();

      expect(props.value).toEqual(c.cleared.value);
      expect(c.shown(form)).toEqual(c.cleared.shown);
      expectPostedAndHeld(kit, c.cleared);
    }
  );
});

describe('a form reset of a Combobox holding typed text', () => {
  const cases = resets.flatMap((r) => [
    { ...r, state: 'given up', mounted: 'de' },
    { ...r, state: 'never set', mounted: null }
  ]);

  it.each(cases)('drops the text, on $dispatch with the value $state', async (c) => {
    const { form, mountIn } = inForm();
    const props = bound({ options: OPTIONS, value: c.mounted, query: '' });
    mountIn(Combobox, props);
    textInput(form).focus();
    typeText(textInput(form), 'Fr');
    expect(textInput(form).value).toBe('Fr');

    c.reset(form);
    await settle();

    expect(textInput(form).value).toBe('');
    expect(props.query).toBe('');
    expect(props.value).toBeNull();
  });

  it.each(resets)("keeps a query the form's onreset writes, on $dispatch", async (c) => {
    const { form, mountIn } = inForm();
    const props = bound({ options: OPTIONS, value: null, query: '' });
    form.addEventListener('reset', () => {
      props.query = 'Ger';
    });
    mountIn(Combobox, props);
    textInput(form).focus();
    typeText(textInput(form), 'Fr');

    c.reset(form);
    await settle();

    expect(textInput(form).value).toBe('Ger');
    expect(props.query).toBe('Ger');
  });

  it.each(resets)(
    'empties the search of a multiple one and keeps its tags, on $dispatch',
    async (c) => {
      const { form, mountIn } = inForm();
      const props = bound({
        options: OPTIONS,
        multiple: true,
        value: ['de'],
        query: '',
        name: 'c'
      });
      mountIn(Combobox, props);
      textInput(form).focus();
      typeText(textInput(form), 'Fr');

      c.reset(form);
      await settle();

      expect(textInput(form).value).toBe('');
      expect(props.query).toBe('');
      expect(posted('c')).toEqual(['de']);
    }
  );
});

const CHECKS = [
  { title: 'Checkbox', component: Checkbox },
  { title: 'Toggle', component: Toggle }
];
const checkResets = CHECKS.flatMap((c) =>
  resets.flatMap((r) => [
    { ...c, ...r, withField: true, mode: 'with a field' },
    { ...c, ...r, withField: false, mode: 'with a name' }
  ])
);

/**
 * Mounts a checkbox in a form with a fake remote form attached, bound to its
 * field or posting under a plain name.
 */
function mountCheck(
  c: (typeof checkResets)[number],
  beforeMount?: (form: HTMLFormElement, props: Record<string, unknown>) => void,
  checked = false
) {
  const { kit, form, mountIn } = inForm();
  const field = kit.field('subscribe');
  const props = bound({
    label: 'Subscribe',
    checked,
    ...(c.withField ? { field } : { name: 'subscribe' })
  });
  beforeMount?.(form, props);
  mountIn(c.component, props);
  const box = form.querySelector('input[type="checkbox"]') as HTMLInputElement;
  return { field, form, props, box, name: c.withField ? 'b:subscribe/f1' : 'subscribe' };
}

describe('a form reset of a checkbox', () => {
  it.each(checkResets)(
    'keeps the $title checked on $dispatch, $mode: bound, native and posted alike',
    async (c) => {
      const { field, form, props, box, name } = mountCheck(c);
      box.click();
      flushSync();
      expect(props.checked).toBe(true);

      c.reset(form);
      await settle();

      expect(props.checked).toBe(true);
      expect(box.checked).toBe(true);
      expect(posted(name)).toEqual(['on']);
      if (c.withField) {
        expect(field.value()).toBe(true);
        expect(field.dirty()).toBe(false);
      }
    }
  );

  // The user flips the box, then the form's `onreset` writes the other state:
  // unchecking a box the user checked, or checking one the user unchecked.
  it.each(checkResets.flatMap((c) => [true, false].map((to) => ({ ...c, to }))))(
    "lets the form's onreset set the $title to $to on $dispatch, $mode: bound, native and posted alike",
    async (c) => {
      const { field, form, props, box, name } = mountCheck(
        c,
        (target, consumer) => {
          target.addEventListener('reset', () => {
            consumer.checked = c.to;
          });
        },
        c.to
      );
      box.click();
      flushSync();
      expect(props.checked).toBe(!c.to);

      c.reset(form);
      await settle();

      expect(props.checked).toBe(c.to);
      expect(box.checked).toBe(c.to);
      expect(posted(name)).toEqual(c.to ? ['on'] : []);
      if (c.withField) {
        expect(field.value()).toBe(c.to ? true : undefined);
        expect(field.dirty()).toBe(false);
      }
    }
  );
});

// Svelte writes `defaultChecked` only at its next flush, so a second click
// before it leaves the box at its stale default: a user's change, not a
// reset's write.
describe('two clicks on a Toggle before a flush', () => {
  it.each([
    { mode: 'bound, with a field', bind: true, withField: true },
    { mode: 'bound, with a name', bind: true, withField: false },
    { mode: 'unbound, with a name', bind: false, withField: false }
  ])('leave it off, $mode', async ({ bind, withField }) => {
    const { kit, form, mountIn } = inForm();
    const field = kit.field('gift');
    const initial = {
      label: 'Gift',
      checked: false,
      ...(withField ? { field } : { name: 'gift' })
    };
    const props = bind ? bound(initial) : initial;
    mountIn(Toggle, props);
    const box = form.querySelector('input[type="checkbox"]') as HTMLInputElement;

    box.click();
    box.click();
    await settle();

    expect(box.checked).toBe(false);
    expect(box.getAttribute('aria-checked')).toBe('false');
    expect(posted(withField ? 'b:gift/f1' : 'gift')).toEqual([]);
    if (bind) expect(props.checked).toBe(false);
    if (withField) expect(field.value()).toBe(false);
  });
});
