/**
 * Calls `onReset` when the form around `element()` is reset, for a component
 * whose state the reset itself cannot reach: a hidden input keeps its value
 * through a reset, and a file input drops its files without an event.
 *
 * The `reset` event fires before the controls change and while a later
 * listener can still cancel it, so `onReset` runs a microtask later, once the
 * dispatch is over. A browser-dispatched reset (a reset button) drains
 * microtasks between listeners; there the microtask waits a task while the
 * dispatch is still running, as Svelte's own `bind:value` reset handling does.
 */
export function useFormReset(element: () => Element | undefined, onReset: () => void): void {
  $effect(() => {
    const form = element()?.closest('form');
    if (!form) return;

    const handleReset = (event: Event) => {
      queueMicrotask(function afterDispatch() {
        if (event.eventPhase !== Event.NONE) {
          setTimeout(afterDispatch);
          return;
        }
        if (!event.defaultPrevented) onReset();
      });
    };

    form.addEventListener('reset', handleReset);
    return () => form.removeEventListener('reset', handleReset);
  });
}
