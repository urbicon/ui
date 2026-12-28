import { tick } from 'svelte';
import type { RemoteFieldIssue } from '../remote-field.svelte';

export const FAKE_FORM_ID = 'f1';

/** The field path in a name `as()` gave out: `n:amount/f1` → `amount`. */
const pathOf = (name: string) => name.replace(/^[nb]:/, '').replace(/(\[\])?\/[^/]*$/, '');

/** A posted string in the type its name's prefix asks for, as `coerce_form_value` reads it. */
function coerce(name: string, value: string | null): unknown {
  if (name.startsWith('n:'))
    return value === '' || value === null ? undefined : Number.parseFloat(value);
  if (name.startsWith('b:')) return value === 'on';
  return value;
}

/**
 * A stand-in for a remote form's client state, `form.fields` and the listeners
 * its `{...form}` attaches, after `client/remote-functions/form.svelte.js` in
 * `@sveltejs/kit`:
 *
 * - `field(path).as()` names inputs as Kit's runtime does (`create_field_proxy`
 *   → `as()` in `form-utils.js`): `n:` for `number`, `b:` for a single
 *   `checkbox`, `[]` for the multiple types, then `/<form id>`.
 * - `set()` writes the value and marks the field dirty when it differs from the
 *   stored one by identity, as Kit's `fields.set` does.
 * - `attach(form)` adds what `handle_input` and `handle_reset` do: an `input`
 *   event of a named control stores what that control holds, and one `tick()`
 *   after a `reset` the form's controls are read back and dirty is cleared.
 *   Both coerce by the name's prefix, as Kit does. `tick()` is a microtask
 *   outside async mode and a task inside it.
 */
export function fakeRemoteForm() {
  let input = $state.raw<Record<string, unknown>>({});
  let dirty = $state.raw<Record<string, boolean>>({});

  const store = (path: string, value: unknown) => {
    input = { ...input, [path]: value };
    dirty = { ...dirty, [path]: true };
  };

  // What `convert_formdata(new FormData(form))` yields for the controls these
  // tests render. Read from the controls rather than through jsdom's FormData,
  // which cannot see the files a test hands a file input.
  const readBack = (form: HTMLFormElement) => {
    const entries: Record<string, unknown[]> = {};
    const arrays = new Set<string>();
    for (const control of form.querySelectorAll<HTMLInputElement>('input[name]')) {
      if (control.matches(':disabled')) continue;
      if ((control.type === 'checkbox' || control.type === 'radio') && !control.checked) continue;
      const path = pathOf(control.name);
      if (control.name.includes('[]/')) arrays.add(path);
      entries[path] ??= [];
      if (control.type === 'file') entries[path].push(...Array.from(control.files ?? []));
      else entries[path].push(coerce(control.name, control.value));
    }
    return Object.fromEntries(
      Object.entries(entries).map(([path, values]) => [path, arrays.has(path) ? values : values[0]])
    );
  };

  function field(path: string) {
    let issues = $state<RemoteFieldIssue[] | undefined>();
    const sets: unknown[] = [];

    return {
      as(type: string) {
        const prefix = type === 'number' ? 'n:' : type === 'checkbox' ? 'b:' : '';
        const array = type === 'select multiple' || type === 'file multiple';
        return { name: `${prefix}${path}${array ? '[]' : ''}/${FAKE_FORM_ID}` };
      },
      issues: () => issues,
      set(value: unknown) {
        sets.push(value);
        if (value !== input[path]) store(path, value);
        return value;
      },
      value: () => input[path],
      dirty: () => dirty[path] ?? false,
      /** Every value the component passed to `set()`, in order. */
      sets,
      setIssues(next: RemoteFieldIssue[] | undefined) {
        issues = next;
      }
    };
  }

  function attach(form: HTMLFormElement) {
    form.addEventListener('input', (event) => {
      const control = event.target as HTMLInputElement;
      if (!control.name) return;
      const path = pathOf(control.name);
      if (control.type !== 'file') {
        const unchecked = control.type === 'checkbox' && !control.checked;
        store(path, coerce(control.name, unchecked ? null : control.value));
      } else if (control.name.includes('[]/')) store(path, Array.from(control.files ?? []));
      else store(path, control.files?.[0]);
    });
    form.addEventListener('reset', async () => {
      await tick();
      input = readBack(form);
      dirty = {};
    });
  }

  return { field, attach };
}

/** A field of a form no test attaches: naming, issues and `set()` only. */
export function fakeRemoteField(path: string) {
  return fakeRemoteForm().field(path);
}
