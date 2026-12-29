const task = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Types `text` into `input` with the listener order of a real keystroke. A
 * browser runs microtasks after each listener of an event it dispatches
 * itself, so the `oninput` handlers Svelte delegates to the mount root run
 * after whatever the input's own listeners queued, such as the read-back of
 * the bound value that Svelte's `bind:value` makes one `tick()` after its
 * listener. jsdom dispatches like a script's `dispatchEvent` and runs no
 * microtask until the dispatch is over, so that read-back always comes last.
 *
 * The event goes out twice: first stopped at the input, so the root's
 * delegated handlers do not see it, and once the microtasks have run, in
 * full. The input's own listeners see it a second time.
 */
export async function typeAsBrowser(
  input: HTMLInputElement | HTMLTextAreaElement,
  text: string
): Promise<void> {
  input.value = text;
  const stop = (event: Event) => event.stopPropagation();
  input.addEventListener('input', stop);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.removeEventListener('input', stop);
  await task();
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await task();
}
