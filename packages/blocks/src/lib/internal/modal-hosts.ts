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

/** Whether `dialog` takes guests in: not one an app opens with `showModal()` itself. */
export function isModalHost(dialog: HTMLDialogElement): boolean {
  return hosts.some((host) => host.dialog === dialog);
}

/** Calls `follow` synchronously on every change. Returns the unsubscribe. */
export function followModalHosts(follow: () => void): () => void {
  followers.add(follow);
  return () => followers.delete(follow);
}
