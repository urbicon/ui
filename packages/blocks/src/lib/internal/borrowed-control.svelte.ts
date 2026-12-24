import { untrack } from 'svelte';
import type { Attachment } from 'svelte/attachments';

const CONTROLS =
  'button, a[href], input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"]), [role="button"]';

/**
 * `undefined` leaves an attribute to the consumer, `null` takes it away. The ids
 * in `aria-describedby` join the ones the control has.
 */
type Attributes = Record<string, string | number | boolean | null | undefined> & {
  'aria-describedby'?: string;
};

interface BorrowedControl {
  element: HTMLElement;
  /** No control inside, so the wrapper itself stands in for one. */
  isWrapper: boolean;
  /** What the control carries by itself, under anything written over it here. */
  own(name: string): string | null;
  /** What it reads as, for a role that takes no name from its content. */
  text(): string;
}

/** Whether the element shows. jsdom cannot tell, and answers `undefined`. */
const isShown = (element: Element) => element.checkVisibility?.({ visibilityProperty: true });

const idsIn = (value: string | null | undefined) => value?.split(/\s+/).filter(Boolean) ?? [];

/** The innermost control an event's target belongs to, a wrapper that stands in included. */
export function controlAt(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest(CONTROLS) : null;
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
 * that shows of those a consumer's snippet draws inside the wrapper, or the
 * wrapper when there is none. The attributes have to sit on the element that
 * takes the focus: assistive technology follows `aria-activedescendant` nowhere
 * else.
 *
 * A control that another one replaces gets its own attributes back, and hands
 * on the focus if it had it.
 *
 * @param attributes - What the control should carry, tracked.
 * @param onControl - Receives the control, and every one that replaces it.
 */
export function borrowControl(
  attributes: (control: BorrowedControl) => Attributes,
  onControl: (element: HTMLElement) => void
): Attachment<HTMLElement> {
  return (wrapper) => {
    const doc = wrapper.ownerDocument;
    const controls = () => [...wrapper.querySelectorAll<HTMLElement>(CONTROLS)];
    const find = () => {
      const all = controls();
      return all.find(isShown) ?? all[0] ?? wrapper;
    };
    let control = $state.raw(find());
    let changes = $state(0);

    // What has the focus, or had it when it was removed, hidden or, during an
    // outro, made inert: by the time an observer hears of that, the focus may be
    // on the body. A `focusout` for it comes from some engines only, and ahead of
    // it. Followed on the document, so that a control the user has left for
    // another field does not take the focus back.
    let focused = doc.activeElement;
    let handOver = false;
    const onFocusIn = (event: FocusEvent) => {
      focused = event.target as Element;
    };
    const onFocusOut = (event: FocusEvent) => {
      const left = event.target as Element;
      queueMicrotask(() => {
        const gone = !left.isConnected || isShown(left) === false || left.closest('[inert]');
        if (focused === left && !gone) focused = null;
      });
    };
    doc.addEventListener('focusin', onFocusIn);
    wrapper.addEventListener('focusout', onFocusOut);

    const update = () => {
      const next = find();
      if (next === control) return;
      const lost = !doc.activeElement || doc.activeElement === doc.body;
      handOver = focused === control && (lost || control.matches(':focus'));
      control = next;
    };

    // A media query swaps two controls without touching the document.
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    const watchSizes = () => {
      resized?.disconnect();
      const all = controls();
      if (all.length > 1) for (const element of all) resized?.observe(element);
    };
    watchSizes();

    // Attributes too: a control that spreads its props drops what it did not
    // set itself whenever it renders again, `role={undefined}` included.
    const observer = new MutationObserver((records) => {
      update();
      changes += 1;
      if (records.some(({ type }) => type === 'childList')) watchSizes();
    });
    observer.observe(wrapper, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true
    });

    // The first control gets its attributes here and now, not in an effect that
    // runs later: a Popover that opens around it goes to `autofocus` in between.
    $effect.pre(() => {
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
      // Someone else may write this list on from what it holds, as a Tooltip
      // does, so only the ids that were added here are known to be ours.
      let added: string[] = [];
      const describe = (ids: string[]) => {
        const kept = idsIn(element.getAttribute('aria-describedby')).filter(
          (id) => !added.includes(id) || ids.includes(id)
        );
        added = ids.filter((id) => added.includes(id) || !kept.includes(id));
        write(element, 'aria-describedby', [...new Set([...kept, ...ids])].join(' ') || null);
      };

      onControl(element);
      const lend = () => {
        void changes;
        const { 'aria-describedby': describedBy, ...wanted } = attributes({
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
        describe(idsIn(describedBy));
      };
      untrack(lend);
      $effect(lend);
      // Last, when a wrapper that stands in has its `tabindex`.
      $effect(() => {
        if (handOver) element.focus();
        handOver = false;
      });
      return () => {
        for (const name of [...written.keys()]) giveBack(name);
        describe([]);
      };
    });

    return () => {
      observer.disconnect();
      resized?.disconnect();
      doc.removeEventListener('focusin', onFocusIn);
      wrapper.removeEventListener('focusout', onFocusOut);
    };
  };
}
