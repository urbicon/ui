import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';

/**
 * Whether an element itself has the focus, for a control that is pressed and
 * then has nothing left to do. Every browser drops the focus of a button that
 * goes `disabled` and of an element that loses its `tabindex`, and the next Tab
 * starts at the top of the page. So for as long as it has the focus the control
 * stays focusable, says `aria-disabled` instead, and must refuse to act itself.
 *
 * A window that goes to the background sends `blur` too, but its focus stays
 * where it is, and the control has to be there when the window comes back.
 */
export function ownFocus() {
  let focused = $state(false);

  const follow: Attachment<HTMLElement> = (node) => {
    const root = node.getRootNode() as Document | ShadowRoot;
    // Chromium sends the `blur` of an element that is being removed in the middle
    // of the update that removes it, and a write in there throws unless untracked.
    const update = () =>
      untrack(() => {
        focused = root.activeElement === node;
      });
    update();
    node.addEventListener('focus', update);
    node.addEventListener('blur', update);
    return () => {
      node.removeEventListener('focus', update);
      node.removeEventListener('blur', update);
      focused = false;
    };
  };

  return {
    get current() {
      return focused;
    },
    follow
  };
}
