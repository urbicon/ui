import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Attachment } from 'svelte/attachments';
import { vi } from 'vitest';
import type { RemoteFieldIssue } from '../remote-field.svelte';

export const FORM_ID = 'f1';

interface KitIssue extends RemoteFieldIssue {
  path?: (string | number)[];
}

interface KitField {
  as(type: string): { name: string };
  value(): unknown;
  set(value: unknown): unknown;
  issues(): RemoteFieldIssue[] | undefined;
  allIssues(): RemoteFieldIssue[] | undefined;
  dirty(): boolean;
  touched(): boolean;
}

interface KitForm {
  fields: Record<string, KitField>;
  validate(options?: { all?: boolean; preflightOnly?: boolean }): Promise<void>;
  preflight(schema: unknown): KitForm;
  [attachment: symbol]: Attachment<HTMLFormElement>;
}

// The client half of Kit's `form()`, from its sources: the package exports only
// the entry a bundler resolves, and what these tests need to know is what that
// code reads from the DOM. Its imports of the router are replaced, which starts
// an app when loaded; submitting is the browser's part and is not covered here.
const runtime = join(
  dirname(createRequire(import.meta.url).resolve('@sveltejs/kit/package.json')),
  'src/runtime'
);
vi.doMock(join(runtime, 'client/client.js'), () => ({
  app: {},
  query_responses: {},
  query_map: new Map(),
  live_query_map: new Map(),
  _goto: vi.fn(),
  set_nearest_error_page: vi.fn(),
  handle_error: vi.fn(),
  refreshAll: vi.fn()
}));
vi.doMock(join(runtime, 'app/state/client.svelte.js'), () => ({
  page: { url: new URL('http://localhost/') }
}));
const { form: createForm } = (await import(
  /* @vite-ignore */ join(runtime, 'client/remote-functions/form.svelte.js')
)) as { form: (id: string) => KitForm };

/**
 * A remote form as `form.fields` and the attachment `{...form}` spreads give it
 * to a component.
 *
 * - `field(path)` is Kit's field, with a record of what `set()` was called with
 *   and `setIssues()` to put an issue on it without a round trip.
 * - `validate(...issues)` runs Kit's `validate()` as `oninput` would call it,
 *   against a schema that reports these issues.
 */
export function remoteForm() {
  const kit = createForm(FORM_ID);

  function field(path: string) {
    const own = kit.fields[path] as KitField;
    const sets: unknown[] = [];
    let issues = $state<RemoteFieldIssue[] | undefined>();
    return {
      as: (type: string) => own.as(type),
      value: () => own.value(),
      dirty: () => own.dirty(),
      touched: () => own.touched(),
      issues: () => issues ?? own.issues(),
      allIssues: () => issues ?? own.allIssues(),
      set(value: unknown) {
        sets.push(value);
        return own.set(value);
      },
      /** Every value the component passed to `set()`, in order. */
      sets,
      setIssues(next: RemoteFieldIssue[] | undefined) {
        issues = next;
      }
    };
  }

  return {
    field,
    attach(form: HTMLFormElement) {
      const [key] = Object.getOwnPropertySymbols(kit);
      return kit[key](form);
    },
    validate(...issues: KitIssue[]) {
      kit.preflight({
        '~standard': { validate: () => ({ issues }) }
      });
      return kit.validate({ preflightOnly: true });
    }
  };
}

/** A field of a form no test attaches: naming, issues and `set()` only. */
export function remoteField(path: string) {
  return remoteForm().field(path);
}
