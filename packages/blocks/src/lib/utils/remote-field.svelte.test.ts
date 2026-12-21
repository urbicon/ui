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
import { fakeRemoteField } from './__fixtures__/fake-remote-field.svelte';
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
