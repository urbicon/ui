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
 */
export function useFormReset(element: () => Element | undefined, onReset: () => () => void): void {
  $effect(() => {
    const form = element()?.closest('form');
    if (!form) return;
    let live = true;

    const handleReset = (event: Event) => {
      const afterReset = onReset();
      queueMicrotask(function afterDispatch() {
        if (!live) return;
        if (event.eventPhase !== Event.NONE) {
          setTimeout(afterDispatch);
          return;
        }
        if (!event.defaultPrevented) afterReset();
      });
    };

    form.addEventListener('reset', handleReset, { capture: true });
    return () => {
      live = false;
      form.removeEventListener('reset', handleReset, { capture: true });
    };
  });
}
