import { onDestroy, settled, tick, untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';
import { on } from 'svelte/events';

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
 * - `allIssues()`: read instead where there is one, because an issue of one
 *   array element (`['tags', 1]`) is not among `issues()`. Kit has it on every
 *   field and types it only on nested ones.
 * - `value()`: read when the server renders the page and when the browser takes
 *   that page over, for what a submit that the server refused has sent, and
 *   compared with the posted value after each change.
 * - `set(value)`: called with the value the component posts, for a change the
 *   form has not read itself: one your code made, one that leaves no input to
 *   post (an emptied multiple choice), or one in an input outside the form's
 *   element. Reading back is not wired: a `set()` from app code does not reach
 *   the component.
 *
 * What the user changes reaches the form as it does from a native control,
 * through events on the posted input: `input`, then `change`, and `focusout`
 * once focus leaves the component. A change that comes without focus, such as a
 * file dropped on it, is followed by all three. An empty multiple choice has no
 * input, so no `focusout` tells the form that the user has left it.
 */
export interface RemoteField<Value, Type extends string> {
  as(type: Type): { readonly name: string };
  value(): unknown;
  issues(): readonly RemoteFieldIssue[] | undefined;
  allIssues?(): readonly RemoteFieldIssue[] | undefined;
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
  /** For every hidden input the component posts through. */
  readonly control: Attachment<HTMLInputElement>;
  /**
   * For each element that holds what the user operates: the component's root,
   * and a panel rendered outside it. Focus leaving all of them leaves the field.
   * Not for a component whose posted input takes the focus itself.
   */
  readonly block: Attachment<HTMLElement>;
  /**
   * For a posted control the user types into, in place of `control` and
   * `block`: the browser's own events tell the form of each change.
   */
  readonly native: Attachment<HTMLElement>;
  /** Whether a binding fired this event, as opposed to the browser. */
  announced(event: Event): boolean;
  /**
   * Call right after writing a value the user chose, so the form hears of it by
   * events.
   */
  edited(): void;
  /**
   * What the browser submitted, when the server refused it and rendered the
   * page again. `hydrating`: whether this instance takes over server markup.
   * On any other mount the field still holds what an earlier use of the form
   * left in it, and the component's own value is the one to show.
   */
  sent(hydrating: boolean): unknown;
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

interface RemoteFieldOptions {
  /**
   * When `change` follows `input`: with every choice, or, for a value that is
   * typed or dragged into place, once focus leaves.
   */
  change?: 'each' | 'leave';
}

interface RemoteFieldInputs<Value, Type extends string> {
  field: RemoteField<Value, Type> | undefined;
  /** The `as()` type the field's name is asked for. */
  type: Type;
  name: string | undefined;
}

// Shared by all bindings: a range has two on one root, each hearing the other's.
const announced = new WeakSet<Event>();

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
 *   A change reaches the form; the value at mount and a value equal to the last
 *   one do not, because Kit marks the field dirty and compares by identity, so
 *   an equal array posted afresh (a Select's `options` replaced by an equal
 *   copy) would count as an edit.
 */
export function useRemoteField<Value, Type extends string>(
  owner: string,
  inputs: () => RemoteFieldInputs<Value, Type>,
  posted: () => Value,
  { change = 'each' }: RemoteFieldOptions = {}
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
  const issue = $derived.by(() => {
    const { field } = inputs();
    return (field?.allIssues?.() ?? field?.issues())?.[0]?.message;
  });

  const controls = new Set<HTMLInputElement>();
  const parts = new Set<HTMLElement>();
  // An `input` event is out whose `change` is still to come.
  let changePending = false;
  let leaving = false;

  const hasFocus = () =>
    [...parts, ...controls].some((part) => part.contains(document.activeElement));

  function announce(type: 'input' | 'change') {
    const event = new Event(type, { bubbles: true });
    announced.add(event);
    ([...controls][0] ?? [...parts][0])?.dispatchEvent(event);
  }

  // Everything below is untracked: Kit reads the form's input state in `set()`
  // and in its listeners, which also write it, so a tracked call would re-run
  // the effect on its own write.
  const write = (value: Value) => untrack(() => inputs().field?.set(value));

  // Kit's listener reads the posted input on `input`, which marks the field
  // dirty and leaves the checking to `focusout`, as for a native control;
  // `set()` would do both at once.
  function report(value: Value) {
    untrack(() => {
      const { field } = inputs();
      if (!field) return;
      const heard = controls.size > 0;
      if (heard) announce('input');
      if (!samePosted(field.value(), value)) field.set(value);
      // From an unnamed element Kit ignores it, and a form that validates on
      // `input` still hears that something changed.
      if (!heard) announce('input');
      if (change === 'each') announce('change');
      else changePending = true;
      // Nothing is left to leave: a stepper button that takes no focus, a drop,
      // a value that was committed late.
      if (!hasFocus()) void leave(null);
    });
  }

  async function leave(to: EventTarget | null) {
    if (leaving) return;
    leaving = true;
    // The component may settle its value in this very event, or move focus.
    await tick();
    leaving = false;
    if (hasFocus()) return;
    untrack(() => {
      if (!inputs().field) return;
      if (changePending) {
        changePending = false;
        announce('change');
      }
      // Kit listens in the capture phase, which a bubbling-less event passes
      // too. Bubbling, it would tell every `onfocusout` around the component
      // about the same departure twice.
      [...controls][0]?.dispatchEvent(new FocusEvent('focusout', { relatedTarget: to }));
    });
  }

  // The latest `input` event of a `native` control.
  let typing: Event | undefined;
  let late: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(late));

  // The browser runs effects between two listeners of one event, so while that
  // event is under way the form may be about to read the control itself.
  function handOver(value: Value) {
    if (typing?.eventPhase) {
      clearTimeout(late);
      late = setTimeout(() => handOver(untrack(posted)));
      return;
    }
    const held = untrack(() => inputs().field?.value());
    if (!typing || !samePosted(held, value)) write(value);
  }

  // Unset until the first run, which is the mount.
  let last: { value: Value } | undefined;
  // The posted values of the user's changes that no run below has seen yet. More
  // than one where an `await` in the page holds them back, and each has its run.
  let users: { value: Value }[] = [];
  $effect(() => {
    const value = posted();
    const previous = last;
    const at = users.findIndex((entry) => samePosted(entry.value, value));
    last = { value };
    users = users.slice(at + 1);
    if (!previous || samePosted(previous.value, value)) return;
    if (at === -1) handOver(value);
    else report(value);
  });

  return {
    get name() {
      return postedName;
    },
    get issue() {
      return issue;
    },
    announced: (event) => announced.has(event),
    control(node) {
      controls.add(node);
      return () => {
        controls.delete(node);
      };
    },
    block(node) {
      parts.add(node);
      const offFocusOut = on(node, 'focusout', ({ relatedTarget: to }) => {
        if (to instanceof Node && [...parts].some((part) => part.contains(to))) return;
        void leave(to);
      });
      // The browser has fired it for text typed into the visible input.
      const offChange = on(node, 'change', (event) => {
        if (!announced.has(event)) changePending = false;
      });
      return () => {
        parts.delete(node);
        offFocusOut();
        offChange();
      };
    },
    native: (node) =>
      on(
        node,
        'input',
        (event) => {
          typing = event;
        },
        { capture: true }
      ),
    edited() {
      const entry = { value: untrack(posted) };
      users.push(entry);
      // It may never get a run: a value equal to the last one, or one that the
      // app has replaced at once. Kept, it would pass a later change from code
      // off as the user's.
      const drop = () => {
        users = users.filter((other) => other !== entry);
      };
      settled().then(drop, drop);
    },
    sent(hydrating) {
      if (!hydrating && typeof document !== 'undefined') return undefined;
      return untrack(() => inputs().field?.value());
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
