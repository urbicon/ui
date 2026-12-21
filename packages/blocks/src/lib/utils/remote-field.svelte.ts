import { untrack } from 'svelte';

/** One validation issue of a remote form field: the part a component shows. */
export interface RemoteFieldIssue {
  readonly message: string;
}

/**
 * The part of a SvelteKit remote form field (`form.fields.amount`) a component
 * binds to through its `field` prop. Typed structurally, so blocks carries no
 * dependency on `@sveltejs/kit`: Kit's `RemoteFormField<Value>` is assignable
 * for the value types each component documents (`remote-field.types.test.ts`).
 *
 * - `as(type)`: only its `name` is read. Kit encodes the field path, the form
 *   id and the coercion prefix in it (`n:` number, `b:` boolean, `[]` array);
 *   a remote form rejects every name it did not produce.
 * - `issues()`: the first message becomes the component's `error`.
 * - `set(value)`: called with the value the component posts, each time it
 *   changes after mount, and after a FileUpload pick or a reset whose list the
 *   form's `onreset` set, whether that changed it or not. The client form
 *   learns a value only from an `input` event of a named element or from
 *   `set()`, and a hidden input fires no events, so without the call
 *   `value()`, `dirty()` and `validate()` would not see the change. Reading
 *   back is not wired: a `set()` from app code does not reach the component.
 */
export interface RemoteField<Value, Type extends string> {
  as(type: Type): { readonly name: string };
  issues(): readonly RemoteFieldIssue[] | undefined;
  set(value: Value): unknown;
}

// Each `Value` admits `undefined` (in an array, as an element): Kit's `set()`
// does, and without it a field of a literal type (`'de' | 'fr'`, `true`)
// is assignable in neither direction and is rejected.

/** A number field, posted with Kit's `n:` prefix, so the server receives a number. */
export type RemoteNumberField = RemoteField<number | undefined, 'number'>;
/** A boolean field: a native checkbox under Kit's `b:` prefix: checked posts `true`, unchecked posts nothing. */
export type RemoteBooleanField = RemoteField<boolean | undefined, 'checkbox'>;
/** A string field posted as text, such as a serialised date. */
export type RemoteTextField = RemoteField<string | undefined, 'text'>;
/** A single-choice string field. */
export type RemoteSelectField = RemoteField<string | undefined, 'select'>;
/** A multiple-choice field: one entry per value under one `name[]`, received as `string[]`. */
export type RemoteMultiSelectField = RemoteField<(string | undefined)[], 'select multiple'>;
/** A single-file field. */
export type RemoteFileField = RemoteField<File | undefined, 'file'>;
/** A multiple-file field, received as `File[]`. */
export type RemoteFilesField = RemoteField<(File | undefined)[], 'file multiple'>;

export interface RemoteFieldBinding {
  /** The name the posted input carries: the field's when one is bound, else the plain `name`. */
  readonly name: string | undefined;
  /** The field's first issue message, `undefined` without a field or an issue. */
  readonly issue: string | undefined;
  /**
   * Hands the posted value to `field.set()` now, changed or not: for a named
   * control whose `input` event or reset reached the form with a value the
   * component then did not keep.
   */
  push(): void;
  /**
   * Takes the posted value as the field's without calling `field.set()`: for a
   * change the form reads back itself, such as a reset emptying a file input.
   * Kit's reset reads the form and then clears `dirty()`, and a `set()` after
   * that read would mark the field dirty again.
   */
  adopt(): void;
}

interface RemoteFieldInputs<Value, Type extends string> {
  field: RemoteField<Value, Type> | undefined;
  /** The `as()` type the field's name is asked for. */
  type: Type;
  name: string | undefined;
}

/** Arrays element by element, everything else (a `File` included) by identity. */
function samePosted(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, i) => Object.is(item, b[i]));
  }
  return Object.is(a, b);
}

/**
 * Binds a component to an optional remote form field. Call once at component
 * init; the component keeps `error` precedence itself (`errorProp ?? binding.issue`).
 *
 * @param owner - Prefixes the DEV warning when both `name` and a field are given.
 * @param inputs - Reads the component's field and `name` props.
 * @param posted - Reads the value the component posts, in the field's type.
 *   A change reaches `field.set()`; the value at mount and a value equal to the
 *   last one do not, because Kit's `set()` marks the field touched and dirty
 *   and compares by identity, so an equal array posted afresh (a Select's
 *   `options` replaced by an equal copy) would count as an edit.
 */
export function useRemoteField<Value, Type extends string>(
  owner: string,
  inputs: () => RemoteFieldInputs<Value, Type>,
  posted: () => Value
): RemoteFieldBinding {
  if (import.meta.env?.DEV) {
    const { field, name } = inputs();
    if (field && name) {
      console.warn(
        `[${owner}] a remote form field and \`name\` are both set; the field's name is posted and \`name\` is ignored.`
      );
    }
  }

  const postedName = $derived.by(() => {
    const { field, type, name } = inputs();
    return field ? field.as(type).name : name;
  });
  const issue = $derived(inputs().field?.issues()?.[0]?.message);

  // Untracked: Kit's `set()` reads the form's input state, which `set()`
  // itself writes, so a tracked call would re-run the effect on its own write.
  const write = (value: Value) => untrack(() => inputs().field?.set(value));

  // Unset until the first run, which is the mount.
  let last: { value: Value } | undefined;
  $effect(() => {
    const value = posted();
    const previous = last;
    last = { value };
    if (previous && !samePosted(previous.value, value)) write(value);
  });

  return {
    get name() {
      return postedName;
    },
    get issue() {
      return issue;
    },
    push() {
      const value = untrack(posted);
      last = { value };
      write(value);
    },
    adopt() {
      last = { value: untrack(posted) };
    }
  };
}
