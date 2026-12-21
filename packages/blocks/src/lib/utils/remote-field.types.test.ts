import { describe, expect, it } from 'vitest';
import type { CurrencyInputProps } from '#lib/components/CurrencyInput/index.js';
import type { DatePickerProps, DateRangePickerProps } from '#lib/components/DatePicker/index.js';
import type { FileUploadProps } from '#lib/components/FileUpload/index.js';
import type { LocaleSwitcherProps } from '#lib/components/LocaleSwitcher/index.js';
import type { CheckboxProps } from '#lib/primitives/Checkbox/index.js';
import type { ComboboxMultipleProps, ComboboxSingleProps } from '#lib/primitives/Combobox/index.js';
import type { SelectMultipleProps, SelectSingleProps } from '#lib/primitives/Select/index.js';
import type { ToggleProps } from '#lib/primitives/Toggle/index.js';
import type { RemoteForm } from '$app/server';

/**
 * Kit's real field types against each component's real `field` prop. The
 * fields come out of `RemoteForm<Input, …>['fields']`, which is what
 * `form.fields.x` is typed as, optional and defaulted schema keys included,
 * since `RemoteFormFields` strips `undefined` before it picks a field type.
 * Every negative is an `@ts-expect-error`, so the day one is accepted the
 * directive goes unused and the file fails to compile.
 */
type Fields = RemoteForm<
  {
    amount: number;
    due: string;
    country: 'de' | 'fr';
    tags?: string[];
    roles: ('admin' | 'editor')[];
    subscribe?: boolean;
    terms: true;
    avatar: File;
    attachments: File[];
    label: string;
  },
  unknown
>['fields'];

declare const fields: Fields;

describe('remote field prop types', () => {
  it("accepts Kit's field for each value type a component documents", () => {
    const accepted = () => {
      const currency: CurrencyInputProps['field'] = fields.amount;
      const date: DatePickerProps['field'] = fields.due;
      const start: DateRangePickerProps['startField'] = fields.due;
      const end: DateRangePickerProps['endField'] = fields.label;
      const select: SelectSingleProps['field'] = fields.country;
      const selectMany: SelectMultipleProps['field'] = fields.tags;
      const combobox: ComboboxSingleProps['field'] = fields.label;
      const comboboxMany: ComboboxMultipleProps['field'] = fields.tags;
      const file: FileUploadProps['field'] = fields.avatar;
      const files: FileUploadProps['field'] = fields.attachments;
      const toggle: ToggleProps['field'] = fields.subscribe;
      const checkbox: CheckboxProps['field'] = fields.subscribe;
      const roles: SelectMultipleProps['field'] = fields.roles;
      const terms: CheckboxProps['field'] = fields.terms;
      return [
        currency,
        date,
        start,
        end,
        select,
        selectMany,
        combobox,
        comboboxMany,
        file,
        files,
        toggle,
        checkbox,
        roles,
        terms
      ];
    };
    expect(accepted).toBeTypeOf('function');
  });

  it('rejects a field whose value type the component would post wrongly', () => {
    const rejected = () => {
      // @ts-expect-error a string field would receive Kit's `n:` number coercion
      const currency: CurrencyInputProps['field'] = fields.label;
      // @ts-expect-error a number field cannot take a select's string
      const select: SelectSingleProps['field'] = fields.amount;
      // @ts-expect-error a single choice is not an array field
      const single: SelectSingleProps['field'] = fields.tags;
      // @ts-expect-error a multiple choice posts an array, not one string
      const many: ComboboxMultipleProps['field'] = fields.label;
      // @ts-expect-error a boolean field is not a date string
      const date: DatePickerProps['field'] = fields.subscribe;
      // @ts-expect-error a string field would read `on` as text, not as `true`
      const toggle: ToggleProps['field'] = fields.label;
      // @ts-expect-error a text field cannot carry files
      const file: FileUploadProps['field'] = fields.label;
      return [currency, select, single, many, date, toggle, file];
    };
    expect(rejected).toBeTypeOf('function');
  });

  it('keeps `field` off a component that is built on Select but posts no form value', () => {
    const rejected = () => {
      // @ts-expect-error LocaleSwitcher omits Select's form props, `field` among them
      const localeSwitcher: LocaleSwitcherProps = { field: fields.label };
      return localeSwitcher;
    };
    expect(rejected).toBeTypeOf('function');
  });
});
