import type { Attachment } from 'svelte/attachments';

const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"]';

/** `undefined` leaves an attribute to the consumer, `null` takes it away. */
type Attributes = Record<string, string | number | boolean | null | undefined>;

interface BorrowedControl {
  element: HTMLElement;
  /** No control inside, so the wrapper itself stands in for one. */
  isWrapper: boolean;
  /** What the control carries by itself, under anything written over it here. */
  own(name: string): string | null;
  /** What it reads as, for a role that takes no name from its content. */
  text(): string;
}

/** The words in an element, as its accessible name would have them. */
function textOf(node: Node): string {
  const parts = Array.from(node.childNodes, (child) => {
    if (!(child instanceof Element))
      return child.nodeType === Node.TEXT_NODE ? child.nodeValue : '';
    if (child.getAttribute('aria-hidden') === 'true') return '';
    return child.getAttribute('aria-label') ?? child.getAttribute('alt') ?? textOf(child);
  });
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

function write(element: HTMLElement, name: string, value: string | null) {
  // A rewrite of the same `aria-expanded` can be announced again.
  if (element.getAttribute(name) === value) return;
  if (value === null) element.removeAttribute(name);
  else element.setAttribute(name, value);
}

/**
 * Puts a component's attributes on a control it does not render: the first one
 * a consumer's snippet draws inside the wrapper, or the wrapper when there is
 * none. The attributes have to sit on the element that takes the focus:
 * assistive technology follows `aria-activedescendant` nowhere else.
 *
 * A control that another one replaces gets its own attributes back.
 *
 * @param attributes - What the control should carry, tracked.
 * @param onControl - Receives the control, and every one that replaces it.
 */
export function borrowControl(
  attributes: (control: BorrowedControl) => Attributes,
  onControl: (element: HTMLElement) => void
): Attachment<HTMLElement> {
  return (wrapper) => {
    const find = () => wrapper.querySelector<HTMLElement>(CONTROLS) ?? wrapper;
    let control = $state.raw(find());
    let changes = $state(0);

    // Attributes too: a control that spreads its props drops what it did not
    // set itself whenever it renders again, `role={undefined}` included.
    const observer = new MutationObserver(() => {
      control = find();
      changes += 1;
    });
    observer.observe(wrapper, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true
    });

    $effect(() => {
      const element = control;
      const written = new Map<string, { own: string | null; value: string | null }>();
      // An attribute that no longer reads as written is one the consumer has
      // set since.
      const own = (name: string) => {
        const current = element.getAttribute(name);
        const entry = written.get(name);
        return entry && entry.value === current ? entry.own : current;
      };
      const giveBack = (name: string) => {
        if (!written.has(name)) return;
        write(element, name, own(name));
        written.delete(name);
      };

      onControl(element);
      $effect(() => {
        void changes;
        const wanted = attributes({
          element,
          isWrapper: element === wrapper,
          own,
          text: () => textOf(element)
        });
        for (const [name, raw] of Object.entries(wanted)) {
          if (raw === undefined) {
            giveBack(name);
            continue;
          }
          const value = raw === null ? null : String(raw);
          written.set(name, { own: own(name), value });
          write(element, name, value);
        }
      });
      return () => {
        for (const name of [...written.keys()]) giveBack(name);
      };
    });

    return () => observer.disconnect();
  };
}
