import type { RemoteFieldIssue } from '../remote-field.svelte';

export const FAKE_FORM_ID = 'f1';

/**
 * A stand-in for `form.fields.<path>` that names inputs the way Kit's runtime
 * does (`create_field_proxy` → `as()` in `@sveltejs/kit/src/runtime/form-utils.js`):
 * `n:` for `number`, `b:` for a single `checkbox`, `[]` for the multiple types,
 * then `/<form id>`. Its issues are state, so a component reading them updates
 * when a test sets new ones, as it does when Kit's validation returns. `set()`
 * reads the stored value and writes it when it differs, as Kit's does
 * (`fields.set` in `client/remote-functions/form.svelte.js`).
 */
export function fakeRemoteField(path: string) {
  let issues = $state<RemoteFieldIssue[] | undefined>();
  let stored = $state<unknown>();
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
      if (value !== stored) stored = value;
      return value;
    },
    /** Every value the component passed to `set()`, in order. */
    sets,
    setIssues(next: RemoteFieldIssue[] | undefined) {
      issues = next;
    }
  };
}
