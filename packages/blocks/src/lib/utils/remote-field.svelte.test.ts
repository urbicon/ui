// @vitest-environment jsdom
import { type Component, flushSync, mount, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CurrencyInput from '#lib/components/CurrencyInput/CurrencyInput.svelte';
import DatePicker from '#lib/components/DatePicker/DatePicker.svelte';
import DateRangePicker from '#lib/components/DatePicker/DateRangePicker.svelte';
import FileUpload from '#lib/components/FileUpload/FileUpload.svelte';
import Checkbox from '#lib/primitives/Checkbox/Checkbox.svelte';
import Combobox from '#lib/primitives/Combobox/Combobox.svelte';
import Select from '#lib/primitives/Select/Select.svelte';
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

const posted = (name: string) =>
  [...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].map((el) => el.value);
const alertText = () => document.querySelector('[role="alert"]')?.textContent?.trim();
const invalidCount = () => document.querySelectorAll('[aria-invalid="true"]').length;

const OPTIONS = [
  { label: 'Germany', value: 'de' },
  { label: 'France', value: 'fr' }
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
  const props = bound({ value: c.mounted, locale: 'en-US', ...fieldProps });
  beforeMount?.(form, props);
  mountIn(c.component, props);
  return { kit, form, props, text: textInput(form) };
}

// Focus seeds the draft, input updates it, focusout to nowhere commits it.
function typeAndLeave(text: HTMLInputElement, typed: string) {
  text.focus();
  text.value = typed;
  text.dispatchEvent(new Event('input', { bubbles: true }));
  text.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  flushSync();
}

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

    form.reset();
    await settle();

    expect(text.value).toBe(mountedText);
    expect(alertText()).toBeUndefined();
    expect(props.value).toEqual(c.mounted);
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
