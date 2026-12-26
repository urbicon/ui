/**
 * What describes a modal surface: its body, while that is a message.
 *
 * A screen reader reads the description in one go when the surface opens. For
 * a sentence above two buttons that is needed: focus goes to a button, and
 * nothing else would read the sentence. A form or a table would be read as one
 * run of text and then again control by control, and what does not fit the body
 * without scrolling is for reading, not for an announcement.
 *
 * An `aria-describedby` of the consumer counts either way.
 */

import { isScrollStop, scrollStop } from './scroll-stop';

/** What a reader goes through piece by piece. Plain links and buttons are part of a message. */
const NOT_A_MESSAGE = [
  'input:not([type="hidden"])',
  'select',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  'button[role]',
  '[tabindex="0"]',
  'table',
  'nav',
  'iframe'
].join();

export function createSurfaceDescription(
  bodyId: string,
  consumerIds: () => string | null | undefined
) {
  let body: HTMLElement | undefined;
  // A new object at every look at the body: whether an id of the consumer is
  // inside is asked of the DOM, which `$derived` does not follow.
  let message = $state.raw<{ body: HTMLElement } | undefined>();

  const ids = $derived.by(() => {
    const own = consumerIds()?.split(/\s+/).filter(Boolean) ?? [];
    const described = message?.body;
    const parts = described
      ? [bodyId, ...own.filter((id) => !described.contains(document.getElementById(id)))]
      : own;
    return parts.join(' ') || undefined;
  });

  return {
    /** For the `<dialog>`'s `aria-describedby`. */
    get ids() {
      return ids;
    },
    /** Attachment for the body, which makes it a {@link scrollStop} as well. */
    attach(node: HTMLElement, labelledBy: string | null | undefined) {
      body = node;
      return scrollStop(node, labelledBy, (scrolls) => {
        message = scrolls || node.querySelector(NOT_A_MESSAGE) ? undefined : { body: node };
      });
    },
    /**
     * Looks at the body as it is now. For the moment the surface is shown: an
     * observer reports the first layout a frame later, when the announcement is
     * already on its way.
     */
    update() {
      if (body) isScrollStop(body);
    }
  };
}
