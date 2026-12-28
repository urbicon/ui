import { untrack } from 'svelte';

export interface FormReset {
  /**
   * Whether a reset of the form is in flight: from the capture listener until
   * the work `onReset` returned has run (or would have, had the reset not been
   * cancelled), or until the first `input` or `change` event on `element()`.
   * Reactive, so an effect that stands back while it holds runs again after a
   * cancelled reset.
   */
  resetting(): boolean;
}

/**
 * Hooks a component into resets of the form around `element()`, for state the
 * reset itself cannot reach: a file input drops its files without an event,
 * and a typed draft lives in the component, not in the input.
 *
 * `onReset` runs as the `reset` event reaches the form, in the capture phase,
 * so before the form's bubbling listeners (`<form onreset>`, Kit's). The work
 * it returns runs once the dispatch is over and the controls are reset, and
 * not at all when a listener cancels the reset. State a consumer may also
 * write from its own `reset` listener is read in `onReset` and compared in the
 * work: a value that changed in between is the consumer's, and it wins.
 *
 * A browser-dispatched reset (a reset button) drains microtasks between
 * listeners, so the work waits a task while the dispatch is still running.
 * Work still waiting when the component unmounts (a form's `onreset` removing
 * it) or `element()` changes is dropped.
 *
 * `resetting()` spans the write Svelte's `bind:value` and `bind:checked` make
 * of a reset control's default: their reset listener is a capture listener
 * on the document, so it opens in a capture listener on `window`, which runs
 * first — Svelte 5.61.1 writes during a reset button's dispatch, 5.63 queues
 * the write ahead of the work. That default can be stale (a batch still
 * pending, or older than the consumer's `onreset` write), so a component that
 * keeps its state through a reset drops a binding write while `resetting()`
 * holds. An `input` or `change` event ends it before the binding's own
 * listener runs, so a keystroke in any later task is taken; an edit
 * dispatched in the same task as a scripted `form.reset()` is not.
 */
export function useFormReset(
  element: () => Element | undefined,
  onReset?: () => () => void
): FormReset {
  let resetting = $state(false);
  // Untracked: Chromium fires `change` on an edited field as it is removed, so
  // this runs inside the block that removes it, where Svelte refuses a state
  // write (`state_unsafe_mutation`).
  const settle = () => {
    untrack(() => {
      resetting = false;
    });
  };

  $effect(() => {
    const target = element();
    // `form` first: a control outside its form names it with the `form` attribute.
    const form = (target as Partial<HTMLInputElement> | undefined)?.form ?? target?.closest('form');
    if (!target || !form) return;
    let live = true;

    const handleReset = (event: Event) => {
      resetting = true;
      const afterReset = onReset?.();
      queueMicrotask(function afterDispatch() {
        if (!live) return;
        if (event.eventPhase !== Event.NONE) {
          setTimeout(afterDispatch);
          return;
        }
        if (!event.defaultPrevented) afterReset?.();
        settle();
      });
    };

    const openEarly = (event: Event) => {
      if (event.target === form) resetting = true;
    };

    window.addEventListener('reset', openEarly, { capture: true });
    form.addEventListener('reset', handleReset, { capture: true });
    target.addEventListener('input', settle, { capture: true });
    target.addEventListener('change', settle, { capture: true });
    return () => {
      live = false;
      settle();
      window.removeEventListener('reset', openEarly, { capture: true });
      form.removeEventListener('reset', handleReset, { capture: true });
      target.removeEventListener('input', settle, { capture: true });
      target.removeEventListener('change', settle, { capture: true });
    };
  });

  return { resetting: () => resetting };
}
