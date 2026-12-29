/**
 * The library's open modal `<dialog>`s, for content that has to stay usable
 * while one is open: the toasts and an open GuidePanel. Such a guest is moved
 * into the dialog and sits there next to the panel, not in it.
 *
 * Everything outside the topmost modal dialog is inert: it takes no click and
 * no focus and is missing from the accessibility tree. Neither a z-index nor
 * the top layer changes that, only being a descendant of that dialog does.
 *
 * Plain callbacks rather than state, because a guest has to be out of the
 * dialog before the same task removes it from the page.
 */

interface ModalHost {
  dialog: HTMLDialogElement;
  /** Playing its exit transition. The dialog is modal until that ends. */
  closing: boolean;
}

export interface ModalHostEntry {
  setClosing: (closing: boolean) => void;
  /** Puts the dialog on top again, as a second `showModal()` does. */
  raise: () => void;
  /** Idempotent. */
  leave: () => void;
}

/** Bottom to top. */
let hosts: readonly ModalHost[] = [];
const followers = new Set<() => void>();

function notify() {
  for (const follow of [...followers]) follow();
}

/** Registers `dialog` on top. Call it once `showModal()` has run. */
export function enterModalHosts(dialog: HTMLDialogElement, closing = false): ModalHostEntry {
  const host: ModalHost = { dialog, closing };
  hosts = [...hosts, host];
  notify();
  return {
    setClosing(next) {
      if (host.closing === next) return;
      host.closing = next;
      if (hosts.includes(host)) notify();
    },
    raise() {
      if (!hosts.includes(host) || hosts.at(-1) === host) return;
      hosts = [...hosts.filter((other) => other !== host), host];
      notify();
    },
    leave() {
      if (!hosts.includes(host)) return;
      hosts = hosts.filter((other) => other !== host);
      notify();
    }
  };
}

/** The dialog the rest of the page is inert under, or `null` without one. */
export function topModalHost(): HTMLDialogElement | null {
  return hosts.at(-1)?.dialog ?? null;
}

/** The dialog that is on top once the closing ones are gone, or `null`. */
export function nextModalHost(): HTMLDialogElement | null {
  return hosts.findLast((host) => !host.closing)?.dialog ?? null;
}

/** A guest that closes ahead of the dialog it is in. */
export interface ClosableGuest {
  /** Whether a request to close `dialog` is the guest's now. Asked at each request. */
  isInFrontOf: (dialog: HTMLDialogElement) => boolean;
  close: () => void;
}

const closableGuests = new Set<ClosableGuest>();

/**
 * While `guest` is in front, an Escape or another request to close the dialog
 * closes the guest. Returns the unregister.
 */
export function registerClosableGuest(guest: ClosableGuest): () => void {
  closableGuests.add(guest);
  return () => closableGuests.delete(guest);
}

/** The guest in front of `dialog`, which closes first. */
export function guestInFront(dialog: HTMLDialogElement | undefined): ClosableGuest | undefined {
  return dialog && [...closableGuests].find((guest) => guest.isInFrontOf(dialog));
}

/** Calls `follow` synchronously on every change. Returns the unsubscribe. */
export function followModalHosts(follow: () => void): () => void {
  followers.add(follow);
  return () => followers.delete(follow);
}
