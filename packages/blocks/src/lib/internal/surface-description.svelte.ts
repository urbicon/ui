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

/** Links and buttons, whatever they are built from: they are part of a message. */
const PLAIN = 'a:not([role]), button:not([role]), [role="button"], [role="link"]';

/** What a reader goes through piece by piece. */
const NOT_A_MESSAGE = [
  'input:not([type="hidden"])',
  'select',
  'textarea',
  '[contenteditable]:not([contenteditable="false"])',
  `button[role]:not(${PLAIN})`,
  `[tabindex="0"]:not(${PLAIN})`,
  'table',
  '[role="table"]',
  '[role="grid"]',
  '[role="treegrid"]',
  'nav',
  '[role="navigation"]',
  'iframe'
].join();

/**
 * Whether the text of `el` is part of what a description by `body` says. That
 * leaves out what is hidden in there, while an id of its own reads it. In
 * jsdom, which has no `checkVisibility`, everything counts as shown.
 */
function isSaidBy(body: HTMLElement, el: HTMLElement | null): boolean {
  return (
    !!el &&
    body.contains(el) &&
    el.checkVisibility?.({ visibilityProperty: true }) !== false &&
    !el.closest('[aria-hidden="true"]')
  );
}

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
      ? [bodyId, ...own.filter((id) => !isSaidBy(described, document.getElementById(id)))]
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
      const detach = scrollStop(node, labelledBy, (scrolls) => {
        message = scrolls || node.querySelector(NOT_A_MESSAGE) ? undefined : { body: node };
      });
      return () => {
        detach();
        // Held on to, a closed surface keeps its removed DOM in memory. The body
        // of the other layout can be attached before this one goes.
        if (body === node) body = message = undefined;
      };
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
